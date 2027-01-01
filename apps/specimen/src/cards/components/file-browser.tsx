// The file browser (docs/design.md, "The file browser"): as a window of its own, and docked in another one.
import { BAR_GAP, AppIcon, Button, FileBrowser, moved, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, Tree, type BrowserSection, type DockLayout, type FileBrowserProps, type IconName, type TreeNodeData } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { useState } from "preact/hooks";
import { L, Pair } from "../../kit";

interface F { id: string; name: string; type: string; glyph: IconName; color: number; in: string | null; light?: "day" | "night" }
const f = (id: string, name: string, type: string, glyph: IconName, color: number, inside: string | null = null, light?: F["light"]): F => ({ id, name, type, glyph, color, in: inside, light });
const FILES: F[] = [
  f("scout", "Scouting", "Folder", "folder", 5), f("old", "Older", "Folder", "folder", 5, "scout"),
  f("s1", "Harbour, wide", "Shot", "film-frame", 1, null, "day"), f("s2", "Harbour, close", "Shot", "film-frame", 1, null, "night"), f("s3", "Pier", "Shot", "film-frame", 1, null, "day"), f("s4", "Quay", "Shot", "film-frame", 1),
  f("c1", "Floor plan", "Sketch", "brush", 7, "scout"), f("c2", "Lighting", "Sketch", "brush", 7, "scout"), f("c3", "First idea", "Sketch", "brush", 7, "old"),
];
const LIGHT = [{ id: "day", label: "Day", color: "var(--cat-2)" }, { id: "night", label: "Night", color: "var(--cat-1)" }];
const PANELS: DockLayout = { left: { tabs: ["places"] }, right: { tabs: ["info"] } };
const box = { display: "flex", border: "1px solid var(--border-window)", borderRadius: 6, overflow: "hidden", marginBottom: 12 };
const byId = (id: string) => FILES.find((x) => x.id === id)!;

/** What both shapes share: where one is, what is searched, grouped and selected. */
function useFiles(start: { grouped?: boolean; view?: "list" | "cards"; sel?: string[] }) {
  const [at, setAt] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [view, setView] = useState(start.view ?? "list");
  const [grouped, setGrouped] = useState(!!start.grouped);
  const [folded, setFolded] = useState<string[]>([]);
  const [selected, onSelect] = useState<string[]>(start.sel ?? []);
  const [cursor, onCursor] = useState<string | null>(null);
  const [order, setOrder] = useState(FILES.map((x) => x.id));
  const go = (id: string | null) => { setAt(id); onSelect([]); };
  const list = order.map(byId).filter((x) => (q ? matchesSearch(q, [x.name]) : x.in === at)), ids = (l: F[]) => l.map((x) => x.id);
  const dirs = list.filter((x) => x.type === "Folder"), files = list.filter((x) => x.type !== "Folder");
  const sections: BrowserSection[] = !grouped ? [{ id: "all", ids: ids(list) }] : [
    { id: "folders", head: { label: "Folders", icon: "folder" as const }, ids: ids(dirs) },
    ...LIGHT.map((o) => ({ id: o.id, head: { label: o.label, color: o.color }, ids: ids(files.filter((x) => x.light === o.id)) })),
    { id: "none", head: { label: "No value" }, ids: ids(files.filter((x) => !x.light)) },
  ].filter((s) => s.ids.length).map((s) => ({ ...s, folded: folded.includes(s.id) }));
  const path: F[] = [];
  for (let c = at ? byId(at) : undefined; c; c = c.in ? byId(c.in) : undefined) path.unshift(c);
  const node = (x: F): TreeNodeData => ({ id: x.id, label: x.name, icon: <AppIcon kind="folder" glyph="folder" color={5} size={16} />, children: FILES.filter((y) => y.in === x.id && y.type === "Folder").map(node) });
  const one = selected.length === 1 ? byId(selected[0]) : null;
  const props: Omit<FileBrowserProps, "frame" | "inspector"> = {
    tools: <SearchInput size="sm" value={q} onChange={setQ} placeholder="Names" style={{ width: 120 }} />,
    views: <>
      <Button size="sm" variant="quiet" icon="rows" selected={grouped} onClick={() => setGrouped(!grouped)}>Group</Button>
      <Segmented label="View" value={view} onChange={(v) => setView(v as "list" | "cards")} options={[{ value: "list", icon: "list", title: "List" }, { value: "cards", icon: "grid", title: "Cards" }]} />
    </>,
    places: <Tree nodes={[{ id: "root", label: "Night pier", icon: "reel", children: FILES.filter((x) => !x.in && x.type === "Folder").map(node) }]} defaultExpanded={["root"]} expanded={["root", ...path.map((x) => x.id)]} selected={at ?? "root"} onSelect={(id) => go(id === "root" ? null : id)} />,
    path: { items: [{ id: "root", label: "Night pier" }, ...path.map((x) => ({ id: x.id, label: x.name }))], onNavigate: (id) => go(id === "root" ? null : id) },
    status: <>{list.length} files{selected.length > 0 && <> · <strong>{selected.length} selected</strong></>}</>,
    view, sections, onFold: (id) => setFolded(folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id]),
    list: { columns: [{ key: "name", label: "Name" }, { key: "type", label: "Type", width: 90 }] },
    row: (id) => { const x = byId(id); return { name: <span style={{ display: "flex", alignItems: "center", gap: 8 }}><AppIcon kind={x.type === "Folder" ? "folder" : "file"} glyph={x.glyph} color={x.color} size={20} />{x.name}</span>, type: x.type }; },
    card: (id) => { const x = byId(id); return { name: x.name, query: q, meta: x.type, art: <AppIcon kind={x.type === "Folder" ? "folder" : "file"} glyph={x.glyph} color={x.color} size={48} /> }; },
    selected, onSelect, cursor, onCursor, onOpen: (id) => { if (byId(id).type === "Folder") go(id); },
    onReorder: grouped || q ? undefined : (from, to) => { const shown = moved(ids(list), from, to); let n = 0; setOrder(order.map((id) => (list.some((x) => x.id === id) ? shown[n++] : id))); },
  };
  return { props, one };
}

