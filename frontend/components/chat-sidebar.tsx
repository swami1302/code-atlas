"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Loader2, Plus, X } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { errorMessage, listConversations, repoPath } from "@/lib/api";
import { QUERY_GET_CONVERSATIONS } from "@/lib/query.constant";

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
  const { data, isPending, error } = useQuery({
    queryKey: [QUERY_GET_CONVERSATIONS, owner, name],
    queryFn: () => listConversations(owner, name),
  });
  const base = repoPath({ owner, name });

  return (
    <aside
      aria-label="Chats"
      className={cn(
        "fixed inset-0 z-20 flex-col bg-background md:static md:flex md:w-64 md:shrink-0 md:border-r",
        open ? "flex" : "hidden",
      )}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <Link
          href={base}
          onClick={onClose}
          className={cn(buttonVariants({ variant: "outline" }), "flex-1")}
        >
          <Plus /> New chat
        </Link>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Close chats"
          className="md:hidden"
          onClick={onClose}
        >
          <X />
        </Button>
      </header>

      <nav className="flex-1 overflow-y-auto p-2 text-sm">
        {isPending && (
          <Loader2 className="m-2 size-4 animate-spin text-muted-foreground" />
        )}
        {error && (
          <p role="alert" className="p-2 text-destructive">
            {errorMessage(error)}
          </p>
        )}
        {data?.length === 0 && (
          <p className="p-2 text-muted-foreground">No chats yet.</p>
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
      </nav>
    </aside>
  );
}
