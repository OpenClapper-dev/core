import { Fragment, type ComponentChildren, type JSX } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { autoScroll, edgeSpeed, layerOf, mayDrag, scrollerOf, startDrag, viewOf } from "./session";
import { across } from "./across";
import { hangAt, MOVES, STAYS, underAt } from "./says";
import { DragLabel } from "./things";
import { dropIndex, keyIndex, shiftOf, unscrolled, type Box, type ListAt, type Point, type SortAxis } from "./order";

export { moved, type SortAxis } from "./order";

/** Where a dragged item can go besides its own list (`useSort`'s `out`; `ontoTargets` makes one for the drop targets). */
export interface SortOut {
  /** The pointer moved: what a drop there does, or null where the item has left the list and nothing takes it; the list keeps its order. undefined: the item is still the list's. */
  over: (from: number, e: PointerEvent) => string | null | undefined;
  /** Released: whether it was taken. */
  drop: (from: number, e: PointerEvent) => boolean;
  /** What follows the pointer while it is over such a thing, in place of the lifted item, which would hide the mark under it. */
  card?: (from: number) => ComponentChildren;
  /** The drag is over, however it ended. */
  end?: () => void;
}

/**
 * The item that follows the pointer: lifted, tilted, with a shadow, at the size and grip it had in its place. `useSort`
 * draws its ghost with it; alone it is for the few reorders with rules of their own about where things go. The ghost is
 * moved in the DOM, so a drag does not render the list for every pixel.
 */
export function useLift() {
  const [up, setUp] = useState<{ w: number; h: number; layer: Element } | null>(null);
  const box = useRef<HTMLDivElement | null>(null), label = useRef<HTMLDivElement | null>(null), from = useRef<Element | null>(null), at = useRef<Point>({ x: 0, y: 0 }), grip = useRef<Point>({ x: 0, y: 0 });
  // A card hangs beside the pointer with its label, the item is held where it was gripped and has the label under it.
  const put = () => {
    const el = box.current, says = label.current;
    if (!el) return;
    const view = viewOf(el), page = { w: view.innerWidth, h: view.innerHeight }, p = at.current;
    const set = (x: HTMLElement, to: Point) => { x.style.left = `${to.x}px`; x.style.top = `${to.y}px`; };
    if (el.dataset.card) { set(el, hangAt(p, { w: el.offsetWidth, h: el.offsetHeight }, page)); return; }
    const to = { x: p.x - grip.current.x, y: p.y - grip.current.y };
    set(el, to);
    if (says) set(says, underAt(p, { left: to.x, top: to.y, width: el.offsetWidth, height: el.offsetHeight }, { w: says.offsetWidth, h: says.offsetHeight }, page));
  };
  // The label's words have changed, and with them its size.
  useLayoutEffect(put);
  return {
    /** Lifts `el`, gripped where the press `e` was. */
    lift: (el: Element, press: Point) => { const r = el.getBoundingClientRect(); grip.current = { x: press.x - r.left, y: press.y - r.top }; at.current = press; from.current = el; setUp({ w: r.width, h: r.height, layer: layerOf(el) }); },
    /** Over another OS window it is drawn there. */
    move: (e: PointerEvent) => {
      const el = from.current!, over = across(viewOf(el), e), layer = over.view === viewOf(el) ? layerOf(el) : over.view.document.body;
      at.current = { x: over.e.clientX, y: over.e.clientY }; put();
      setUp((was) => (was && was.layer !== layer ? { ...was, layer } : was));
    },
    land: () => setUp(null),
    /** Rendered once by the list; draws the lifted item, or a small card in its place, and under it what a drop does (null: nothing takes it here). */
    ghost: (children: () => ComponentChildren, says: string | null, card?: ComponentChildren) => up && createPortal(card
      ? <div key="card" ref={box} data-card="1" className="oc-dragcard-at">{card}<DragLabel says={says} /></div>
      : <Fragment key="item"><div ref={box} className="oc-sort-ghost" style={{ width: up.w, height: up.h }}>{children()}</div><div ref={label} className="oc-dragcard-at"><DragLabel says={says} /></div></Fragment>, up.layer),
  };
}

/**
 * Reordering by dragging, the one way it is done (docs/design.md, "Drag and drop"): the item lifts and follows the
 * pointer, the others make room, the release drops it in. `axis`: a column ("y"), a row ("x"), or items that wrap
 * ("grid"). Children of one parent that carry `data-sort` are the items; `onMove(from, to)` gets the item's old and new
 * index. Two lists in one parent tell themselves apart by the value of `data-sort`.
 *
 * `start(i)` goes on an item (or its handle) as `onPointerDown`, `style(i)` on the item, and `ghost(render)` once next
 * to the list. `keys(i)` goes on a focusable item or handle as `onKeyDown`: Alt with an arrow moves it one place (in a
 * grid also a row up or down), so nothing needs a pointer.
 *
 * The places are measured once, when the drag starts, and the pointer is taken back by whatever scrolled since, so a
 * list that scrolls under the drag stays right (#584); near its edges the list scrolls by itself.
 *
 * `out` lets an item leave the list for something else (a content card onto a progression's track): while `over` says
 * the pointer is there the list keeps its order, and when `drop` takes the item the list is not reordered.
 */
