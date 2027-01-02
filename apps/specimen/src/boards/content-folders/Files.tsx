// Where a file's content folders show in Files (#774): not in the project's tree, since they lie in no folder of it.
// One reaches them through the file: its window, its Properties in Files, the docked Files panel's "In this prop",
// and "Used in" on a file that is linked in one. The tree can show them, as a setting.
import { useState } from "preact/hooks";
import { Chip, FileBrowser, Highlight, Icon, PropertyList, PropertyRow, PropertySection, SearchInput, Toast, Tree, type BrowserSection, type CommandMenu, type DockLayout, type TreeNodeData } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { ContentList } from "./Content";
import { FILES, LANTERN, PROJECT, PROPS, TREE, file, holdsText, pic, rows, type Fake, type Item } from "./data";
import { ContentFolder, FileArt, ProjectFolder, ShortcutArt, Toasts, Win } from "./kit";

const folderNode = (i: Item): TreeNodeData[] => (i.folder === undefined ? [] : [{ id: `cf:${i.id}`, label: i.folder, icon: <ContentFolder size={16} />, children: i.kids.flatMap(folderNode) }]);
/** The project's folder tree: the default folders, then one's own. `content`: files with content folders stand in it, with those under them. */
const places = (content: boolean): TreeNodeData[] => [
  { id: "photos", label: "Photos", icon: <ProjectFolder fixed="photo" size={16} />, children: [{ id: "pier", label: "Pier at night", icon: <ProjectFolder size={16} /> }] },
  { id: "shots", label: "Shots", icon: <ProjectFolder fixed="shot" size={16} /> },
  { id: "sketches", label: "Sketches", icon: <ProjectFolder fixed="sketch" size={16} /> },
  { id: "boards", label: "Boards", icon: <ProjectFolder fixed="board" size={16} /> },
  { id: "breakdown", label: "Breakdown", icon: <ProjectFolder fixed="script" size={16} />, children: [
    { id: "scenes", label: "Scenes", icon: <ProjectFolder fixed="scene" size={16} /> },
    { id: "props", label: "Props", icon: <ProjectFolder fixed="prop" size={16} />, children: content ? [{ id: "lantern", label: LANTERN.name, icon: <FileArt f={LANTERN} size={16} />, children: TREE.flatMap(folderNode) }] : undefined },
    { id: "costumes", label: "Costumes", icon: <ProjectFolder fixed="costume" size={16} /> },
  ] },
  { id: "own", label: "Art department", icon: <ProjectFolder size={16} />, apart: true },
];
const PANELS: DockLayout = { left: { tabs: ["places"] }, right: { tabs: ["info"] } };
const MENUS: CommandMenu[] = [{ id: "file", label: "File", entries: [{ id: "new", label: "New", icon: "plus", button: { text: true, primary: true } }] }, { id: "edit", label: "Edit", entries: [] }, { id: "view", label: "View", entries: [] }];

/** What Files says of the selected prop: its properties, and its content with the folders, to look through and to open. */
function Inspector({ f }: { f: Fake }) {
  const has = f.id === LANTERN.id;
  return (
    <PropertyList>
      <div className="cf-phead"><FileArt f={f} size={40} /><span><strong>{f.name}</strong><br /><span className="cf-quiet">Prop</span></span></div>
      <PropertySection title="File" icon="info"><PropertyRow label="In" value={f.place} /><PropertyRow label="Holds" value={has ? holdsText(TREE) : "Nothing yet"} /></PropertySection>
      {has && <PropertySection title="Content" icon="files"><div className="cf-inset"><ContentList start={TREE} readOnly folded={["shapes", "final"]} /></div></PropertySection>}
    </PropertyList>
  );
}

