"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ConfirmDelete } from "@/components/confirm-delete";
import { ErrorText } from "@/components/error-text";
import { ResizablePanel } from "@/components/resizable-panel";
import { ThemeToggle } from "@/components/theme-toggle";
import { Brand } from "@/components/top-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  deleteConversation,
  errorMessage,
  listConversations,
  repoPath,
  type Conversation,
} from "@/lib/api";
import {
  QUERY_GET_CONVERSATIONS,
  QUERY_GET_MESSAGES,
} from "@/lib/query.constant";
import { useOverlay } from "@/lib/use-overlay";
import { cn } from "@/lib/utils";

const WIDTH = { min: 200, start: 256, max: 400 }; // on a wide screen, in pixels

/** The way back to the repositories, a New chat link and the repo's chats, newest first.
 * Beside the chat on a wide screen, where its edge can be dragged; on a phone it covers
 * the chat, and only while `open`. */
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
  const queryClient = useQueryClient();
  const router = useRouter();

  /** After deleting a chat: out of the list and the cache. */
  function forget(id: string) {
    // The open one: go to a new chat, which also stops an answer that is still running.
    // replace: the back button shouldn't lead to a chat that is gone.
    if (id === chatId) router.replace(base);
    queryClient.removeQueries({
      queryKey: [QUERY_GET_MESSAGES, owner, name, id],
    });
    queryClient.setQueryData<Conversation[]>(
      [QUERY_GET_CONVERSATIONS, owner, name],
      (all) => all?.filter((chat) => chat.id !== id),
    );
    // Load it again: this also cancels a load that began before the delete, which would
    // bring the chat back
    queryClient.invalidateQueries({
      queryKey: [QUERY_GET_CONVERSATIONS, owner, name],
    });
  }

  return (
    <ResizablePanel
      as="nav"
      side="left"
      label="Chats"
      storageKey="chats-width"
      width={WIDTH}
      ref={panel}
      className={cn(
        "fixed inset-0 z-20 flex-col bg-background md:static md:flex md:w-(--panel-width) md:shrink-0 md:border-r",
        open ? "flex" : "hidden",
      )}
      edgeClassName="max-md:hidden"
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
        <div className="md:pl-2">
          <Brand onClick={onClose} />
        </div>
      </header>

      <div className="flex shrink-0 flex-col gap-2 p-2 text-sm">
        <Link
          href="/repos"
          onClick={onClose}
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> All repositories
        </Link>
        <Link
          href={base}
          onClick={onClose}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
        >
          <Plus /> New chat
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2 text-sm">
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
            <li key={chat.id} className="group relative">
              <Link
                href={`${base}?chat=${chat.id}`}
                onClick={onClose}
                aria-current={chat.id === chatId ? "page" : undefined}
                className="block truncate rounded-lg px-3 py-2 group-focus-within:pr-10 group-hover:bg-muted group-hover:pr-10 aria-[current=page]:bg-muted aria-[current=page]:font-medium pointer-coarse:pr-10"
              >
                {chat.title}
              </Link>
              {/* Only seen when the mouse or the Tab key is on this chat; always on a
                  touch screen, which has neither */}
              <ConfirmDelete
                name={`“${chat.title}”`}
                question="Delete this chat?"
                consequence="Its questions and answers are erased."
                onDelete={() => deleteConversation(chat.id)}
                onDeleted={() => forget(chat.id)}
                className="absolute top-0.5 right-0.5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
              />
            </li>
          ))}
        </ul>
      </div>

      <footer className="flex h-12 shrink-0 items-center border-t px-2">
        <ThemeToggle />
      </footer>
    </ResizablePanel>
  );
}
