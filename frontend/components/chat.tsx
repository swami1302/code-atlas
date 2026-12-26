"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Menu } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChatMessage } from "@/components/chat-message";
import { ChatSidebar } from "@/components/chat-sidebar";
import { CodeViewer } from "@/components/code-viewer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, getMessages, isIndexing } from "@/lib/api";
import { applyEvent, ask, type Message } from "@/lib/ask";
import { useCitationStore } from "@/lib/citation-store";
import { formatTokens } from "@/lib/utils";
import {
  QUERY_GET_CONVERSATIONS,
  QUERY_GET_MESSAGES,
} from "@/lib/query.constant";
import { useRepo } from "@/lib/use-repo";

// Every chat's messages live in TanStack Query's cache, one entry per chat. A saved
// chat is loaded from the backend once; after that, questions write their events
// straight into its entry. Switching chats only reads another entry.
function messagesKey(owner: string, name: string, chatId: string | null) {
  return [QUERY_GET_MESSAGES, owner, name, chatId];
}

const NO_MESSAGES: Message[] = []; // one array, so effects on messages don't rerun

export function Chat({ owner, name }: { owner: string; name: string }) {
  // The open chat, from the URL (?chat=<id>). None: a new chat.
  const chatId = useSearchParams().get("chat");
  const queryClient = useQueryClient();
  const [question, setQuestion] = useState("");
  const [chatsOpen, setChatsOpen] = useState(false); // the sidebar, on a phone
  // Closes the running question's connection: the Stop button, or leaving the chat
  const abort = useRef<AbortController | null>(null);
  // The chat the running question belongs to. Null until a new chat gets its id.
  const streamChat = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const { data: repo } = useRepo(owner, name);
  const selectCitation = useCitationStore((s) => s.select);

  const saved = useQuery({
    queryKey: messagesKey(owner, name, chatId),
    queryFn: () => getMessages(chatId!),
    enabled: chatId !== null, // a new chat has nothing saved yet
    // Never refetched by itself: the backend's copy would overwrite a running
    // question (saved as stopped until it ends)
    staleTime: Infinity,
  });
  const messages = saved.data ?? NO_MESSAGES;
  const running = messages.some((m) => m.status === "running");
  // Answers saved before usage was recorded count as 0
  const chatTokens = messages.reduce(
    (sum, m) => sum + (m.answer?.usage?.total_tokens ?? 0),
    0,
  );

  // On leaving the page: stop the agent, and don't show this repo's code elsewhere
  useEffect(
    () => () => {
      abort.current?.abort();
      selectCitation(null);
    },
    [selectCitation],
  );

  // On opening another chat (sidebar, New chat, back button): the same. Not when a
  // new chat's own id reaches the URL: that is still the same chat.
  useEffect(() => {
    if (chatId !== streamChat.current) abort.current?.abort();
    selectCitation(null);
  }, [chatId, selectCitation]);

  // On leaving a new chat: forget it, so the next New chat starts empty. If it got an
  // id, its messages were copied under that id first.
  useEffect(() => {
    if (chatId === null) {
      return () =>
        queryClient.removeQueries({
          queryKey: messagesKey(owner, name, null),
          exact: true,
        });
    }
  }, [chatId, owner, name, queryClient]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  /** Ask, adding a message to the open chat and filling it in as events arrive. */
  async function send(text: string) {
    const controller = new AbortController();
    abort.current = controller;
    streamChat.current = chatId;
    // Our own id for the message: the backend's isn't known here
    const id = crypto.randomUUID();

    // Changes this message in its chat's entry. If that entry is gone (the user left
    // a new chat), there is nothing to change.
    const update = (change: (message: Message) => Message) =>
      queryClient.setQueryData<Message[]>(
        messagesKey(owner, name, streamChat.current),
        (all) => all?.map((m) => (m.id === id ? change(m) : m)),
      );
    const fail = (message: string) =>
      update((m) => ({
        ...m,
        status: "failed",
        error: { message, retryable: true },
      }));

    const fresh: Message = { id, question: text, status: "running", steps: [] };
    queryClient.setQueryData<Message[]>(
      messagesKey(owner, name, chatId),
      (all = []) => [...all, fresh],
    );

    let finished = false;
    try {
      for await (const event of ask(
        owner,
        name,
        text,
        chatId,
        controller.signal,
      )) {
        if (event.event === "started" && streamChat.current === null) {
          // A new chat got its id: copy its messages under that id, then put the id
          // in the URL, so a refresh or a shared link opens this chat. replaceState
          // only changes the address bar: no navigation, so nothing restarts.
          const newId = event.data.conversation_id;
          queryClient.setQueryData(
            messagesKey(owner, name, newId),
            queryClient.getQueryData(messagesKey(owner, name, null)),
          );
          streamChat.current = newId;
          window.history.replaceState(null, "", `?chat=${newId}`);
          // The sidebar lists it now, while it is still answering
          queryClient.invalidateQueries({
            queryKey: [QUERY_GET_CONVERSATIONS, owner, name],
          });
        }
        update((m) => applyEvent(m, event));
        finished = event.event === "answer" || event.event === "error";
      }
      // Every stream ends with an answer or an error, unless the server died
      if (!finished) fail("The connection closed before an answer arrived.");
    } catch {
      // Stopped by us, or the network failed
      if (controller.signal.aborted)
        update((m) => ({ ...m, status: "stopped" }));
      else fail("Can't reach the server.");
    }
  }

  function submit() {
    const text = question.trim();
    if (!text || running || saved.isLoading) return;
    setQuestion("");
    send(text);
  }

  return (
    <div className="flex h-dvh">
      <ChatSidebar
        owner={owner}
        name={name}
        chatId={chatId}
        open={chatsOpen}
        onClose={() => setChatsOpen(false)}
      />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b px-4 text-sm">
          <Button
            size="icon"
            variant="ghost"
            aria-label="Chats"
            className="-ml-2 md:hidden"
            onClick={() => setChatsOpen(true)}
          >
            <Menu />
          </Button>
          <Link
            href="/"
            aria-label="All repositories"
            className="text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="truncate font-medium">
            {owner}/{name}
          </h1>
          {repo && isIndexing(repo) && (
            <span
              role="status"
              className="flex items-center gap-2 text-muted-foreground"
            >
              <Loader2 className="size-4 animate-spin" /> Indexing…
            </span>
          )}
        </header>
        {repo?.paused && (
          <p
            role="status"
            className="border-b px-4 py-2 text-sm text-muted-foreground"
          >
            Indexing paused. Answers may miss some code until it continues.
          </p>
        )}

        <div className="flex-1 overflow-y-auto px-4">
          <div className="mx-auto flex max-w-3xl flex-col gap-8 py-6">
            {saved.isLoading && (
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            )}
            {saved.error && (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage(saved.error)}
              </p>
            )}
            {chatId === null && messages.length === 0 && (
              <p className="text-muted-foreground">
                Ask anything about this repository, like “How does login work?”
              </p>
            )}
            {messages.map((message) => (
              <ChatMessage
                key={message.id}
                message={message}
                // A new message below the failed one: the failed one stays saved
                onRetry={running ? undefined : () => send(message.question)}
              />
            ))}
          </div>
          <div ref={bottom} />
        </div>

        <form
          className="border-t px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <Textarea
              aria-label="Question"
              placeholder="Ask a question…"
              maxLength={2000} // same limit as the backend
              className="max-h-40 min-h-10"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter is a new line. isComposing: Enter that
                // picks a word in e.g. a Japanese keyboard must not send.
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  submit();
                }
              }}
            />
            {running ? (
              <Button
                key="stop"
                type="button"
                size="lg"
                variant="outline"
                onClick={() => abort.current?.abort()}
              >
                Stop
              </Button>
            ) : (
              <Button
                key="ask"
                type="submit"
                size="lg"
                disabled={!question.trim() || saved.isLoading}
              >
                Ask
              </Button>
            )}
          </div>
          {chatTokens > 0 && (
            <p className="mx-auto mt-2 max-w-3xl text-right text-sm text-muted-foreground">
              This chat: {formatTokens(chatTokens)} tokens
            </p>
          )}
        </form>
      </main>
      <CodeViewer />
    </div>
  );
}
