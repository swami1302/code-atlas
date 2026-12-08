"use client";

import Markdown from "react-markdown";
import type { Answer } from "@/lib/ask";
import { useCitationStore } from "@/lib/citation-store";

// The LLM writes Markdown, with citations like [c3] or [c3, c5] in it
const CODE = /(```[\s\S]*?```|`[^`\n]+`)/;
const CITATION = /\[(c\d+(?:,\s*c\d+)*)\]/g;

/** Turns [c3, c5] into the Markdown links [c3](#c3) [c5](#c5), which Markdown then
 * draws with our own link component: a chip. Code is left alone: there, [c3] is code. */
function linkCitations(text: string) {
  return text
    .split(CODE) // odd parts are the code
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(CITATION, (_, labels: string) =>
            labels
              .split(/,\s*/)
              .map((label) => `[${label}](#${label})`)
              .join(" "),
          ),
    )
    .join("");
}

export function AnswerText({ answer }: { answer: Answer }) {
  return (
    <div className="flex flex-col gap-3 leading-relaxed wrap-anywhere [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-sm [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_ul]:list-disc [&_ul]:pl-5">
      <Markdown
        // A repo's text can trick the LLM into writing an image, and a browser loads
        // images by itself: that would call a stranger's server. So, no images.
        disallowedElements={["img"]}
        components={{
          a: ({ href, children }) =>
            href?.match(/^#c\d+$/) ? (
              <Chip label={href.slice(1)} answer={answer} />
            ) : (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
              >
                {children}
              </a>
            ),
        }}
      >
        {linkCitations(answer.text)}
      </Markdown>
    </div>
  );
}

function Chip({ label, answer }: { label: string; answer: Answer }) {
  const citation = answer.citations[label];
  const selected = useCitationStore((s) => s.selected);
  const select = useCitationStore((s) => s.select);

  if (!citation) {
    return (
      <span
        title="The AI cited code it was never shown"
        className="rounded bg-destructive/10 mx-0.5 px-1.5 py-0.5 font-mono text-xs text-destructive line-through"
      >
        {label}
      </span>
    );
  }
  const isSelected = selected === citation;
  return (
    <button
      type="button"
      title={`${citation.path}:${citation.start_line}-${citation.end_line}`}
      aria-pressed={isSelected}
      onClick={() => select(isSelected ? null : citation)}
      className="cursor-pointer rounded bg-muted mx-0.5 px-1.5 py-0.5 font-mono text-xs hover:bg-primary hover:text-primary-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"
    >
      {label}
    </button>
  );
}
