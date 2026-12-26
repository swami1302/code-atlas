import { Info, RotateCw } from "lucide-react";
import { AnswerText } from "@/components/answer-text";
import { RouteSteps } from "@/components/route-steps";
import { Button } from "@/components/ui/button";
import type { Message, Usage } from "@/lib/ask";
import { formatTokens } from "@/lib/utils";

/** One question with the agent's route, then its answer or error. */
export function ChatMessage({
  message,
  onRetry,
}: {
  message: Message;
  onRetry?: () => void; // missing while another question is running
}) {
  const { question, status, answer, error } = message;

  return (
    <article className="flex flex-col gap-3">
      <p className="ml-auto max-w-[85%] rounded-xl bg-muted px-4 py-2 leading-relaxed wrap-anywhere whitespace-pre-wrap">
        {question}
      </p>

      <RouteSteps message={message} />

      {answer && (
        <>
          <AnswerText answer={answer} />
          {answer.stopped_by !== "answer" && (
            <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
              <Info className="mt-[3px] size-3.5 shrink-0" />
              The search hit its limit, so this answer may be incomplete. Ask
              about one area to search it fully.
            </p>
          )}
          {answer.usage && <TokenCount usage={answer.usage} />}
        </>
      )}

      {status === "stopped" && (
        <p className="text-sm text-muted-foreground">Stopped.</p>
      )}

      {/* The error itself is the route's last stop */}
      {error?.retryable && (
        <div className="flex flex-wrap items-center gap-3 pl-[22px]">
          {error.hint && (
            <p className="text-sm text-muted-foreground">{error.hint}</p>
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={!onRetry}
            onClick={onRetry}
          >
            <RotateCw className="size-3.5" /> Try again
          </Button>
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
      className="text-xs text-muted-foreground"
      title={`${input.toLocaleString()} input, ${(total - input).toLocaleString()} output`}
    >
      {formatTokens(total)} tokens
    </p>
  );
}
