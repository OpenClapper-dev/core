// A file's content with folders (#774): the list as a tree that folds, is put in another order and takes folders, and
// the window of a prop around it. The rows work: drag one (plain moves, Ctrl adds the file to a second folder), right
// click, New folder, rename in place. Nothing is saved.
import { createPortal } from "preact/compat";
import { useEffect, useRef, useState } from "preact/hooks";
import { AppFrame, Button, ContextMenu, EmptyState, FileCard, FileGrid, Icon, List, ListRow, NameEdit, PropertyList, PropertyRow, PropertySection, TYPE_GLYPHS, Toast, cx, dragKind, dragThing, layerOf, typeColor, useDropTargets, type CommandMenu, type DockLayout, type DropMode, type MenuItemData } from "@openclapper/design";
import { FLAT, LANTERN, PROJECT, TREE, file, find, holds, holdsText, kidsIn, pathOf, pic, places, put, rows, without, type Fake, type Item } from "./data";
import { ContentFolder, FileArt, Toasts, Win } from "./kit";

const ITEM = dragKind<string>("cf-item");
const TYPE_NAMES: Record<string, string> = { photo: "Photo", sketch: "Sketch", board: "Board" };
const nameOf = (i: Item) => i.folder ?? file(i.file).name;
type Row = ReturnType<typeof rows>[number];
type Aim = { into: string | null; at: number; says: string; inside: boolean };
type Line = { left: number; top: number; width: number; height: number };

