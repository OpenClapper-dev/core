import { createContext, type ComponentChildren, type JSX, type RefObject } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { useView, ViewContext } from "../core/view";
import { across, type Over } from "../drag/across";
import { layerOf, setDragCursor, viewOf } from "../drag/session";
import { useSort, type SortOut } from "../drag/useSort";
import { cx } from "../util";
import { ResizablePanel } from "./ResizablePanel";
import { useStepBack } from "../overlays/stepBack";
import { SHUT, sheetShare, type DockSheets } from "./sheets.ts";
import { dragBorder } from "./useGrip";

export type DockZone = "left" | "right" | "top" | "bottom";
/** One place for panels: a single panel, or several as tabs. Collapsed, only its head shows. */
export interface DockGroup { tabs: string[]; active?: string; collapsed?: boolean; /** A fit place the user resized: its length along the split in px. Without it the place is as big as its content. */ px?: number }
/** Places beside each other (row) or above each other (col), with their shares of the room. */
export interface DockSplit { dir: "row" | "col"; kids: DockNode[]; sizes?: number[] }
export type DockNode = DockGroup | DockSplit;
/** Where every panel of a window sits: left and right of the middle, above and below it. */
export type DockLayout = Partial<Record<DockZone, DockNode | null>> & { /** The side opened last: the one that stays open where there is room for one only (`oneSide`). */ front?: DockSide; /** The panels that are hidden: nothing of them shows, and their places are kept for when they are back. */ hidden?: string[] };
export type DockSide = "left" | "right";
export interface DockPanel { id: string; title: string; icon?: IconName; /** The panel's own controls: a row inside the panel, under the head. The head carries only the tabs and the collapse button. */ actions?: ComponentChildren; body: ComponentChildren; /** Needs little room (a strip of tools): its place is only as big as its content, a rail at a side or beside another panel, a bar above or below one. */ slim?: boolean; /** A few settings: as big as its content along its split until its border is dragged (a double-click on the border returns it to its content), but otherwise a whole panel (name, collapse); the others share the rest. */ fit?: boolean; /** A list to look through: as a sheet (`sheets`) it opens taller. */ tall?: boolean }
type Side = "left" | "right" | "top" | "bottom" | "center";
type Target = { zone: DockZone } | { panel: string; side: Side } | { tab: string; before: boolean };

const ZONES: DockZone[] = ["left", "right", "top", "bottom"];
/** The zones that lie along the middle: their panels stand side by side, and folded they are a bar. */
const flat = (z: DockZone) => z === "top" || z === "bottom";
const isGroup = (n: DockNode): n is DockGroup => "tabs" in n;
const groupsOf = (n: DockNode | null | undefined): DockGroup[] => (!n ? [] : isGroup(n) ? [n] : n.kids.flatMap(groupsOf));
const holds = (n: DockNode, id: string) => groupsOf(n).some((g) => g.tabs.includes(id));
const keep = (n: DockNode | null | undefined, ok: (id: string) => boolean): DockNode | null => {
  if (!n) return null;
  if (isGroup(n)) { const tabs = n.tabs.filter(ok); return tabs.length ? { ...n, tabs, active: n.active && tabs.includes(n.active) ? n.active : tabs[0] } : null; }
  const kept = n.kids.map((k, i) => [keep(k, ok), n.sizes?.[i] ?? 1] as const).filter((k): k is readonly [DockNode, number] => !!k[0]);
  return kept.length === 0 ? null : kept.length === 1 ? kept[0][0] : { ...n, kids: kept.map((k) => k[0]), sizes: kept.map((k) => k[1]) };
};
const put = (n: DockNode, target: string, id: string, side: Side): DockNode => {
  const dir = side === "left" || side === "right" ? "row" : "col", before = side === "left" || side === "top";
  if (isGroup(n)) {
    if (!n.tabs.includes(target)) return n;
    if (side === "center") return { ...n, tabs: [...n.tabs, id], active: id, collapsed: false };
    return { dir, kids: before ? [{ tabs: [id] }, n] : [n, { tabs: [id] }] };
  }
  const i = n.kids.findIndex((k) => isGroup(k) && k.tabs.includes(target));
  if (i >= 0 && side !== "center" && n.dir === dir) { const kids = [...n.kids], sizes = n.kids.map((_, k) => n.sizes?.[k] ?? 1); kids.splice(before ? i : i + 1, 0, { tabs: [id] }); sizes.splice(before ? i : i + 1, 0, sizes[i]); return { ...n, kids, sizes }; }
  return { ...n, kids: n.kids.map((k) => put(k, target, id, side)) };
};
const mapGroups = (n: DockNode | null | undefined, fn: (g: DockGroup) => DockGroup): DockNode | null => (!n ? null : isGroup(n) ? fn(n) : { ...n, kids: n.kids.map((k) => mapGroups(k, fn)!) });
const each = (l: DockLayout, fn: (n: DockNode | null | undefined) => DockNode | null): DockLayout => ({ left: fn(l.left), right: fn(l.right), top: fn(l.top), bottom: fn(l.bottom), ...(l.front ? { front: l.front } : {}), ...(l.hidden?.length ? { hidden: l.hidden } : {}) });
/** The side a panel stands at, if it stands at one. */
const sideOf = (l: DockLayout, id: string): DockSide | undefined => (["left", "right"] as const).find((z) => l[z] && holds(l[z], id));
const fronted = (l: DockLayout, id: string): DockLayout => { const front = sideOf(l, id); return front ? { ...l, front } : l; };

