// The graph of a catalogue: file types as nodes with the properties on them, references as edges, and the two lighter
// edges between properties. It runs: nodes are dragged, the ground pans, Ctrl with the wheel zooms, a row is dragged
// onto another type or into another place, a reference is drawn from a type's port and its end re-plugged; every one of
// these is also an entry of the row's or the type's menu. `force` draws a state without a pointer, for the frames.
import { Fragment, type ComponentChildren, type JSX } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, Button, ContextMenu, cx, DragCard, DragLabel, dragKind, dragThing, entryOf, Icon, Menu, moved, ontoTargets, runEntry, startDrag, useDropTargets, useSort, viewOf, type IconName, type MenuEntry } from "@openclapper/design";
import { FIELD_TYPES } from "@openclapper/model";
import { ANY, FIELD_ICON, fieldLabel, homeOf, isOn, kindOf, TYPES, typeText, type Def } from "./catalogue";
import { arrange, boundsOf, edgesOf, HEAD, linksOf, nodesOf, ROW, type EdgeAt, type Look, type NodeAt, type Pt } from "./layout";

export interface GraphOpts {
  look: Look;
  /** What an edge says besides the property's name. `words`: one or several; `several`: only where it holds several; `mark`: drawn at its end. */
  edgeText: "name" | "words" | "several" | "mark";
  /** The edges "depends on" and "made from": always, only with what is selected or pointed at, or not. */
  light: "always" | "selected" | "never";
  /** A reference to several types leaves as one line. */
  fork: boolean;
  /** A reference to any type points at a node "Any file". */
  anyNode: boolean;
}
export const OPTS: GraphOpts = { look: "compact", edgeText: "several", light: "selected", fork: true, anyNode: false };

/** What the graph changes in the catalogue; the list's form does the same. */
export interface Actions {
  attach: (id: string, type: string) => void;
  detach: (id: string, type: string) => void;
  hide: (id: string, type: string) => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  /** The properties of one type in another order: they share out the places they have in the catalogue. */
  reorder: (ids: string[]) => void;
  /** A new property on a type; a reference when `to` names what it refers to. Gives its id. */
  add: (type: string, field: (typeof FIELD_TYPES)[number], to?: string) => string;
  retarget: (id: string, was: string, to: string) => void;
  target: (id: string, type: string, on: boolean) => void;
}

/** A state drawn without a pointer. Places are named: `row:<type>:<id>`, `head:<type>`, `port:<type>`, `add:<type>` (its + button), `end:<type>:<id>` (where the reference arrives; as the start of a drag: the type it leaves from). */
export interface Force {
  hover?: string; focus?: string; rename?: string;
  /** The node that would take the drop. */
  drop?: string;
  menu?: { at: string; open?: string; cursor?: string };
  /** A drag on its way: the line from where it began, the card with what a drop does, at an offset from a node's corner. */
  ghost?: { from?: string; over: string; dx: number; dy: number; card: { icon: IconName; name: string }; says: string | null; /** The row leaves its place and those it passes make room, up to this one. */ sort?: { type: string; id: string; to: string } };
}

export interface View { zoom: number; x: number; y: number }
export interface GraphProps {
  defs: readonly Def[]; opts: GraphOpts; act: Actions;
  sel: string | null; onSel: (id: string | null) => void;
  folded: ReadonlySet<string>; onFold: (type: string) => void;
  section: string | null; empties: boolean;
  /** Where nodes were dragged to; the others stand where Arrange puts them. */
  pos: Readonly<Record<string, Pt>>; onPos: (pos: Record<string, Pt>) => void;
  /** null: everything fitted into the ground. */
  view: View | null; onView: (v: View | null) => void;
  force?: Force;
  /** Counts up with every "Arrange": all nodes are laid out afresh. */
  arranged?: number;
  /** Filled with the way to zoom, for a menu outside the graph. */
  zoomBy?: { current: ((by: number) => void) | null };
}

/** A named place in its parts; an id may have colons of its own. */
const named = (name: string) => { const [what, type, ...id] = name.split(":"); return { what, type, id: id.join(":") }; };

