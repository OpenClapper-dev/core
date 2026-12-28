import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { edgeSpeed, scrollerOf, startDrag, viewOf, autoScroll } from "../drag/session";

/** Interactive things inside a pane where a press is theirs, not the start of a rectangle. */
const OWN = "button, input, textarea, select, a, label, [contenteditable], [role=checkbox], [role=slider], [data-no-marquee]";

/**
 * Selecting with a rectangle, as in an OS file manager: a press on the empty part of a pane clears the
 * selection (Ctrl/⌘ keeps it), dragging draws a rectangle and selects every item it touches (Esc gives back what was selected). Items are
 * the elements matching `items`, each naming its id in `attr`. Put `onPointerDown` on the scrolling
 * pane (positioned, so the rectangle lies in it) and render `band` inside it. The rectangle is held to what the pane
 * shows, not to the screen: near the pane's edges, and by the wheel, it scrolls and the rectangle goes on from where it began.
 */
export function useMarquee({ items, attr, selected, onSelect, skip, keeps, tap }: {
  items: string; attr: string; selected: readonly string[]; onSelect: (ids: string[]) => void;
  /** More of the pane where a press is not the rectangle's (a column of labels). */
  skip?: string;
  /** A press that adds to the selection, besides Ctrl/⌘. */
  keeps?: (e: PointerEvent) => boolean;
  /** Released where it was pressed. */
  tap?: (e: PointerEvent) => void;
}) {
  const [band, setBand] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const latest = useRef(selected);
  latest.current = selected;
  const onPointerDown = (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    const t = e.target as Element;
    if (e.button !== 0 || t.closest(items) || t.closest(OWN) || (skip && t.closest(skip))) return;
    const pane = e.currentTarget;
    // Held inside the pane, so the rectangle never makes it longer.
    const at = (x: number, y: number) => { const r = pane.getBoundingClientRect(); return { x: Math.min(Math.max(x, r.left), r.right) - r.left + pane.scrollLeft, y: Math.min(Math.max(y, r.top), r.bottom) - r.top + pane.scrollTop }; };
    const from = at(e.clientX, e.clientY), was = [...latest.current];
    const keep = e.ctrlKey || e.metaKey || keeps?.(e) ? was : [];
    if (!keep.length && was.length) onSelect([]);
    let last = e as PointerEvent, stopScroll = () => {};
    const hit = () => {
      const p = at(last.clientX, last.clientY);
      const r = { x: Math.min(from.x, p.x), y: Math.min(from.y, p.y), w: Math.abs(p.x - from.x), h: Math.abs(p.y - from.y) };
      setBand(r);
      const pr = pane.getBoundingClientRect();
      const ids = [...pane.querySelectorAll(items)].filter((el) => {
        const b = el.getBoundingClientRect(), x = b.left - pr.left + pane.scrollLeft, y = b.top - pr.top + pane.scrollTop;
        return x < r.x + r.w && x + b.width > r.x && y < r.y + r.h && y + b.height > r.y;
      }).map((el) => el.getAttribute(attr)).filter((id): id is string => !!id);
      onSelect([...new Set([...keep, ...ids])]);
    };
    startDrag(e, {
      cursor: "default",
      start: () => {
        stopScroll = autoScroll(viewOf(pane), () => {
          const r = pane.getBoundingClientRect(), y = edgeSpeed(last.clientY, r.top, r.bottom), x = edgeSpeed(last.clientX, r.left, r.right);
          return [...(y && scrollerOf(pane, "y") === pane ? [{ el: pane, x: 0, y }] : []), ...(x && scrollerOf(pane, "x") === pane ? [{ el: pane, x, y: 0 }] : [])];
        }, hit);
        pane.addEventListener("scroll", hit);
      },
      move: (m) => { last = m; hit(); },
      cancel: () => onSelect(was),
      end: () => { stopScroll(); pane.removeEventListener("scroll", hit); setBand(null); },
      tap,
    });
  };
  return { onPointerDown, band: band && <div className="oc-marquee" style={{ left: band.x, top: band.y, width: band.w, height: band.h }} /> };
}

/**
 * What a click on an item does to a selection, as in an OS file manager: alone it selects only that
 * item, Ctrl/⌘ adds or removes it, Shift selects the range from the anchor (the last item clicked).
 */
export function clickSelect(order: readonly string[], selected: readonly string[], anchor: string | null, id: string, e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): string[] {
  const add = e.ctrlKey || e.metaKey;
  if (e.shiftKey && anchor && order.includes(anchor)) {
    const a = order.indexOf(anchor), b = order.indexOf(id);
    const range = order.slice(Math.min(a, b), Math.max(a, b) + 1);
    return add ? [...new Set([...selected, ...range])] : range;
  }
  if (add) return selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
  return [id];
}