/** The layout with a panel taken from where it was and put into a zone, next to another panel, or into its tabs. */
export function dockMove(l: DockLayout, id: string, to: Target): DockLayout {
  const out = each(l, (n) => keep(n, (x) => x !== id));
  if ("zone" in to) { const z = out[to.zone]; out[to.zone] = z ? { dir: flat(to.zone) ? "row" : "col", kids: [z, { tabs: [id] }] } : { tabs: [id] }; return out; }
  // Next to a tab: into that row of tabs, before or after it. This also reorders the tabs of one place.
  if ("tab" in to) return to.tab === id ? l : each(out, (n) => mapGroups(n, (g) => { const i = g.tabs.indexOf(to.tab); if (i < 0) return g; const tabs = [...g.tabs]; tabs.splice(to.before ? i : i + 1, 0, id); return { ...g, tabs, active: id, collapsed: false }; }));
  if (to.panel === id) return l;
  return each(out, (n) => (n ? put(n, to.panel, id, to.side) : null));
}
/** Which panel a layout was made to show: one that is detached has no place in it, and its window comes to the front instead. */
const asked = new WeakMap<DockLayout, string>();
/** The layout with a panel brought to the front of its tabs, and its place opened unless `open` is false. One that was hidden is back. */
export const dockShow = (l: DockLayout, id: string, open = true): DockLayout => {
  const out = each(l, (n) => mapGroups(n, (g) => (g.tabs.includes(id) ? { ...g, active: id, collapsed: open ? false : g.collapsed } : g)));
  if (out.hidden) out.hidden = out.hidden.filter((x) => x !== id);
  if (!open) return out;
  const shown = fronted(out, id);
  asked.set(shown, id);
  return shown;
};
/** The layout with the place of a panel collapsed or opened. */
export const dockCollapse = (l: DockLayout, id: string, collapsed: boolean): DockLayout => each(l, (n) => mapGroups(n, (g) => (g.tabs.includes(id) ? { ...g, collapsed } : g)));
/** The layout with a panel hidden: gone from the window, wherever it stands. `dockShow` brings it back. */
export const dockHide = (l: DockLayout, id: string): DockLayout => ({ ...l, hidden: [...(l.hidden ?? []).filter((x) => x !== id), id] });
export const dockHidden = (l: DockLayout, id: string): boolean => !!l.hidden?.includes(id);
/** Whether a panel can be seen right now: in front of its tabs, in a place that is open. */
export const dockShown = (l: DockLayout, id: string) => !dockHidden(l, id) && ZONES.some((z) => groupsOf(l[z]).some((g) => { if (g.collapsed) return false; const tabs = g.tabs.filter((t) => !dockHidden(l, t)); return (g.active && tabs.includes(g.active) ? g.active : tabs[0]) === id; }));

/** The layout with one of these panels open and the others folded, or all of them folded (null). */
const dockOnly = (l: DockLayout, among: readonly DockPanel[], id: string | null): DockLayout => { const shut = among.reduce((x, p) => dockCollapse(x, p.id, true), l); return id === null ? shut : dockShow(shut, id); };

/** The ids of every panel a layout places, for whoever keeps one to see whether it still fits the app's panels. */
export const dockPanels = (l: DockLayout): string[] => ZONES.flatMap((z) => groupsOf(l[z]).flatMap((g) => g.tabs));

// ---------- Panels that stand elsewhere (#567) ----------

/** Where a detached panel is drawn. */
export interface PanelPlace { el: HTMLElement; view: Window & typeof globalThis }
/** How a dock takes back a panel that is dragged over it from outside: `aim` shows where it would go and says whether it would, `null` when it left; `land` puts it there. */
export interface DockTaker { aim: (id: string, over: Over | null) => boolean; land: (id: string, over: Over) => boolean }
/**
 * What a window manager offers the docks of a window: a panel may leave its dock and stand in a window of its own. The
 * panel is still drawn by its dock, with all its app knows, only elsewhere; the layout keeps its place for when it is back.
 */
