"use client";

import {
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "@/lib/utils";

// What always stays for the chat beside a panel, in pixels. The code panel's max-w-[…]
// in code-viewer.tsx is the same 22rem, for a window that gets smaller afterwards.
const REST = 352;

/** A panel at the window's left or right side with an edge to drag. The browser
 * remembers its width. The panel's className uses the width as `w-(--panel-width)`, and
 * only where it sits beside the chat: on a smaller screen it covers the page.
 * The width lives here and not in the panel's content, so dragging only renders this
 * component again, not every line of code in it. */
export function ResizablePanel({
  as: Panel,
  side,
  label,
  storageKey,
  width: { min, start, max },
  ref,
  className,
  edgeClassName,
  children,
}: {
  as: "nav" | "aside";
  side: "left" | "right"; // of the window
  label: string;
  storageKey: string; // in localStorage
  width: { min: number; start: number; max: number }; // in pixels
  ref: Ref<HTMLElement>;
  className: string;
  edgeClassName: string; // hides the edge where the panel covers the page
  children: ReactNode;
}) {
  // Read while rendering: the chat only renders in the browser, after the sign-in check
  const [width, setWidth] = useState(
    () => Number(localStorage.getItem(storageKey)) || start,
  );

  function resize(edge: HTMLElement, wanted: number) {
    const room = edge.parentElement!.clientWidth - REST;
    const next = Math.round(Math.max(min, Math.min(wanted, max, room)));
    setWidth(next);
    localStorage.setItem(storageKey, String(next));
  }

  function drag(e: PointerEvent<HTMLElement>) {
    // buttons 1: only while the left button is down. A right-click's menu can hide the
    // release from us, and the edge would keep following the mouse.
    if (e.buttons !== 1 || !e.currentTarget.hasPointerCapture(e.pointerId))
      return;
    // The panel starts at the window's side, so its width is the mouse's distance to it
    resize(
      e.currentTarget,
      side === "left" ? e.clientX : window.innerWidth - e.clientX,
    );
  }

  // 8px wide, and the negative margins let it lie over both sides without taking room. A
  // focusable separator is how a screen reader knows a resizable edge.
  const edge = (
    <div
      role="separator"
      tabIndex={0}
      aria-label={`Width: ${label}`}
      aria-orientation="vertical"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      title="Drag to resize, double-click to reset"
      className={cn(
        "relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none select-none after:absolute after:inset-y-0 after:left-[3px] after:w-0.5 hover:after:bg-input active:after:bg-input",
        edgeClassName,
      )}
      // Captured: the edge keeps getting the moves when the mouse is faster than it
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={drag}
      onDoubleClick={(e) => resize(e.currentTarget, start)}
      onKeyDown={(e) => {
        // The arrow moves the edge: to the right makes a left panel wider
        const step = side === "left" ? 16 : -16;
        if (e.key === "ArrowLeft") resize(e.currentTarget, width - step);
        if (e.key === "ArrowRight") resize(e.currentTarget, width + step);
      }}
    />
  );

  return (
    <>
      {side === "right" && edge}
      <Panel
        ref={ref}
        aria-label={label}
        style={{ "--panel-width": `${width}px` } as CSSProperties}
        className={className}
      >
        {children}
      </Panel>
      {side === "left" && edge}
    </>
  );
}