export interface ContentProps {
  start: Item[]; owner?: Fake; readOnly?: boolean; /** As it is today: no folder can be made. */ flat?: boolean; folded?: string[]; sel?: string; naming?: string;
  /** Counts the presses of the window's "New folder": each makes one, in the selected folder or at the top. */
  make?: number;
  /** Said once, as the toast of what just happened. */
  toast?: string;
}
/** The content of a file as rows: folders fold, every row is dragged, a folder takes what is dropped on it. */
export function ContentList({ start, owner = LANTERN, readOnly, flat, folded: folded0 = [], sel: sel0, naming: naming0, make = 0, toast: toast0 }: ContentProps) {
  const [items, setItems] = useState(start), [folded, setFolded] = useState(folded0), [sel, setSel] = useState<string | null>(sel0 ?? null), [naming, setNaming] = useState<string | null>(naming0 ?? null);
  const [menu, setMenu] = useState<{ id: string | null; x: number; y: number } | null>(null), [line, setLine] = useState<{ at: Line; layer: Element } | null>(null), [inside, setInside] = useState<string | null>(null), [toast, setToast] = useState(toast0 ?? null);
  const drops = useDropTargets(), made = useRef(0), box = useRef<HTMLDivElement>(null);
  const list = rows(items, folded), all = rows(items, []);
  const fold = (id: string) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  const kidsOf = (into: string | null): Item[] => { const f = into === null ? null : find(items, into); return f?.folder !== undefined ? f.kids : items; };
  const placeName = (into: string | null) => (into === null ? owner.name : nameOf(find(items, into)!));

  /** What a drop on a row does: into a folder over its middle, else before or after the row. */
  const aim = (r: Row, id: string, mode: DropMode, e: PointerEvent, el: HTMLElement): Aim | null => {
    const it = find(items, id), b = el.getBoundingClientRect(), k = (e.clientY - b.top) / b.height;
    if (!it || holds(it, r.item.id) && it.id !== r.item.id) return null;
    const add = mode !== "move" && it.folder === undefined, from = all.find((x) => x.item.id === id)!;
    const has = (into: string | null) => it.folder === undefined && kidsOf(into).some((x) => x.id !== id && x.folder === undefined && x.file === it.file);
    if (r.item.folder !== undefined && r.item.id !== id && k > 0.25 && k < 0.75) {
      if (has(r.item.id) || (add && from.parent === r.item.id)) return null;
      return { into: r.item.id, at: r.item.kids.length, says: `${add ? "Add to" : "Move to"} ${r.item.folder}`, inside: true };
    }
    if (r.item.id === id && !add) return { into: r.parent, at: r.at, says: "Stays here", inside: false };
    const at = r.at + (k > 0.5 ? 1 : 0), same = from.parent === r.parent;
    if (add ? same : !same && has(r.parent)) return null;
    return { into: r.parent, at, says: !add && same && (at === from.at || at === from.at + 1) ? "Stays here" : add ? `Add to ${placeName(r.parent)}` : same ? "Move here" : `Move to ${placeName(r.parent)}`, inside: false };
  };
  const drop = (id: string, a: Aim, mode: DropMode) => {
    const it = find(items, id)!, from = all.find((x) => x.item.id === id)!;
    if (a.says === "Stays here") return;
    if (mode !== "move" && it.folder === undefined) { setItems((t) => put(t, a.into, a.at, { id: `${id}-also${++made.current}`, file: it.file })); setToast(`“${nameOf(it)}” is in ${placeName(a.into)} too`); return; }
    setItems((t) => put(without(t, id), a.into, a.at - (from.parent === a.into && from.at < a.at ? 1 : 0), it));
    if (a.into !== null) setFolded((f) => f.filter((x) => x !== a.into));
  };
  const target = (r: Row) => drops.target(r.item.id, {
    takes: (d, mode, e, el) => { const id = ITEM.in(d); return id && !readOnly ? aim(r, id, mode, e, el)?.says ?? null : null; },
    onOver: (d, e, el) => {
      const a = e && aim(r, ITEM.in(d)!, e.ctrlKey || e.metaKey ? "copy" : e.altKey ? "link" : "move", e, el), b = el.getBoundingClientRect();
      setInside(a?.inside ? r.item.id : null);
      setLine(!a || a.inside || a.says === "Stays here" ? null : { at: { left: b.left + 8 + r.depth * 16, top: (a.at > r.at ? b.bottom : b.top) - 1, width: b.width - 16 - r.depth * 16, height: 2 }, layer: layerOf(el) });
    },
    onDrop: (d, e, el, mode) => { const a = aim(r, ITEM.in(d)!, mode, e, el); if (a) drop(ITEM.in(d)!, a, mode); },
  });

  const newFolder = (into: string | null) => {
    const id = `new${++made.current}`;
    setItems((t) => put(t, into, 0, { id, folder: "New folder", kids: [] }));
    if (into) setFolded((f) => f.filter((x) => x !== into));
    setSel(id); setNaming(id);
  };
  const shown = useRef(make);
  useEffect(() => { if (make !== shown.current) { const at = sel ? find(items, sel) : undefined; newFolder(at?.folder !== undefined ? at.id : null); } }, [make]);
  const rename = (id: string, name: string) => setItems(function to(t: Item[]): Item[] { return t.map((i) => (i.folder === undefined ? i : i.id === id ? { ...i, folder: name } : { ...i, kids: to(i.kids) })); });
  const remove = (id: string) => { const it = find(items, id)!, into = all.find((x) => x.item.id === id)!.parent; setItems((t) => without(t, id)); setToast(it.folder !== undefined ? `“${it.folder}” is deleted. Its files stay in Files` : `“${nameOf(it)}” is removed from ${placeName(into)}`); };
  const moveKey = (r: Row, by: number) => { const to = r.at + by; if (to < 0 || to >= kidsOf(r.parent).length) return; setItems((t) => put(without(t, r.item.id), r.parent, to, r.item)); };

  const folders = all.filter((r) => r.item.folder !== undefined);
  const menuOf = (id: string | null): MenuItemData[] => {
    const it = id ? find(items, id) : undefined, r = all.find((x) => x.item.id === id);
    if (readOnly) return it?.folder === undefined && it ? [{ id: "open", label: "Open", icon: "external" }, { id: "show", label: "Show in Files", icon: "folder-open" }] : [{ id: "fold", label: it && folded.includes(it.id) ? "Unfold" : "Fold", icon: "chevron-down", disabled: !it }];
    if (flat) return it ? [{ id: "open", label: "Open", icon: "external" }, { id: "show", label: "Show in Files", icon: "folder-open" }, { separator: true }, { id: "remove", label: "Remove", icon: "close", kbd: "Del" }] : [{ id: "files", label: "Add files", icon: "plus" }];
    if (!it || !r) return [{ id: "new:", label: "New folder", icon: "folder-plus" }, { id: "files", label: "Add files", icon: "plus" }, { separator: true }, { id: "foldall", label: "Fold all", icon: "collapse" }, { id: "unfoldall", label: "Unfold all", icon: "expand" }];
    const to = (verb: string): MenuItemData[] => [{ id: `${verb}:`, label: `The top of ${owner.name}`, disabled: verb === "move" && r.parent === null }, ...folders.filter((f) => !holds(it, f.item.id)).map((f) => ({ id: `${verb}:${f.item.id}`, label: [...pathOf(items, f.item.id)!, nameOf(f.item)].join(" › "), disabled: f.item.id === r.parent }))];
    return it.folder !== undefined ? [
      { id: "new:" + it.id, label: "New folder inside", icon: "folder-plus" }, { id: "files", label: "Add files to it", icon: "plus" }, { separator: true },
      { id: "rename", label: "Rename", icon: "edit", kbd: "F2" }, { id: "move", label: "Move to", icon: "arrow-right", items: to("move") }, { id: "shortcuts", label: "Make a folder of shortcuts in Files", icon: "shortcut" }, { separator: true },
      { id: "delete", label: "Delete", icon: "trash", danger: true, kbd: "Del" },
    ] : [
      { id: "open", label: "Open", icon: "external" }, { id: "show", label: "Show in Files", icon: "folder-open" }, { separator: true },
      { id: "move", label: "Move to", icon: "arrow-right", items: to("move") }, { id: "also", label: "Also add to", icon: "plus", items: to("also") }, { separator: true },
      { id: "remove", label: "Remove", icon: "close", kbd: "Del" },
    ];
  };
  const run = (cmd: string, id: string | null) => {
    setMenu(null);
    const [verb, into] = cmd.split(":") as [string, string | undefined], at = into === undefined ? undefined : into || null;
    if (verb === "new") newFolder(at ?? null);
    else if (verb === "foldall") setFolded(folders.map((f) => f.item.id));
    else if (verb === "unfoldall") setFolded([]);
    else if (!id) return;
    else if (verb === "fold") fold(id);
    else if (verb === "rename") setNaming(id);
    else if (verb === "delete" || verb === "remove") remove(id);
    else if (verb === "shortcuts") setToast(`A folder “${nameOf(find(items, id)!)}” with shortcuts is at the top of ${PROJECT}`);
    else if (verb === "move" && at !== undefined) drop(id, { into: at, at: kidsOf(at).length, says: "", inside: true }, "move");
    else if (verb === "also" && at !== undefined) drop(id, { into: at, at: kidsOf(at).length, says: "", inside: true }, "copy");
  };
  const open = (e: MouseEvent, id: string | null) => { e.preventDefault(); e.stopPropagation(); const b = box.current!.getBoundingClientRect(); setSel(id); setMenu({ id, x: Math.min(e.clientX - b.left, b.width - 250), y: Math.min(e.clientY - b.top, b.height - 260) }); };

  return (
    <div ref={box} className="cf-content" onContextMenu={(e) => open(e, null)} onClick={() => setSel(null)}>
      {items.length === 0
        ? <EmptyState icon="files" title="Nothing in the content yet" action={readOnly ? undefined : <Button variant="primary" icon="plus">Add files</Button>}>{readOnly ? "Whoever edits this project can add files here." : "Photos, sketches and boards that belong to this prop, in folders where that helps."}</EmptyState>
        : <List role="tree" aria-label={`Content of ${owner.name}`}>
          {list.map((r) => { const { item: it, depth } = r, f = it.folder === undefined ? file(it.file) : null, also = f ? places(items, f.id) - 1 : 0; return (
            <ListRow key={it.id} size="lg" role="treeitem" aria-level={depth + 1} aria-expanded={it.folder !== undefined ? !folded.includes(it.id) : undefined} selected={sel === it.id} className={cx("cf-row", inside === it.id && drops.over === it.id && "is-drop")} style={{ paddingLeft: 4 + depth * 16 }}
              {...target(r)} tabIndex={0}
              onPointerDown={readOnly || naming === it.id ? undefined : (e) => dragThing(e, () => ITEM.of(it.id, { icon: f ? <FileArt f={f} size={20} /> : <ContentFolder size={20} />, name: nameOf(it) }), () => { setLine(null); setInside(null); })}
              onClick={(e) => { e.stopPropagation(); setSel(it.id); }} onDblClick={() => it.folder !== undefined && fold(it.id)} onContextMenu={(e) => open(e, it.id)}
              onKeyDown={(e) => { if (readOnly || naming) return; if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); moveKey(r, e.key === "ArrowUp" ? -1 : 1); } else if (e.key === "F2" && it.folder !== undefined) setNaming(it.id); else if (e.key === "Delete") remove(it.id); }}
              leading={<>{it.folder !== undefined
                ? <button type="button" className="oc-tree__twisty" data-nodrag aria-label={folded.includes(it.id) ? "Unfold" : "Fold"} onClick={(e) => { e.stopPropagation(); fold(it.id); }}><Icon name={folded.includes(it.id) ? "chevron-right" : "chevron-down"} size={12} /></button>
                : <span className="oc-tree__twisty" />}{f ? <FileArt f={f} /> : <ContentFolder size={24} />}</>}
              meta={f ? <>{TYPE_NAMES[f.type]}{also > 0 && <span className="cf-also" title={`Linked in ${also + 1} folders of this content`}><Icon name="link" size={12} />{also + 1} places</span>}</> : kidsIn(it).length ? holdsText(kidsIn(it)) : "Empty"}
              trailing={!readOnly && <Button size="sm" variant="quiet" icon="more" label={`More for ${nameOf(it)}`} data-nodrag onClick={(e: MouseEvent) => open(e, it.id)} />}>
              {naming === it.id ? <NameEdit name={nameOf(it)} aria-label="Name of the folder" onSave={(n) => rename(it.id, n)} onDone={() => setNaming(null)} /> : <span className={it.folder !== undefined ? "cf-foldername" : undefined}>{nameOf(it)}</span>}
            </ListRow>
          ); })}
        </List>}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuOf(menu.id)} onSelect={(cmd) => run(cmd, menu.id)} onClose={() => setMenu(null)} />}
      {line && createPortal(<i className="oc-drop-line" style={line.at} />, line.layer)}
      {toast && <Toasts><Toast tone="success" action={{ label: "Undo", onClick: () => { setItems(start); setToast(null); } }} onDismiss={() => setToast(null)}>{toast}</Toast></Toasts>}
    </div>
  );
}

