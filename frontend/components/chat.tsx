"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Menu } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChatMessage } from "@/components/chat-message";
import { ChatSidebar } from "@/components/chat-sidebar";
import { CodeViewer } from "@/components/code-viewer";
import { Composer } from "@/components/composer";
import { ContourMap } from "@/components/contour-map";
import { ErrorText } from "@/components/error-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { errorMessage, getMessages, isIndexing } from "@/lib/api";
import { applyEvent, ask, type Message } from "@/lib/ask";
import { useCitationStore } from "@/lib/citation-store";
import {
  QUERY_GET_CONVERSATIONS,
  QUERY_GET_MESSAGES,
} from "@/lib/query.constant";
import { useRepo } from "@/lib/use-repo";
import { cn } from "@/lib/utils";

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
  const [chatsOpen, setChatsOpen] = useState(false); // the sidebar, on a phone
  // Closes the running question's connection: the Stop button, or leaving the chat
  const abort = useRef<AbortController | null>(null);
  // The chat the running question belongs to. Null until a new chat gets its id.
  const streamChat = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const { data: repo, error: repoError } = useRepo(owner, name);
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
        error: {
          message,
          retryable: true,
          hint: "Check your connection, then try again.",
        },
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

  // No such repo, or no answer from the server. Not when only a later check failed.
  const noRepo = !repo && repoError;
  // Nothing to search yet. While it is indexing, useRepo asks again every 3 seconds, so
  // the chat opens by itself.
  const notIndexed = repo && !repo.searchable;
  const closed = noRepo || notIndexed;
  const isNewChat = !closed && chatId === null && messages.length === 0;

  return (
    <div className="flex h-dvh">
      <ChatSidebar
        owner={owner}
        name={name}
        chatId={chatId}
        open={chatsOpen}
        onClose={() => setChatsOpen(false)}
      />
      {/* relative: when there is no room beside the chat, the code covers this box.
          invisible: whatever is covered can't be reached with the Tab key */}
      <div
        className={cn(
          "relative flex min-w-0 flex-1",
          chatsOpen && "max-md:invisible",
        )}
      >
        <main className="flex min-w-0 flex-1 flex-col max-xl:has-[~aside]:invisible">
          <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Chats"
              className="-ml-2 md:hidden"
              onClick={() => setChatsOpen(true)}
            >
              <Menu />
            </Button>
            <h1 className="min-w-0 truncate text-sm font-medium">
              <span className="font-normal text-muted-foreground">
                {owner}/
              </span>
              {name}
            </h1>
            {repo && isIndexing(repo) && (
              <p
                role="status"
                className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-muted-foreground"
              >
                <Loader2 className="size-3.5 animate-spin" /> Indexing…
              </p>
            )}
          </header>
          {!closed && (repo?.paused || repo?.state === "cancelled") && (
            <p
              role="status"
              className="border-b px-4 py-2 text-sm text-muted-foreground"
            >
              {repo.paused
                ? "Indexing paused. Answers may miss some code until it continues."
                : "Indexing cancelled. Resume it to search all of the code."}
            </p>
          )}

          {/* A new chat has a flexible box above and below the message box, which puts it
              in the middle. After the first question the lower one is gone, so the same
              message box moves to the bottom and keeps the cursor.
              isolate: keeps the map behind this box, but in front of the page */}
          <div className="relative isolate flex min-h-0 flex-1 flex-col">
            {isNewChat && <ContourMap />}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              {closed ? (
                <div className="m-auto flex flex-col items-center gap-4 px-6 text-center">
                  {noRepo ? (
                    <ErrorText>{errorMessage(noRepo)}</ErrorText>
                  ) : (
                    <p role="status">
                      {repo && isIndexing(repo)
                        ? "Still indexing. The chat opens here when it is done."
                        : "This repository isn’t indexed yet. Start it again from your repositories."}
                    </p>
                  )}
                  <Link
                    href="/repos"
                    className={cn(
                      buttonVariants({ variant: "outline", size: "sm" }),
                    )}
                  >
                    Open repositories
                  </Link>
                </div>
              ) : isNewChat ? (
                <div className="mx-auto mt-auto max-w-2xl px-6 pt-6 pb-4 text-center">
                  <h2 className="text-[1.75rem] leading-8 font-semibold tracking-tight text-balance wrap-anywhere font-stretch-[90%]">
                    Ask anything about{" "}
                    {/* inline-block: a name with hyphens goes to the next line whole */}
                    <span className="inline-block">{name}</span>
                  </h2>
                  <p className="mt-2 text-muted-foreground">
                    Answers cite the file and lines they came from.
                  </p>
                </div>
              ) : (
                <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6">
                  {saved.isLoading && (
                    <p className="text-sm text-muted-foreground">
                      Loading chat…
                    </p>
                  )}
                  {saved.error && (
                    <div className="flex flex-col items-start gap-1">
                      <ErrorText>{errorMessage(saved.error)}</ErrorText>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="-ml-3"
                        onClick={() => saved.refetch()}
                      >
                        Retry
                      </Button>
                    </div>
                  )}
                  {messages.map((message) => (
                    <ChatMessage
                      key={message.id}
                      message={message}
                      // A new message below the failed one: the failed one stays saved
                      onRetry={
                        running ? undefined : () => send(message.question)
                      }
                    />
                  ))}
                </div>
              )}
              <div ref={bottom} />
            </div>

            {!closed && (
              <Composer
                placeholder={isNewChat ? "Ask a question…" : "Ask a follow-up…"}
                running={running}
                // Also when loading failed: a question would take the place of the old
                // messages
                loading={chatId !== null && !saved.data}
                chatTokens={chatTokens}
                onAsk={send}
                onStop={() => abort.current?.abort()}
              />
            )}
            {isNewChat && (
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
                <Examples onAsk={send} />
              </div>
            )}
          </div>
        </main>
        <CodeViewer />
      </div>
    </div>
  );
}

const EXAMPLES = [
  "Where is the entry point?",
  "How does login work?",
  "What does the README say?",
];

/** Questions to start a new chat with. */
function Examples({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      {EXAMPLES.map((question) => (
        <Button
          key={question}
          size="sm"
          variant="outline"
          // Its own background: the map's lines would run through the text
          className="bg-background"
          onClick={() => onAsk(question)}
        >
          {question}
        </Button>
      ))}
    </div>
  );
}
