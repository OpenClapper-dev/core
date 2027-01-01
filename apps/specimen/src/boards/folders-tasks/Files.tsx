// The Files app with default folders (#746), on the real file browser and the real drag utilities: the starting layout,
// the side bar, what a default folder does when it is dragged or right-clicked. Nothing is kept.
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { AppIcon, AppWindow, BAR_GAP, Button, Chip, DragCard, DragLabel, EmptyState, FileBrowser, Icon, Menu, SearchInput, Toast, cx, dragKind, dragThing, useDropTargets, type BrowserSection, type CommandMenu, type DockLayout, type IconName, type MenuItemData } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { BREAKDOWN, DESKTOP, FLOWS, SETTINGS, TOP, TYPE_NAMES, WORKED, homeOf, type Def, type Item } from "./data";
import { DefIcon, OwnIcon, useDesign } from "./Icons";
import { FolderIcon } from "./FolderIcon";

/** A thing the browser lists. `fixed`: a default folder, or one of the two fixed folders there are today. */
export interface Node { id: string; name: string; type: string; in: string | null; fixed?: Def; to?: string; meta?: string }
const fixedNode = (x: Def): Node => ({ id: x.id, name: x.name, type: "folder", in: x.in ?? null, fixed: x });
/** A new project: its default folders and nothing else. */
export const NEW: Node[] = [...TOP, FLOWS, ...BREAKDOWN, DESKTOP, SETTINGS].map(fixedNode);
/** The same after a few days of work. */
export const USED: Node[] = [...NEW, ...WORKED.map((x: Item): Node => ({ ...x }))];
const ORDER = NEW.map((x) => x.id);
const isFolder = (n: Node) => n.type === "folder";
const isDefault = (n: Node) => !!n.fixed && n.fixed !== DESKTOP && n.fixed !== SETTINGS;
const GLYPH: Record<string, [IconName, number]> = { shot: ["film-frame", 1], photo: ["image", 4], location: ["location", 3], sketch: ["brush", 7], timeline: ["tracks", 6], script: ["script", 14], character: ["character", 14], board: ["board", 13], shotlist: ["list", 11] };

/** The icon of anything listed: a fixed folder's in the board's design, an ordinary folder's and a file's as today. */
export function NodeIcon({ n, all, size }: { n: Node; all: Node[]; size: number }) {
  if (n.type === "shortcut") { const to = all.find((x) => x.id === n.to); return to?.fixed ? <DefIcon def={to.fixed} size={size} shortcut /> : <AppIcon kind="file" glyph="shortcut" size={size} />; }
  if (n.fixed) return <DefIcon def={n.fixed} size={size} />;
  if (isFolder(n)) return <OwnIcon size={size} />;
  const [glyph, color] = GLYPH[n.type] ?? ["file", 0];
  return <AppIcon kind="file" glyph={glyph} color={color} size={size} />;
}
const typeName = (n: Node) => (n.type === "shortcut" ? "Shortcut" : n.fixed ? "Default folder" : TYPE_NAMES[n.type] ?? n.type);

