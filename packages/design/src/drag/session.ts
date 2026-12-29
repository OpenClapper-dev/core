import { likeEvent } from "./across.ts";

/**
 * One drag with the pointer, from the press to its end. Every drag of the design system and the Studio runs on this, so
 * the rules hold everywhere (docs/design.md, "Drag and drop"): it starts after a few pixels, Esc or a lost pointer
 * cancels it, its release is never a click, and no text is selected meanwhile. Everything is taken from the pressed
 * element's own document, never the page's globals: a Studio window may stand in an OS window of its own (#567).
 */
export interface DragSession {
  /** The pointer has moved far enough. `false`: there is nothing to drag, forget the press. */
  start?: (e: PointerEvent) => boolean | void;
  move: (e: PointerEvent) => void;
  /** Ctrl, Alt or Shift was pressed or let go while the pointer rests: the last move, with the keys as they are now. Without it the keys are read with the next move. */
  keys?: (e: PointerEvent) => void;
  /** Released where it is. Not called when the drag was cancelled. */
  drop?: (e: PointerEvent) => void;
  /** Released before it was a drag: a click where it was pressed. */
  tap?: (e: PointerEvent) => void;
  /** Esc, or the pointer was lost: put back what `move` changed. */
  cancel?: () => void;
  /** After `drop` or `cancel`: clear what the drag showed. */
  end?: () => void;
  /** How far the pointer goes before the press is a drag, in px. */
  slop?: number;
  /** The cursor for as long as it lasts; `setDragCursor` changes it on the way. */
  cursor?: DragCursor;
}
export type DragCursor = "grabbing" | "no" | "col" | "row" | "default";

/** How far the pointer goes before a press is a drag. */
export const DRAG_SLOP = 5;
/** Inside something that is dragged, these keep the press for themselves. */
const OWN = "input, textarea, select, [contenteditable], [data-nodrag], .oc-menu-host";

const MODIFIER = new Set(["Control", "Alt", "Meta", "Shift"]);

/** Whether a press may start a drag of the element: the main button, and not on a control that needs the press itself. */
export const mayDrag = (e: PointerEvent) => e.button === 0 && !(e.target as Element).closest(OWN);

/** The window an element is in; every listener of a drag goes there. */
export const viewOf = (el: Element): Window & typeof globalThis => el.ownerDocument.defaultView!;
/** Where something that follows the pointer is drawn: outside every scrolling box, inside the theme the element has. */
export const layerOf = (el: Element): Element => { const t = el.closest("[data-theme]"); return !t || t === el.ownerDocument.documentElement ? el.ownerDocument.body : t; };

/** The cursor of the running drag, over everything on the page. */
export const setDragCursor = (el: Element, cursor: DragCursor) => { el.ownerDocument.documentElement.dataset.ocDrag = cursor; };