const About = ({ x }: { x: F }) => <PropertyList><PropertySection title={x.type} icon="info"><PropertyRow label="Name" value={x.name} /><PropertyRow label="In" value={x.in ? byId(x.in).name : "Top level"} /></PropertySection></PropertyList>;

function Window() {
  const { props, one } = useFiles({ grouped: true });
  const [layout, setLayout] = useState(PANELS);
  return (
    <div style={{ ...box, height: 420 }}>
      <FileBrowser {...props} inspector={one ? <About x={one} /> : <p style={{ padding: 12, margin: 0, color: "var(--text-secondary)" }}>Nothing selected</p>}
        frame={{ kind: "window", slate: { kind: "app", glyph: "folder", color: 5 }, name: "Files", menus: [{ id: "file", label: "File", entries: [{ id: "new", label: "New folder", icon: "plus", button: { text: "New", primary: true } }] }], toolbar: { first: [BAR_GAP, "new"], choice: {}, onChange: () => {} }, search: props.tools,
          dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS) }, panels: { places: { id: "places", title: "Folders", icon: "folder" }, inspector: { id: "info" } } }} />
    </div>
  );
}

function Panel() {
  const { props, one } = useFiles({ view: "cards", sel: ["s1"] });
  const [places, setPlaces] = useState(true);
  const [size, setSize] = useState(200);
  return (
    <div style={{ ...box, height: 520, maxWidth: 540 }}>
      <FileBrowser {...props} frame={{ kind: "panel", places, onPlaces: setPlaces, previewSize: size, onPreviewSize: setSize }}
        inspector={one && (
          <div style={{ display: "grid", gridTemplateColumns: "3fr 2fr", gap: 12, height: "100%", padding: 12, boxSizing: "border-box" }}>
            <div style={{ display: "grid", placeItems: "center", minHeight: 0, borderRadius: 3, background: "var(--photo-bg)" }}><AppIcon kind="file" glyph={one.glyph} color={one.color} size={64} /></div>
            <div><strong>{one.name}</strong><div style={{ color: "var(--text-secondary)" }}>{one.type}</div></div>
          </div>
        )} />
    </div>
  );
}

function Demo() {
  return (
    <div>
      <L>a window of its own · groups that fold, folders first, no value last · click, Ctrl, Shift, a rectangle</L>
      <Window />
      <L>docked in another window · the button folds the folders away · a border to drag over the selected file · cards in an order of their own</L>
      <Panel />
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
