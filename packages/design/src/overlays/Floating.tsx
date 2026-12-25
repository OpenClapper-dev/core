import type { ComponentChildren, RefObject } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cx } from "../util";
import { EDGE, floatLeft } from "./place.ts";

/**
 * A surface that floats next to a control: the list of a select, a menu, a popover. It is rendered outside the
 * place it belongs to (at the nearest themed root), so no scrolling panel, clipped row or animated section can cut
 * it off or paint over it. It follows its anchor on scroll and resize and stays on the screen by itself: it opens
 * upward when there is no room below, and takes the anchor's other edge when it would leave the screen sideways.
 */
export interface FloatingProps {
  /** The control it belongs to. */
  anchor: RefObject<HTMLElement>;
  /** The edge of the anchor it lines up with when both fit; the other one is taken when only that fits. */
  align?: "start" | "end";
  /** At least as wide as the anchor (lists of selects and comboboxes). */
  matchWidth?: boolean;
  /** Called on a press outside the anchor and the surface. */
  onDismiss?: () => void;
  className?: string;
  children?: ComponentChildren;
}

interface Place { left: number; top?: number; bottom?: number; minWidth?: number; maxWidth: number; maxHeight: number }
export function Floating({ anchor, align = "start", matchWidth, onDismiss, className, children }: FloatingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const root = anchor.current?.closest<HTMLElement>("[data-theme]") ?? (typeof document !== "undefined" ? document.body : null);
  const measure = () => {
    const a = anchor.current;
    if (!a) return;
    // The window the anchor is in, not the global one (#567).
    const win = a.ownerDocument.defaultView ?? window;
    const r = a.getBoundingClientRect(), gap = 2, below = win.innerHeight - r.bottom - 8, above = r.top - 8;
    const want = Math.min(ref.current?.scrollHeight ?? 220, 320);
    const up = below < want && above > below;
    setPlace({
      left: floatLeft(r, Math.max(ref.current?.offsetWidth ?? 0, matchWidth ? r.width : 0), win.innerWidth, align),
      ...(up ? { bottom: win.innerHeight - r.top + gap } : { top: r.bottom + gap }),
      minWidth: matchWidth ? r.width : undefined,
      maxWidth: win.innerWidth - 2 * EDGE,
      maxHeight: Math.max(96, up ? above : below),
    });
  };
  useLayoutEffect(() => { measure(); }, []);
  useEffect(() => {
    measure(); // again once the surface has its real size
    const move = () => measure();
    const press = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !anchor.current?.contains(t) && onDismiss) onDismiss(); };
    const doc = anchor.current?.ownerDocument ?? document, win = doc.defaultView ?? window;
    // Its content may grow after it opened (a list that loads, a section that unfolds): it is placed again.
    const grown = new ResizeObserver(move); if (ref.current) grown.observe(ref.current);
    win.addEventListener("scroll", move, true); win.addEventListener("resize", move); doc.addEventListener("pointerdown", press, true);
    return () => { grown.disconnect(); win.removeEventListener("scroll", move, true); win.removeEventListener("resize", move); doc.removeEventListener("pointerdown", press, true); };
  }, []);
  if (!root) return null;
  return createPortal(
    <div ref={ref} className={cx("oc-floating", className)} style={{ ...place, visibility: place ? undefined : "hidden" }}>{children}</div>,
    root,
  );
}