/* ---- The tree: the design system's rows, with an icon of any kind (its `Tree` takes a glyph only). ---- */
export interface TreeNode { id: string; label: string; icon: ComponentChildren; children?: TreeNode[]; gap?: boolean }
interface TreeProps { nodes: TreeNode[]; open: string[]; onToggle?: (id: string) => void; selected?: string; onSelect?: (id: string) => void; row?: (id: string) => (Omit<JSX.HTMLAttributes<HTMLDivElement>, "className"> & { className?: string }) | undefined; depth?: number }
export function FTree({ nodes, open, onToggle, selected, onSelect, row, depth = 0 }: TreeProps) {
  return <>{nodes.map((n) => {
    const kids = !!n.children?.length, shown = open.includes(n.id), { className, ...more } = row?.(n.id) ?? {};
    return (
      <>
        {n.gap && <div className="ft-tree__gap" style={{ marginLeft: 24 + depth * 16 }} />}
        <div key={n.id} {...more} role="treeitem" aria-selected={selected === n.id} className={cx("oc-row", "oc-tree__row", selected === n.id && "is-selected", className)} style={{ paddingLeft: 4 + depth * 16 }} onClick={() => onSelect?.(n.id)}>
          {kids ? <button type="button" tabIndex={-1} className="oc-tree__twisty" aria-label={shown ? "Collapse" : "Expand"} onClick={(e) => { e.stopPropagation(); onToggle?.(n.id); }}><Icon name={shown ? "chevron-down" : "chevron-right"} size={12} /></button> : <span className="oc-tree__twisty" />}
          {n.icon}<span className="oc-row__main">{n.label}</span>
        </div>
        {kids && shown && <FTree nodes={n.children!} open={open} onToggle={onToggle} selected={selected} onSelect={onSelect} row={row} depth={depth + 1} />}
      </>
    );
  })}</>;
}
/** The folders of a project as a tree: the default ones in their order, then the person's own by name. */
function treeOf(all: Node[], parent: string | null, calm: boolean): TreeNode[] {
  const here = all.filter((n) => n.in === parent && isFolder(n));
  const fixed = here.filter((n) => n.fixed).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)), own = here.filter((n) => !n.fixed).sort((a, b) => a.name.localeCompare(b.name));
  const list = calm ? [...fixed, ...own] : [...here].sort((a, b) => a.name.localeCompare(b.name));
  return list.map((n, i) => ({ id: n.id, label: n.name, icon: <NodeIcon n={n} all={all} size={16} />, children: treeOf(all, n.id, calm), gap: calm && !n.fixed && i === fixed.length && fixed.length > 0 }));
}

const QUICK: [string, IconName][] = [["Photos", "image"], ["Shots", "film-frame"], ["Sets", "home"], ["Locations", "location"], ["Sketches", "brush"], ["Compositions", "composition"], ["Templates", "template"], ["Boards", "board"], ["Shot lists", "list"], ["Timelines", "tracks"], ["Scripts", "script"]];
const plain = (label: string, icon: IconName, cls?: string) => <div key={label} className={cx("oc-row", "oc-tree__row", cls)} style={{ paddingLeft: 24 }}><Icon name={icon} /><span className="oc-row__main">{label}</span></div>;

export interface SideProps { all: Node[]; at: string | null; go?: (id: string | null) => void; open: string[]; onToggle?: (id: string) => void; before?: boolean; pins?: string[]; calm?: boolean; row?: TreeProps["row"] }
/** The places of the Files app. `before`: as it is today, with the type entries that look like folders. */
export function Side({ all, at, go, open, onToggle, before, pins = [], calm = true, row }: SideProps) {
  const project: TreeNode = { id: "root", label: "Ruinenlust", icon: <Icon name="reel" />, children: treeOf(before ? all.filter((n) => !isDefault(n)) : all, null, calm) };
  return (
    <div className="oc-tree ft-side" role="tree">
      {before && <><h5>Quick access</h5>{QUICK.map(([l, i]) => plain(l, i))}<h5>Breakdown</h5>{BREAKDOWN.slice(0, 4).map((x) => plain(x.name, x.glyph))}{plain("7 more", "more")}<hr /></>}
      {!before && pins.length > 0 && <><h5>Pinned</h5>{pins.map((id) => { const n = all.find((x) => x.id === id)!; return <div key={id} className="oc-row oc-tree__row" style={{ paddingLeft: 24 }} onClick={() => go?.(id)}><NodeIcon n={n} all={all} size={16} /><span className="oc-row__main">{n.name}</span></div>; })}<hr /></>}
      <FTree nodes={[project]} open={["root", ...open]} onToggle={onToggle} selected={at ?? "root"} onSelect={(id) => go?.(id === "root" ? null : id)} row={row} />
      <FTree nodes={[{ id: "home", label: "Home", icon: <Icon name="user" />, children: [{ id: "h1", label: "My presets", icon: <OwnIcon size={16} /> }] }]} open={[]} />
      <hr />
      <h5>Filters</h5>{plain("Night exteriors", "filter")}{!before && plain("All shots", "filter")}
      <hr />
      {plain("Recycle bin", "trash")}
    </div>
  );
}