/** Follows a press as a drag. Returns a function that ends it early without a drop (nothing is put back). */
export function startDrag(e: PointerEvent, s: DragSession): () => void {
  const el = e.currentTarget as Element, win = viewOf(el), root = el.ownerDocument.documentElement;
  const { pointerId, clientX: sx, clientY: sy } = e;
  let on = false, over = false, asked = false, last = e;
  /** A long press opened a menu meanwhile: the finger that is still down neither drags nor clicks what is under it. */
  const menu = () => asked && !!root.querySelector(".oc-menu");
  const ask = () => { asked = true; };
  const stopEvent = (x: Event) => { x.preventDefault(); x.stopImmediatePropagation(); };
  const finish = () => {
    if (over) return;
    over = true;
    win.removeEventListener("pointermove", move); win.removeEventListener("keydown", key, true); win.removeEventListener("keyup", held, true); win.removeEventListener("contextmenu", ask, true);
    if (on) delete root.dataset.ocDrag;
  };
  const cancel = () => { if (over) return; finish(); if (on) { s.cancel?.(); s.end?.(); } };
  const move = (m: PointerEvent) => {
    if (m.pointerId !== pointerId) return;
    // The release happened where the page could not see it.
    if (m.pointerType === "mouse" && !(m.buttons & 1)) { cancel(); release(); return; }
    if (!on) {
      if (Math.hypot(m.clientX - sx, m.clientY - sy) < (s.slop ?? DRAG_SLOP)) return;
      if (menu() || s.start?.(m) === false) { finish(); release(); return; }
      on = true;
      root.dataset.ocDrag = s.cursor ?? "grabbing";
    }
    last = m;
    s.move(m);
  };
  const key = (k: KeyboardEvent) => { if (on && k.key === "Escape") { stopEvent(k); cancel(); } else held(k); };
  const held = (k: KeyboardEvent) => {
    if (!on || !s.keys || !MODIFIER.has(k.key)) return;
    // Alt alone would take Chrome to its own menu.
    k.preventDefault();
    if (k.repeat) return;
    last = likeEvent(win, last, { ctrlKey: k.ctrlKey, altKey: k.altKey, metaKey: k.metaKey, shiftKey: k.shiftKey });
    s.keys(last);
  };
  // Kept until the button is up, also after Esc: that release is not a click either.
  const up = (u: PointerEvent) => {
    if (u.pointerId !== pointerId) return;
    release();
    if (on) {
      win.addEventListener("click", stopEvent, { capture: true, once: true });
      win.setTimeout(() => win.removeEventListener("click", stopEvent, { capture: true }), 0);
    }
    if (over) return;
    finish();
    if (on) { s.drop?.(u); s.end?.(); } else if (!menu()) s.tap?.(u);
  };
  const lost = (u: PointerEvent) => { if (u.pointerId === pointerId) { release(); cancel(); finish(); } };
  const release = () => {
    win.removeEventListener("pointerup", up); win.removeEventListener("pointercancel", lost);
    win.removeEventListener("selectstart", stopEvent, true); win.removeEventListener("dragstart", stopEvent, true);
  };
  win.addEventListener("pointermove", move); win.addEventListener("pointerup", up); win.addEventListener("pointercancel", lost);
  win.addEventListener("keydown", key, true); win.addEventListener("keyup", held, true); win.addEventListener("contextmenu", ask, true);
  win.addEventListener("selectstart", stopEvent, true); win.addEventListener("dragstart", stopEvent, true);
  return () => { if (over) return; finish(); if (on) s.end?.(); };
}

/** How near an edge the pointer scrolls what it is over, in px. */
const EDGE = 40;

/** How far to scroll in one frame for a pointer at `p` in a box from `from` to `to`: faster the nearer the edge, none in the middle. */
export function edgeSpeed(p: number, from: number, to: number): number {
  const zone = Math.min(EDGE, (to - from) / 4);
  if (zone <= 0) return 0;
  const by = p < from + zone ? p - (from + zone) : p > to - zone ? p - (to - zone) : 0;
  return Math.sign(by) * Math.ceil(Math.min(1, Math.abs(by) / zone) * 14);
}

const SCROLLS = /auto|scroll/;
/** The nearest box around `el` (itself included) that scrolls that way and has something to scroll. */
export function scrollerOf(el: Element | null, axis: "x" | "y"): HTMLElement | null {
  for (let n = el; n; n = n.parentElement) {
    if (axis === "y" ? n.scrollHeight <= n.clientHeight : n.scrollWidth <= n.clientWidth) continue;
    const cs = viewOf(n).getComputedStyle(n);
    if (SCROLLS.test(axis === "y" ? cs.overflowY : cs.overflowX)) return n as HTMLElement;
  }
  return null;
}

/**
 * Scrolls while a drag's pointer rests near an edge. `step` says, once per frame, how far to scroll what; `scrolled`
 * hears about it, since the pointer itself did not move. Returns its end.
 */
export function autoScroll(win: Window, step: () => { el: HTMLElement; x: number; y: number }[], scrolled: () => void): () => void {
  let raf = 0;
  const tick = () => {
    let did = false;
    for (const { el, x, y } of step()) {
      const { scrollLeft, scrollTop } = el;
      if (x) el.scrollLeft += x;
      if (y) el.scrollTop += y;
      if (el.scrollLeft !== scrollLeft || el.scrollTop !== scrollTop) did = true;
    }
    if (did) scrolled();
    raf = win.requestAnimationFrame(tick);
  };
  raf = win.requestAnimationFrame(tick);
  return () => win.cancelAnimationFrame(raf);
}
