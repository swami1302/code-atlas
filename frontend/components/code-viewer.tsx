"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { Ref } from "react";
import { CodeLines } from "@/components/code-lines";
import { CoordinateTitle, lineRange } from "@/components/coordinate";
import { GithubIcon } from "@/components/icons";
import { ResizablePanel } from "@/components/resizable-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Citation } from "@/lib/ask";
import { useCitationStore } from "@/lib/citation-store";
import { highlight } from "@/lib/highlight";
import { QUERY_HIGHLIGHT } from "@/lib/query.constant";
import { useOverlay } from "@/lib/use-overlay";
import { cn } from "@/lib/utils";

const WIDTH = { min: 320, start: 512, max: 1200 }; // on a wide screen, in pixels

/** The open citation's code: beside the chat on a wide screen, over it below that. */
export function CodeViewer() {
  const { selected: citation, select } = useCitationStore();
  const close = () => select(null);
  const panel = useOverlay(citation !== null, close);
  if (!citation) return null;
  return (
    <OpenCode
      key={citation.url} // another citation starts scrolled to its first line
      ref={panel}
      citation={citation}
      onClose={close}
    />
  );
}

function OpenCode({
  ref,
  citation,
  onClose,
}: {
  ref: Ref<HTMLElement>;
  citation: Citation;
  onClose: () => void;
}) {
  const { path, start_line: start, end_line: end, text, url } = citation;
  // The plain code is shown until its colours are ready. The URL names the commit and
  // the lines, so the same URL is always the same code.
  const { data: tokens } = useQuery({
    queryKey: [QUERY_HIGHLIGHT, url],
    queryFn: () => highlight(text, path),
    staleTime: Infinity,
  });

  return (
    <ResizablePanel
      as="aside"
      side="right"
      label="Cited code"
      storageKey="code-width"
      width={WIDTH}
      ref={ref}
      className="absolute inset-0 z-10 flex flex-col bg-card xl:static xl:z-auto xl:w-(--panel-width) xl:max-w-[calc(100%-22rem)] xl:shrink-0 xl:border-l"
      edgeClassName="max-xl:hidden"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        <h2 className="flex min-w-0 flex-1">
          <CoordinateTitle path={path} lines={lineRange(start, end)} />
        </h2>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open on GitHub"
          title="Open on GitHub"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
        >
          <GithubIcon />
        </a>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Close code"
          className="-mr-2"
          onClick={onClose}
        >
          <X />
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto py-3">
        <CodeLines
          code={text}
          tokens={tokens}
          start={start}
          cited={[start, end]}
        />
      </div>
    </ResizablePanel>
  );
}
