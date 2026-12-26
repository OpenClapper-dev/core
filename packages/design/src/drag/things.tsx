import { render, type ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { cx } from "../util";
import { autoScroll, edgeSpeed, layerOf, mayDrag, scrollerOf, setDragCursor, startDrag, viewOf } from "./session";
import { gridGap, type SortAxis } from "./order";
import type { SortOut } from "./useSort";

/** What follows the pointer: a small card with an icon and a name ("Shot 012", "12 files"), drawn as a pile when it stands for several. */
export interface DragCardProps { icon?: ComponentChildren; name: string; count?: number }
export function DragCard({ icon, name, count = 1 }: DragCardProps) {
  return <div className={cx("oc-dragcard", count > 1 && "is-many")}>{icon}<span>{name}</span></div>;
}

/** Something dragged onto targets: what it is, and the card that follows the pointer. Made by a kind (`dragKind`). */
export interface Dragged { kind: string; data: unknown; card: DragCardProps }
/**
 * A kind of thing that is dragged onto targets, with the type of what it carries: `FILES = dragKind<string[]>("files")`.
 * `FILES.of(ids, card)` is a thing to drag, `FILES.in(d)` what a target reads from one (null: another kind).
 */
export const dragKind = <T,>(kind: string) => ({
  of: (data: T, card: DragCardProps): Dragged => ({ kind, data, card }),
  in: (d: Dragged): T | null => (d.kind === kind ? (d.data as T) : null),
});

/** One place that takes things. */
export interface DropTarget {
  /** Whether it takes this one. A target that does not shows nothing, and what lies around it is asked instead. */
  accepts: (d: Dragged) => boolean;
  /** The pointer moves over it: for a target that marks where the thing would go in (a line in a lane). `null`: it left. */
  onOver?: (d: Dragged, e: PointerEvent | null, el: HTMLElement) => void;
  onDrop: (d: Dragged, e: PointerEvent, el: HTMLElement) => void;
}

const targets = new Map<string, DropTarget>();
/** Who hears which target the pointer is over (its id, or null). */
const watchers = new Set<(id: string | null) => void>();
let hooks = 0;

/**
 * The places of a component that take what is dragged onto them. `target(key, …)` gives the attributes for the element;
 * `over` is the key of the one the pointer is over, to mark it (`dropTarget`, `is-drop`). Plain attributes, so they go
 * through a table's `rowProps` or a card's rest.
 */
export function useDropTargets() {
  const own = useRef("");
  if (!own.current) own.current = `t${++hooks}:`;
  const [over, setOver] = useState<string | null>(null);
  useEffect(() => {
    const hear = (id: string | null) => setOver(id?.startsWith(own.current) ? id.slice(own.current.length) : null);
    watchers.add(hear);
    return () => { watchers.delete(hear); for (const id of targets.keys()) if (id.startsWith(own.current)) targets.delete(id); };
  }, []);
  return { over, target: (key: string, t: DropTarget): { "data-drop": string; id?: undefined } => { const id = own.current + key; targets.set(id, t); return { "data-drop": id }; } };
}

/** The target under the pointer that takes the thing: the innermost first, then what lies around it. */
function under(from: Element, d: Dragged, e: PointerEvent): { id: string; t: DropTarget; el: HTMLElement } | null {
  for (let el = from.ownerDocument.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-drop]"); el; el = el.parentElement?.closest<HTMLElement>("[data-drop]")) {
    const id = el.dataset.drop!, t = targets.get(id);
    if (t?.accepts(d)) return { id, t, el };
  }
  return null;
}

/** The thing over the targets of its page: tells them as the pointer moves, and the one under the release takes it. */
function carry(from: Element, d: Dragged) {
  let at: ReturnType<typeof under> = null;
  const to = (next: typeof at, e: PointerEvent | null) => {
    if (at && at.id !== next?.id) at.t.onOver?.(d, null, at.el);
    if (at?.id !== next?.id) for (const hear of watchers) hear(next?.id ?? null);
    at = next;
    if (next && e) next.t.onOver?.(d, e, next.el);
  };
  return {
    move: (e: PointerEvent) => { to(under(from, d, e), e); return !!at; },
    drop: (e: PointerEvent) => { const hit = under(from, d, e); to(null, null); hit?.t.onDrop(d, e, hit.el); return !!hit; },
    leave: () => to(null, null),
  };
}

