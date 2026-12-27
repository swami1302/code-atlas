"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { useRef, useState } from "react";
import { ErrorText } from "@/components/error-text";
import { GithubIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addRepo,
  errorMessage,
  listGitHubRepos,
  type GitHubRepo,
  type Repo,
} from "@/lib/api";
import { QUERY_GET_GITHUB_REPOS } from "@/lib/query.constant";
import { formatDate } from "@/lib/utils";

/** A button that opens the user's own public GitHub repos, to add one without its URL. */
export function RepoPicker({
  added,
  onAdded,
}: {
  added: Repo[]; // already in the user's list
  onAdded: (repo: Repo) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchField = useRef<HTMLInputElement>(null);

  // Asked for with the page, not on the click: GitHub can take a few seconds
  const repos = useQuery({
    queryKey: [QUERY_GET_GITHUB_REPOS],
    queryFn: listGitHubRepos,
    staleTime: 60_000,
  });
  const add = useMutation({
    mutationFn: (repo: GitHubRepo) => addRepo(`${repo.owner}/${repo.name}`),
    onSuccess: (repo) => {
      setOpen(false);
      onAdded(repo);
    },
  });

  const inList = new Set(added.map((repo) => `${repo.owner}/${repo.name}`));
  const words = search.trim().toLowerCase();
  const found = repos.data?.filter((repo) =>
    `${repo.name} ${repo.description ?? ""}`.toLowerCase().includes(words),
  );

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Each opening starts without the last search and error
        setSearch("");
        add.reset();
      }}
    >
      {/* Its own background: the map's lines would run through the text */}
      <Dialog.Trigger
        render={<Button variant="outline" className="bg-background" />}
      >
        <GithubIcon /> Choose from GitHub
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-30 bg-background/80" />
        <Dialog.Popup
          // Ready to type, but on a phone the keyboard would cover the list
          initialFocus={(openedBy) =>
            openedBy === "touch" || searchField.current
          }
          className="fixed top-[10dvh] left-1/2 z-30 flex max-h-[80dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-col rounded-xl border bg-popover text-sm text-popover-foreground outline-none"
        >
          <div className="border-b p-4">
            <div className="flex items-center justify-between gap-2">
              <Dialog.Title className="text-lg font-semibold">
                Choose from GitHub
              </Dialog.Title>
              <Dialog.Close
                render={
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Close"
                    className="-mr-1"
                  />
                }
              >
                <X />
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-1 text-muted-foreground">
              Your public repositories, last pushed first.
            </Dialog.Description>
            <Input
              ref={searchField}
              type="search"
              aria-label="Search your repositories"
              placeholder="Search your repositories"
              className="mt-3"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {add.isError && (
              <ErrorText className="mt-2">{errorMessage(add.error)}</ErrorText>
            )}
          </div>

          <div className="min-h-0 overflow-y-auto">
            {repos.isPending && (
              <p className="flex items-center gap-2 p-4 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading from GitHub…
              </p>
            )}
            {!repos.data && repos.isError && (
              <div className="flex flex-col items-start gap-1 p-4">
                <ErrorText>{errorMessage(repos.error)}</ErrorText>
                <Button
                  size="sm"
                  variant="ghost"
                  className="-ml-3"
                  onClick={() => repos.refetch()}
                >
                  Retry
                </Button>
              </div>
            )}
            {found?.length === 0 && (
              <p className="p-4 text-muted-foreground">
                {words
                  ? `No repository matches “${search.trim()}”.`
                  : "You have no public repositories on GitHub. Paste a URL instead."}
              </p>
            )}
            <ul className="divide-y">
              {found?.map((repo) => (
                <li
                  key={`${repo.owner}/${repo.name}`}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{repo.name}</p>
                    {repo.description && (
                      <p className="truncate text-muted-foreground">
                        {repo.description}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-xs text-muted-foreground max-sm:hidden">
                    <p>{repo.language}</p>
                    {repo.pushed_at && <p>{formatDate(repo.pushed_at)}</p>}
                  </div>
                  {inList.has(`${repo.owner}/${repo.name}`) ? (
                    <span className="flex w-18 shrink-0 items-center justify-center gap-1.5 text-muted-foreground">
                      <Check className="size-3.5" /> Added
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-18"
                      aria-label={`Add ${repo.name}`}
                      disabled={add.isPending}
                      onClick={() => add.mutate(repo)}
                    >
                      {add.isPending && add.variables === repo ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        "Add"
                      )}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {/* The backend reads one page, GitHub's maximum */}
            {repos.data?.length === 100 && (
              <p className="border-t p-4 text-muted-foreground">
                These are your last 100. Paste the URL of an older one instead.
              </p>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