const PROP = dragKind<{ id: string; from: string }>("pg-property"), REF = dragKind<{ from: string }>("pg-reference"), END = dragKind<{ id: string; was: string }>("pg-end");
const lower = (type: string) => kindOf(type).plural.toLowerCase();

/** What an edge's label says. */
function edgeText(e: EdgeAt, how: GraphOpts["edgeText"]): string {
  if (e.kind === "dep") return "depends on";
  if (e.kind === "made") return "made from";
  const many = e.def.def.many, count = how === "words" ? (many ? " · several" : " · one") : how === "several" && many ? " · several" : "";
  return e.to === ANY && !e.ends.length ? `any file${count}` : `${e.def.name}${count}`;
}

/** A row's menu: everything a drag of it does, and what the form does to it on this type. */
export function rowMenu(d: Def, type: string, defs: readonly Def[], act: Actions, rename: () => void): MenuEntry[] {
  const hidden = d.def.attached.find((a) => a.type === type)?.hidden, own = !!d.def.system, rows = defs.filter((x) => isOn(x, type)).sort((a, b) => a.def.order - b.def.order).map((x) => x.id), at = rows.indexOf(d.id);
  const refer: MenuEntry[] = d.def.field !== "reference" ? [] : [{ id: "refer", label: "Refers to", icon: "link", disabled: own, items: TYPES.map((t) => ({ id: `to-${t}`, label: kindOf(t).plural, checked: !!d.def.targets?.includes(t), run: () => act.target(d.id, t, !d.def.targets?.includes(t)) })) }];
  return [
    { id: "rename", label: "Rename", icon: "edit", kbd: "F2", run: rename },
    { id: "hide", label: hidden ? `Show on ${lower(type)}` : `Hide on ${lower(type)}`, icon: hidden ? "eye" : "eye-off", run: () => act.hide(d.id, type) },
    { separator: true },
    { id: "add", label: "Add to", icon: "plus", items: TYPES.filter((t) => !isOn(d, t)).map((t) => ({ id: `add-${t}`, label: kindOf(t).plural, run: () => act.attach(d.id, t) })) },
    ...refer,
    { separator: true },
    { id: "up", label: "Move up", icon: "arrow-up", kbd: "Alt + ↑", disabled: at <= 0, run: () => act.reorder(moved(rows, at, at - 1)) },
    { id: "down", label: "Move down", icon: "arrow-down", kbd: "Alt + ↓", disabled: at < 0 || at >= rows.length - 1, run: () => act.reorder(moved(rows, at, at + 1)) },
    { separator: true },
    { id: "off", label: `Remove from ${lower(type)}`, icon: "minus", disabled: homeOf(d).includes(type), run: () => act.detach(d.id, type) },
    { id: "delete", label: "Delete", icon: "trash", kbd: "Del", danger: true, disabled: own, run: () => act.remove(d.id) },
  ];
}
/** A type's menu. */
export function nodeMenu(n: Pick<NodeAt, "type" | "folded">, act: Actions, onFold: (type: string) => void, made: (id: string) => void): MenuEntry[] {
  return [
    { id: "new", label: "New property", icon: "plus", items: FIELD_TYPES.map((f) => ({ id: `new-${f}`, label: fieldLabel(f), icon: FIELD_ICON[f], run: () => made(act.add(n.type, f)) })) },
    { id: "ref", label: "New reference to", icon: "link", items: TYPES.map((t) => ({ id: `ref-${t}`, label: kindOf(t).plural, run: () => made(act.add(n.type, "reference", t)) })) },
    { separator: true },
    { id: "fold", label: "Only its references", checked: n.folded, run: () => onFold(n.type) },
  ];
}

interface NodeProps {
  n: NodeAt; defs: readonly Def[]; opts: GraphOpts; act: Actions; zoom: number; sel: string | null; onSel: (id: string | null) => void; onFold: (type: string) => void;
  drop: boolean; target: Record<string, unknown>; force?: Force; lit: ReadonlySet<string>;
  renaming: string | null; setRenaming: (key: string | null) => void;
  onMove: (e: PointerEvent) => void; onNudge: (dx: number, dy: number) => void; onPort: (e: PointerEvent) => void;
  onHover: (key: string | null) => void; onMenu: (at: { x: number; y: number }, items: MenuEntry[], keyboard: boolean) => void;
}

