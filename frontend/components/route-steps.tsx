import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Coordinate } from "@/components/coordinate";
import type { Message, Step } from "@/lib/ask";
import { cn } from "@/lib/utils";

// The agent's search drawn as a route: one stop per tool call, ending at the answer.

const MARKERS = {
  done: "rounded-full bg-route",
  working:
    "rounded-full border-2 border-route bg-background motion-safe:animate-pulse",
  answer: "rotate-45 rounded-[1px] bg-route",
  stopped: "rounded-full border-[1.5px] border-muted-foreground bg-background",
  limit: "rounded-[1px] border-[1.5px] border-muted-foreground bg-background",
  error: "rounded-full border-2 border-destructive bg-background",
};

type Stop = { marker: keyof typeof MARKERS; text: ReactNode };

/** Open while the agent works, folded into one line once the answer is there. */
export function RouteSteps({ message }: { message: Message }) {
  const { status, steps } = message;
  const stops = toStops(message);
  if (stops.length === 0) return null;
  if (status !== "done") {
    return <Stops stops={stops} live={status === "running"} />;
  }
  if (steps.length === 0) return null; // answered without looking anything up

  const complete = stops.at(-1)!.marker === "answer";
  // "Answered" counts as a step, the limit doesn't
  const count = complete ? stops.length : steps.length;
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 rounded-sm text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <SmallRoute dots={Math.min(steps.length, 5)} complete={complete} />
        {count} {count === 1 ? "step" : "steps"}
        {!complete && ", search limit reached"}
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3">
        <Stops stops={stops} />
      </div>
    </details>
  );
}

function Stops({ stops, live }: { stops: Stop[]; live?: boolean }) {
  return (
    <ol
      aria-live={live ? "polite" : undefined}
      className="flex flex-col text-sm"
    >
      {stops.map(({ marker, text }, i) => {
        const next = stops[i + 1]?.marker;
        const broken =
          next === "stopped" || next === "limit" || next === "error";
        return (
          <li key={i} className="relative flex gap-3 pb-3 last:pb-0">
            {next && (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-[17px] -bottom-[3px] left-[4.5px]",
                  broken
                    ? "border-l border-dashed border-muted-foreground"
                    : "w-px bg-route",
                )}
              />
            )}
            <span
              aria-hidden="true"
              className={cn(
                "relative mt-[5px] size-2.5 shrink-0",
                MARKERS[marker],
              )}
            />
            <span
              role={marker === "error" ? "alert" : undefined}
              className={cn(
                "min-w-0 wrap-anywhere",
                marker === "working"
                  ? "text-foreground"
                  : marker === "error"
                    ? "text-destructive"
                    : "text-muted-foreground",
              )}
            >
              {text}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The folded route: small dots, then a diamond (answered) or a square (cut short). */
export function SmallRoute({
  dots,
  complete = true,
  large = false,
}: {
  dots: number;
  complete?: boolean;
  large?: boolean; // the landing page's legend
}) {
  const dot = large ? "size-2" : "size-1.5";
  const line = large ? "w-5" : "w-2.5";
  return (
    <span aria-hidden="true" className="flex items-center">
      {Array.from({ length: dots }, (_, i) => (
        <span key={i} className="flex items-center">
          <span className={cn("rounded-full bg-route", dot)} />
          <span
            className={cn(
              line,
              i === dots - 1 && !complete
                ? "border-t border-dashed border-muted-foreground"
                : "h-px bg-route",
            )}
          />
        </span>
      ))}
      <span
        className={cn(
          dot,
          "rounded-[1px]",
          complete ? "rotate-45 bg-route" : "border border-muted-foreground",
        )}
      />
    </span>
  );
}

function toStops({ status, steps, answer, error }: Message): Stop[] {
  const running = status === "running";
  const stops: Stop[] = steps.map((step) => ({
    marker: step.done ? "done" : running ? "working" : "stopped",
    text: describe(step, running),
  }));
  // Between steps the LLM is deciding what to do next
  if (running && steps.every((step) => step.done)) {
    stops.push({ marker: "working", text: "Thinking…" });
  }
  if (answer) {
    stops.push(
      answer.stopped_by === "answer"
        ? { marker: "answer", text: "Answered" }
        : { marker: "limit", text: "Search limit reached" },
    );
  }
  if (error) stops.push({ marker: "error", text: error.message });
  return stops;
}

/** A tool call in words: "Searching “login”…", then "Searched “login”, 8 snippets". */
function describe(step: Step, running: boolean) {
  const { name, arguments: args, done, labels, note } = step;
  const end = done
    ? `, ${labels.length ? snippets(labels.length) : note || "no results"}`
    : running
      ? "…"
      : ", stopped";
  if (typeof args === "string") return name + end; // the LLM's broken JSON

  switch (name) {
    case "search_code":
      return `${done ? "Searched" : "Searching"} “${args.query}”${end}`;
    case "grep":
      return `${done ? "Looked for" : "Looking for"} “${args.pattern}”${end}`;
    case "read_file": {
      const lines =
        args.start || args.end
          ? `${args.start ?? 1}–${args.end ?? "end"}`
          : undefined;
      return (
        <>
          {done ? "Read" : "Reading"}{" "}
          <Coordinate path={String(args.path)} lines={lines} />
          {/* The coordinate already says what was read */}
          {!(done && labels.length) && end}
        </>
      );
    }
    default:
      return name + end;
  }
}

function snippets(count: number) {
  return count === 1 ? "1 snippet" : `${count} snippets`;
}
