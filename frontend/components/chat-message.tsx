import { Check, Loader2, Minus } from "lucide-react";
import { AnswerText } from "@/components/answer-text";
import { Button } from "@/components/ui/button";
import type { Message, Step, Usage } from "@/lib/ask";
import { formatTokens } from "@/lib/utils";

/** One question with its live steps, then its answer or error. */
export function ChatMessage({
  message,
  onRetry,
}: {
  message: Message;
  onRetry?: () => void; // missing while another question is running
}) {
  const { question, status, steps, answer, error } = message;
  // Between steps the LLM is deciding what to do next
  const thinking = status === "running" && steps.every((step) => step.done);

  return (
    <article className="flex flex-col gap-3">
      <p className="self-end rounded-lg bg-muted px-4 py-2 whitespace-pre-wrap">
        {question}
      </p>

      <ul
        aria-live="polite"
        className="flex flex-col gap-1 text-sm text-muted-foreground"
      >
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-2">
            <StepIcon done={step.done} running={status === "running"} />
            <span className="min-w-0 wrap-anywhere">
              {describe(step)}
              {step.done && ` · ${result(step)}`}
            </span>
          </li>
        ))}
        {thinking && (
          <li className="flex items-start gap-2">
            <StepIcon done={false} running /> Thinking…
          </li>
        )}
      </ul>

      {answer && (
        <>
          <AnswerText answer={answer} />
          {answer.stopped_by !== "answer" && (
            <p className="text-sm text-muted-foreground">
              The search hit its limit, so this answer may be incomplete.
            </p>
          )}
          {answer.usage && <TokenCount usage={answer.usage} />}
        </>
      )}

      {status === "stopped" && (
        <p className="text-sm text-muted-foreground">Stopped.</p>
      )}

      {error && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          <span className="text-destructive">{error.message}</span>
          {error.retryable && (
            <Button
              size="sm"
              variant="outline"
              disabled={!onRetry}
              onClick={onRetry}
            >
              Try again
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

/** "3.1K tokens", with the exact input and output counts on hover. */
function TokenCount({ usage }: { usage: Usage }) {
  const { input_tokens: input, total_tokens: total } = usage;
  return (
    <p
      className="text-sm text-muted-foreground"
      title={`${input.toLocaleString()} input, ${(total - input).toLocaleString()} output`}
    >
      {formatTokens(total)} tokens
    </p>
  );
}

function StepIcon({ done, running }: { done: boolean; running: boolean }) {
  const className = "mt-0.5 size-4 shrink-0";
  if (done) return <Check className={className} />;
  if (running) return <Loader2 className={`${className} animate-spin`} />;
  return <Minus className={className} />; // cut off: the question was stopped or failed
}

/** A tool call in words: "Searching “login”", "Reading main.py:10-30". */
function describe({ name, arguments: args }: Step) {
  if (typeof args === "string") return name; // the LLM's broken JSON
  switch (name) {
    case "search_code":
      return `Searching “${args.query}”`;
    case "grep":
      return `Finding “${args.pattern}”`;
    case "read_file": {
      const lines = args.start || args.end;
      return `Reading ${args.path}${lines ? `:${args.start ?? 1}-${args.end ?? ""}` : ""}`;
    }
    default:
      return name;
  }
}

function result({ labels, note }: Step) {
  if (labels.length === 0) return note || "no results";
  return labels.length === 1 ? "1 snippet" : `${labels.length} snippets`;
}
