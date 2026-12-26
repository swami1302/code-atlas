import { useEffect, useEffectEvent, useRef } from "react";

/** Keyboard support for a panel that covers the page on a small screen and sits beside
 * it on a wide one. While it covers: focus moves to its first button, Escape closes it,
 * and closing puts the focus back where it was. Give the returned ref to the panel. */
export function useOverlay(open: boolean, onClose: () => void) {
  const panel = useRef<HTMLElement>(null);
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const box = panel.current;
    // static: it sits beside the page, so nothing is covered
    if (!open || !box || getComputedStyle(box).position === "static") return;

    const opener = document.activeElement;
    box.querySelector("button")?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [open]);

  return panel;
}