/* ---- The window ---- */
const FILE = dragKind<string[]>("ft-files");
const PANELS: DockLayout = { left: { tabs: ["places"] }, right: { tabs: ["info"] } };
const NARROW: DockLayout = { left: { tabs: ["places"] } };
/** Something drawn over the window as it would be at one moment: a menu, what follows the pointer in a drag. */
export interface Over { x: number; y: number; menu?: MenuItemData[]; tip?: string; cursor?: string; drag?: { node: string; says: string | null }; pointer?: boolean }
export interface WindowProps {
  start?: Node[]; at?: string | null; view?: "list" | "cards"; sel?: string[];
  /** Default folders first, in their own order, under a heading; else everything by name. */
  calm?: boolean;
  /** Listed: every file of a type, wherever it lies. */
  filter?: string;
  info?: boolean; open?: string[]; pins?: string[];
  over?: Over; drop?: string; hover?: string; toast?: ComponentChildren; emptyNew?: boolean;
}
const count = (all: Node[], id: string) => { const n = all.filter((x) => x.in === id).length; return n ? `${n}` : ""; };

export function FilesWindow({ start = NEW, at: at0 = null, view: view0 = "list", sel = [], calm = true, filter, info, open: open0 = [], pins, over, drop, hover, toast: toast0, emptyNew }: WindowProps) {
  const [all, setAll] = useState(start), [at, setAt] = useState(at0), [view, setView] = useState(view0);
  const [selected, onSelect] = useState(sel), [cursor, onCursor] = useState<string | null>(null), [q, setQ] = useState("");
  const [open, setOpen] = useState(open0), [folded, setFolded] = useState<string[]>([]), [layout, setLayout] = useState(info ? PANELS : NARROW);
  const [said, setSaid] = useState<ComponentChildren>(toast0);
  const drops = useDropTargets();
  const byId = (id: string) => all.find((x) => x.id === id)!;
  const go = (id: string | null) => { setAt(id); onSelect([]); };
  const here = filter ? all.filter((n) => n.type === filter) : q ? all.filter((n) => matchesSearch(q, [n.name])) : all.filter((n) => n.in === at);
  const byName = (a: Node, b: Node) => a.name.localeCompare(b.name), ids = (l: Node[]) => l.map((x) => x.id);
  const fixed = here.filter((n) => n.fixed).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)), folders = here.filter((n) => isFolder(n) && !n.fixed).sort(byName), files = here.filter((n) => !isFolder(n)).sort(byName);
  const sections: BrowserSection[] = (calm && !filter
    ? [{ id: "fixed", head: { label: "Default folders" }, ids: ids(fixed) }, { id: "own", head: { label: "Folders", icon: "folder" as const }, ids: ids(folders) }, { id: "files", head: { label: "Files", icon: "file" as const }, ids: ids(files) }].filter((s) => s.ids.length).map((s) => ({ ...s, folded: folded.includes(s.id) }))
    : [{ id: "all", ids: ids([...[...fixed, ...folders].sort(byName), ...files]) }]);
  // One group alone needs no heading.
  const shown = sections.length === 1 ? [{ id: sections[0].id, ids: sections[0].ids }] : sections;
  const path: Node[] = [];
  for (let c = at ? byId(at) : undefined; c; c = c.in ? byId(c.in) : undefined) path.unshift(c);
  const cur = at ? byId(at) : null;

  /** What a drop of these onto a folder does: a fixed folder is never moved, so any key makes a shortcut to it. */
  const takes = (into: Node | null) => (d: Parameters<typeof FILE.in>[0], mode: string) => {
    const list = FILE.in(d)?.map(byId);
    if (!list || (into && list.some((n) => n.id === into.id || n.in === into.id))) return null;
    const where = into?.name ?? "Ruinenlust", link = mode === "link" || list.some((n) => n.fixed);
    return link ? `Link ${into?.fixed === DESKTOP ? "on" : "in"} ${where}` : `${mode === "copy" ? "Copy" : "Move"} to ${where}`;
  };
  const dropped = (into: Node | null) => (d: Parameters<typeof FILE.in>[0], _e: PointerEvent, _el: HTMLElement, mode: string) => {
    const list = FILE.in(d)!.map(byId), where = into?.name ?? "Ruinenlust";
    if (mode === "link" || list.some((n) => n.fixed)) {
      setAll((l) => [...l, ...list.map((n): Node => ({ id: `link-${n.id}-${l.length}`, name: n.name, type: "shortcut", to: n.id, in: into?.id ?? null }))]);
      setSaid(`Shortcut to ${list.length === 1 ? list[0].name : `${list.length} files`} made ${into?.fixed === DESKTOP ? "on" : "in"} ${where}`);
    } else {
      setAll((l) => l.map((n) => (list.some((x) => x.id === n.id) ? { ...n, in: into?.id ?? null } : n)));
      setSaid(`${list.length === 1 ? list[0].name : `${list.length} files`} moved to ${where}`);
    }
    onSelect([]);
  };
  const thing = (n: Node) => { const list = selected.includes(n.id) ? selected : [n.id]; return FILE.of(list, { icon: list.length > 1 ? <Icon name="files" /> : <NodeIcon n={n} all={all} size={20} />, name: list.length > 1 ? `${list.length} files` : n.name, count: list.length }); };
  const item = (id: string): JSX.HTMLAttributes<HTMLElement> => {
    const n = byId(id), target = isFolder(n) ? drops.target(id, { takes: takes(n), onDrop: dropped(n) }) : {};
    return { ...target, className: cx((drops.over === id || drop === id) && "is-drop", hover === id && "ft-hover"), onPointerDown: (e: PointerEvent) => dragThing(e, () => thing(n)) } as JSX.HTMLAttributes<HTMLElement>;
  };
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [{ id: "new", label: "New", icon: "plus", button: { text: "New", primary: true }, items: [{ id: "n-folder", label: "Folder", icon: "folder-plus" }, { id: "n-shot", label: "Shot", icon: "film-frame" }, { id: "n-sketch", label: "Sketch", icon: "brush" }] }, { id: "import", label: "Import…", icon: "upload", button: { text: "Import" } }, "-", { id: "rename", label: "Rename", icon: "edit", kbd: "F2", disabled: true }, { id: "bin", label: "Move to the recycle bin", icon: "trash", kbd: "Del", danger: true, disabled: true }] },
    { id: "view", label: "View", entries: [{ id: "view", label: "Shown as", inline: true, value: view, pick: (v: string) => setView(v as "list" | "cards"), options: [{ value: "list", label: "List", icon: "list" }, { value: "cards", label: "Cards", icon: "grid" }] }, "-", { id: "calm", label: "Default folders first", checked: calm, run: () => {} }] },
  ];
  const sub = cur?.fixed && isDefault(cur);
  const empty = cur && !here.length ? (sub
    ? <EmptyState icon={cur.fixed!.glyph} title={`No ${cur.name.toLowerCase()} yet`} action={emptyNew === false ? undefined : <Button variant="primary" icon="plus">New {(TYPE_NAMES[cur.fixed!.type] ?? cur.name).toLowerCase()}</Button>}>New {cur.name.toLowerCase()} start here. Folders of your own go in too.</EmptyState>
    : <EmptyState icon="folder" title="This folder is empty" />) : undefined;
  const g = over?.drag && byId(over.drag.node);
  return (
    <div className="ft-fill">
      <AppWindow title="Files" focused resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ inset: 0, minWidth: 0 }}>
        <FileBrowser
          frame={{ kind: "window", slate: cur ? { kind: "file", glyph: cur.fixed?.glyph ?? "folder", color: cur.fixed?.color ?? 5 } : { kind: "app", glyph: "folder", color: 5 }, name: cur?.name ?? "Files", menus, toolbar: { first: ["new", "import", BAR_GAP, "view"], choice: {}, onChange: () => {} },
            search: <>{filter && <Chip icon="filter" onRemove={() => {}}>Type: {TYPE_NAMES[filter]}</Chip>}<SearchInput size="sm" value={q} onChange={setQ} placeholder="Names" style={{ width: 130 }} /></>,
            dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS) }, panels: { places: { id: "places", title: "Folders", icon: "folder" }, inspector: { id: "info" } } }}
          places={<Side all={all} at={at} go={go} open={open} onToggle={(id) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))} pins={pins} calm
            row={(id) => { const n = all.find((x) => x.id === id); return id === "home" || id === "h1" ? undefined : { ...drops.target(`tree-${id}`, { takes: takes(n ?? null), onDrop: dropped(n ?? null) }), className: cx(drops.over === `tree-${id}` && "is-drop"), onPointerDown: n ? (e: PointerEvent) => dragThing(e, () => thing(n)) : undefined }; }} />}
          path={filter ? { items: [{ id: "root", label: "Ruinenlust" }, { id: "f", label: `Every ${TYPE_NAMES[filter].toLowerCase()}` }] } : { items: [{ id: "root", label: "Ruinenlust" }, ...path.map((x) => ({ id: x.id, label: x.name }))], onNavigate: (id) => go(id === "root" ? null : id) }}
          inspector={<p className="ft-quiet">Nothing selected</p>}
          status={<>{here.length} {here.length === 1 ? "file" : "files"}{selected.length > 0 && <> · <strong>{selected.length} selected</strong></>}</>}
          view={view} sections={shown} onFold={(id) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))}
          list={{ columns: filter ? [{ key: "name", label: "Name" }, { key: "in", label: "In", width: 170 }, { key: "meta", label: "About", width: 110 }] : [{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 130 }, { key: "n", label: "Files", width: 60, numeric: true }] }}
          row={(id) => { const n = byId(id), inside = n.in ? byId(n.in) : null; return { name: <span className="ft-name"><NodeIcon n={n} all={all} size={20} />{n.name}</span>, type: typeName(n), n: isFolder(n) ? count(all, id) : "", meta: n.meta, in: <span className="ft-name">{inside ? <NodeIcon n={inside} all={all} size={16} /> : <Icon name="reel" />}{inside?.name ?? "Ruinenlust"}</span> }; }}
          card={(id) => { const n = byId(id); return { name: n.name, query: q, meta: isFolder(n) ? (count(all, id) ? `${count(all, id)} ${all.filter((x) => x.in === id).every(isFolder) ? "folders" : "files"}` : "Empty") : n.meta ?? typeName(n), art: <NodeIcon n={n} all={all} size={48} />, dropTarget: drops.over === id || drop === id, className: cx(hover === id && "ft-hover") }; }}
          empty={empty}
          selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={(id) => { if (isFolder(byId(id))) go(id); }} item={item}
          pane={drops.target("pane", { takes: takes(cur), onDrop: dropped(cur) }) as JSX.HTMLAttributes<HTMLDivElement>} />
      </AppWindow>
      {said && <div className="ft-toast"><Toast tone="success" onDismiss={() => setSaid(null)}>{said}</Toast></div>}
      {over?.menu && <div className="ft-over" style={{ left: over.x, top: over.y }}><Menu items={over.menu} cursor={over.cursor} />{over.tip && <span className="ft-tip">{over.tip}</span>}</div>}
      {g && over?.drag && <div className="ft-over ft-ghost" style={{ left: over.x, top: over.y }}><Icon name="cursor" className="ft-pointer" /><DragCard icon={<NodeIcon n={g} all={all} size={20} />} name={g.name} /><DragLabel says={over.drag.says} /></div>}
    </div>
  );
}
/** A frame of the window in one state. */
export const files = (p: WindowProps) => function Files() { return <FilesWindow {...p} />; };

