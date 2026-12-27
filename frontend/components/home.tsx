"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorText } from "@/components/error-text";
import { RepoPicker } from "@/components/repo-picker";
import { RepoRow } from "@/components/repo-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UsageLeft } from "@/components/usage-left";
import {
  addRepo,
  errorMessage,
  isIndexing,
  listRepos,
  repoPath,
  type Repo,
} from "@/lib/api";
import { QUERY_GET_REPOS, QUERY_GET_USAGE } from "@/lib/query.constant";

const EXAMPLE = "swami1302/workflow_automation";

/** Two ways to add a repository (from the user's GitHub, or by URL), what is left of the
 * daily limits, and the list with each one's indexing state. Two cells of the page's
 * grid (app/repos/page.tsx). */
export function Home() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [url, setUrl] = useState("");
  // The repo just added: its chat opens by itself once it can answer
  const [waitingFor, setWaitingFor] = useState<string | null>(null);

  const repos = useQuery({
    queryKey: [QUERY_GET_REPOS],
    queryFn: listRepos,
    // While something is being indexed, ask again every 3 seconds
    refetchInterval: (query) =>
      query.state.data?.some(isIndexing) ? 3000 : false,
  });

  /** Put a repo's new state in the list right away, over its old one. */
  function show(repo: Repo) {
    queryClient.setQueryData<Repo[]>([QUERY_GET_REPOS], (all = []) =>
      all.some((r) => r.repository_id === repo.repository_id)
        ? all.map((r) =>
            // Only the list's own answer has the number of chats: keep it until then
            r.repository_id === repo.repository_id
              ? { ...repo, chats: r.chats }
              : r,
          )
        : [repo, ...all],
    );
    queryClient.invalidateQueries({ queryKey: [QUERY_GET_REPOS] });
    queryClient.invalidateQueries({ queryKey: [QUERY_GET_USAGE] });
  }

  function showStarted(repo: Repo) {
    setWaitingFor(repo.repository_id);
    show(repo);
  }

  const add = useMutation({
    mutationFn: addRepo,
    onSuccess: (repo) => {
      setUrl("");
      showStarted(repo);
    },
  });

  const waited = repos.data?.find((r) => r.repository_id === waitingFor);
  const openPath =
    waited && (waited.state === "completed" || waited.paused)
      ? repoPath(waited)
      : null;
  useEffect(() => {
    if (openPath) router.push(openPath);
  }, [openPath, router]);
  // Next hides a page you leave instead of removing it, and brings it back as it was.
  // Without this, the Back button would open the chat again right away.
  useEffect(() => () => setWaitingFor(null), []);

  return (
    <>
      <div className="flex max-w-md flex-col gap-8 lg:col-span-5">
        <form
          className="flex flex-col items-start gap-2"
          // Our own message below the field, not the browser's popup
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) add.mutate(url);
          }}
        >
          <RepoPicker added={repos.data ?? []} onAdded={showStarted} />
          <span className="text-sm text-muted-foreground">or</span>
          <div className="flex w-full gap-2">
            <Input
              type="url"
              aria-label="GitHub repository URL"
              aria-invalid={add.isError}
              aria-describedby={add.isError ? "url-error" : undefined}
              placeholder="https://github.com/owner/repo"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (add.isError) add.reset();
              }}
            />
            <Button type="submit" disabled={add.isPending}>
              {add.isPending && <Loader2 className="animate-spin" />}
              Add
            </Button>
          </div>
          {add.isError && (
            <ErrorText id="url-error">{errorMessage(add.error)}</ErrorText>
          )}
        </form>
        <UsageLeft />
      </div>

      {/* min-w-0: a long name is cut instead of making the column wider */}
      <div className="min-w-0 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1">
        {repos.isPending && (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
        {repos.isError && <ErrorText>{errorMessage(repos.error)}</ErrorText>}
        {repos.data?.length === 0 && (
          <div className="rounded-xl border border-dashed border-input bg-background px-6 py-10 text-center text-sm">
            <p className="font-medium">No repositories yet</p>
            <p className="mt-1 text-muted-foreground">
              Choose one of yours or paste a public GitHub URL. Indexing starts
              right away.
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="mt-3"
              disabled={add.isPending}
              onClick={() => add.mutate(EXAMPLE)}
            >
              Try {EXAMPLE}
            </Button>
          </div>
        )}
        {repos.data && repos.data.length > 0 && (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {repos.data.map((repo) => (
              <RepoRow
                key={repo.repository_id}
                repo={repo}
                opensByItself={repo.repository_id === waitingFor}
                onStarted={showStarted}
                onCancelled={show}
              />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
