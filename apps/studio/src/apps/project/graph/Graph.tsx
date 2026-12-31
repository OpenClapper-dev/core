// The project's property catalogue as a graph (#731, docs/features/properties.md, "The graph"): file types as nodes with
// the properties on them, references as edges, and the two lighter edges between properties. It draws and asks; what a
// change is stands in `rules.ts`, how it is saved in `changes.tsx`, the geometry in `layout.ts`. Whatever a drag does is
// in the menus too.
import type { JSX } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, Button, cx, dragKind, dragThing, Icon, NameEdit, ontoTargets, startDrag, useDropTargets, useSort, useView, viewOf, type SortOut } from "@openclapper/design";
import { useDrawView, ZoomNow, type View } from "@openclapper/draw";
import { ANY_FILE, ON_NO_TYPE, type FieldType, type Named } from "@openclapper/model";
import type { FileRec } from "../../../api";
import { count } from "../../../count";
import { kindOf } from "../../../fileKinds";
import { nameCheck } from "../../../fileOps";
import { contextMenu, toastError } from "../../../hosts";
import { bind, useKeys } from "../../../keys";
import { PROPERTY_TYPES } from "../../../props";
import { keyFor, tip } from "../../../shortcuts";
import type { Changes } from "../changes";
import { FIELD_ICON, typeText } from "../parts";
import { arrange, boundsOf, edgesOf, HEAD, linksOf, makeRoom, nodesOf, place, spread, type EdgeAt, type GroupAt, type Look, type NodeAt, type Pt } from "./layout";
import { inWords, nameOf, newMenu, nodeMenu, rowMenu, type MenuActs } from "./menus";
import { dropOn, freeName, reorder, type Dragging } from "./rules";
import { usePlaces } from "./usePlaces";
import type { PropertiesView } from "./view";
import "./graph.css";

const DRAG = dragKind<Dragging>("property-graph");
const ZOOM = { min: 0.2, max: 2 }, STEP = 16;
const rowKey = (type: string, id: string) => `${type}:${id}`;
/** Below a button or a row, for a menu it opens. */
const under = (el: Element, keyboard: boolean) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.bottom + 2, right: r.right, keyboard }; };

/** What the parts of a node ask of the graph. */
interface NodeActs extends Omit<MenuActs, "rename"> {
  select: (id: string) => void;
  rename: (key: string | null) => void;
  saveName: (id: string, name: string) => Promise<void>;
  add: (type: string, field: FieldType, to?: string) => void;
  fold: (type: string) => void;
  hover: (id: string | null) => void;
  move: (n: NodeAt, e: PointerEvent) => void;
  nudge: (n: NodeAt, dx: number, dy: number) => void;
  draw: (n: NodeAt, e: PointerEvent) => void;
  /** To the head of a type, with the keyboard. */
  goTo: (type: string) => void;
}
interface Marks { sel: string | null; /** The other ends of the lighter edges that show. */ lit: ReadonlySet<string>; /** Rows with a lighter edge, shown or not. */ ringed: ReadonlySet<string>; renaming: string | null }