export function useSort(axis: SortAxis, onMove: (from: number, to: number) => void, out?: SortOut) {
  const latest = useRef({ onMove, out });
  latest.current = { onMove, out };
  const [drag, setDrag] = useState<{ from: number; to: number; /** What a drop outside the list does; undefined: it is in the list. */ away: string | null | undefined; boxes: Box[] } | null>(null);
  const lift = useLift();
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = (from: number) => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    if (!mayDrag(e)) return;
    const item = (e.currentTarget.closest("[data-sort]") ?? e.currentTarget) as HTMLElement, list = item.parentElement!;
    const press = { x: e.clientX, y: e.clientY };
    const standing = (): ListAt => { const r = list.getBoundingClientRect(); return { x: r.left, y: r.top, scrollLeft: list.scrollLeft, scrollTop: list.scrollTop }; };
    let boxes: Box[] = [], then: ListAt, last: PointerEvent = e, to = from, away: string | null | undefined, unscroll = () => {};
    const place = () => {
      const was = away;
      away = latest.current.out?.over(from, last);
      const next = away !== undefined ? from : dropIndex(boxes, from, unscrolled({ x: last.clientX, y: last.clientY }, then, standing()), axis);
      if (next !== to || away !== was) { to = next; setDrag({ from, to, away, boxes }); }
    };
    stop.current = startDrag(e, {
      start: () => {
        boxes = itemsOf(item).map((c) => { const { left, top, width, height } = c.getBoundingClientRect(); return { left, top, width, height }; });
        then = standing();
        lift.lift(item, press); setDrag({ from, to, away, boxes });
        const el = scrollerOf(list, axis === "x" ? "x" : "y");
        if (el) unscroll = autoScroll(viewOf(list), () => {
          if (away !== undefined) return [];
          const r = el.getBoundingClientRect(), x = axis === "x", p = x ? last.clientX : last.clientY, by = edgeSpeed(p, x ? r.left : r.top, x ? r.right : r.bottom);
          // Only towards where it is dragged: an item picked up near an edge does not run off at once.
          return !by || (p - (x ? press.x : press.y)) * by <= 0 ? [] : [{ el, x: x ? by : 0, y: x ? 0 : by }];
        }, place);
        // The wheel scrolls under a pointer that rests.
        const doc = list.ownerDocument, end = unscroll;
        doc.addEventListener("scroll", place, true);
        unscroll = () => { end(); doc.removeEventListener("scroll", place, true); };
      },
      move: (m) => { last = m; lift.move(m); place(); },
      keys: (m) => { last = m; place(); },
      drop: (u) => { if (latest.current.out?.drop(from, u)) return; if (to !== from) latest.current.onMove(from, to); },
      end: () => { stop.current = null; unscroll(); latest.current.out?.end?.(); lift.land(); setDrag(null); },
    });
  };
  /** The style of item `i` while something is dragged: the dragged one leaves its place, the ones it passes move over. */
  const style = (i: number): JSX.CSSProperties | undefined => {
    if (!drag) return undefined;
    if (i === drag.from) return { visibility: "hidden" };
    const by = shiftOf(drag.boxes, drag.from, drag.to, i, axis);
    return { transform: `translate(${by.x}px, ${by.y}px)`, transition: "transform var(--dur) var(--ease)" };
  };
  const ghost = (children: (from: number) => ComponentChildren) => drag && lift.ghost(() => children(drag.from), drag.away !== undefined ? drag.away : drag.to === drag.from ? STAYS : MOVES, drag.away !== undefined && out?.card?.(drag.from));
  /** Alt + an arrow moves item `i` one place; focus follows it. */
  const keys = (i: number) => (e: JSX.TargetedKeyboardEvent<HTMLElement>) => {
    const along = axis === "y" ? /^Arrow(Up|Down)$/ : axis === "x" ? /^Arrow(Left|Right)$/ : /^Arrow/;
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !along.test(e.key)) return;
    // The key is the list's also at its end, so it never turns into the window's own (Alt ↑ leaves a folder).
    e.preventDefault(); e.stopPropagation();
    const at = e.currentTarget, item = at.closest<HTMLElement>("[data-sort]") ?? at, list = item.parentElement!, name = item.dataset.sort;
    const to = keyIndex(itemsOf(item).map((c) => c.getBoundingClientRect()), i, e.key, axis);
    if (to < 0) return;
    const own = at === item ? null : [...item.querySelectorAll("*")].indexOf(at);
    onMove(i, to);
    viewOf(list).requestAnimationFrame(() => { const next = sorted(list, name)[to]; ((own != null ? next?.querySelectorAll<HTMLElement>("*")[own] : next))?.focus(); });
  };
  return { start, style, ghost, keys, dragging: drag?.from ?? null };
}

const sorted = (list: Element, name: string | undefined) => [...list.children].filter((c): c is HTMLElement => (c as HTMLElement).dataset?.sort !== undefined && (c as HTMLElement).dataset.sort === name);
/** The items of the list `item` is in. */
const itemsOf = (item: HTMLElement) => (item.dataset.sort === undefined ? [item] : sorted(item.parentElement!, item.dataset.sort));