/** Files on Breakdown › Props. `tree`: the setting that lists content folders under their file in the folder tree. */
export const files = ({ tree = false, sel: sel0 = LANTERN.id }: { tree?: boolean; sel?: string } = {}) => function FilesWindow() {
  const [selected, onSelect] = useState([sel0]), [cursor, onCursor] = useState<string | null>(sel0), [layout, setLayout] = useState(PANELS), [at, setAt] = useState(tree ? "cf:brain" : "props");
  const one = PROPS.find((p) => p.id === selected[0]);
  return (
    <Win title="Files">
      <FileBrowser
        frame={{ kind: "window", slate: { kind: "app", glyph: "folder", color: 5 }, name: "Files", menus: MENUS, toolbar: { first: ["new"], choice: {}, onChange: () => {} }, search: <SearchInput size="sm" value="" onChange={() => {}} placeholder="Search" style={{ width: 170 }} />,
          dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), }, panels: { inspector: { id: "info" }, places: { id: "places", title: "Folders", icon: "folder" } } }}
        places={<Tree nodes={places(tree)} selected={at} onSelect={setAt} defaultExpanded={["breakdown", "props", "lantern", "cf:brain"]} />}
        path={{ items: [{ id: "p", label: PROJECT }, { id: "b", label: "Breakdown" }, { id: "props", label: "Props" }] }}
        inspector={one ? <Inspector key={one.id} f={one} /> : null}
        status={<>{PROPS.length} props{selected.length > 0 && <> · <strong>{selected.length} selected</strong></>}</>}
        view="list" sections={[{ id: "all", ids: PROPS.map((p) => p.id) }]}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "scenes", label: "Scenes", width: 90 }, { key: "holds", label: "Holds", width: 150 }] }}
        row={(id) => { const p = PROPS.find((x) => x.id === id)!; return { name: <span className="cf-name"><FileArt f={p} />{p.name}</span>, scenes: id === LANTERN.id ? "4, 7, 12" : "7", holds: id === LANTERN.id ? holdsText(TREE) : "" }; }}
        card={(id) => { const p = PROPS.find((x) => x.id === id)!; return { name: p.name, meta: "Prop", art: <FileArt f={p} size={48} /> }; }}
        selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={() => {}} />
    </Win>
  );
};

/** The docked Files panel of the prop's window with the ready-made filter "In this prop": the content by its folders. */
export function Panel() {
  const [q, setQ] = useState(""), [only, setOnly] = useState(true), [folded, setFolded] = useState<string[]>([]), [selected, onSelect] = useState<string[]>([]), [cursor, onCursor] = useState<string | null>(null), [open, setOpen] = useState(false);
  const all = rows(TREE, []), shown = (ids: string[]) => ids.filter((id) => matchesSearch(q, [file(id).name]));
  const folders = all.filter((r) => r.item.folder !== undefined);
  const linksIn = (parent: string | null) => all.flatMap((x) => (x.parent === parent && x.item.folder === undefined ? [x.item.file] : []));
  const path = (id: string | null): string => { const r = all.find((x) => x.item.id === id); return r ? [path(r.parent), r.item.folder].filter(Boolean).join(" › ") : ""; };
  const linked = new Set(all.flatMap((r) => (r.item.folder === undefined ? [r.item.file] : [])));
  const sections: BrowserSection[] = only
    ? [...folders.map((r) => ({ id: r.item.id, head: { label: path(r.item.id), icon: "folder" as const }, ids: shown(linksIn(r.item.id)).map((f) => `${r.item.id}/${f}`), folded: folded.includes(r.item.id) })),
      { id: "top", head: { label: "In no folder" }, ids: shown(linksIn(null)).map((f) => `top/${f}`), folded: folded.includes("top") }].filter((s) => s.ids.length || (!q && s.id !== "top"))
    : [{ id: "all", ids: shown(FILES.filter((f) => f.place.startsWith("Photos")).map((f) => f.id)).map((f) => `all/${f}`) }];
  const of = (id: string) => file(id.split("/")[1]);
  return (
    <div className="cf-panel">
      <FileBrowser
        frame={{ kind: "panel", places: open, onPlaces: setOpen, previewSize: 0, onPreviewSize: () => {} }}
        tools={<span className="cf-tools"><SearchInput size="sm" value={q} onChange={setQ} placeholder="Search" /><Chip icon="filter" selected={only} onToggle={setOnly}>In this prop</Chip></span>}
        places={<Tree nodes={places(false)} selected="photos" defaultExpanded={["photos"]} />}
        path={{ items: only ? [{ id: "p", label: PROJECT }] : [{ id: "p", label: PROJECT }, { id: "ph", label: "Photos" }] }}
        inspector={null}
        status={only ? <>The content of {LANTERN.name}, by its folders</> : <>Photos, sketches and boards can be added</>}
        view="list" sections={sections} onFold={(id) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "in", label: "Lies in", width: 130 }] }}
        row={(id) => { const f = of(id); return { name: <span className="cf-name"><FileArt f={f} /><Highlight text={f.name} query={q} />{!only && linked.has(f.id) && <Icon name="check" size={12} />}</span>, in: f.place }; }}
        card={(id) => { const f = of(id); return { name: f.name, picture: f.hue !== undefined, art: f.hue !== undefined ? <img className="cf-cardpic" src={pic(f.hue)} alt="" /> : <FileArt f={f} size={48} /> }; }}
        selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={() => {}} />
    </div>
  );
}