/** The rows that share an order; under headings a row keeps to its section. */
function Rows({ g, type, zoom, look, marks, act }: { g: GroupAt; type: string; zoom: number; look: Look; marks: Marks; act: NodeActs }) {
  const list = useRef<HTMLDivElement>(null), ids = g.rows.map((r) => r.def.id), still = type === ON_NO_TYPE;
  const card = (d: Named) => ({ icon: <Icon name={FIELD_ICON[d.def.field]} />, name: d.name }), thing = (d: Named) => DRAG.of({ kind: "row", id: d.id, from: type }, card(d));
  const onto = ontoTargets(() => list.current, (i) => (g.rows[i] ? thing(g.rows[i].def) : null));
  const out: SortOut = {
    ...onto,
    // Off its node, over nothing that takes it, it goes nowhere: a list would put it at its nearer end.
    over: (i, e) => {
      const says = onto.over(i, e), r = list.current!.closest(".gv-node")!.getBoundingClientRect(), by = 12;
      return says !== undefined ? says : e.clientX > r.left - by && e.clientX < r.right + by && e.clientY > r.top - by && e.clientY < r.bottom + by ? undefined : null;
    },
  };
  const sort = useSort("y", (from, to) => act.reorder(ids, from, to), out);
  /** The list moves its items in px of the screen; on the zoomed ground they are that much larger or smaller. */
  const shift = (i: number): JSX.CSSProperties | undefined => {
    const s = sort.style(i);
    return s && typeof s.transform === "string" ? { ...s, transform: s.transform.replace(/-?[\d.]+(?=px)/g, (v) => String(Number(v) / zoom)) } : s;
  };
  const step = (from: Element, by: 1 | -1) => {
    const rows = [...from.closest(".gv-node")!.querySelectorAll<HTMLElement>(".gv-node__head, .gv-row")];
    rows[rows.indexOf(from as HTMLElement) + by]?.focus();
  };
  return (
    <div className="gv-rows" ref={list}>
      {g.heading !== null && <div className="gv-sec">{g.heading}</div>}
      {g.rows.map(({ def: d, hidden }, i) => {
        const key = rowKey(type, d.id), naming = marks.renaming === key;
        return (
          <div key={d.id} data-sort="row" data-menurow data-file-id={d.id} data-row={key} role="button" tabIndex={0} aria-pressed={marks.sel === d.id}
            className={cx("gv-row", marks.sel === d.id && "is-current", hidden && "is-hidden", marks.lit.has(d.id) && "is-lit")} style={shift(i)}
            onPointerDown={still ? (e) => dragThing(e, () => thing(d)) : sort.start(i)} onClick={() => act.select(d.id)} onDblClick={() => act.rename(key)}
            onPointerEnter={() => act.hover(d.id)} onPointerLeave={() => act.hover(null)}
            onContextMenu={(e) => { act.select(d.id); contextMenu(e, rowMenu(d, type, ids, { ...act, rename: () => act.rename(key) })); }}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (!still) sort.keys(i)(e);
              if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
              if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); step(e.currentTarget, e.key === "ArrowDown" ? 1 : -1); }
              else if (e.key === "ArrowRight" && d.def.field === "reference") { e.preventDefault(); act.goTo(d.def.targets?.[0] ?? ANY_FILE); }
              else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); act.select(d.id); }
            }}>
            {marks.ringed.has(key) && <i className="gv-ring" />}
            <Icon name={FIELD_ICON[d.def.field]} size={14} />
            {naming ? <NameEdit name={d.name} check={nameCheck} onSave={(to) => act.saveName(d.id, to)} onDone={() => act.rename(null)} onLost={toastError} /> : <span className="gv-row__name" title={d.name}>{d.name}</span>}
            {look === "typed" && !naming && <span className="gv-row__type">{typeText(d.def)}</span>}
            {hidden && <Icon name="eye-off" size={12} label="Hidden here" />}
            {d.def.system && <Icon name="extension" size={12} label="Provided by the app" />}
          </div>
        );
      })}
      {sort.ghost((from) => <div className="gv-row gv-row--lifted" style={{ zoom }}><Icon name={FIELD_ICON[g.rows[from].def.def.field]} size={14} /><span className="gv-row__name">{g.rows[from].def.name}</span></div>)}
    </div>
  );
}

