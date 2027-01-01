import { render, type ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { cx } from "../util";
import { autoScroll, edgeSpeed, layerOf, mayDrag, scrollerOf, setDragCursor, startDrag, viewOf } from "./session";
import { across, arrived, type Over } from "./across";
import { gridGap, type SortAxis } from "./order";
import { hangAt, modeOf, NOWHERE, type DropMode } from "./says";
import type { SortOut } from "./useSort";

/** What follows the pointer: a small card with an icon and a name ("Shot 012", "12 files"), drawn as a pile when it stands for several. */
export interface DragCardProps { icon?: ComponentChildren; name: string; count?: number }
export function DragCard({ icon, name, count = 1 }: DragCardProps) {
  return <div className={cx("oc-dragcard", count > 1 && "is-many")}>{icon}<span>{name}</span></div>;
}

/** The label of a drag, under what follows the pointer: what a drop here does, in the glossary's words ("Move to Harbour"). null: nothing here takes it. */
export const DragLabel = ({ says }: { says: string | null }) => <span className={cx("oc-dragsays", !says && "is-no")}>{!says && <Icon name="ban" size={12} />}{says ?? NOWHERE}</span>;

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
  /**
   * What a drop here does with the keys as they are, for the drag's label: "Move to Harbour", "Copy to Harbour" (docs/design.md, "Drag and drop").
   * null: it does not take this one, or not this way. Then it shows nothing, and what lies around it is asked instead.
   */
  takes: (d: Dragged, mode: DropMode, e: PointerEvent, el: HTMLElement) => string | null;
  /** The pointer moves over it: for a target that marks where the thing would go in (a line in a lane). `null`: it left. */
  onOver?: (d: Dragged, e: PointerEvent | null, el: HTMLElement) => void;
  onDrop: (d: Dragged, e: PointerEvent, el: HTMLElement, mode: DropMode) => void;
}

/**
 * A place that takes nothing, and lets nothing around it take it either, but does something when the drag rests on it: a
 * window's button in the taskbar brings its window forward, so the thing can be dropped in there.
 */
export interface HoldTarget {
  /** What resting here does, for the label ("Hold to bring forward"), and doing it; what `run` answers is called when the drag is over. null: nothing, for this thing. */
  hold: (d: Dragged, el: HTMLElement) => { says: string; run: () => (() => void) | void } | null;
}
/** How long a drag rests on a `HoldTarget` before it does its work. */
export const HOLD_MS = 500;

const targets = new Map<string, DropTarget | HoldTarget>();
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
  return { over, target: (key: string, t: DropTarget | HoldTarget): { "data-drop": string; id?: undefined } => { const id = own.current + key; targets.set(id, t); return { "data-drop": id }; } };
}

interface Under { id: string; el: HTMLElement; says: string | null; t?: DropTarget; run?: () => (() => void) | void }
/** The target under the pointer that takes the thing: the innermost first, then what lies around it, up to a place to rest on. */
function under(d: Dragged, { view, e }: Over): Under | null {
  for (let el = view.document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-drop]"); el; el = el.parentElement?.closest<HTMLElement>("[data-drop]")) {
    const id = el.dataset.drop!, t = targets.get(id);
    if (!t) continue;
    if ("hold" in t) { const h = t.hold(d, el); return { id, el, says: h?.says ?? null, run: h?.run }; }
    const says = t.takes(d, modeOf(e), e, el);
    if (says) return { id, t, el, says };
  }
  return null;
}

