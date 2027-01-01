// Files in a place (#748), on the real file browser: Home shows the home's folders and files, a project its own. The
// other place is not in the tree (recommended; showing it would be a setting).
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { BAR_GAP, FileBrowser, Icon, SearchInput, cx, type BrowserSection, type CommandMenu, type DockLayout } from "@openclapper/design";
import { DESKTOP, FLOWS, SETTINGS, TOP, WORKED, type Def } from "../folders-tasks/data";
import { FTree, type TreeNode } from "../folders-tasks/Files";
import { FILE_LOOK, HOME_FILES, HOME_FIXED, HOME_REMOTES, HOME_TOP, type Place } from "./data";
import { DeskWindow } from "./Desk";
import { DefFolder, FileArt, HomeGlyph, OwnFolder } from "./kit";

interface Node { id: string; name: string; type: string; in: string | null; def?: Def; meta?: string }
const fixed = (x: Def): Node => ({ id: x.id, name: x.name, type: "folder", in: x.in ?? null, def: x });
/** The files of a place. A flow and its folder are there only while the project has Flows on and the account the grant. */
export function filesOf(place: Place, { grant, flows }: { grant?: boolean; flows?: boolean } = {}): Node[] {
  if (place === "home") return [...HOME_TOP, ...(grant ? [HOME_REMOTES] : []), ...HOME_FIXED].map(fixed).concat(HOME_FILES.filter((x) => grant || x.type !== "remote"));
  return [...TOP, ...(flows && grant ? [FLOWS] : []), DESKTOP, SETTINGS].map(fixed).concat(WORKED, flows && grant ? [{ id: "fl1", name: "Car chase, night", type: "flow", in: "d-flow", meta: "2:10 · 6 tracks" }, { id: "fl2", name: "Dawn in the kitchen", type: "flow", in: "d-flow", meta: "0:45 · 3 tracks" }] : []);
}
const isFolder = (n: Node) => n.type === "folder";
const art = (n: Node, size: number) => (n.def ? <DefFolder def={n.def} size={size} /> : isFolder(n) ? <OwnFolder size={size} /> : <FileArt type={n.type} size={size} />);
function treeOf(all: Node[], parent: string | null): TreeNode[] {
  const here = all.filter((n) => n.in === parent && isFolder(n)), own = here.filter((n) => !n.def);
  return [...here.filter((n) => n.def), ...own].map((n, i, l) => ({ id: n.id, label: n.name, icon: art(n, 16), children: treeOf(all, n.id), gap: !n.def && l[i - 1]?.def !== undefined && i > 0 }));
}
const plain = (label: string, icon: ComponentChildren) => <div key={label} className="oc-row oc-tree__row" style={{ paddingLeft: 24 }}>{icon}<span className="oc-row__main">{label}</span></div>;