function Node({ n, look, zoom, drop, target, marks, act }: { n: NodeAt; look: Look; zoom: number; drop: boolean; target: Record<string, unknown>; marks: Marks; act: NodeActs }) {
  const k = kindOf(n.type), file = n.type !== ANY_FILE && n.type !== ON_NO_TYPE, name = nameOf(n.type), some = n.rows.length > 0 || n.more > 0;
  const add = (field: FieldType, to?: string) => act.add(n.type, field, to), fold = () => act.fold(n.type);
  return (
    <div className={cx("gv-node", !some && "gv-node--bare", drop && "is-drop", !file && "gv-node--other", (n.empty || n.type === ON_NO_TYPE) && "is-orphan")} data-node={n.type} style={{ left: n.x, top: n.y, width: n.w, height: n.h }} {...target}>
      <div className="gv-node__head" tabIndex={0} role="group" aria-label={name} data-menurow={file ? "" : undefined}
        onPointerDown={(e) => { if (e.button === 0 && !(e.target as Element).closest("button, .gv-port")) act.move(n, e); }}
        onContextMenu={(e) => { if (file) contextMenu(e, nodeMenu(n, add, fold)); }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey) return;
          const by = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[e.key];
          if (e.altKey && by) { e.preventDefault(); e.stopPropagation(); act.nudge(n, by[0], by[1]); }
          else if (e.key === "ArrowDown") { e.preventDefault(); e.currentTarget.parentElement!.querySelector<HTMLElement>(".gv-row")?.focus(); }
          else if (e.key === "Enter" && some && file) { e.preventDefault(); fold(); }
        }}>
        {file ? <AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> : <Icon name={n.type === ANY_FILE ? "files" : "warning"} size={16} />}
        <span className="gv-node__name">{name}</span>
        {file && <>
          {some && <Button size="sm" variant="quiet" icon={n.folded ? "chevron-right" : "chevron-down"} label={n.folded ? "All its properties" : "Only its references"} onClick={fold} />}
          <Button size="sm" variant="quiet" icon="plus" label={`New property on ${inWords(n.type)}`} onClick={(e) => contextMenu(under(e.currentTarget as Element, e.detail === 0), newMenu(add))} />
          <span className="gv-port" title="New reference" onPointerDown={(e) => { e.stopPropagation(); act.draw(n, e); }} />
        </>}
      </div>
      {n.groups.map((g) => <Rows key={g.heading ?? ""} g={g} type={n.type} zoom={zoom} look={look} marks={marks} act={act} />)}
      {n.more > 0 && <button type="button" className="gv-node__foot" onClick={fold}>{n.more} more</button>}
      {n.empty && <span className="gv-node__foot">No properties</span>}
    </div>
  );
}

export interface GraphProps {
  view: PropertiesView; files: FileRec[] | null; changes: Changes;
  /** Those of the catalogue the page is narrowed to. */
  defs: readonly Named[];
  sel: string | null; onSel: (id: string | null) => void;
}

