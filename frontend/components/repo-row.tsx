"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  CircleAlert,
  Clock,
  Loader2,
  Pause,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ErrorText } from "@/components/error-text";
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

  return (
    // The state and buttons take the next line when there is no room beside the name.
    // Only the link highlights the row: the buttons highlight themselves.
    <li className="flex flex-wrap items-center gap-x-3 py-2 first:rounded-t-xl last:rounded-b-xl has-[a:hover]:bg-muted">
      {/* Also a link when stopped: an older version of the repo may still work */}
      <Link
        href={repoPath(repo)}
        className="min-w-48 flex-1 basis-0 rounded-sm py-1 pl-4"
      >
        <span className="block truncate">
          <span className="text-muted-foreground">{repo.owner}/</span>
          <span className="font-medium">{repo.name}</span>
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
          opensByItself &&
          isIndexing(repo) && (
            <span className="block text-muted-foreground">
              This can take a few minutes. The chat opens by itself.
            </span>
          )
        )}
      </Link>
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

/** The delete button, and the question it asks first. */
function DeleteRepo({ repo }: { repo: Repo }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const { owner, name } = repo;

  const remove = useMutation({
    mutationFn: () => deleteRepo(repo),
    onSuccess: () => {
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
    },
  });

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        remove.reset(); // each opening starts without the last error
      }}
    >
      <AlertDialog.Trigger
        render={
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Delete ${owner}/${name}`}
            title="Delete"
          />
        }
      >
        <Trash2 />
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-30 bg-background/80" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-30 w-[calc(100%-2rem)] max-w-md -translate-1/2 rounded-xl border bg-popover p-4 text-sm text-popover-foreground outline-none">
          <AlertDialog.Title className="text-lg font-semibold break-words">
            Delete {owner}/{name}?
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-1 text-muted-foreground">
            It leaves your list, and your chats about it are erased. This
            can&apos;t be undone.
          </AlertDialog.Description>
          {remove.isError && (
            <ErrorText className="mt-3">{errorMessage(remove.error)}</ErrorText>
          )}
          <div className="mt-4 flex justify-end gap-2">
            {/* Not "Cancel": in the list, that stops the indexing */}
            <AlertDialog.Close render={<Button variant="outline" />}>
              Keep it
            </AlertDialog.Close>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending && <Loader2 className="animate-spin" />}
              Delete
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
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

function StateBadge({ repo }: { repo: Repo }) {
  const { label, Icon } = repo.paused ? PAUSED : STATES[repo.state];
  return (
    <Badge variant={repo.state === "failed" ? "destructive" : "outline"}>
      <Icon className={repo.state === "processing" ? "animate-spin" : ""} />
      {label}
    </Badge>
  );
}
