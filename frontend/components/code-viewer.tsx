"use client";

import { ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCitationStore } from "@/lib/citation-store";

/** The clicked citation's code, beside the chat (over it on a phone). */
export function CodeViewer() {
  const citation = useCitationStore((s) => s.selected);
  const select = useCitationStore((s) => s.select);
  if (!citation) return null;

  return (
    <aside
      aria-label="Cited code"
      className="fixed inset-0 z-10 flex flex-col bg-background md:static md:w-1/2 md:border-l"
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4 text-sm">
        <span className="min-w-0 flex-1 truncate font-mono">
          {citation.path}:{citation.start_line}-{citation.end_line}
        </span>
        <a
          href={citation.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
        >
          GitHub <ExternalLink className="size-4" />
        </a>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Close"
          onClick={() => select(null)}
        >
          <X />
        </Button>
      </header>
      <pre className="flex-1 overflow-auto py-3 font-mono text-sm">
        {citation.text.split("\n").map((line, i) => (
          <div key={i} className="flex">
            <span className="w-14 shrink-0 pr-4 text-right text-muted-foreground select-none">
              {citation.start_line + i}
            </span>
            <code className="pr-4">{line || " "}</code>
          </div>
        ))}
      </pre>
    </aside>
  );
}
