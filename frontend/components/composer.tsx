import { Square } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatTokens } from "@/lib/utils";

/** The message box. While an answer is running, Ask turns into Stop in the same place;
 * the next question can already be typed. */
export function Composer({
  placeholder,
  running,
  loading,
  chatTokens,
  onAsk,
  onStop,
}: {
  placeholder: string;
  running: boolean;
  loading: boolean; // the saved messages aren't here yet
  chatTokens: number; // used by this chat so far
  onAsk: (question: string) => void;
  onStop: () => void;
}) {
  const [question, setQuestion] = useState("");
  const canAsk = question.trim() !== "" && !running && !loading;

  function submit() {
    if (!canAsk) return;
    setQuestion("");
    onAsk(question.trim());
  }

  return (
    <div className="shrink-0 px-4 pt-2 pb-4">
      <form
        className="mx-auto max-w-3xl rounded-xl border border-input bg-card focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <textarea
          rows={1}
          aria-label="Question"
          placeholder={placeholder}
          maxLength={2000} // same limit as the backend
          className="block field-sizing-content max-h-40 min-h-11 w-full resize-none bg-transparent px-3.5 pt-3 text-base outline-none placeholder:text-muted-foreground md:text-sm"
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
        <div className="flex items-center gap-2 px-2 pb-2 text-xs text-muted-foreground">
          <span className="pl-1.5">
            {running
              ? "Answering. You can type your next question."
              : "Shift+Enter for a new line"}
          </span>
          <span className="ml-auto">
            {!running &&
              chatTokens > 0 &&
              `This chat: ${formatTokens(chatTokens)} tokens`}
          </span>
          {running ? (
            <Button
              key="stop"
              type="button"
              size="sm"
              variant="outline"
              className="text-foreground"
              onClick={onStop}
            >
              <Square className="size-3 fill-current" /> Stop
            </Button>
          ) : (
            <Button key="ask" type="submit" size="sm" disabled={!canAsk}>
              Ask
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