export function Graph({ view: page, files, changes, defs, sel, onSel }: GraphProps) {
  const { look, words, each, scope, section, handle } = page, narrowed = scope === "all" && section === null ? null : `${scope} ${section}`, orphans = page.orphans && narrowed === null;
  const places = usePlaces(files, narrowed), { at, folded } = places;
  const [hover, setHover] = useState<string | null>(null), [renaming, setRenaming] = useState<string | null>(null);
  const [band, setBand] = useState<{ a: Pt; b: Pt } | null>(null);
  /** The node under the pointer, where it is now. */
  const [held, setHeld] = useState<{ type: string; at: Pt } | null>(null);
  const drops = useDropTargets(), win = useView();

  const { nodes, links, fresh } = useMemo(() => {
    const nodes = nodesOf(defs, PROPERTY_TYPES, { look, folded, orphans }), links = linksOf(nodes, defs);
    const fresh = place(nodes, links, held ? { ...at, [held.type]: held.at } : at, look);
    makeRoom(nodes, held?.type);
    return { nodes, links, fresh };
  }, [defs, look, folded, orphans, at, held]);
  const edges = useMemo(() => edgesOf(nodes, links, each), [nodes, links, each]);
  // What stands is kept, so a later change of the catalogue finds it where it was seen.
  useEffect(() => { if (Object.keys(fresh).length) places.put(fresh, false); }, [fresh]);

  const latest = useRef(nodes);
  latest.current = nodes;
  const home = (): View => {
    const el = view.fit.current, b = boundsOf(latest.current), pad = 48;
    if (!el?.clientWidth || !el.clientHeight) return { z: 1, x: 0, y: 0 };
    const z = Math.max(ZOOM.min, Math.min(1, (el.clientWidth - pad) / b.w, (el.clientHeight - pad) / b.h));
    return { z, x: -(b.x + b.w / 2) * z, y: -(b.y + b.h / 2) * z };
  };
  const view = useDrawView({ abort: () => {}, ...ZOOM, home }), v = view.view;
  /** Everything in sight, and it stays so while nobody moves the view: the window may get another size. */
  const fitted = useRef<View | null>(null), now = useRef(v);
  now.current = v;
  const fit = () => { const to = home(); fitted.current = to; view.setView(to); };
  const [arranged, setArranged] = useState(0);
  useLayoutEffect(fit, [look, narrowed, orphans, arranged, nodes.length > 0]);
  useEffect(() => {
    const seen = new win.ResizeObserver(() => { if (now.current === fitted.current) fit(); });
    seen.observe(view.fit.current!);
    return () => seen.disconnect();
  }, [win]);
  const toWorld = (e: { clientX: number; clientY: number }): Pt => { const r = view.fit.current!.getBoundingClientRect(), { z, x, y } = now.current; return { x: (e.clientX - r.left - r.width / 2 - x) / z, y: (e.clientY - r.top - r.height / 2 - y) / z }; };
  /** What the keyboard goes to comes into sight. */
  const reveal = (e: FocusEvent) => {
    const el = e.target as Element, r = view.fit.current!.getBoundingClientRect(), t = el.getBoundingClientRect(), by = 12;
    if (!el.closest(".gv-node") || !el.matches(":focus-visible")) return;
    const off = (from: number, to: number, a: number, b: number) => (from < a + by ? a + by - from : to > b - by ? b - by - to : 0), dx = off(t.left, t.right, r.left, r.right), dy = off(t.top, t.bottom, r.top, r.bottom);
    if (dx || dy) view.setView((w) => ({ ...w, x: w.x + dx, y: w.y + dy }));
  };
  handle.current = {
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit, full: () => view.zoomTo(1),
    arrange: () => { const all = nodes.map((n) => ({ ...n })); arrange(all, links); places.putAll(Object.fromEntries(all.map((n) => [n.type, { x: Math.round(n.x), y: Math.round(n.y) }]))); setArranged((n) => n + 1); },
  };
  useEffect(() => () => { handle.current = null; }, []);

  const nodeOf = (type: string) => nodes.find((n) => n.type === type);
  const k = spread(look), placeOf = (n: NodeAt, dx = 0, dy = 0): Pt => ({ x: Math.round((n.x + dx) / k), y: Math.round(n.y + dy) });
  const headOf = (type: string) => view.fit.current?.querySelector<HTMLElement>(`[data-node="${type}"] .gv-node__head`);
  /** The line from where a reference is drawn to the pointer, for as long as the drag lasts. */
  const follow = (a: Pt) => {
    const on = viewOf(view.fit.current!), move = (m: PointerEvent) => setBand({ a, b: toWorld(m) });
    on.addEventListener("pointermove", move);
    return () => { on.removeEventListener("pointermove", move); setBand(null); };
  };
  const drawn = (e: PointerEvent, a: Pt, what: Dragging, name: string) => { let stop = () => {}; dragThing(e, () => { stop = follow(a); return DRAG.of(what, { icon: <Icon name="link" />, name }); }, () => stop()); };

  const act: NodeActs = {
    save: changes.save,
    remove: (id) => void changes.remove(id).then((gone) => { if (gone && sel === id) onSel(null); }),
    reorder: (shown, from, to) => { for (const { id, order } of reorder(changes.defs, shown, from, to)) changes.save(id, (def) => ({ ...def, order })); },
    select: onSel, rename: setRenaming, saveName: changes.rename, hover: setHover, fold: places.fold,
    add: (type, field, to) => void (async () => {
      const base = to === undefined ? "New property" : to === ANY_FILE ? "Reference" : kindOf(to).label;
      const id = await changes.add(freeName(base, changes.defs.map((d) => d.name)), field, { attached: [{ type }], ...(to !== undefined && to !== ANY_FILE ? { targets: [to] } : {}), ...(section ? { section } : {}) });
      if (!id) return;
      // It shows, whatever the page was narrowed to and the node left out.
      if (scope !== "all" && scope !== type) page.setScope("all");
      if (folded.has(type) && field !== "reference") places.fold(type);
      onSel(id); setRenaming(rowKey(type, id));
    })(),
    move: (n, e) => {
      const { clientX, clientY } = e;
      let to: Pt | null = null;
      startDrag(e, { move: (m) => { const { z } = now.current; to = placeOf(n, (m.clientX - clientX) / z, (m.clientY - clientY) / z); setHeld({ type: n.type, at: to }); }, drop: () => { if (to) places.put({ [n.type]: to }); }, end: () => setHeld(null) });
    },
    nudge: (n, dx, dy) => places.put({ [n.type]: placeOf(n, dx, dy) }),
    draw: (n, e) => drawn(e, { x: n.x + n.w, y: n.y + HEAD / 2 }, { kind: "new", from: n.type }, "Reference"),
    goTo: (type) => headOf(type)?.focus(),
  };
  const target = (type: string) => drops.target(type, {
    takes: (d) => { const what = DRAG.in(d); return what && (dropOn(what, type, changes.defs, inWords)?.says ?? null); },
    onDrop: (d) => {
      const what = DRAG.in(d), drop = what && dropOn(what, type, changes.defs, inWords);
      if (drop?.make) act.add(drop.make.from, "reference", drop.make.to); else if (drop?.id && drop.edit) changes.save(drop.id, drop.edit);
    },
  });

  // The keys act on the row with the focus, else on the selected property where it stands first; not from the form beside the graph.
  const rowFor = (e: KeyboardEvent): [string, string] | null => {
    const el = e.target as Element, row = el.closest?.<HTMLElement>(".gv-row");
    if (row) { const id = row.dataset.fileId!; return [row.dataset.row!.slice(0, -id.length - 1), id]; }
    const n = el.closest?.(".pc-editpanel") || !sel ? undefined : nodes.find((x) => x.rows.some((r) => r.def.id === sel));
    return n ? [n.type, sel!] : null;
  };
  useKeys(bind("properties", {
    rename: (e) => { const at = rowFor(e); if (!at) return false; onSel(at[1]); setRenaming(rowKey(...at)); },
    remove: (e) => { const at = rowFor(e); if (!at || changes.defs.find((d) => d.id === at[1])?.def.system) return false; act.remove(at[1]); },
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit, full: () => view.zoomTo(1),
  }));

  const points = (e: EdgeAt) => [sel, hover].some((id) => id && (e.def.id === id || e.other?.id === id)), shown = edges.filter((e) => e.kind === "ref" || points(e)), light = edges.filter((e) => e.kind !== "ref");
  const marks: Marks = {
    sel, renaming,
    lit: new Set(light.filter(points).flatMap((e) => [e.def.id, e.other!.id]).filter((id) => id !== sel)),
    ringed: new Set(light.flatMap((e) => [rowKey(e.from, e.def.id), rowKey(e.to, e.other!.id)])),
  };
  const isHidden = (e: EdgeAt) => nodeOf(e.from)?.rows.find((r) => r.def.id === e.def.id)?.hidden;
  const says = (e: EdgeAt) => (e.kind === "dep" ? "depends on" : e.kind === "made" ? "made from" : `${e.def.name}${e.def.def.many ? " · several" : words ? " · one" : ""}`);
  const loose = changes.defs.filter((d) => !d.def.attached.length).length, press = (e: PointerEvent) => { if (e.button === 0 && !(e.target as Element).closest(".gv-node, .gv-label, .gv-grip, .gv-edge, .gv-over")) view.pan(e, () => onSel(null)); };

  return (
    <div className="gv">
      <div ref={view.fit} className="gv-ground dr-view" {...view.props} onPointerDown={press} onFocusCapture={reveal}>
        <div className="gv-world" style={{ transform: `translate(${v.x}px, ${v.y}px) scale(${v.z})` }}>
          <svg className="gv-lines" width="1" height="1">
            <defs><marker id="gv-arrow" markerWidth="9" markerHeight="9" refX="7.5" refY="4.5" orient="auto" markerUnits="userSpaceOnUse"><path d="M1.5,1L7.5,4.5L1.5,8" fill="none" stroke="context-stroke" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></marker></defs>
            {shown.map((e) => (
              <g key={e.key} className={cx("gv-edge", `gv-edge--${e.kind}`, (sel === e.def.id || (e.kind !== "ref" && sel === e.other?.id)) && "is-current", hover === e.def.id && "is-hover", isHidden(e) && "is-hidden")} onPointerEnter={() => setHover(e.def.id)} onPointerLeave={() => setHover(null)} onClick={() => onSel(e.def.id)}>
                {e.paths.map((p, i) => <path key={`h${i}`} className="gv-edge__hit" d={p.d} />)}
                {e.paths.map((p, i) => <path key={i} className="gv-edge__line" d={p.d} marker-end={p.arrow ? "url(#gv-arrow)" : undefined} />)}
              </g>
            ))}
            {band && <path className="gv-band" d={`M${band.a.x},${band.a.y}L${band.b.x},${band.b.y}`} />}
          </svg>
          {nodes.map((n) => <Node key={n.type} n={n} look={look} zoom={v.z} drop={drops.over === n.type} target={target(n.type)} marks={marks} act={act} />)}
          {shown.filter((e) => e.label && (e.kind === "ref" || !e.inside)).map((e) => (
            <button key={e.key} type="button" tabIndex={-1} className={cx("gv-label", e.kind !== "ref" && "gv-label--light", e.inside && "gv-label--start", sel === e.def.id && "is-current", hover === e.def.id && "is-hover")} style={{ left: e.label!.x, top: e.label!.y }}
              onClick={() => onSel(e.def.id)} onPointerEnter={() => setHover(e.def.id)} onPointerLeave={() => setHover(null)}
              onContextMenu={(x) => { const ids = nodeOf(e.from)!.groups.find((g) => g.rows.some((r) => r.def.id === e.def.id))!.rows.map((r) => r.def.id); onSel(e.def.id); contextMenu(x, rowMenu(e.def, e.from, ids, { ...act, rename: () => setRenaming(rowKey(e.from, e.def.id)) })); }}>
              {e.def.def.system && e.kind === "ref" && <Icon name="extension" size={10} />}{says(e)}
            </button>
          ))}
          {shown.filter((e) => e.kind === "ref" && sel === e.def.id && !e.def.def.system).flatMap((e) => e.ends.map((t) => (
            <span key={`${e.key}:${t.type}`} className="gv-grip" title="Refer to another type" style={{ left: t.x, top: t.y }}
              onPointerDown={(p) => { p.stopPropagation(); const n = nodeOf(e.from)!; drawn(p, { x: n.x + (t.x < n.x ? 0 : n.w), y: n.y + (n.rows.find((r) => r.def.id === e.def.id)?.y ?? HEAD / 2) }, { kind: "end", id: e.def.id, was: t.type }, e.def.name); }} />
          )))}
        </div>
      </div>
      {files && !nodes.length && <p className="gv-none">{narrowed === null ? "This project has no properties yet." : "No properties here."}</p>}
      <div className="gv-over gv-over--left">
        {shown.some((e) => e.kind !== "ref") && <div className="gv-legend"><svg width="26" height="8"><path className="gv-legend__dep" d="M1,4H25" /></svg>depends on<svg width="26" height="8"><path className="gv-legend__made" d="M1,4H25" /></svg>made from</div>}
        {loose > 0 && !orphans && narrowed === null && <div className="gv-legend"><Icon name="warning" size={14} />{count(loose, "property", "properties")} on no file type<Button size="sm" variant="quiet" onClick={() => page.setOrphans(true)}>Show</Button></div>}
      </div>
      <div className="gv-over gv-over--right dr-zoomer">
        <Button size="sm" variant="quiet" icon="minus" label={tip("Zoom out", "properties", "zoomOut")} onClick={view.zoomOut} />
        <ZoomNow view={{ ...view, reset: fit }} title={`Show everything (${keyFor("properties", "fit")})`} />
        <Button size="sm" variant="quiet" icon="plus" label={tip("Zoom in", "properties", "zoomIn")} onClick={view.zoomIn} />
      </div>
    </div>
  );
}
