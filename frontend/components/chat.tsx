"use client";

import { ArrowLeft, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChatMessage } from "@/components/chat-message";
import { CodeViewer } from "@/components/code-viewer";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { isIndexing } from "@/lib/api";
import { applyEvent, ask, type Message } from "@/lib/ask";
import { useCitationStore } from "@/lib/citation-store";
import { useRepo } from "@/lib/use-repo";

export function Chat({ owner, name }: { owner: string; name: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  // Closes the running question's connection: the Stop button, or leaving the page
  const abort = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const { data: repo } = useRepo(owner, name);
  const selectCitation = useCitationStore((s) => s.select);

  const running = messages.some((m) => m.status === "running");

  // On leaving the page: stop the agent, and don't show this repo's code elsewhere
  useEffect(
    () => () => {
      abort.current?.abort();
      selectCitation(null);
    },
    [selectCitation],
  );

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  /** Ask, filling in message number `index` as events arrive. A retry passes the
   * failed message's index, so it is replaced instead of added again. */
  async function send(text: string, index = messages.length) {
    const controller = new AbortController();
    abort.current = controller;

    const update = (change: (message: Message) => Message) =>
      setMessages((all) => all.map((m, i) => (i === index ? change(m) : m)));
    const fail = (message: string) =>
      update((m) => ({
        ...m,
        status: "failed",
        error: { message, retryable: true },
      }));

    const fresh: Message = { question: text, status: "running", steps: [] };
    setMessages((all) => [
      ...all.slice(0, index),
      fresh,
      ...all.slice(index + 1),
    ]);

    let finished = false;
    try {
      for await (const event of ask(owner, name, text, controller.signal)) {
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
    if (!text || running) return;
    setQuestion("");
    send(text);
  }

  return (
    <div className="flex h-dvh">
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b px-4 text-sm">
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

        <div className="flex-1 overflow-y-auto px-4">
          <div className="mx-auto flex max-w-3xl flex-col gap-8 py-6">
            {messages.length === 0 && (
              <p className="text-muted-foreground">
                Ask anything about this repository, like “How does login work?”
              </p>
            )}
            {messages.map((message, i) => (
              <ChatMessage
                key={i}
                message={message}
                onRetry={running ? undefined : () => send(message.question, i)}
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
                disabled={!question.trim()}
              >
                Ask
              </Button>
            )}
          </div>
        </form>
      </main>
      <CodeViewer />
    </div>
  );
}