/**
 * Starts dragging a thing onto targets, from the `onPointerDown` of what stands for it. `what` is asked once the drag
 * begins (null: nothing to drag). The browser's own drag and drop is only for files coming in from the computer.
 */
export function dragThing(e: PointerEvent, what: () => Dragged | null, onEnd?: () => void) {
  if (!mayDrag(e)) return;
  const el = e.currentTarget as Element, doc = el.ownerDocument;
  let ride: ReturnType<typeof carry> | null = null, card: HTMLElement | null = null, last: PointerEvent = e, stopScroll = () => {};
  const follow = () => { if (ride) setDragCursor(doc.documentElement, ride.move(last) ? "grabbing" : "no"); };
  startDrag(e, {
    start: () => {
      const d = what();
      if (!d) return false;
      ride = carry(el, d);
      card = doc.createElement("div");
      card.className = "oc-dragcard-at";
      layerOf(el).append(card);
      render(<DragCard {...d.card} />, card);
      stopScroll = autoScroll(viewOf(doc.documentElement), () => {
        const on = doc.elementFromPoint(last.clientX, last.clientY);
        return (["x", "y"] as const).flatMap((axis) => {
          const box = scrollerOf(on, axis), r = box?.getBoundingClientRect(), x = axis === "x";
          const by = r ? edgeSpeed(x ? last.clientX : last.clientY, x ? r.left : r.top, x ? r.right : r.bottom) : 0;
          return box && by ? [{ el: box, x: x ? by : 0, y: x ? 0 : by }] : [];
        });
      }, follow);
    },
    move: (m) => { last = m; card!.style.left = `${m.clientX}px`; card!.style.top = `${m.clientY}px`; follow(); },
    drop: (u) => { ride!.drop(u); },
    cancel: () => ride!.leave(),
    end: () => { stopScroll(); if (card) { render(null, card); card.remove(); } onEnd?.(); },
  });
}

/** A sorted item that can also be dragged onto targets (`useSort`'s `out`): `what` is the thing item `i` stands for, null when it stays in its list. */
export function ontoTargets(from: () => Element | null, what: (i: number) => Dragged | null): SortOut {
  let ride: ReturnType<typeof carry> | null = null;
  const of = (i: number) => { const el = from(), d = ride || !el ? null : what(i); if (el && d) ride = carry(el, d); return ride; };
  return { over: (i, e) => of(i)?.move(e) ?? false, drop: (i, e) => of(i)?.drop(e) ?? false, card: (i) => { const d = what(i); return d && <DragCard {...d.card} />; }, end: () => { ride?.leave(); ride = null; } };
}

/** Where a thing goes into a line of items: before the first one whose middle the pointer has not passed, and the box of the line that marks the gap. "grid": items that wrap, in the pointer's row. */
export function insertAt(host: Element, items: readonly Element[], e: { clientX: number; clientY: number }, axis: SortAxis): { index: number; line: { left: number; top: number; width: number; height: number } } {
  const x = axis !== "y", box = host.getBoundingClientRect(), kids = items.map((k) => k.getBoundingClientRect());
  if (axis === "grid" && kids.length) {
    const { index, beside, after } = gridGap(kids, { x: e.clientX, y: e.clientY }), r = kids[beside];
    return { index, line: { left: after ? r.right + 1 : r.left - 3, top: r.top, width: 2, height: r.height } };
  }
  const index = kids.filter((r) => (x ? r.left + r.width / 2 < e.clientX : r.top + r.height / 2 < e.clientY)).length, r = kids[index], last = kids[kids.length - 1];
  const at = r ? (x ? r.left : r.top) - 3 : last ? (x ? last.right : last.bottom) + 1 : (x ? box.left : box.top) + 4;
  return { index, line: x ? { left: at, top: box.top + 3, width: 2, height: box.height - 6 } : { left: box.left + 3, top: at, width: box.width - 6, height: 2 } };
}