export interface PanelsOut {
  /** The panels that are detached, by id, with where they are drawn (null: not there yet). */
  out: ReadonlyMap<string, PanelPlace | null>;
  /** `over`: where it was dropped, held by its title bar there; `at`: where its corner goes, in px of its page. */
  detach: (p: { id: string; title: string }, size: { w: number; h: number }, to: { over: Over } | { at: { x: number; y: number } }) => void;
  /** Back into the dock. */
  dock: (id: string) => void;
  /** It was asked for: its window comes to the front. */
  show: (id: string) => void;
  /** The panels a dock has now, with their titles, and how it takes one back; the answer ends it. */
  draws: (panels: { id: string; title: string }[], taker: DockTaker) => () => void;
}
export const PanelsOutContext = createContext<PanelsOut | null>(null);
/** A dock inside another one's middle has panels of its own, also where they are called the same. */
const inner = (o: PanelsOut): PanelsOut => {
  const p = "inner.", own = (id: string) => p + id;
  return {
    out: new Map([...o.out].filter(([id]) => id.startsWith(p)).map(([id, at]) => [id.slice(p.length), at])),
    detach: (x, size, to) => o.detach({ ...x, id: own(x.id) }, size, to), dock: (id) => o.dock(own(id)), show: (id) => o.show(own(id)),
    draws: (list, t) => o.draws(list.map((x) => ({ ...x, id: own(x.id) })), { aim: (id, over) => t.aim(id.slice(p.length), over), land: (id, over) => t.land(id.slice(p.length), over) }),
  };
};

/**
 * Panels around the middle of a window that the user arranges: drag a panel's tab onto a half of another panel to sit
 * beside, above or below it, onto its middle to share it as tabs, or onto an empty edge of the window. Panels of one
 * place share it by dragging the border between them; a place collapses to its head. Where a window manager offers it
 * (`PanelsOutContext`), a panel dragged out of the window, or detached with the button in its head, stands in a window of its own.
 */
export interface DockProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "children"> {
  panels: DockPanel[];
  layout: DockLayout;
  onLayoutChange: (l: DockLayout) => void;
  /** The zones to draw; the others keep their panels out of sight (while a tool takes the window, say). */
  zones?: DockZone[];
  /** Starting size of each zone in px. */
  zoneSizes?: Partial<Record<DockZone, number>>;
  /**
   * For a window whose side panels are wide: while it is too narrow for both of them, only the one opened last is open,
   * the other folds to its rail. The layout keeps both, so they are back once there is room. A number: the width in px the
   * middle needs (a table with fixed columns), else a little.
   */
  oneSide?: boolean | number;
  /** The panels folded for want of room though the layout has them open (`oneSide`), told whenever that changes: `dockShown` does not know it. */
  onSqueezed?: (panels: string[]) => void;
  /**
   * On a small screen (`sheetsFor`): no panel stands at a side. The slim ones are a strip, the others a row of buttons that
   * open one panel at a time as a sheet, and the middle keeps the rest. Which one is open is the layout's: `dockShow`.
   */
  sheets?: DockSheets;
  /** The middle: what the panels are about. */
  children?: ComponentChildren;
}

/** Where a dragged panel would go outside its own row of tabs, and the box that shows it. */
interface Drag { id: string; to: Target | null; box: [number, number, number, number] | null; layer: Element; /** Outside its window: it becomes a window of its own. */ out?: boolean; /** It is a detached panel's window that is dragged over its dock: it has no label that says what a drop does. */ aimed?: boolean }

/**
 * The tabs of one place. Within their row they are reordered like any list (`useSort`); a tab dragged out of the row is
 * a panel on its way elsewhere, which the Dock decides (`out`).
 */