/** A photo's Properties in Files: "Used in" names the file and the folder it is linked in. */
export function UsedIn() {
  const f = file("front");
  return (
    <div className="cf-panel">
      <PropertyList>
        <div className="cf-phead"><img className="cf-phead__pic" src={pic(f.hue!)} alt="" /><span><strong>{f.name}</strong><br /><span className="cf-quiet">Photo</span></span></div>
        <PropertySection title="File" icon="info"><PropertyRow label="In" value="Photos" /><PropertyRow label="Created" value="12 Nov 2026" /></PropertySection>
        <PropertySection title="Used in" icon="link">
          <ul className="cf-used">
            <li><FileArt f={LANTERN} size={20} /><span>{LANTERN.name}<span className="cf-quiet"> › Final design</span></span></li>
            <li><FileArt f={LANTERN} size={20} /><span>{LANTERN.name}<span className="cf-quiet"> › Brainstorming › Shapes</span></span></li>
            <li><FileArt f={{ type: "board" }} size={20} /><span>Prop brainstorm</span></li>
          </ul>
        </PropertySection>
      </PropertyList>
    </div>
  );
}

const MADE: { id: string; name: string; says: string; f?: Fake; folder?: boolean }[] = [
  { id: "shapes", name: "Shapes", says: "4 shortcuts", folder: true }, { id: "light", name: "Light", says: "Empty", folder: true },
  { id: "p3", name: "Pasted image 3", says: "Shortcut to a photo in Photos", f: file("p3") }, { id: "moods", name: "Light moods", says: "Shortcut to a board in Boards", f: file("moods") },
];
/** What a content folder dropped on the project leaves in Files: a folder of one's own with a shortcut to each file; nothing moved. */
export function Shortcuts() {
  const [selected, onSelect] = useState<string[]>([]), [cursor, onCursor] = useState<string | null>(null), [layout, setLayout] = useState(PANELS);
  return (
    <Win title="Files">
      <FileBrowser
        frame={{ kind: "window", slate: { kind: "app", glyph: "folder", color: 5 }, name: "Files", menus: MENUS, toolbar: { first: ["new"], choice: {}, onChange: () => {} },
          dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS) }, panels: { inspector: { id: "info" }, places: { id: "places", title: "Folders", icon: "folder" } } }}
        places={<Tree nodes={[...places(false), { id: "made", label: "Brainstorming", icon: <ProjectFolder size={16} />, children: [{ id: "m1", label: "Shapes", icon: <ProjectFolder size={16} /> }, { id: "m2", label: "Light", icon: <ProjectFolder size={16} /> }] }]} selected="made" defaultExpanded={["made"]} />}
        path={{ items: [{ id: "p", label: PROJECT }, { id: "b", label: "Brainstorming" }] }}
        inspector={null}
        status={<>2 folders · 2 shortcuts</>}
        view="list" sections={[{ id: "all", ids: MADE.map((m) => m.id) }]}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "says", label: "Type", width: 220 }] }}
        row={(id) => { const m = MADE.find((x) => x.id === id)!; return { name: <span className="cf-name">{m.folder ? <ProjectFolder size={24} /> : <ShortcutArt f={m.f!} />}{m.name}</span>, says: m.says }; }}
        card={(id) => { const m = MADE.find((x) => x.id === id)!; return { name: m.name, art: m.folder ? <ProjectFolder size={48} /> : <ShortcutArt f={m.f!} size={48} /> }; }}
        selected={selected} onSelect={onSelect} cursor={cursor} onCursor={onCursor} onOpen={() => {}} />
      <Toasts><Toast tone="success" action={{ label: "Undo" }} onDismiss={() => {}}>A folder “Brainstorming” with 6 shortcuts is at the top of {PROJECT}</Toast></Toasts>
    </Win>
  );
}
