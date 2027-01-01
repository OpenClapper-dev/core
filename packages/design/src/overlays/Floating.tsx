import { createContext, type ComponentChildren, type RefObject } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { useView } from "../core/view";
import { layerOf, viewOf } from "../drag/session";
import { cx } from "../util";
import { EDGE, floatBeside, floatLeft } from "./place.ts";
import { useStepBack } from "./stepBack";

/**
 * A surface that floats next to a control: the list of a select, a menu, a popover. It is rendered outside the
 * place it belongs to (at the nearest themed root), so no scrolling panel, clipped row or animated section can cut
 * it off or paint over it. It follows its anchor on scroll and resize and stays on the screen by itself: it opens
 * upward when there is no room below, and takes the anchor's other edge when it would leave the screen sideways.
 * One opened from inside another (a select in a popover) belongs to it: a press in it does not dismiss the outer one.
 */
export interface FloatingProps {
  /** The control it belongs to. */
  anchor: RefObject<HTMLElement>;
  /** The edge of the anchor it lines up with when both fit; the other one is taken when only that fits. */
  align?: "start" | "end";
  /** Stands at that side of the anchor instead of above or below it: from a taskbar at the screen's side. */
  beside?: "left" | "right";
  /** At least as wide as the anchor (lists of selects and comboboxes). */
  matchWidth?: boolean;
  /** Called on a press outside the anchor, the surface and every surface opened from inside it. */
  onDismiss?: () => void;
  className?: string;
  children?: ComponentChildren;
}

/** How a surface tells the ones it was opened from that it is there: it lies elsewhere in the page, so they cannot see it is theirs. The answer takes it back. */
export const FloatOwner = createContext<((el: HTMLElement) => () => void) | null>(null);

interface Place { left: number; top?: number; bottom?: number; minWidth?: number; maxWidth: number; maxHeight: number }
export function Floating({ anchor, align = "start", beside, matchWidth, onDismiss, className, children }: FloatingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const outer = useContext(FloatOwner);
  const inner = useRef(new Set<HTMLElement>());
  const tell = useRef((el: HTMLElement) => { inner.current.add(el); const off = outer?.(el); return () => { inner.current.delete(el); off?.(); }; });
  useLayoutEffect(() => (ref.current ? outer?.(ref.current) : undefined), []);
  const view = useView(), root = anchor.current ? layerOf(anchor.current) : view.document.body;
  const measure = () => {
    const a = anchor.current;
    if (!a) return;
    const win = viewOf(a);
    const r = a.getBoundingClientRect(), gap = 2, below = win.innerHeight - r.bottom - 8, above = r.top - 8;
    if (beside) { const size = { w: ref.current?.offsetWidth ?? 0, h: ref.current?.offsetHeight ?? 0 }, to = floatBeside(r, size, { w: win.innerWidth, h: win.innerHeight }, beside); setPlace({ left: to.left, top: to.top, maxWidth: win.innerWidth - 2 * EDGE, maxHeight: win.innerHeight - 2 * EDGE }); return; }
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
  // The one of the last render: the effect below runs once.
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;
  useStepBack(onDismiss);
  useLayoutEffect(() => { measure(); }, []);
  useEffect(() => {
    measure(); // again once the surface has its real size
    const move = () => measure();
    const press = (e: PointerEvent) => { const t = e.target as Node; if (![ref.current, anchor.current, ...inner.current].some((el) => el?.contains(t))) dismiss.current?.(); };
    const win = view, doc = win.document;
    // Its content may grow after it opened (a list that loads, a section that unfolds): it is placed again.
    const grown = new win.ResizeObserver(move); if (ref.current) grown.observe(ref.current);
    win.addEventListener("scroll", move, true); win.addEventListener("resize", move); doc.addEventListener("pointerdown", press, true);
    return () => { grown.disconnect(); win.removeEventListener("scroll", move, true); win.removeEventListener("resize", move); doc.removeEventListener("pointerdown", press, true); };
  }, [view]);
  return createPortal(
    <FloatOwner.Provider value={tell.current}><div ref={ref} className={cx("oc-floating", className)} style={{ ...place, visibility: place ? undefined : "hidden" }}>{children}</div></FloatOwner.Provider>,
    root,
  );
}