/** The thing over the targets of the pages it may go to: tells them as the pointer moves, and the one under the release takes it. `changed`: resting did something, so what the label says may be another. */
function carry(from: Element, d: Dragged, changed?: () => void) {
  const home = viewOf(from), ends: (() => void)[] = [];
  let at: Under | null = null, rest = 0, rested = false;
  const over = () => { to(null, null); for (const end of ends.splice(0)) end(); };
  const to = (next: typeof at, e: PointerEvent | null) => {
    if (at?.id !== next?.id) {
      at?.t?.onOver?.(d, null, at.el);
      for (const hear of watchers) hear(next?.id ?? null);
      home.clearTimeout(rest); rested = false;
      if (next?.run) rest = home.setTimeout(() => { rested = true; const end = at?.run?.(); if (end) ends.push(end); changed?.(); }, HOLD_MS);
    }
    at = next;
    if (next && e) next.t?.onOver?.(d, e, next.el);
  };
  return {
    /** What a drop there does; null: nothing takes it. */
    move: (m: PointerEvent): string | null => { const over = across(home, m); to(under(d, over), over.e); return rested ? null : at?.says ?? null; },
    drop: (u: PointerEvent) => { const on = across(home, u), hit = under(d, on); over(); if (!hit?.t) return false; if (on.view !== home) arrived(on.view); hit.t.onDrop(d, on.e, hit.el, modeOf(on.e)); return true; },
    leave: over,
  };
}

/**
 * Starts dragging a thing onto targets, from the `onPointerDown` of what stands for it. `what` is asked once the drag
 * begins (null: nothing to drag). It goes on in another OS window (`across`): the card is drawn there, and what lies there
 * takes it. Under it hangs the label with what a drop does, which follows the keys too (`modeOf`). The browser's own drag and drop is only for files coming in from the computer.
 */
export function dragThing(e: PointerEvent, what: () => Dragged | null, onEnd?: () => void) {
  if (!mayDrag(e)) return;
  const el = e.currentTarget as Element, doc = el.ownerDocument, home = viewOf(el);
  let ride: ReturnType<typeof carry> | null = null, thing: Dragged | null = null, card: HTMLElement | null = null, last: PointerEvent = e, at: Over = { view: home, e }, stopScroll = () => {}, said: string | null | undefined;
  const follow = () => {
    if (!ride || !card) return;
    const says = ride.move(last);
    setDragCursor(doc.documentElement, says ? "grabbing" : "no");
    if (says !== said) { said = says; render(<><DragCard {...thing!.card} /><DragLabel says={says} /></>, card); }
    const to = hangAt({ x: at.e.clientX, y: at.e.clientY }, { w: card.offsetWidth, h: card.offsetHeight }, { w: at.view.innerWidth, h: at.view.innerHeight });
    card.style.left = `${to.x}px`; card.style.top = `${to.y}px`;
  };
  startDrag(e, {
    start: () => {
      const d = thing = what();
      if (!d) return false;
      ride = carry(el, d, follow);
      card = doc.createElement("div");
      card.className = "oc-dragcard-at";
      layerOf(el).append(card);
      stopScroll = autoScroll(home, () => {
        const last = at.e, on = at.view.document.elementFromPoint(last.clientX, last.clientY);
        return (["x", "y"] as const).flatMap((axis) => {
          const box = scrollerOf(on, axis), r = box?.getBoundingClientRect(), x = axis === "x";
          const by = r ? edgeSpeed(x ? last.clientX : last.clientY, x ? r.left : r.top, x ? r.right : r.bottom) : 0;
          return box && by ? [{ el: box, x: x ? by : 0, y: x ? 0 : by }] : [];
        });
      }, follow);
    },
    move: (m) => {
      const to = across(home, m);
      if (to.view !== at.view) (to.view === home ? layerOf(el) : to.view.document.body).append(card!);
      last = m; at = to; follow();
    },
    keys: (m) => { last = m; at = across(home, m); follow(); },
    drop: (u) => { ride!.drop(u); },
    cancel: () => ride!.leave(),
    end: () => { stopScroll(); if (card) { render(null, card); card.remove(); } onEnd?.(); },
  });
}

/** A sorted item that can also be dragged onto targets (`useSort`'s `out`): `what` is the thing item `i` stands for, null when it stays in its list. */
export function ontoTargets(from: () => Element | null, what: (i: number) => Dragged | null): SortOut {
  let ride: ReturnType<typeof carry> | null = null;
  const of = (i: number) => { const el = from(), d = ride || !el ? null : what(i); if (el && d) ride = carry(el, d); return ride; };
  return { over: (i, e) => of(i)?.move(e) ?? undefined, drop: (i, e) => of(i)?.drop(e) ?? false, card: (i) => { const d = what(i); return d && <DragCard {...d.card} />; }, end: () => { ride?.leave(); ride = null; } };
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