const PANELS: DockLayout = { left: { tabs: ["places"] } };
export interface FilesProps {
  place: Place; project?: string; grant?: boolean; flows?: boolean;
  at?: string | null; sel?: string[]; view?: "list" | "cards";
  /** The other place in the tree too: what a setting would add. */
  other?: boolean;
  hover?: string;
}
/** The Files app of a place, to fill a window. */
export function FilesBody({ place, project = "Ruinenlust", grant, flows, at: at0 = null, sel = [], view: view0 = "list", other, hover }: FilesProps) {
  const all = filesOf(place, { grant, flows });
  const [at, setAt] = useState(at0), [selected, onSelect] = useState(sel), [cursor, onCursor] = useState<string | null>(null), [view, setView] = useState(view0), [q, setQ] = useState(""), [layout, setLayout] = useState(PANELS);
  const [open, setOpen] = useState<string[]>([]);
  const byId = (id: string) => all.find((x) => x.id === id)!, cur = at ? byId(at) : null, root = place === "home" ? "Home" : project;
  const here = all.filter((n) => n.in === at), ids = (l: Node[]) => l.map((x) => x.id);
  const groups: BrowserSection[] = [
    { id: "fixed", head: { label: "Default folders" }, ids: ids(here.filter((n) => n.def)) },
    { id: "own", head: { label: "Folders", icon: "folder" as const }, ids: ids(here.filter((n) => isFolder(n) && !n.def)) },
    { id: "files", head: { label: "Files", icon: "file" as const }, ids: ids(here.filter((n) => !isFolder(n))) },
  ].filter((s) => s.ids.length);
  const sections = groups.length === 1 ? [{ id: groups[0].id, ids: groups[0].ids }] : groups;
  const count = (id: string) => { const n = all.filter((x) => x.in === id).length; return n ? `${n}` : ""; };
  const typeName = (n: Node) => (n.def ? "Default folder" : isFolder(n) ? "Folder" : FILE_LOOK[n.type]?.[2] ?? n.type);
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [{ id: "new", label: "New", icon: "plus", button: { text: "New", primary: true }, items: [{ id: "n-folder", label: "Folder", icon: "folder-plus" }] }, { id: "import", label: "Import…", icon: "upload", button: { text: "Import" } }] },
    { id: "view", label: "View", entries: [{ id: "view", label: "Shown as", inline: true, value: view, pick: (v: string) => setView(v as "list" | "cards"), options: [{ value: "list", label: "List", icon: "list" }, { value: "cards", label: "Cards", icon: "grid" }] }] },
  ];
  const tree: TreeNode = { id: "root", label: root, icon: place === "home" ? <HomeGlyph /> : <Icon name="reel" />, children: treeOf(all, null) };
  return (
    <FileBrowser
      frame={{ kind: "window", slate: cur ? { kind: "file", glyph: cur.def?.glyph ?? "folder", color: cur.def?.color ?? 5 } : { kind: "app", glyph: "folder", color: 5 }, name: cur?.name ?? "Files", menus, toolbar: { first: ["new", "import", BAR_GAP, "view"], choice: {}, onChange: () => {} },
        search: <SearchInput size="sm" value={q} onChange={setQ} placeholder="Names" style={{ width: 130 }} />,
        dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS) }, panels: { places: { id: "places", title: "Folders", icon: "folder" }, inspector: { id: "info" } } }}
      places={<div className="oc-tree hm-side" role="tree">
        <FTree nodes={[tree]} open={["root", ...open]} onToggle={(id) => setOpen((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]))} selected={at ?? "root"} onSelect={(id) => { setAt(id === "root" ? null : id); onSelect([]); }} />
        {other && <><hr />{plain(place === "home" ? "Ruinenlust" : "Home", place === "home" ? <Icon name="reel" /> : <HomeGlyph />)}</>}
        <hr />
        <h5>Filters</h5>{plain(place === "home" ? "Scripts I am writing" : "Night exteriors", <Icon name="filter" />)}
        <hr />
        {plain("Recycle bin", <Icon name="trash" />)}
      </div>}
      path={{ items: [{ id: "root", label: root }, ...(cur ? [{ id: cur.id, label: cur.name }] : [])], onNavigate: (id) => setAt(id === "root" ? null : id) }}
      inspector={null}
      status={<>{here.length} {here.length === 1 ? "file" : "files"}{selected.length > 0 && <> · <strong>{selected.length} selected</strong></>}</>}
      view={view} sections={sections}
      list={{ columns: [{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 130 }, { key: "n", label: cur ? "About" : "Files", width: cur ? 150 : 60, numeric: !cur }] }}
      row={(id) => { const n = byId(id); return { name: <span className="hm-name">{art(n, 20)}{n.name}</span>, type: typeName(n), n: isFolder(n) ? count(id) : n.meta ?? "" }; }}
      card={(id) => { const n = byId(id); return { name: n.name, meta: isFolder(n) ? (count(id) ? `${count(id)} files` : "Empty") : n.meta ?? typeName(n), art: art(n, 48) }; }}
      selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={(id) => { if (isFolder(byId(id))) setAt(id); }}
      item={(id) => ({ className: cx(hover === id && "hm-hover") }) as JSX.HTMLAttributes<HTMLElement>} />
  );
}
/** Files as a window on a desk. */
export function FilesWindow({ win, ...p }: FilesProps & { win: Parameters<typeof DeskWindow>[0]["at"] }) { return <DeskWindow title="Files" at={win}><FilesBody {...p} /></DeskWindow>; }