function Node({ n, defs, opts, act, zoom, sel, onSel, onFold, drop, target, force, lit, renaming, setRenaming, onMove, onNudge, onPort, onHover, onMenu }: NodeProps) {
  const k = kindOf(n.type), list = useRef<HTMLDivElement>(null);
  const thing = (i: number) => { const d = n.rows[i].def; return PROP.of({ id: d.id, from: n.type }, { icon: <Icon name={FIELD_ICON[d.def.field]} />, name: d.name }); };
  const sort = useSort("y", (from, to) => act.reorder(moved(n.rows.map((r) => r.def.id), from, to)), ontoTargets(() => list.current, thing));
  /** The list moves its items in px of the screen; inside the zoomed ground they are that much larger or smaller. */
  const shift = (i: number): JSX.CSSProperties | undefined => {
    const s = sort.style(i);
    return s && typeof s.transform === "string" ? { ...s, transform: s.transform.replace(/-?[\d.]+(?=px)/g, (v) => String(Number(v) / zoom)) } : s;
  };
  const forced = force?.ghost?.sort?.type === n.type ? force.ghost.sort : null, fromAt = forced ? n.rows.findIndex((r) => r.def.id === forced.id) : -1, toAt = forced ? n.rows.findIndex((r) => r.def.id === forced.to) : -1;
  const forcedShift = (i: number): JSX.CSSProperties | undefined => (!forced ? undefined : i === fromAt ? { visibility: "hidden" } : i > fromAt && i <= toAt ? { transform: `translateY(${-ROW}px)` } : i < fromAt && i >= toAt ? { transform: `translateY(${ROW}px)` } : undefined);
  const menuAt = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + 24, y: r.bottom - 2 }; };
  const made = (id: string) => { onSel(id); setRenaming(`${n.type}:${id}`); };
  const headKeys = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
    if (e.altKey && by) { e.preventDefault(); e.stopPropagation(); onNudge(by[0], by[1]); }
    else if (e.key === "ArrowDown") { e.preventDefault(); list.current?.querySelector<HTMLElement>(".pg-row")?.focus(); }
    else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); onMenu(menuAt(e.currentTarget), nodeMenu(n, act, onFold, made), true); }
    else if (e.key === "Enter") onFold(n.type);
  };
  const rowKeys = (i: number, d: Def) => (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    if ((e.target as Element).tagName === "INPUT") return;
    sort.keys(i)(e);
    if (e.defaultPrevented) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>(".pg-row") ?? [])];
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); (rows[i + (e.key === "ArrowDown" ? 1 : -1)] ?? (e.key === "ArrowUp" ? list.current?.parentElement?.querySelector<HTMLElement>(".pg-node__head") : null))?.focus(); }
    else if (e.key === "ArrowRight" && d.def.targets?.[0]) { e.preventDefault(); e.currentTarget.closest(".pg-world")?.querySelector<HTMLElement>(`[data-node="${d.def.targets[0]}"] .pg-node__head`)?.focus(); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSel(d.id); }
    else if (e.key === "F2") { e.preventDefault(); setRenaming(`${n.type}:${d.id}`); }
    else if (e.key === "Delete" && !d.def.system) { e.preventDefault(); act.remove(d.id); }
    else if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) { e.preventDefault(); onMenu(menuAt(e.currentTarget), rowMenu(d, n.type, defs, act, () => setRenaming(`${n.type}:${d.id}`)), true); }
  };
  let head = 0;
  return (
    <div className={cx("pg-node", !n.rows.length && !n.more && "pg-node--bare", drop && "is-drop", n.type === ANY && "pg-node--any")} data-node={n.type} style={{ left: n.x, top: n.y, width: n.w, height: n.h }} {...target}>
      <div className={cx("pg-node__head", force?.focus === `head:${n.type}` && "is-focus", force?.hover === `head:${n.type}` && "is-hover")} tabIndex={0} role="group" aria-label={k.plural} onPointerDown={(e) => { if (!(e.target as Element).closest("button, .pg-port")) onMove(e); }} onKeyDown={headKeys}
        onContextMenu={(e) => { e.preventDefault(); onMenu({ x: e.clientX, y: e.clientY }, nodeMenu(n, act, onFold, made), false); }}>
        <AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} />
        <span className="pg-node__name">{k.plural}</span>
        {n.type !== ANY && <>
          {(n.rows.length > 0 || n.more > 0) && <Button size="sm" variant="quiet" icon={n.folded ? "chevron-right" : "chevron-down"} label={n.folded ? "Show all its properties" : "Only its references"} onClick={() => onFold(n.type)} />}
          <Button size="sm" variant="quiet" icon="plus" label={`New property on ${lower(n.type)}`} aria-haspopup="menu" aria-expanded={force?.menu?.at === `add:${n.type}` || undefined} onClick={(e) => onMenu(menuAt(e.currentTarget), entryOf(nodeMenu(n, act, onFold, made), "new")!.items!, e.detail === 0)} />
          <span className={cx("pg-port", (force?.hover === `port:${n.type}` || force?.ghost?.from === `port:${n.type}`) && "is-hover")} role="button" tabIndex={-1} aria-label={`Draw a reference from ${lower(n.type)}`} title="Drag to another type: a new reference" onPointerDown={(e) => { e.stopPropagation(); onPort(e); }} />
        </>}
      </div>
      <div className="pg-node__rows" ref={list}>
        {n.rows.map((r, i) => {
          const d = r.def, key = `${n.type}:${d.id}`, heading = n.heads[head]?.y === r.y - ROW / 2 - 10 ? n.heads[head++] : null;
          return <Fragment key={d.id}>
            {heading && <div key={`h${heading.text}`} className="pg-node__sec">{heading.text}</div>}
            <div key={d.id} data-sort="row" data-row={key} role="button" tabIndex={0} aria-pressed={sel === d.id}
              className={cx("pg-row", sel === d.id && "is-current", r.hidden && "is-hidden", lit.has(d.id) && "is-lit", force?.hover === `row:${key}` && "is-hover", force?.focus === `row:${key}` && "is-focus")}
              style={forced ? forcedShift(i) : shift(i)} onPointerDown={opts.look === "sections" ? undefined : sort.start(i)} onClick={() => onSel(d.id)} onDblClick={() => setRenaming(key)} onKeyDown={rowKeys(i, d)}
              onPointerEnter={() => onHover(d.id)} onPointerLeave={() => onHover(null)}
              onContextMenu={(e) => { e.preventDefault(); onSel(d.id); onMenu({ x: e.clientX, y: e.clientY }, rowMenu(d, n.type, defs, act, () => setRenaming(key)), false); }}>
              <Icon name={FIELD_ICON[d.def.field]} size={14} />
              {renaming === key || force?.rename === key
                ? <input className="pg-row__edit" value={d.name} aria-label="Name" ref={(el) => { if (el && renaming === key && el.ownerDocument.activeElement !== el) { el.focus(); el.select(); } }}
                  onBlur={(e) => { act.rename(d.id, e.currentTarget.value.trim() || d.name); setRenaming(null); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") { e.currentTarget.value = d.name; e.currentTarget.blur(); } e.stopPropagation(); }} />
                : <span className="pg-row__name">{d.name}</span>}
              {opts.look === "typed" && <span className="pg-row__type">{typeText(d.def)}</span>}
              {r.hidden && <Icon name="eye-off" size={12} />}
              {d.def.system && <Icon name="extension" size={12} />}
            </div>
          </Fragment>;
        })}
        {sort.ghost((from) => <div className="pg-row pg-row--lifted" style={{ zoom }}><Icon name={FIELD_ICON[n.rows[from].def.def.field]} size={14} /><span className="pg-row__name">{n.rows[from].def.name}</span></div>)}
      </div>
      {n.more > 0 && <button type="button" className="pg-node__more" onClick={() => onFold(n.type)}>{n.more} more</button>}
    </div>
  );
}

