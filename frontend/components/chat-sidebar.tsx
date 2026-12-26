"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Plus, X } from "lucide-react";
import Link from "next/link";
import { ErrorText } from "@/components/error-text";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { errorMessage, listConversations, repoPath } from "@/lib/api";
import { QUERY_GET_CONVERSATIONS } from "@/lib/query.constant";
import { useOverlay } from "@/lib/use-overlay";
import { cn } from "@/lib/utils";

/** The repo's chats, newest first, and a New chat link. Beside the chat on a wide
 * screen; on a phone it covers the chat, and only while `open`. */
export function ChatSidebar({
  owner,
  name,
  chatId,
  open,
  onClose,
}: {
  owner: string;
  name: string;
  chatId: string | null; // the open chat, highlighted
  open: boolean;
  onClose: () => void;
}) {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: [QUERY_GET_CONVERSATIONS, owner, name],
    queryFn: () => listConversations(owner, name),
  });
  const base = repoPath({ owner, name });
  const panel = useOverlay(open, onClose);

  return (
    <nav
      ref={panel}
      aria-label="Chats"
      className={cn(
        "fixed inset-0 z-20 flex-col bg-background md:static md:flex md:w-64 md:shrink-0 md:border-r",
        open ? "flex" : "hidden",
      )}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2">
        <Button
          size="icon"
          variant="ghost"
          aria-label="Close chats"
          className="md:hidden"
          onClick={onClose}
        >
          <X />
        </Button>
        <Link
          href={base}
          onClick={onClose}
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "flex-1",
          )}
        >
          <Plus /> New chat
        </Link>
      </header>

      <div className="flex-1 overflow-y-auto p-2 text-sm">
        {isPending && (
          <p className="px-3 py-2 text-muted-foreground">Loading…</p>
        )}
        {error && (
          <div className="flex flex-col items-start gap-1 px-3 py-2">
            <ErrorText>
              Couldn’t load your chats. {errorMessage(error)}
            </ErrorText>
            <Button
              size="sm"
              variant="ghost"
              className="-ml-3"
              onClick={() => refetch()}
            >
              Retry
            </Button>
          </div>
        )}
        {data?.length === 0 && (
          <p className="px-3 py-2 text-muted-foreground">
            No chats yet. Ask a question and it will be saved here.
          </p>
        )}
        <ul className="flex flex-col gap-1">
          {data?.map((chat) => (
            <li key={chat.id}>
              <Link
                href={`${base}?chat=${chat.id}`}
                onClick={onClose}
                aria-current={chat.id === chatId ? "page" : undefined}
                className="block truncate rounded-lg px-3 py-2 hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-medium"
              >
                {chat.title}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <footer className="shrink-0 border-t p-2 md:flex md:h-12 md:items-center">
        {/* A phone has no room for the back arrow in the chat's bar */}
        <Link
          href="/repos"
          onClick={onClose}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground hover:text-foreground md:hidden"
        >
          <ArrowLeft className="size-4" /> Repositories
        </Link>
        <div className="max-md:hidden">
          <ThemeToggle />
        </div>
      </footer>
    </nav>
  );
}
