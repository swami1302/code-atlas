import type { ThemedToken } from "shiki";
import { cn } from "@/lib/utils";

/** Numbered lines of code, the cited ones tinted. */
export function CodeLines({
  code,
  tokens,
  start,
  cited,
  demo = false,
}: {
  code: string;
  tokens?: ThemedToken[][] | null; // the coloured pieces; plain text without them
  start: number; // the first line's number
  cited: [number, number];
  demo?: boolean; // the landing page: smaller, and the cited lines light up
}) {
  return (
    <pre
      className={cn(
        "min-w-max font-mono",
        demo ? "text-xs leading-5" : "text-[13px] leading-[22px]",
      )}
    >
      {code.split("\n").map((line, i) => {
        const number = start + i;
        const isCited = number >= cited[0] && number <= cited[1];
        const lightUp =
          demo &&
          isCited &&
          "motion-safe:animate-demo-cite motion-safe:[animation-delay:3.6s]";
        return (
          <div
            key={number}
            className={cn("flex pr-4", isCited && "bg-route/8", lightUp)}
          >
            <span
              className={cn(
                "shrink-0 border-l-2 text-right select-none",
                demo ? "w-9 pr-2.5" : "w-12 pr-4",
                isCited
                  ? "border-route text-foreground"
                  : "border-transparent text-muted-foreground",
                lightUp,
              )}
            >
              {number}
            </span>
            <code className="whitespace-pre">
              {tokens?.[i]
                ? tokens[i].map((token) => (
                    <span key={token.offset} style={tokenStyle(token)}>
                      {token.content}
                    </span>
                  ))
                : line}
            </code>
          </div>
        );
      })}
    </pre>
  );
}

// Shiki's fontStyle is a set of bits: 1 italic, 2 bold; -1 when nothing is set
function tokenStyle({ color, fontStyle = 0 }: ThemedToken) {
  const bits = Math.max(fontStyle, 0);
  return {
    color,
    fontStyle: bits & 1 ? "italic" : undefined,
    fontWeight: bits & 2 ? 600 : undefined,
  };
}
