"use client";

import Markdown from "react-markdown";
import {
  CoordinateButton,
  lineRange,
  MadeUpCoordinate,
} from "@/components/coordinate";
import { ErrorText } from "@/components/error-text";
import type { Answer } from "@/lib/ask";
import { useCitationStore } from "@/lib/citation-store";

// The LLM writes Markdown, with citations like [c3] or [c3, c5] in it
const CODE = /(```[\s\S]*?```|`[^`\n]+`)/;
const CITATION = /\[(c\d+(?:,\s*c\d+)*)\]/g;

/** Turns [c3, c5] into the Markdown links [c3](#c3) [c5](#c5), which Markdown then
 * draws with our own link component: a coordinate. Code is left alone: there, [c3] is
 * code. Also returns every label it found. */
function linkCitations(text: string) {
  const labels = new Set<string>();
  const markdown = text
    .split(CODE) // odd parts are the code
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(CITATION, (_, list: string) =>
            list
              .split(/,\s*/)
              .map((label) => {
                labels.add(label);
                return `[${label}](#${label})`;
              })
              .join(" "),
          ),
    )
    .join("");
  return { markdown, labels };
}

export function AnswerText({ answer }: { answer: Answer }) {
  const { markdown, labels } = linkCitations(answer.text);
  const madeUp = [...labels].filter((l) => !answer.citations[l]).length;

  return (
    <>
      <div className="flex flex-col gap-3 leading-relaxed wrap-anywhere [&_a]:underline [&_code]:rounded-sm [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[0.85em] [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:text-[13px] [&_pre]:leading-[22px] [&_pre_code]:p-0 [&_pre_code]:text-[1em] [&_ul]:list-disc [&_ul]:pl-5">
        <Markdown
          // A repo's text can trick the LLM into writing an image, and a browser loads
          // images by itself: that would call a stranger's server. So, no images.
          disallowedElements={["img"]}
          components={{
            a: ({ href, children }) =>
              href?.match(/^#c\d+$/) ? (
                <Citation label={href.slice(1)} answer={answer} />
              ) : (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              ),
          }}
        >
          {markdown}
        </Markdown>
      </div>
      {madeUp > 0 && (
        <ErrorText>
          {madeUp === 1
            ? "One citation isn't in the code that was read, so that claim is unverified."
            : `${madeUp} citations aren't in the code that was read, so those claims are unverified.`}
        </ErrorText>
      )}
    </>
  );
}

function Citation({ label, answer }: { label: string; answer: Answer }) {
  const citation = answer.citations[label];
  const selected = useCitationStore((s) => s.selected);
  const select = useCitationStore((s) => s.select);

  if (!citation) return <MadeUpCoordinate file={label} />;
  const open = selected === citation;
  return (
    <CoordinateButton
      path={citation.path}
      lines={lineRange(citation.start_line, citation.end_line)}
      open={open}
      onClick={() => select(open ? null : citation)}
    />
  );
}