/** The menu of a default folder: what would rename, move or delete it is off, with the reason where the pointer rests. */
export const FIXED_MENU: MenuItemData[] = [
  { id: "open", label: "Open", icon: "folder-open", kbd: "↵" }, { id: "window", label: "Open in a new window", icon: "external" },
  { separator: true } as MenuItemData,
  { id: "new", label: "New", icon: "plus", items: [{ id: "a", label: "Folder" }] },
  { id: "link", label: "Shortcut on the desktop", icon: "shortcut" }, { id: "pin", label: "Pin to the side bar", icon: "pin" },
  { separator: true } as MenuItemData,
  { id: "rename", label: "Rename", icon: "edit", kbd: "F2", disabled: true }, { id: "copy", label: "Duplicate", icon: "copy", disabled: true }, { id: "move", label: "Move to…", icon: "folder", disabled: true },
  { separator: true } as MenuItemData,
  { id: "bin", label: "Move to the recycle bin", icon: "trash", kbd: "Del", danger: true, disabled: true },
];

/* ---- The side bar alone, before and after ---- */
export const side = (p: Partial<SideProps> & { worked?: boolean }) => function SideFrame() {
  const [open, setOpen] = useState(p.open ?? []), [at, setAt] = useState<string | null>(p.at ?? null);
  return <div className="ft-sidebox"><Side all={p.worked === false ? NEW : USED} at={at} go={setAt} open={open} onToggle={(id) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))} {...p} /></div>;
};

