import { EventSourceParserStream } from "eventsource-parser/stream";
import { API_URL, refreshAccessToken } from "@/lib/api";

// The ask endpoint's stream, and what one question looks like as its events arrive.

export type Citation = {
  path: string;
  start_line: number;
  end_line: number;
  url: string; // GitHub, pinned to the commit
  text: string;
};

// Summed over every LLM call of one question; output is total minus input
export type Usage = { input_tokens: number; total_tokens: number };

export type Answer = {
  text: string;
  stopped_by: "answer" | "step_limit" | "token_budget";
  citations: Record<string, Citation>; // by label: "c1" -> the code
  usage?: Usage | null; // null for answers saved before it was recorded
};

export type AskError = {
  message: string;
  retryable: boolean;
  hint?: string; // what to do about it; only on errors made here, in the browser
};

// The events the backend sends (ask, to_sse and error_event in backend/main.py)
type AskEvent =
  | {
      // First, always: which chat the question was saved in
      event: "started";
      data: { conversation_id: string };
    }
  | {
      event: "tool_call";
      // A string when the LLM wrote broken JSON
      data: { name: string; arguments: Record<string, unknown> | string };
    }
  | {
      event: "tool_done";
      data: { name: string; labels: string[]; note: string };
    }
  | { event: "answer"; data: Answer }
  | { event: "error"; data: AskError };

/** Ask a question in a chat (null: start a new one); yields the backend's events as
 * they arrive. Aborting the signal closes the connection, which makes the backend
 * stop the agent. */
export async function* ask(
  owner: string,
  name: string,
  question: string,
  conversationId: string | null,
  signal: AbortSignal,
): AsyncGenerator<AskEvent> {
  // fetch, not axios: fetch gives us the response body while it is still arriving
  const send = () =>
    fetch(`${API_URL}/repos/${owner}/${name}/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include", // the sign-in cookies, like withCredentials in api.ts
      body: JSON.stringify({ question, conversation_id: conversationId }),
      signal,
    });
  let response = await send();
  // The access token expired: renew it and ask again, once
  if (response.status === 401 && (await refreshAccessToken())) {
    response = await send();
  }

  // Failed before the stream began (401, 404, 422, 500): a normal JSON error. Passed on
  // as an error event, so the chat handles every failure the same way.
  if (!response.ok || !response.body) {
    const body = await response.json().catch(() => null);
    yield {
      event: "error",
      data: {
        message: body?.message ?? "Something went wrong.",
        retryable: response.status >= 500,
      },
    };
    return;
  }

  // bytes -> text -> SSE events. One network chunk can hold half an event or
  // several; the parser waits until an event is complete.
  const reader = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    yield { event: value.event, data: JSON.parse(value.data) } as AskEvent;
  }
}

export type Step = {
  name: string;
  arguments: Record<string, unknown> | string;
  done: boolean;
  labels: string[];
  note: string;
};

/** One question and everything that came back for it. Also the shape of a saved
 * message (MessageResponse in backend/schemas.py), where answer and error are null. */
export type Message = {
  id: string;
  question: string;
  status: "running" | "done" | "stopped" | "failed";
  steps: Step[];
  answer?: Answer | null;
  error?: AskError | null;
};

/** The message after one more event. Returns a new object instead of changing the
 * old one: that is how React notices there is something new to draw. */
export function applyEvent(
  message: Message,
  { event, data }: AskEvent,
): Message {
  switch (event) {
    case "tool_call": {
      const step = { ...data, done: false, labels: [], note: "" };
      return { ...message, steps: [...message.steps, step] };
    }
    case "tool_done": {
      // Results arrive in the order of the calls, so this one belongs to the
      // first step that is still waiting
      const waiting = message.steps.findIndex((step) => !step.done);
      const steps = message.steps.map((step, i) =>
        i === waiting ? { ...step, ...data, done: true } : step,
      );
      return { ...message, steps };
    }
    case "answer":
      return { ...message, status: "done", answer: data };
    case "error":
      return { ...message, status: "failed", error: data };
    default:
      return message; // an event added to the backend later
  }
}