/** The same content as cards: a folder is a heading that folds, its cards flow under it, a folder in it stands indented. */
export function ContentCards({ start = TREE, owner = LANTERN }: { start?: Item[]; owner?: Fake }) {
  const [folded, setFolded] = useState<string[]>([]);
  const card = (i: Item) => { if (i.folder !== undefined) return null; const f = file(i.file); return <FileCard key={i.id} name={f.name} meta={TYPE_NAMES[f.type]} picture={f.hue !== undefined} art={f.hue !== undefined ? <img className="cf-cardpic" src={pic(f.hue)} alt="" /> : <FileArt f={f} size={48} />} />; };
  /** The items in their order: files that follow each other flow as cards, a folder between them is a section. */
  const group = (items: Item[], depth: number, key: string) => {
    const runs = items.reduce<Item[][]>((r, i) => { const last = r[r.length - 1]; if (i.folder === undefined && last && last[0].folder === undefined) last.push(i); else r.push([i]); return r; }, []);
    return (
      <div key={key} className="cf-group" style={{ marginLeft: depth ? 16 : 0 }}>
        {runs.map((run) => { const i = run[0], shut = folded.includes(i.id); return i.folder === undefined ? <FileGrid key={i.id} className="cf-cards">{run.map(card)}</FileGrid> : (
          <section key={i.id} className="cf-section">
            <button type="button" className="cf-section__head" aria-expanded={!shut} onClick={() => setFolded((f) => (shut ? f.filter((x) => x !== i.id) : [...f, i.id]))}><Icon name={shut ? "chevron-right" : "chevron-down"} size={12} /><ContentFolder size={20} /><strong>{i.folder}</strong><span className="cf-quiet">{i.kids.length ? holdsText(i.kids) : "Empty"}</span></button>
            {!shut && (i.kids.length ? group(i.kids, depth + 1, i.id) : <p className="cf-quiet cf-section__none">Nothing in this folder yet. Drop files here.</p>)}
          </section>
        ); })}
      </div>
    );
  };
  return <div className="cf-content" aria-label={`Content of ${owner.name}`}>{group(start, 0, "top")}</div>;
}

