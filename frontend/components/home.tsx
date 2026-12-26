"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CircleAlert,
  Clock,
  Loader2,
  Pause,
  RotateCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorText } from "@/components/error-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addRepo,
  errorMessage,
  isIndexing,
  listRepos,
  repoPath,
  type Repo,
} from "@/lib/api";
import { QUERY_GET_REPOS } from "@/lib/query.constant";

const EXAMPLE = "swami1302/workflow_automation";

/** The URL field and the list of repositories, with each one's indexing state. */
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

  const add = useMutation({
    mutationFn: addRepo,
    onSuccess: (repo) => {
      setUrl("");
      setWaitingFor(repo.repository_id);
      // Into the list right away, over its old state: a repo that was "Ready" at an
      // older commit is being indexed again now
      queryClient.setQueryData<Repo[]>([QUERY_GET_REPOS], (all = []) =>
        all.some((r) => r.repository_id === repo.repository_id)
          ? all.map((r) => (r.repository_id === repo.repository_id ? repo : r))
          : [repo, ...all],
      );
      queryClient.invalidateQueries({ queryKey: [QUERY_GET_REPOS] });
    },
  });

  const waited = repos.data?.find((r) => r.repository_id === waitingFor);
  const openPath =
    waited && !isIndexing(waited) && waited.state !== "failed"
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
      <form
        className="mt-6"
        // Our own message below the field, not the browser's popup
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) add.mutate(url);
        }}
      >
        <div className="flex gap-2">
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
          <ErrorText id="url-error" className="mt-2">
            {errorMessage(add.error)}
          </ErrorText>
        )}
      </form>

      {repos.isPending && (
        <p className="mt-8 text-sm text-muted-foreground">Loading…</p>
      )}
      {repos.isError && (
        <ErrorText className="mt-8">{errorMessage(repos.error)}</ErrorText>
      )}
      {repos.data?.length === 0 && (
        <div className="mt-8 rounded-xl border border-dashed border-input px-6 py-10 text-center text-sm">
          <p className="font-medium">No repositories yet</p>
          <p className="mt-1 text-muted-foreground">
            Paste a public GitHub URL above. Indexing starts right away.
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
        <ul className="mt-8 divide-y rounded-xl border bg-card text-sm">
          {repos.data.map((repo) => (
            <li
              key={repo.repository_id}
              className="first:*:rounded-t-xl last:*:rounded-b-xl"
            >
              {repo.state === "failed" ? (
                <FailedRow
                  repo={repo}
                  retrying={add.isPending}
                  onRetry={() => add.mutate(`${repo.owner}/${repo.name}`)}
                />
              ) : (
                <Link
                  href={repoPath(repo)}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">
                    <RepoName repo={repo} />
                    {repo === waited && isIndexing(repo) && (
                      <span className="block text-muted-foreground">
                        This can take a few minutes. The chat opens by itself.
                      </span>
                    )}
                  </span>
                  <StateBadge repo={repo} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function FailedRow({
  repo,
  retrying,
  onRetry,
}: {
  repo: Repo;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span className="min-w-0 flex-1">
        {/* Still a link: when only the newest commit failed, the older version of the
            repo keeps working */}
        <Link href={repoPath(repo)} className="block rounded-sm">
          <RepoName repo={repo} />
        </Link>
        <span className="block text-destructive">
          Indexing failed. Retry to start it again.
        </span>
      </span>
      <Button
        size="sm"
        variant="ghost"
        className="-my-1"
        disabled={retrying}
        onClick={onRetry}
      >
        <RotateCw className="size-3.5" /> Retry
      </Button>
      <StateBadge repo={repo} />
    </div>
  );
}

function RepoName({ repo }: { repo: Repo }) {
  return (
    <span className="block truncate">
      <span className="text-muted-foreground">{repo.owner}/</span>
      <span className="font-medium">{repo.name}</span>
    </span>
  );
}

const STATES = {
  queued: { label: "Queued", Icon: Clock },
  processing: { label: "Indexing", Icon: Loader2 },
  completed: { label: "Ready", Icon: Check },
  failed: { label: "Failed", Icon: CircleAlert },
};
const PAUSED = { label: "Paused", Icon: Pause };

function StateBadge({ repo }: { repo: Repo }) {
  const { label, Icon } = repo.paused ? PAUSED : STATES[repo.state];
  return (
    <Badge variant={repo.state === "failed" ? "destructive" : "outline"}>
      <Icon className={repo.state === "processing" ? "animate-spin" : ""} />
      {label}
    </Badge>
  );
}