/* ---- States of one row, side by side ---- */
function StatesIn() {
  const shots = NEW.find((n) => n.id === "d-shot")!, own: Node = { id: "o", name: "Day 1", type: "folder", in: null };
  const STATES: [string, string][] = [["At rest", ""], ["Pointed at", "ft-hover"], ["Selected", "is-selected"], ["Selected, pointed at", "is-selected ft-hover-sel"], ["Keyboard focus", "ft-focus"], ["A drop goes in", "is-drop"]];
  const row = (n: Node, cls: string) => <div className={cx("oc-row", "oc-tree__row", cls)} style={{ paddingLeft: 24 }}><NodeIcon n={n} all={NEW} size={16} /><span className="oc-row__main">{n.name}</span></div>;
  const line = (n: Node, cls: string) => <div className={cx("oc-row", "oc-row--lg", cls === "is-drop" ? "ft-drop" : cls)}><NodeIcon n={n} all={NEW} size={20} /><span className="oc-row__main">{n.name}</span></div>;
  const card = (n: Node, cls: string) => <div className={cx("oc-filecard", cls.includes("is-selected") && "is-selected", cls === "is-drop" && "is-drop", cls.includes("hover") && "ft-hover", cls === "ft-focus" && "ft-focus")}><span className="oc-filecard__art"><NodeIcon n={n} all={NEW} size={48} /></span><span className="oc-filecard__name">{n.name}</span></div>;
  return (
    <div className="ft-page">
      <div className="ft-states">
        <span />{STATES.map(([l]) => <h4 key={l}>{l}</h4>)}
        <h4>Tree</h4>{STATES.map(([l, c]) => <div key={l} className="ft-states__tree">{row(shots, c)}{row(own, c)}</div>)}
        <h4>List</h4>{STATES.map(([l, c]) => <div key={l} className="ft-states__list">{line(shots, c)}{line(own, c)}</div>)}
        <h4>Cards</h4>{STATES.map(([l, c]) => <div key={l} className="ft-states__cards">{card(shots, c)}</div>)}
      </div>
      <h4>What follows the pointer · a file onto Shots · Ctrl held · Alt held · a default folder onto a folder of one's own · onto itself</h4>
      <div className="ft-states__drags">
        {([["p", "12A · Courtyard, wide", "Move to Shots"], ["p", "12A · Courtyard, wide", "Copy to Shots"], ["p", "12A · Courtyard, wide", "Link in Shots"], ["d", "Shots", "Link in Day 1"], ["d", "Shots", null]] as const).map(([k, name, says], i) => (
          <span key={i} className="ft-ghost"><DragCard icon={k === "d" ? <NodeIcon n={shots} all={NEW} size={20} /> : <AppIcon kind="file" glyph="film-frame" color={1} size={20} />} name={name} /><DragLabel says={says} /></span>
        ))}
      </div>
    </div>
  );
}
export function States() { return <div className="ft-halves"><div className="ft-half" data-theme="light"><StatesIn /></div><div className="ft-half" data-theme="dark"><StatesIn /></div></div>; }

/** A default folder and a link to it, as icons: on the desktop, in a list, in a tree. */
export function LinkIcons() {
  const [design] = useDesign(), shots = homeOf("shot")!;
  return (
    <div className="ft-page">
      <h4>A default folder · a shortcut to it: the same icon with the arrow</h4>
      <div className="ft-set">{[16, 20, 24, 36, 48].map((s) => <span key={s} className="ft-set__one"><span style={{ display: "flex", gap: 10, alignItems: "end" }}><FolderIcon design={design} glyph={shots.glyph} color={shots.color} size={s} /><FolderIcon design={design} glyph={shots.glyph} color={shots.color} size={s} shortcut /></span><small>{s}</small></span>)}</div>
    </div>
  );
}
