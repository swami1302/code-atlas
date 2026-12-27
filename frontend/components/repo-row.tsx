"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  CircleAlert,
  Clock,
  GitCommitHorizontal,
  Loader2,
  Pause,
} from "lucide-react";
import Link from "next/link";
import { ConfirmDelete } from "@/components/confirm-delete";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  addRepo,
  cancelRepo,
  deleteRepo,
  errorMessage,
  isIndexing,
  repoPath,
  type Repo,
} from "@/lib/api";
import {
  QUERY_GET_CONVERSATIONS,
  QUERY_GET_MESSAGES,
  QUERY_GET_REPO,
  QUERY_GET_REPOS,
} from "@/lib/query.constant";
import { formatDate } from "@/lib/utils";

/** One repository in the list: a link to its chat, its state, and what can be done with
 * it now. */
export function RepoRow({
  repo,
  opensByItself,
  onStarted,
  onCancelled,
}: {
  repo: Repo;
  opensByItself: boolean; // just added: its chat opens when it is ready
  onStarted: (repo: Repo) => void;
  onCancelled: (repo: Repo) => void;
}) {
  const stopped = repo.state === "failed" || repo.state === "cancelled";
  const working = isIndexing(repo) || repo.paused;

  // Retry and Resume: adding a stopped repo again continues it
  const start = useMutation({
    mutationFn: () => addRepo(`${repo.owner}/${repo.name}`),
    onSuccess: onStarted,
  });
  const cancel = useMutation({
    mutationFn: () => cancelRepo(repo),
    onSuccess: onCancelled,
  });
  // Each error only next to its own button: it says nothing once the state has changed
  const error = (stopped && start.error) || (working && cancel.error) || null;

  const about = (
    <>
      <span className="block truncate text-base">
        <span className="text-muted-foreground">{repo.owner}/</span>
        <span className="font-medium">{repo.name}</span>
      </span>
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span
          title={`Branch ${repo.default_branch}, commit ${repo.commit_sha}`}
          className="inline-flex min-w-0 items-center gap-1.5 font-mono"
        >
          <GitCommitHorizontal className="size-3.5 shrink-0" />
          <span className="truncate">{repo.default_branch}</span>
          {repo.commit_sha.slice(0, 7)}
        </span>
        {repo.indexed_at && <span>Indexed {formatDate(repo.indexed_at)}</span>}
        {!!repo.chats && (
          <span>
            {repo.chats} {repo.chats === 1 ? "chat" : "chats"}
          </span>
        )}
      </span>
      {error ? (
        <span role="alert" className="block text-destructive">
          {errorMessage(error)}
        </span>
      ) : repo.state === "failed" ? (
        <span className="block text-destructive">
          Indexing failed. Retry to start it again.
        </span>
      ) : repo.state === "cancelled" ? (
        <span className="block text-muted-foreground">
          Resume to continue where it stopped.
        </span>
      ) : (
        isIndexing(repo) &&
        (opensByItself || !repo.searchable) && (
          <span className="block text-muted-foreground">
            {opensByItself
              ? "This can take a few minutes. The chat opens by itself."
              : "You can ask when indexing is done."}
          </span>
        )
      )}
    </>
  );
  const box =
    "flex min-w-48 flex-1 basis-0 flex-col gap-1 rounded-sm py-1 pl-5";

  return (
    // The state and buttons take the next line when there is no room beside the name.
    // Only the link highlights the row: the buttons highlight themselves.
    <li className="flex flex-wrap items-center gap-x-3 py-3 first:rounded-t-xl last:rounded-b-xl has-[a:hover]:bg-muted">
      {/* No link before the first indexing is done: there is nothing to ask yet. Later it
          stays one in every state, because the older version still answers. */}
      {repo.searchable ? (
        <Link href={repoPath(repo)} className={box}>
          {about}
        </Link>
      ) : (
        <div className={box}>{about}</div>
      )}
      <div className="ml-auto flex items-center gap-2 pr-2">
        {stopped && (
          <Button
            size="sm"
            variant="ghost"
            disabled={start.isPending}
            onClick={() => start.mutate()}
          >
            {start.isPending && <Loader2 className="animate-spin" />}
            {repo.state === "failed" ? "Retry" : "Resume"}
          </Button>
        )}
        {working && (
          <Button
            size="sm"
            variant="ghost"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {cancel.isPending && <Loader2 className="animate-spin" />}
            Cancel
          </Button>
        )}
        <StateBadge repo={repo} />
        <DeleteRepo repo={repo} />
      </div>
    </li>
  );
}

function DeleteRepo({ repo }: { repo: Repo }) {
  const queryClient = useQueryClient();
  const { owner, name } = repo;

  function forget() {
    // Its chats are erased on the server, so forget our copies too: otherwise an old
    // chat would still show from the cache
    for (const key of [
      QUERY_GET_REPO,
      QUERY_GET_CONVERSATIONS,
      QUERY_GET_MESSAGES,
    ]) {
      queryClient.removeQueries({ queryKey: [key, owner, name] });
    }
    // Out of the list right away; this row and its dialog go with it
    queryClient.setQueryData<Repo[]>([QUERY_GET_REPOS], (all) =>
      all?.filter((r) => r.repository_id !== repo.repository_id),
    );
    queryClient.invalidateQueries({ queryKey: [QUERY_GET_REPOS] });
  }

  return (
    <ConfirmDelete
      name={`${owner}/${name}`}
      question={`Delete ${owner}/${name}?`}
      consequence="It leaves your list, and your chats about it are erased."
      onDelete={() => deleteRepo(repo)}
      onDeleted={forget}
    />
  );
}

const STATES = {
  queued: { label: "Queued", Icon: Clock },
  processing: { label: "Indexing", Icon: Loader2 },
  completed: { label: "Ready", Icon: Check },
  failed: { label: "Failed", Icon: CircleAlert },
  cancelled: { label: "Cancelled", Icon: Ban },
};
const PAUSED = { label: "Paused", Icon: Pause };

/** Every state in a box, except the normal one: then the others stand out. */
function StateBadge({ repo }: { repo: Repo }) {
  const { label, Icon } = repo.paused ? PAUSED : STATES[repo.state];
  if (repo.state === "completed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon className="size-3.5" /> {label}
      </span>
    );
  }
  return (
    <Badge variant={repo.state === "failed" ? "destructive" : "outline"}>
      <Icon className={repo.state === "processing" ? "animate-spin" : ""} />
      {label}
    </Badge>
  );
}
