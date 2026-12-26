"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addRepo,
  errorMessage,
  getMe,
  isIndexing,
  listRepos,
  repoPath,
  type Repo,
} from "@/lib/api";
import {
  QUERY_GET_ME,
  QUERY_GET_REPO,
  QUERY_GET_REPOS,
} from "@/lib/query.constant";
import { useRepo } from "@/lib/use-repo";

export function Home() {
  const router = useRouter();
  const queryClient = useQueryClient();
  // The same key as in Account, so both share one request
  const me = useQuery({ queryKey: [QUERY_GET_ME], queryFn: getMe });
  const [url, setUrl] = useState("");
  // The repo just added, while we wait for its indexing to finish
  const [waitingFor, setWaitingFor] = useState<Repo | null>(null);

  function openChat(repo: Repo) {
    setWaitingFor(null);
    router.push(repoPath(repo));
  }

  const add = useMutation({
    mutationFn: addRepo,
    onSuccess: (repo) => {
      setUrl("");
      // Saved under useRepo's key, so waiting starts from this status
      queryClient.setQueryData([QUERY_GET_REPO, repo.owner, repo.name], repo);
      queryClient.invalidateQueries({ queryKey: [QUERY_GET_REPOS] });
      if (repo.state === "completed" || repo.paused) openChat(repo);
      else setWaitingFor(repo);
    },
  });

  // Every repo route needs a signed-in user, so don't ask for the list before we know.
  // When the backend is down, me has no data: RepoList then shows the error.
  if (me.isPending) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (me.data === null) {
    return (
      <p className="text-muted-foreground">
        Sign in to add a repository and ask questions about it.
      </p>
    );
  }

  return (
    <>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(url);
        }}
      >
        <div className="flex gap-2">
          <Input
            type="url"
            required
            aria-label="GitHub repository URL"
            placeholder="https://github.com/owner/repo"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button type="submit" disabled={add.isPending}>
            {add.isPending && <Loader2 className="animate-spin" />}
            Add
          </Button>
        </div>
        {add.isError && (
          <p role="alert" className="text-sm text-destructive">
            {errorMessage(add.error)}
          </p>
        )}
        {waitingFor && <Waiting repo={waitingFor} onReady={openChat} />}
      </form>
      <RepoList />
    </>
  );
}

/** "Indexing…" until the repo is ready or paused, then opens its chat. */
function Waiting({
  repo,
  onReady,
}: {
  repo: Repo;
  onReady: (repo: Repo) => void;
}) {
  const queryClient = useQueryClient();
  const { data = repo } = useRepo(repo.owner, repo.name);

  useEffect(() => {
    if (isIndexing(data)) return;
    queryClient.invalidateQueries({ queryKey: [QUERY_GET_REPOS] });
    if (data.state !== "failed") onReady(data);
    // Only a new status matters; onReady is a new function on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.state, data.paused]);

  if (data.state === "failed") {
    return (
      <p role="alert" className="text-sm text-destructive">
        Indexing {repo.owner}/{repo.name} failed. Add it again to retry.
      </p>
    );
  }
  return (
    <p
      role="status"
      className="flex items-center gap-2 text-sm text-muted-foreground"
    >
      <Loader2 className="size-4 animate-spin" />
      Indexing {repo.owner}/{repo.name}… this can take a few minutes.
    </p>
  );
}

const STATE_LABELS = {
  queued: "Queued",
  processing: "Indexing",
  completed: "Ready",
  failed: "Failed",
};

function RepoList() {
  const repos = useQuery({ queryKey: [QUERY_GET_REPOS], queryFn: listRepos });

  if (repos.isPending) {
    return <p className="text-sm text-muted-foreground">Loading…</p>;
  }
  if (repos.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {errorMessage(repos.error)}
      </p>
    );
  }
  if (repos.data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No repositories yet.</p>
    );
  }
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Repositories</h2>
      <ul className="divide-y rounded-lg border">
        {repos.data.map((repo) => (
          <li key={repo.repository_id}>
            <Link
              href={repoPath(repo)}
              className="flex items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-muted"
            >
              <span className="truncate">
                {repo.owner}/{repo.name}
              </span>
              <Badge
                variant={repo.state === "failed" ? "destructive" : "secondary"}
              >
                {repo.paused ? "Paused" : STATE_LABELS[repo.state]}
              </Badge>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