function DockTabs({ tabs, active, byId, slim, folded, rail, out, onOrder, onOpen, gripKey }: { tabs: string[]; active: string; byId: ReadonlyMap<string, DockPanel>; slim: boolean; folded: boolean; rail: boolean; out: (id: string) => Pick<SortOut, "over" | "drop" | "end">; onOrder: (from: number, to: number) => void; onOpen: (id: string) => void; gripKey: (id: string) => (e: JSX.TargetedKeyboardEvent<HTMLElement>) => void }) {
  const sort = useSort(rail ? "y" : "x", onOrder, { over: (i, e) => out(tabs[i]).over(i, e), drop: (i, e) => out(tabs[i]).drop(i, e), end: () => out("").end?.() });
  return (
    <span className={cx("oc-dock__tabs", tabs.length > 1 && "is-many")} role="tablist">
      {tabs.map((t, i) => {
        const p = byId.get(t)!;
        // Two areas: the grip moves the panel, the name is only clicked. A slim panel shows the grip alone.
        return (
          <span key={t} data-sort data-dock-tab={t} className={cx("oc-dock__tabwrap", t === active && "is-active")} style={sort.style(i)}>
            <i role="button" tabIndex={0} aria-label={`Move ${p.title}`} aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Enter" className="oc-dock__grip" title="Drag to move the panel" onPointerDown={sort.start(i)} onKeyDown={(e) => { sort.keys(i)(e); if (!e.defaultPrevented) gripKey(t)(e); }}><Icon name="grip" size={12} /></i>
            {!slim && <button type="button" role="tab" aria-selected={t === active} className="oc-dock__tab" title={folded ? `Open ${p.title}` : p.title} onClick={() => onOpen(t)}>{p.icon && <Icon name={p.icon} />}<span>{p.title}</span></button>}
          </span>
        );
      })}
      {sort.ghost((i) => { const p = byId.get(tabs[i]); return p && <span className="oc-dock__lifted"><Icon name="grip" size={12} />{p.icon && <Icon name={p.icon} />}{p.title}</span>; })}
    </span>
  );
}

/** The width the middle keeps between two open sides, in px, unless the window says (`oneSide`). */
const MIDDLE = 200;
/** The width of an element, followed as it changes; 0 until it is measured. */
function useWidth(ref: RefObject<HTMLElement>, on: boolean): number {
  const [width, setWidth] = useState(0), view = useView();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!on || !el) return;
    const read = () => setWidth(el.clientWidth), watch = new view.ResizeObserver(read);
    read(); watch.observe(el);
    return () => watch.disconnect();
  }, [on, view]);
  return width;
}

/** How tall a sheet opens, as a share of the window. */
const SHEET = 0.5, TALL = 0.72;
/** The panels of a small screen, after the middle: the open one, the strip of tools, the buttons. */
function Sheets({ panels, layout, onLayoutChange, sheets, root }: Pick<DockProps, "panels" | "layout" | "onLayoutChange"> & { sheets: DockSheets; root: RefObject<HTMLDivElement> }) {
  const slim = panels.filter((p) => p.slim), rest = panels.filter((p) => !p.slim), below = sheets === "below";
  const open = rest.find((p) => dockShown(layout, p.id)), show = (id: string | null) => onLayoutChange(dockOnly(layout, rest, id));
  useStepBack(open && (() => show(null)));
  const [shares, setShares] = useState<Record<string, number>>({}), sheet = useRef<HTMLElement>(null);
  const share = open ? shares[open.id] ?? (open.tall ? TALL : SHEET) : 0, set = (to: number) => setShares((was) => ({ ...was, [open!.id]: to }));
  const pull = (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    const size = sheet.current!.offsetHeight, whole = root.current!.clientHeight, from = share;
    let now = size;
    dragBorder(e, true, { move: (d) => { now = size - d; set(sheetShare(now, whole)); }, drop: () => { if (now < whole * SHUT) { set(from); show(null); } }, cancel: () => set(from) });
  };
  return (
    <>
      {open && (
        <section key="sheet" ref={sheet} className="oc-dock__sheet" aria-label={open.title} style={below ? { flexBasis: `${share * 100}%` } : undefined}>
          <header className="oc-dock__sheethead">
            {below && <button type="button" role="separator" aria-orientation="horizontal" aria-label={`Resize ${open.title}`} className="oc-dock__pull" onPointerDown={pull}
              onKeyDown={(e) => { const d = e.key === "ArrowUp" ? 0.05 : e.key === "ArrowDown" ? -0.05 : 0; if (d) { e.preventDefault(); set(sheetShare(share + d, 1)); } }} />}
            {open.icon && <Icon name={open.icon} />}<strong>{open.title}</strong>
            <button type="button" className="oc-dock__fold" aria-label={`Close ${open.title}`} title="Close" onClick={() => show(null)}><Icon name="close" /></button>
          </header>
          {open.actions != null && <div className="oc-dock__actions">{open.actions}</div>}
          <div key={open.id} className="oc-dock__body">{open.body}</div>
        </section>
      )}
      {slim.length > 0 && <div key="strip" className="oc-dock__strip">{slim.map((p) => <div key={p.id}>{p.body}</div>)}</div>}
      <div key="buttons" className="oc-dock__buttons" role="toolbar" aria-label="Panels">
        {rest.map((p) => <button key={p.id} type="button" aria-expanded={p === open} className={cx("oc-dock__button", p === open && "is-open")} onClick={() => show(p === open ? null : p.id)}>{p.icon && <Icon name={p.icon} />}<span>{p.title}</span></button>)}
      </div>
    </>
  );
}