export function Graph({ defs, opts, act, sel, onSel, folded, onFold, section, empties, pos, onPos, view, onView, force, zoomBy, arranged = 0 }: GraphProps) {
  const ground = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [band, setBand] = useState<{ a: Pt; b: Pt } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuEntry[]; keyboard: boolean } | null>(null);
  const [live, setLive] = useState<Record<string, Pt> | null>(null);
  const drops = useDropTargets();

  // Where the nodes stood last: a change of the catalogue leaves them there, only another look at it or "Arrange" lays them out afresh.
  const stood = useRef<{ key: string; at: Record<string, Pt> }>({ key: "", at: {} });
  const { nodes, edges } = useMemo(() => {
    const nodes = nodesOf(defs, { look: opts.look, folded, section, empties, anyNode: opts.anyNode }), links = linksOf(nodes, defs);
    arrange(nodes, links);
    const key = JSON.stringify([opts.look, opts.anyNode, [...folded], section, empties, arranged]), kept = stood.current.key === key ? stood.current.at : {};
    for (const n of nodes) { const p = (live ?? pos)[n.type] ?? kept[n.type]; if (p) { n.x = p.x; n.y = p.y; } }
    stood.current = { key, at: Object.fromEntries(nodes.map((n) => [n.type, { x: n.x, y: n.y }])) };
    return { nodes, edges: edgesOf(nodes, links, opts.fork) };
  }, [defs, opts.look, opts.anyNode, opts.fork, folded, section, empties, pos, live, arranged]);
  const nodeOf = (type: string) => nodes.find((n) => n.type === type);

  useLayoutEffect(() => {
    const el = ground.current!, win = viewOf(el), measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const seen = new win.ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const fit = useMemo((): View => {
    if (!size) return { zoom: 1, x: 0, y: 0 };
    const b = boundsOf(nodes), pad = 48, zoom = Math.min(1, (size.w - pad) / b.w, (size.h - pad) / b.h);
    return { zoom, x: (size.w - b.w * zoom) / 2 - b.x * zoom, y: (size.h - b.h * zoom) / 2 - b.y * zoom };
    // Fitted once per arrangement, not while a node is dragged.
  }, [size, opts.look, opts.anyNode, folded, section, empties, arranged]);
  const v = view ?? fit;
  const latest = useRef({ v, pos, nodes });
  latest.current = { v, pos, nodes };
  /** Around the middle of the ground. */
  const zoomTo = (by: number) => { const zoom = Math.min(2, Math.max(0.25, v.zoom * by)), cx = (size?.w ?? 0) / 2, cy = (size?.h ?? 0) / 2; onView({ zoom, x: cx - ((cx - v.x) * zoom) / v.zoom, y: cy - ((cy - v.y) * zoom) / v.zoom }); };
  if (zoomBy) zoomBy.current = zoomTo;

  // Ctrl with the wheel zooms around the pointer, the wheel alone pans, as on a board.
  useEffect(() => {
    const el = ground.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { v } = latest.current, r = el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (e.ctrlKey || e.metaKey) { const zoom = Math.min(2, Math.max(0.25, v.zoom * Math.exp(-e.deltaY / 300))); onView({ zoom, x: px - ((px - v.x) * zoom) / v.zoom, y: py - ((py - v.y) * zoom) / v.zoom }); }
      else onView({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [onView]);

  const toWorld = (e: { clientX: number; clientY: number }): Pt => { const r = ground.current!.getBoundingClientRect(), { v } = latest.current; return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom }; };
  const pan = (e: PointerEvent) => {
    if (e.target !== e.currentTarget && ((e.target as Element).closest(".pg-edge") || !(e.target as Element).closest(".pg-lines"))) return;
    const from = latest.current.v, sx = e.clientX, sy = e.clientY;
    startDrag(e, { move: (m) => onView({ ...from, x: from.x + m.clientX - sx, y: from.y + m.clientY - sy }), cancel: () => onView(from), tap: () => onSel(null) });
  };
  const moveNode = (n: NodeAt) => (e: PointerEvent) => {
    const sx = e.clientX, sy = e.clientY, was = { x: n.x, y: n.y }, base = latest.current.pos;
    let to = was;
    startDrag(e, { move: (m) => { to = { x: was.x + (m.clientX - sx) / latest.current.v.zoom, y: was.y + (m.clientY - sy) / latest.current.v.zoom }; setLive({ ...base, [n.type]: to }); }, drop: () => onPos({ ...base, [n.type]: to }), end: () => setLive(null) });
  };
  /** The line from where a reference is drawn or re-plugged to the pointer, for as long as the drag lasts. */
  const follow = (win: Window, a: Pt) => {
    const move = (m: PointerEvent) => setBand({ a, b: toWorld(m) });
    win.addEventListener("pointermove", move);
    return () => { win.removeEventListener("pointermove", move); setBand(null); };
  };
  const drawRef = (n: NodeAt) => (e: PointerEvent) => {
    const win = viewOf(e.currentTarget as Element);
    let stop = () => {};
    dragThing(e, () => { stop = follow(win, { x: n.x + n.w, y: n.y + HEAD / 2 }); return REF.of({ from: n.type }, { icon: <Icon name="link" />, name: "Reference" }); }, () => stop());
  };
  const replug = (edge: EdgeAt, was: string) => (e: PointerEvent) => {
    e.stopPropagation();
    const from = nodeOf(edge.from)!, row = from.rows.find((r) => r.def.id === edge.def.id), win = viewOf(e.currentTarget as Element);
    let stop = () => {};
    dragThing(e, () => { stop = follow(win, { x: from.x + from.w, y: from.y + (row?.y ?? HEAD / 2) }); return END.of({ id: edge.def.id, was }, { icon: <Icon name="link" />, name: edge.def.name }); }, () => stop());
  };
  const made = (id: string, type: string) => { onSel(id); setRenaming(`${type}:${id}`); };
  const target = (n: NodeAt) => (n.type === ANY ? {} : drops.target(n.type, {
    takes: (d) => {
      const prop = PROP.in(d), ref = REF.in(d), end = END.in(d);
      if (ref) return `New reference to ${lower(n.type)}`;
      if (end) return end.was === n.type || defs.find((x) => x.id === end.id)?.def.targets?.includes(n.type) ? null : `Refer to ${lower(n.type)} instead`;
      if (prop) { const def = defs.find((x) => x.id === prop.id); return prop.from === n.type || !def || isOn(def, n.type) ? null : `Add to ${lower(n.type)}`; }
      return null;
    },
    onDrop: (d) => {
      const prop = PROP.in(d), ref = REF.in(d), end = END.in(d);
      if (ref) made(act.add(ref.from, "reference", n.type), ref.from);
      else if (end) act.retarget(end.id, end.was, n.type);
      else if (prop) act.attach(prop.id, n.type);
    },
  }));
  const openMenu = (at: { x: number; y: number }, items: MenuEntry[], keyboard: boolean) => { const r = ground.current!.getBoundingClientRect(); setMenu({ x: at.x - r.left, y: at.y - r.top, items, keyboard }); };

  const at = hover ?? (force?.hover?.startsWith("row:") ? named(force.hover).id : force?.hover?.startsWith("edge:") ? force.hover.slice(5) : null);
  const lightShown = (e: EdgeAt) => opts.light === "always" || (opts.light === "selected" && [sel, at].some((id) => id && (e.def.id === id || e.other?.id === id)));
  const shown = edges.filter((e) => e.kind === "ref" || lightShown(e));
  /** The properties at the other end of a lighter edge of what is selected: marked in their rows. */
  const lit = new Set(shown.filter((e) => e.kind !== "ref" && [sel, at].some((id) => id && (e.def.id === id || e.other?.id === id))).flatMap((e) => [e.def.id, e.other!.id]).filter((id) => id !== sel));
  const feet = edges.filter((e) => e.kind !== "ref").flatMap((e) => { const a = nodeOf(e.from)!, b = nodeOf(e.to)!; return [{ n: a, id: e.def.id }, { n: b, id: e.other!.id }]; });
  /** A named place of the graph, in the ground's px. */
  const place = (name: string): Pt => {
    const { what, type, id } = named(name), n = nodeOf(type), w = (p: Pt) => ({ x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y });
    if (!n) return { x: 0, y: 0 };
    if (what === "end") { const e = edges.find((x) => x.def.id === id && x.ends.some((t) => t.type === type)), tip = e?.ends.find((t) => t.type === type); return w(tip ?? n); }
    const row = n.rows.find((r) => r.def.id === id);
    return w(what === "row" && row ? { x: n.x + 40, y: n.y + row.y + ROW / 2 } : what === "port" ? { x: n.x + n.w, y: n.y + HEAD / 2 } : what === "add" ? { x: n.x + n.w - 44, y: n.y + HEAD - 4 } : { x: n.x + 30, y: n.y + HEAD - 4 });
  };
  const ghost = force?.ghost, ghostAt = ghost && (() => { const n = nodeOf(ghost.over); return n ? { x: (n.x + ghost.dx) * v.zoom + v.x, y: (n.y + ghost.dy) * v.zoom + v.y } : null; })();
  const ghostFrom = ghost?.from && (() => { const { what, type, id } = named(ghost.from!); if (what !== "end") return place(ghost.from!); const n = nodeOf(type), r = n?.rows.find((x) => x.def.id === id); return n && r ? { x: (n.x + n.w) * v.zoom + v.x, y: (n.y + r.y) * v.zoom + v.y } : null; })();
  const forcedMenu = force?.menu && (() => {
    const { what, type, id } = named(force.menu!.at), n = nodeOf(type), d = defs.find((x) => x.id === id), none = () => {};
    const items = !n ? [] : what === "row" && d ? rowMenu(d, type, defs, act, none) : what === "add" ? entryOf(nodeMenu(n, act, none, none), "new")!.items! : nodeMenu(n, act, none, none);
    return { items, sub: force.menu!.open ? entryOf(items, force.menu!.open)?.items : undefined, at: place(force.menu!.at) };
  })();
  const cls = (e: EdgeAt) => cx("pg-edge", `pg-edge--${e.kind}`, (sel === e.def.id || (e.kind !== "ref" && sel === e.other?.id)) && "is-current", at === e.def.id && "is-hover", nodeOf(e.from)?.rows.find((r) => r.def.id === e.def.id)?.hidden && "is-hidden");

  return (
    <div ref={ground} className="pg-ground" onPointerDown={pan}>
      {size && <div className="pg-world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.zoom})` }}>
        <svg className="pg-lines" width="1" height="1">
          <defs>
            <marker id="pg-arrow" markerWidth="9" markerHeight="9" refX="7.5" refY="4.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M1.5,1L7.5,4.5L1.5,8" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></marker>
            <marker id="pg-arrows" markerWidth="15" markerHeight="9" refX="13.5" refY="4.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M1.5,1L7.5,4.5L1.5,8M7.5,1L13.5,4.5L7.5,8" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></marker>
          </defs>
          {shown.map((e) => <g key={e.key} className={cls(e)} onPointerEnter={() => setHover(e.def.id)} onPointerLeave={() => setHover(null)} onClick={() => onSel(e.def.id)}>
            {e.paths.map((p, i) => <path key={`h${i}`} className="pg-edge__hit" d={p.d} />)}
            {e.paths.map((p, i) => <path key={i} className="pg-edge__line" d={p.d} marker-end={p.arrow ? `url(#${opts.edgeText === "mark" && e.kind === "ref" && e.def.def.many ? "pg-arrows" : "pg-arrow"})` : undefined} />)}
          </g>)}
          {band && <path className="pg-band" d={`M${band.a.x},${band.a.y}L${band.b.x},${band.b.y}`} />}
        </svg>
        {nodes.map((n) => <Node key={n.type} n={n} defs={defs} opts={opts} act={act} zoom={v.zoom} sel={sel} onSel={onSel} onFold={onFold} drop={drops.over === n.type || force?.drop === n.type} target={target(n)} force={force} lit={lit}
          renaming={renaming} setRenaming={setRenaming} onMove={moveNode(n)} onNudge={(dx, dy) => onPos({ ...pos, [n.type]: { x: n.x + dx, y: n.y + dy } })} onPort={drawRef(n)} onHover={setHover} onMenu={openMenu} />)}
        {opts.light !== "never" && feet.map((f, i) => { const r = f.n.rows.find((x) => x.def.id === f.id); return r && <i key={i} className="pg-foot" style={{ left: f.n.x, top: f.n.y + r.y }} />; })}
        {shown.filter((e) => e.kind === "ref" || !e.inside).map((e) => <button key={e.key} type="button" tabIndex={-1} className={cx("pg-label", `pg-label--${e.kind}`, e.inside && (e.kind === "ref" ? "pg-label--start" : "pg-label--end"), sel === e.def.id && "is-current", (at === e.def.id || force?.hover === `edge:${e.def.id}`) && "is-hover")} style={{ left: e.label.x, top: e.label.y }}
          onClick={() => onSel(e.def.id)} onPointerEnter={() => setHover(e.def.id)} onPointerLeave={() => setHover(null)}
          onContextMenu={(x) => { x.preventDefault(); onSel(e.def.id); openMenu({ x: x.clientX, y: x.clientY }, rowMenu(e.def, e.from, defs, act, () => setRenaming(`${e.from}:${e.def.id}`)), false); }}>
          {e.def.def.system && e.kind === "ref" && <Icon name="extension" size={10} />}{edgeText(e, opts.edgeText)}
        </button>)}
        {shown.filter((e) => e.kind === "ref" && sel === e.def.id && !e.def.def.system).flatMap((e) => e.ends.map((t) => <span key={`${e.key}:${t.type}`} className={cx("pg-grip", (force?.hover === `end:${t.type}:${e.def.id}` || force?.ghost?.from === `end:${e.from}:${e.def.id}`) && "is-hover")} style={{ left: t.x, top: t.y }} title="Drag to another type: it refers to that one instead" onPointerDown={replug(e, t.type)} />))}
      </div>}
      {ghost && ghostAt && <>
        {ghostFrom && <svg className="pg-over"><path className="pg-band" d={`M${ghostFrom.x},${ghostFrom.y}L${ghostAt.x},${ghostAt.y}`} /></svg>}
        <div className={cx("pg-carry", !ghost.sort && size && ghostAt.x > size.w - 250 && "pg-carry--left")} style={ghost.sort ? { left: ghostAt.x - 30, top: ghostAt.y - 12 } : { left: ghostAt.x + 12, top: ghostAt.y + 14 }}>
          {ghost.sort ? <div className="pg-row pg-row--lifted pg-row--still" style={{ width: 200 * v.zoom }}><Icon name={ghost.card.icon} size={14} /><span className="pg-row__name">{ghost.card.name}</span></div> : <DragCard icon={<Icon name={ghost.card.icon} />} name={ghost.card.name} />}
          <DragLabel says={ghost.says} />
        </div>
        <Pointer at={ghostAt} />
      </>}
      {forcedMenu && <div className="pg-menus" style={{ left: forcedMenu.at.x, top: forcedMenu.at.y }}>
        <Menu items={forcedMenu.items} cursor={force!.menu!.open ?? force!.menu!.cursor} />
        {forcedMenu.sub && <Menu items={forcedMenu.sub} cursor={force!.menu!.cursor} style={{ marginTop: Math.min(84, (size?.h ?? 0) - forcedMenu.at.y - forcedMenu.sub.length * 28 - 16) }} />}
      </div>}
      {menu && <ContextMenu items={menu.items} x={menu.x} y={menu.y} keyboard={menu.keyboard} onSelect={(id) => { runEntry(menu.items, id); setMenu(null); }} onClose={() => setMenu(null)} />}
      {shown.some((e) => e.kind !== "ref") && <div className="pg-legend"><svg width="26" height="8"><path className="pg-edge__line pg-legend__dep" d="M1,4H25" /></svg>depends on<svg width="26" height="8"><path className="pg-edge__line pg-legend__made" d="M1,4H25" /></svg>made from</div>}
      <div className="pg-zoom" data-nodrag>
        <Button size="sm" variant="quiet" icon="zoom-out" label="Zoom out" onClick={() => zoomTo(0.8)} />
        <span className="pg-zoom__now">{Math.round(v.zoom * 100)} %</span>
        <Button size="sm" variant="quiet" icon="zoom-in" label="Zoom in" onClick={() => zoomTo(1.25)} />
        <Button size="sm" variant="quiet" icon="maximize" label="Fit" onClick={() => onView(null)} />
      </div>
    </div>
  );
}

/** The pointer of a drawn drag. */
export const Pointer = ({ at }: { at: Pt }): ComponentChildren => (
  <svg className="pg-pointer" style={{ left: at.x, top: at.y }} width="16" height="20" viewBox="0 0 16 20"><path d="M1,1V15L5,11.5L7.8,18L10.2,17L7.4,10.6H13Z" /></svg>
);