/** The Properties of the prop, as its window shows them. */
export function PropProps({ start = TREE, owner = LANTERN }: { start?: Item[]; owner?: Fake }) {
  return (
    <PropertyList>
      <div className="cf-phead"><FileArt f={owner} size={40} /><span><strong>{owner.name}</strong><br /><span className="cf-quiet">Prop · in {owner.place}</span></span></div>
      <PropertySection title="Prop" icon="key">
        <PropertyRow label="Scenes" value="4, 7, 12" /><PropertyRow label="Status" value="To build" /><PropertyRow label="Count" value="2" numeric />
      </PropertySection>
      <PropertySection title="Content" icon="files">
        <PropertyRow label="Holds" value={start.length ? holdsText(start) : "Nothing yet"} />
      </PropertySection>
    </PropertyList>
  );
}

const PANELS: DockLayout = { right: { tabs: ["info"] } };
export interface WindowProps extends Partial<ContentProps> { view?: "rows" | "cards"; says?: string }
/** The window of a prop: its content in the middle, Properties beside it. */
export const propWindow = ({ view: view0 = "rows", says, start = TREE, owner = LANTERN, ...rest }: WindowProps = {}) => function PropWindow() {
  const [layout, setLayout] = useState(PANELS), [view, setView] = useState<string>(view0), [make, setMake] = useState(0);
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [{ id: "rename", label: "Rename", icon: "edit" }, { id: "move", label: "Move to…", icon: "arrow-right" }] },
    { id: "edit", label: "Edit", entries: rest.readOnly ? [] : [{ id: "add", label: "Add files", icon: "plus", button: { text: true, primary: true } }, !rest.flat && { id: "folder", label: "New folder", icon: "folder-plus", button: { text: true }, run: () => { setView("rows"); setTimeout(() => setMake((n) => n + 1)); } }] },
    { id: "view", label: "View", entries: [{ id: "view", label: "Content as", value: view, pick: setView, options: [{ value: "rows", label: "Rows", icon: "list" }, { value: "cards", label: "Cards", icon: "grid" }] }] },
  ];
  return (
    <Win title={owner.name}>
      <AppFrame slate={{ kind: "file", glyph: TYPE_GLYPHS[owner.type], color: typeColor(owner.type) }} name={owner.name} menus={menus} toolbar={{ first: ["add", "folder", "|", "view"], choice: {}, onChange: () => {} }}
        status={<>{says ?? (start.length ? holdsText(start) : "Nothing in the content")}{rest.readOnly && <> · <strong>You can look, not change</strong></>}</>}
        dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(PANELS), zoneSizes: { right: 300 }, panels: [{ id: "info", title: "Properties", icon: "info", body: <PropProps start={start} owner={owner} /> }] }}>
        {view === "cards" ? <ContentCards start={start} owner={owner} /> : <ContentList start={start} owner={owner} make={make} {...rest} />}
      </AppFrame>
    </Win>
  );
};

/** As it is today: one flat list, and no folder to make. */
export const today = propWindow({ start: FLAT, flat: true, says: "8 files" });
/** The content alone, for a frame that shows only the list. */
export const listAlone = (p: ContentProps) => function ListAlone() { return <div className="cf-fill"><ContentList {...p} /></div>; };