export function Dock({ panels: all, layout, onLayoutChange, zones = ZONES, zoneSizes, oneSide = false, onSqueezed, sheets, children, className, ...rest }: DockProps) {
  const root = useRef<HTMLDivElement>(null), panels = all.filter((p) => !dockHidden(layout, p.id));
  const width = useWidth(root, !!oneSide);
  /** How wide each side was when it was last open. */
  const wide = useRef({ left: zoneSizes?.left ?? 260, right: zoneSizes?.right ?? 320 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const outside = useContext(PanelsOutContext), isOut = (id: string) => !!outside?.out.has(id);
  const byId = new Map(panels.map((p) => [p.id, p]));
  const slimOf = (g: DockGroup) => g.tabs.every((t) => byId.get(t)?.slim);
  const kept = (z: DockZone) => (zones.includes(z) ? keep(layout[z], (id) => byId.has(id) && !isOut(id)) : null);
  const isOpen = (z: DockZone) => groupsOf(kept(z)).some((g) => !g.collapsed && !slimOf(g));
  const folded = (n: DockNode | null | undefined) => mapGroups(n, (g) => (slimOf(g) ? g : { ...g, collapsed: true }));
  /** The side that is folded for want of room, though the layout has it open. */
  const shut: DockSide | null = oneSide && width > 0 && isOpen("left") && isOpen("right") && wide.current.left + wide.current.right + (typeof oneSide === "number" ? oneSide : MIDDLE) > width ? (layout.front === "right" ? "left" : "right") : null;
  const squeezed = shut ? groupsOf(kept(shut)).filter((g) => !g.collapsed).flatMap((g) => g.tabs).join("|") : "";
  useEffect(() => { onSqueezed?.(squeezed ? squeezed.split("|") : []); }, [squeezed]);
  const shown = (z: DockZone) => (z === shut ? folded(kept(z)) : kept(z));
  useLayoutEffect(() => {
    if (!oneSide) return;
    for (const z of ["left", "right"] as const) { const el = root.current?.querySelector<HTMLElement>(`:scope > .oc-dock__zone--${z}:not(.is-min)`); if (el) wide.current[z] = el.offsetWidth; }
  });
  const fitOf = (g: DockGroup) => !g.collapsed && !!byId.get(g.active && g.tabs.includes(g.active) ? g.active : g.tabs[0])?.fit;
  const patch = (id: string, c: Partial<DockGroup>) => {
    let next = each(layout, (n) => mapGroups(n, (g) => (g.tabs.includes(id) ? { ...g, ...c } : g)));
    const side = sideOf(layout, id);
    if (c.collapsed === false) next = fronted(next, id);
    // Folding the one open side must not open the other in its place.
    if (c.collapsed && shut && side && side !== shut) next = { ...next, [shut]: folded(next[shut]) };
    onLayoutChange(next);
  };

  /** With a grip focused: ← → ↑ ↓ put the panel at that edge, Enter folds or opens its place (Alt with an arrow is the row's own, `useSort`). Focus follows the panel. */
  const gripKey = (id: string) => (e: JSX.TargetedKeyboardEvent<HTMLElement>) => {
    const zone: DockZone | null = e.key === "ArrowLeft" ? "left" : e.key === "ArrowRight" ? "right" : e.key === "ArrowUp" ? "top" : e.key === "ArrowDown" ? "bottom" : null;
    const fold = e.key === "Enter" || e.key === " ";
    if (e.altKey || ((!zone || !zones.includes(zone)) && !fold)) return;
    e.preventDefault(); e.stopPropagation();
    if (zone) { if (!holds(layout[zone] ?? { tabs: [] }, id)) onLayoutChange(dockMove(layout, id, { zone })); }
    else if (!byId.get(id)?.slim) { const g = ZONES.flatMap((z) => groupsOf(layout[z])).find((x) => x.tabs.includes(id)); patch(id, { active: id, collapsed: !g?.collapsed && (!shut || sideOf(layout, id) !== shut) }); }
    viewOf(root.current!).requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-dock-tab="${id}"] .oc-dock__grip`)?.focus());
  };

  /** Where panel `id` would go for a pointer there; null in its own row of tabs, which is reordered like a list. */
  const targetAt = (id: string, m: PointerEvent): Pick<Drag, "to" | "box" | "out"> | null => {
    const dock = root.current!, home = viewOf(dock), frame = dock.closest(".oc-window"), el = dock.ownerDocument.elementFromPoint(m.clientX, m.clientY), mine = (x: HTMLElement | null | undefined) => (x?.closest(".oc-dock") === dock ? x : null);
    if (outside && !isOut(id) && (across(home, m).view !== home || (el && frame && !frame.contains(el)))) return { to: null, box: null, out: true };
    const edge = mine(el?.closest<HTMLElement>("[data-dock-zone]")), group = mine(el?.closest<HTMLElement>("[data-dock-group]")), over = mine(el?.closest<HTMLElement>("[data-dock-tab]")), onHead = !!el?.closest(".oc-dock__head");
    if (edge) { const r = edge.getBoundingClientRect(); return { to: { zone: edge.dataset.dockZone as DockZone }, box: [r.left, r.top, r.width, r.height] }; }
    const tabs = group?.dataset.dockGroup!.split(" ");
    if (group && onHead && tabs!.includes(id)) return null;
    if (over && over.dataset.dockTab !== id && !over.closest(".is-slim")) {
      // Over a tab of another place: the dragged panel goes before or after it, shown as a line between the tabs.
      const r = over.getBoundingClientRect(), upright = !!over.closest(".is-rail"), before = upright ? m.clientY < r.top + r.height / 2 : m.clientX < r.left + r.width / 2;
      return { to: { tab: over.dataset.dockTab!, before }, box: upright ? [r.left, (before ? r.top : r.bottom) - 2, r.width, 4] : [(before ? r.left : r.right) - 2, r.top, 4, r.height] };
    }
    // The panel it lands next to: any tab of that place but the dragged one.
    const other = tabs?.find((t) => t !== id);
    if (!group || !other) return { to: null, box: null };
    const r = group.getBoundingClientRect(), x = (m.clientX - r.left) / r.width, y = (m.clientY - r.top) / r.height;
    const side: Side = onHead || (x > 0.25 && x < 0.75 && y > 0.25 && y < 0.75) ? "center" : ([["left", x], ["right", 1 - x], ["top", y], ["bottom", 1 - y]] as [Side, number][]).sort((p, q) => p[1] - q[1])[0][0];
    return { to: { panel: other, side }, box: side === "center" ? [r.left, r.top, r.width, r.height] : side === "left" ? [r.left, r.top, r.width / 2, r.height] : side === "right" ? [r.left + r.width / 2, r.top, r.width / 2, r.height] : side === "top" ? [r.left, r.top, r.width, r.height / 2] : [r.left, r.top + r.height / 2, r.width, r.height / 2] };
  };
  /** What a drop there does, for the drag's label; null: nothing. */
  const saysOf = ({ to, out }: Pick<Drag, "to" | "out">): string | null => {
    if (out) return "Detach";
    if (!to) return null;
    if ("zone" in to) return `Move to the ${to.zone}`;
    if ("tab" in to) return "Move here";
    const by = byId.get(to.panel)?.title ?? "";
    return to.side === "center" ? `Move into the tabs of ${by}` : to.side === "top" ? `Move above ${by}` : to.side === "bottom" ? `Move below ${by}` : `Move beside ${by}`;
  };
  const leave = (id: string) => ({
    over: (_: number, m: PointerEvent) => { const at = targetAt(id, m); setDragCursor(root.current!, at && !at.to && !at.out ? "no" : "grabbing"); const box = at?.box ?? null;
      // The panels are drawn again only when the place changes, not for every pixel.
      setDrag((d) => (d?.id === id && String(d.box) === String(box) && d.out === at?.out ? d : { id, to: at?.to ?? null, box, layer: layerOf(root.current!), out: at?.out })); return at ? saysOf(at) : undefined; },
    drop: (_: number, m: PointerEvent) => { const at = targetAt(id, m); if (at?.out) detach(id, across(viewOf(root.current!), m)); else if (at?.to) onLayoutChange(dockMove(layout, id, at.to)); return !!at; },
    end: () => setDrag(null),
  });
  /** Takes a panel out into a window of its own, as large as it is here (a folded one: as it would open). */
  const detach = (id: string, over?: Over) => {
    const p = byId.get(id)!, group = root.current!.querySelector<HTMLElement>(`[data-dock-group~="${id}"]`), r = group?.getBoundingClientRect(), folded = !group || group.classList.contains("is-collapsed");
    outside!.detach({ id, title: p.title }, p.slim ? { w: 320, h: 96 } : folded || !r ? { w: 360, h: 480 } : { w: Math.max(280, r.width), h: Math.max(200, r.height) }, over ? { over } : { at: { x: (r?.left ?? 0) + 16, y: (r?.top ?? 0) + 16 } });
    // Open in its place for when it is back.
    if (!dockShown(layout, id)) onLayoutChange(dockShow(layout, id));
  };
  const latest = useRef<DockTaker>(null!);
  latest.current = {
    aim: (id, over) => {
      const here = over && over.view === viewOf(root.current!) ? targetAt(id, over.e) : null;
      setDrag((d) => (!over || over.view !== viewOf(root.current!) ? null : d?.id === id && String(d.box) === String(here?.box ?? null) ? d : { id, to: here?.to ?? null, box: here?.box ?? null, layer: layerOf(root.current!), aimed: true }));
      return !!here?.to;
    },
    land: (id, over) => { const at = over.view === viewOf(root.current!) ? targetAt(id, over.e) : null; setDrag(null); if (at?.to) onLayoutChange(dockMove(layout, id, at.to)); return !!at?.to; },
  };
  const names = panels.map((p) => `${p.id}\n${p.title}`).join("\n");
  useEffect(() => (sheets ? undefined : outside?.draws(panels.map(({ id, title }) => ({ id, title })), { aim: (id, over) => latest.current.aim(id, over), land: (id, over) => latest.current.land(id, over) })), [names, !!sheets, !!outside]);
  useEffect(() => { const id = asked.get(layout); if (id && isOut(id)) outside!.show(id); }, [layout]);
  const deeper = useMemo(() => outside && inner(outside), [outside]);

  /** Dragging the border between two places of a split moves room from one to the other. */
  const share = (a: DockNode, b: DockNode, dir: "row" | "col") => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    const bar = e.currentTarget, prev = bar.previousElementSibling!.getBoundingClientRect(), next = bar.nextElementSibling!.getBoundingClientRect();
    const pa = dir === "row" ? prev.width : prev.height, pb = dir === "row" ? next.width : next.height;
    const ida = groupsOf(a)[0].tabs[0], idb = groupsOf(b)[0].tabs[0];
    // A fit place has no share of the room: it takes the length it is dragged to, the other place the rest.
    const fa = isGroup(a) && fitOf(a), fb = !fa && isGroup(b) && fitOf(b);
    const move = (d: number) => {
      const na = Math.max(64, Math.min(pa + pb - 64, pa + d));
      if (fa || fb) { const id = fa ? ida : idb, px = Math.round(fa ? na : pa + pb - na); onLayoutChange(each(layout, (n) => mapGroups(n, (g) => (g.tabs.includes(id) ? { ...g, px } : g)))); return; }
      const set = (n: DockNode | null | undefined): DockNode | null => {
        if (!n || isGroup(n)) return n ?? null;
        const i = n.kids.findIndex((k) => holds(k, ida)), j = n.kids.findIndex((k) => holds(k, idb));
        if (i < 0 || j < 0 || i === j) return { ...n, kids: n.kids.map((k) => set(k)!) };
        const sizes = n.kids.map((_, k) => n.sizes?.[k] ?? 1), sum = sizes[i] + sizes[j];
        sizes[i] = (sum * na) / (pa + pb); sizes[j] = sum - sizes[i];
        return { ...n, sizes };
      };
      onLayoutChange(each(layout, set));
    };
    dragBorder(e, dir === "col", { move, cancel: () => onLayoutChange(layout) });
  };

  const draw = (n: DockNode, zone: DockZone, all: boolean, parent?: "row" | "col", size?: number): JSX.Element => {
    if (!isGroup(n)) {
      return (
        <div key={groupsOf(n)[0].tabs[0] + n.dir} className={cx("oc-dock__split", `oc-dock__split--${n.dir}`)} style={size != null ? { flex: `${size} 1 0px` } : undefined}>
          {n.kids.flatMap((k, i) => {
            const prev = n.kids[i - 1], fixedKid = (x: DockNode) => isGroup(x) && (!!x.collapsed || slimOf(x)), fitKid = i > 0 ? [prev, k].find((x): x is DockGroup => isGroup(x) && fitOf(x)) : undefined;
            return [i > 0 && !fixedKid(prev) && !fixedKid(k) && <i key={`bar${i}`} role="separator" aria-orientation={n.dir === "row" ? "vertical" : "horizontal"} className={cx("oc-dock__bar", `oc-dock__bar--${n.dir}`)} title={fitKid ? "Drag to resize, double-click to fit the content" : "Drag to resize"} onPointerDown={share(prev, k, n.dir)} onDblClick={fitKid ? () => patch(fitKid.tabs[0], { px: undefined }) : undefined} />, draw(k, zone, all, n.dir, n.sizes?.[i] ?? 1)];
          })}
        </div>
      );
    }
    const active = n.active && n.tabs.includes(n.active) ? n.active : n.tabs[0], panel = byId.get(active)!;
    // A collapsed place and a slim one take the same shape: a rail where they stand beside something, a bar where they lie above or below.
    const slim = slimOf(n), folded = !!n.collapsed && !slim, fit = !slim && fitOf(n), fixed = folded || slim || fit, rail = (folded || slim) && (all ? !flat(zone) : parent === "row");
    return (
      <section key={n.tabs[0]} data-dock-group={n.tabs.join(" ")} className={cx("oc-dock__group", folded && "is-collapsed", slim && "is-slim", rail && "is-rail", slim && !rail && "is-bar", fit && "is-fit")} style={{ flex: fit && n.px != null ? `0 1 ${n.px}px` : fixed ? "none" : `${size ?? 1} 1 0px` }}>
        <header className="oc-dock__head">
          <DockTabs tabs={n.tabs} active={active} byId={byId} slim={slim} folded={folded} rail={rail} out={leave} gripKey={gripKey} onOpen={(t) => patch(t, { active: t, collapsed: false })}
            onOrder={(from, to) => onLayoutChange(dockMove(layout, n.tabs[from], { tab: n.tabs[to], before: to < from }))} />
          {outside && !folded && !slim && <button type="button" className="oc-dock__fold" aria-label={`Detach ${panel.title}`} title="Detach: a window of its own" onClick={() => detach(active)}><Icon name="external" size={12} /></button>}
          {!folded && !slim && <button type="button" className="oc-dock__fold" aria-label={`Collapse ${panel.title}`} title="Collapse" onClick={() => patch(active, { collapsed: true })}><Icon name="minus" size={12} /></button>}
        </header>
        {!folded && panel.actions != null && <div className="oc-dock__actions">{panel.actions}</div>}
        {!folded && <div className="oc-dock__body">{panel.body}</div>}
      </section>
    );
  };
  const zoneEl = (z: DockZone) => {
    const node = shown(z);
    if (!node) return null;
    const all = groupsOf(node).every((g) => g.collapsed || slimOf(g));
    return <ResizablePanel key={z} side={z} defaultSize={zoneSizes?.[z] ?? (flat(z) ? zoneSizes?.bottom ?? 240 : z === "right" ? 320 : 260)} min={flat(z) ? 96 : 200} max={flat(z) ? 640 : 720} className={cx("oc-dock__zone", `oc-dock__zone--${z}`, all && "is-min")}>{draw(node, z, all)}</ResizablePanel>;
  };
  /** While a panel is dragged, an empty zone shows where it is. */
  const edge = (z: DockZone) => zones.includes(z) && !shown(z) && <div key={z} data-dock-zone={z} className={cx("oc-dock__edge", `oc-dock__edge--${z}`)}><Icon name="plus" size={12} />{z === "bottom" ? "Below" : z === "top" ? "Above" : z === "left" ? "Left" : "Right"}</div>;
  return (
    <div ref={root} className={cx("oc-dock", oneSide && !sheets && "oc-dock--oneside", sheets && `oc-dock--sheets is-${sheets}`, className)} {...rest}>
      {!sheets && zoneEl("left")}
      {/* Keyed: the middle stays the same one when the screen is turned and the panels change their shape. */}
      <div key="mid" className="oc-dock__mid">{!sheets && zoneEl("top")}{drag && !drag.out && edge("top")}<div className="oc-dock__center"><PanelsOutContext.Provider value={deeper}>{children}</PanelsOutContext.Provider></div>{!sheets && zoneEl("bottom")}{drag && !drag.out && edge("bottom")}</div>
      {sheets ? <Sheets key="sheets" panels={panels} layout={layout} onLayoutChange={onLayoutChange} sheets={sheets} root={root} /> : zoneEl("right")}
      {!sheets && panels.map((p) => {
        const at = outside?.out.get(p.id);
        return at && createPortal(<ViewContext.Provider key={p.id} value={at.view}>
          <section className={cx("oc-dock__group", "oc-dock__out", p.slim && "is-slim")} aria-label={p.title}>
            {p.actions != null && <div className="oc-dock__actions">{p.actions}</div>}
            <div className="oc-dock__body">{p.body}</div>
          </section>
        </ViewContext.Provider>, at.el);
      })}
      {drag && !drag.out && (["left", "right"] as DockZone[]).map(edge)}
      {drag && createPortal(<>{drag.box && <div className="oc-dock__drop" style={{ left: drag.box[0], top: drag.box[1], width: drag.box[2], height: drag.box[3] }}>{drag.aimed && drag.to && "side" in drag.to && drag.to.side === "center" && <span>As a tab</span>}</div>}</>, drag.layer)}
    </div>
  );
}
