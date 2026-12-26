import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, BrowserLayout, Button, Chip, DropdownMenu, EmptyState, FileBrowser, Icon, PropertyList, PropertyRow, PropertySection, Segmented, SidebarNav, TextInput, Tree, moved, useDropTargets, type Dragged, type IconName } from "@openclapper/design";
import { editTargets } from "@openclapper/model";
import { day, remember, remembered, useBrowser, useRemembered } from "../browser";
import { Lanes, LANES_DEFAULT, NoLanes, type LanesLayout } from "../Lanes";
import { PropertySections } from "../propertyEditors";
import { addStarter, labelOf } from "../props";
import { fetchUses, type FileRec, type FileUse, type Root } from "../api";
import { addToCollection, collectionOf, groupInto, photosOf, setOrder, takeOut, ungroup } from "../collections";
import { fileSlate, kindOf, makeableIn, targetOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { keyFor } from "../shortcuts";
import { count } from "../count";
import { targetsLine } from "../bulk";
import { dropStuck, imageUrl, retryUploads, useUploads } from "../media";
import { previewImport } from "../importDialog";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { CollectionSections, PhotoFactsSections, thumbOf } from "../photoParts";
import { MapView, positionOf } from "../places/map";
import { usePrefs, type Pin } from "../prefs";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { pinsOf, togglePin as togglePinIn } from "../wm/Taskbar";
import * as wm from "../wm/wm";
import { BinView } from "./BinView";
import { appSlate, launch, type AppProps } from "./registry";

/** Which of the browser's entries this window is (docs/rewrite/09-shells.md): all files, or narrowed to a type. */
export type Entry = "files" | "media" | "shots" | "sets" | "locations" | "canvases";
/** The entries set to one file type. */
const TYPED: Partial<Record<Entry, string>> = { shots: "shot", sets: "set", locations: "location", canvases: "canvas" };
/** What a type's entry lists: the folders that hold the type (the default), or everything without folders; Photos also its collections, or the photos in none. */
type Mode = "folders" | "all" | "collections" | "loose";
/** `folder`: a folder or a collection. */
interface Launch { entry?: Entry; folder?: string | null; home?: boolean; bin?: boolean; filter?: string }
const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
const PHOTOS = ["photo", "collection"];

/** The quick-access entries of the side bar (#426): the one browser set to a type, like an OS's Pictures or Documents. */
const QUICK: { id: Entry; label: string; icon: IconName }[] = [
  { id: "media", label: "Photos", icon: "image" }, { id: "shots", label: "Shots", icon: "slate" }, { id: "sets", label: "Sets", icon: "home" }, { id: "locations", label: "Locations", icon: "location" }, { id: "canvases", label: "Canvases", icon: "brush" },
];

/** What follows `#/files` in the address bar, as a launch. */
export function filesFromRoute(rest: string): { state: Launch } {
  const [a, b] = rest.split("/");
  if (a === "photos") return { state: { entry: "media", folder: b || null } };
  if (a in TYPED) return { state: { entry: a as Entry, folder: b || null } };
  if (a === "bin") return { state: { bin: true } };
  if (a === "home") return { state: { home: true, folder: b || null } };
  if (a === "filter" && b) return { state: { filter: b } };
  return { state: { folder: a || null } };
}

/**
 * The Files app: one browser, which a window shows as a folder or as one of the quick-access entries.
 * Switching the entry starts the browser afresh for it (its own sort, view and panels).
 */
export function FilesApp(p: AppProps) {
  const asked = p.win.state as Launch | undefined;
  const [at, setAt] = useState<{ entry: Entry; launch: Launch | undefined }>({ entry: asked?.entry ?? "files", launch: asked });
  useEffect(() => { if (p.win.stateSeq && asked) setAt({ entry: asked.entry ?? "files", launch: asked }); }, [p.win.stateSeq]);
  return <Browser key={at.entry} {...p} entry={at.entry} start={at.launch} onEntry={(entry) => setAt({ entry, launch: { entry } })} />;
}

/**
 * The file browser (docs/rewrite/ux-1-files.md) in its entries: **Files**, the folder trees of a project and of the
 * account home; **Photos**, **Shots** and so on, the project narrowed to a type. The list itself, its search, filters
 * and groups are `useBrowser`'s; here is what this app does with files: open, name, move, import, delete them, and
 * where its window stands.
 */
function Browser({ win, projectId, setTitle, setRoute, entry, start: asked, onEntry }: AppProps & { entry: Entry; start: Launch | undefined; onEntry: (e: Entry) => void }) {
  const media = entry === "media", typed = entry !== "files";
  const only = TYPED[entry] ?? null;
  const plural = media ? "Photos" : only ? kindOf(only).plural : "Files";
  const [home, setHome] = useState(!typed && !!asked?.home);
  const [folder, setFolder] = useState<string | null>(asked?.folder ?? null);
  const [nav, setNav] = useState<"all" | "bin">(asked?.bin ? "bin" : "all");
  // A folder asked for is shown among the folders, whatever was used last.
  const [mode, setModeState] = useState<Mode>(() => (!typed || asked?.folder ? "folders" : remembered<Mode>(`${entry}.mode`, "folders")));
  const setMode = (m: Mode) => { setModeState(m); if (m === "folders" || m === "all") remember(`${entry}.mode`, m); };

  const root: Root = home ? "home" : { project: projectId };
  const { files, bin, error } = store.useRoot(root);
  const uploads = useUploads();
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
  const people = usePeople(project?.workspace_id);
  const prefs = usePrefs();
  const homeLabel = `${me?.name ?? me?.email ?? "My"}’s home`;
  const rootLabel = home ? homeLabel : project?.name ?? "Project";

  const all = files ?? [];
  const map = useMemo(() => store.byId(all), [files]);
  const at = folder ? map.get(folder) : undefined;
  const openColl = media && at?.type === "collection" ? at : undefined;
  // A folder or collection that is gone (binned elsewhere) leaves the window at the top level; without folders only a collection is gone into.
  const here = at && kindOf(at.type).holds && (mode === "folders" || openColl) ? at.id : null;
  useEffect(() => { if (files && folder && !here) setFolder(null); }, [files, folder, here]);

  const [lanes, setLanes] = useRemembered<LanesLayout>(`${entry}.lanes`, LANES_DEFAULT);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [panels, setPanels, resetPanels] = usePanels("files", { left: { tabs: ["nav"] }, right: { tabs: ["info"] } }, typed ? entry : undefined);
  const picker = useRef<HTMLInputElement>(null);
  const collections = all.filter((f) => f.type === "collection" && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  /** The lists of Photos that are no folder's: a collection in its order, every photo, the collections, the photos in none. */
  const photoList = () => {
    if (openColl) return photosOf(openColl, all);
    const photos = all.filter((f) => f.type === "photo" && !f.internal_of);
    return mode === "collections" ? collections : mode === "loose" ? photos.filter((f) => !collectionOf(f, map)) : [...collections, ...photos];
  };
  const b = useBrowser({
    root, keep: entry, columns: home ? "home" : entry, offer: media ? PHOTOS : only ? [only] : null, folder: here, flat: mode !== "folders", ordered: !!openColl, filter: asked?.filter,
    own: media && (openColl || mode !== "folders") ? photoList : undefined, whole: media && mode === "collections", laneBy: lanes.by, first: media ? { view: "cards", sort: { key: "taken", dir: "desc" } } : undefined, onOpen: (f) => open(f),
  });
  const { chosen } = b;
  useEffect(() => {
    const again = win.state as Launch | undefined;
    if (!again || !win.stateSeq || (again.entry ?? "files") !== entry) return;
    setHome(!typed && !!again.home); setFolder(again.folder ?? null); setNav(again.bin ? "bin" : "all");
    if (typed && again.folder) setModeState("folders");
    b.openFilter(again.filter ?? null);
    b.clear();
  }, [win.stateSeq]);
  // The window names the folder or collection it shows, so opening that one elsewhere brings this window up (one window per folder).
  const shows = typed ? openColl : here ? map.get(here) : undefined;
  useEffect(() => { wm.setResource(win.id, shows ? { type: shows.type, id: shows.id } : null); }, [shows?.id]);
  const path = store.pathOf(all, here);
  const modeLabel = mode === "collections" ? "Collections" : mode === "loose" ? "Not in a collection" : `All ${plural.toLowerCase()}`;

  useEffect(() => {
    const place = here ? labelOf(map.get(here)!) : mode === "folders" || mode === "all" ? rootLabel : modeLabel;
    setTitle(nav === "bin" ? "Files · Recycle bin" : `${plural} · ${b.saved ? labelOf(b.saved) : place}`);
    const name = media ? "photos" : typed ? entry : home ? "home" : "";
    setRoute(nav === "bin" ? "bin" : b.saved && !typed ? `filter/${b.saved.id}` : [name, here].filter(Boolean).join("/"));
  }, [entry, mode, nav, home, here, rootLabel, here && map.get(here)?.name, b.saved?.name]);

  // ---- Going somewhere.
  /** Brings up the window that shows a folder or collection, when that is another one than this (one window per folder, #426). */
  const elsewhere = (id: string | null | undefined): boolean => {
    // A folder of a type's entry is that entry narrowed, not the folder's own window.
    if (!id || (typed && map.get(id)?.type !== "collection")) return false;
    const other = wm.getAllWindows().find((w) => w.app === "files" && w.id !== win.id && w.resource?.id === id);
    if (other) wm.focus(other.id);
    return !!other;
  };
  /** Shows a folder here, the filter in force kept; false when another window has it, which comes to the front instead. */
  const go = (to: { home?: boolean; folder?: string | null; mode?: Mode }): boolean => {
    if (elsewhere(to.folder)) return false;
    if (to.home !== undefined) setHome(to.home);
    if (to.mode) setMode(to.mode);
    setFolder(to.folder ?? null); setNav("all"); b.setQ(""); b.clear();
    return true;
  };
  /** Opens a filter as a file: over everything, wherever one was. In the Filter menu it narrows the open folder. */
  const showFilter = (id: string) => { setFolder(null); b.openFilter(id); };
  // ---- A window of its own (#594): for the quick-access entries, folders and collections.
  const windowOf = {
    entry: (id: string) => { launch({ app: "files", state: { entry: id as Entry } }); },
    /** null: the top level. */
    place: (id: string | null, inHome = home) => {
      const type = id ? map.get(id)?.type : undefined;
      if (!typed) ops.openFolder(id, inHome, type);
      else launch({ app: "files", ...(id && type === "collection" ? { resource: { type, id } } : {}), state: { entry, folder: id } });
    },
  };
  /** A middle click or Ctrl + click on what stands for a place opens it in a new window, as a link in a browser. */
  const opensNew = (run: () => void) => ({
    // The press of a middle click would start the browser's scrolling.
    onMouseDown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
    onAuxClick: (e: MouseEvent) => { if (e.button === 1) { e.preventDefault(); run(); } },
    // On the way down, so the click neither selects nor goes there. With Shift it stays a selection.
    onClickCapture: (e: MouseEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey) { e.stopPropagation(); run(); } },
  });
  /** The same for a row of the side bar, with a right click's menu. */
  const sidePlace = (go: () => void, run: () => void) => ({
    ...opensNew(run),
    onContextMenu: (e: MouseEvent) => contextMenu(e, [
      { id: "open", label: "Open", icon: "external", run: go },
      { id: "window", label: "Open in a new window", icon: "window", kbd: keyFor("files", "newWindow"), run },
    ]),
  });
  // ---- New: what can be made here, offered alike by the New button and the right-click on empty space (#586).
  const makeable = media ? [] : makeableIn(here ? map.get(here)! : null, home).filter((m) => !only || m.type === only)
    .map((m) => { const k = kindOf(m.type); return { ...m, label: k.label, icon: m.type === "folder" ? "folder-plus" as const : k.glyph, kbd: m.type === "folder" ? keyFor("files", "newFolder") : undefined }; });
  /** Makes one and names it in place. */
  const make = async (type: string, container = here) => { const f = await b.naming.make(root, type, container); if (f) b.selectOnly(f.id); };
  const newInside = async (f: FileRec) => {
    if (go({ folder: f.id })) { await make("folder", f.id); return; }
    // Another window shows that folder: the new one is not in sight here.
    const made = await ops.newFile(root, "folder", f.id);
    if (made) void ops.renameFile(made);
  };
  const open = (f: FileRec) => {
    if (kindOf(f.type).holds) { go({ folder: f.id }); return; }
    if (f.type === "filter") { showFilter(f.id); return; }
    if (f.type === "photo") { launch({ app: "photo", resource: { type: "photo", id: f.id }, title: f.name, state: { list: b.ids.filter((id) => map.get(id)?.type === "photo") } }); return; }
    ops.openFile(f, map);
  };
  /** What an action on `f` acts on: every selected file when `f` is one of them, else `f` alone. */
  const group = (f: FileRec) => (b.sel.includes(f.id) ? chosen : [f]);
  const photosIn = (list: FileRec[]) => list.filter((f) => f.type === "photo");
  const desktop = store.fixedFolder(all, "desktop");
  const pins = pinsOf(projectId, prefs.pins);
  const togglePin = (f: FileRec) => togglePinIn(projectId, prefs.pins, { file: f.id } as Pin);

  // ---- Import: image files dropped from the computer, or chosen with Import, go into what is open, after a look in
  // the import dialog (#521).
  /** What a container is called in the import dialog ("into …"). */
  const whereOf = (container: string | null) => { const c = container ? map.get(container) : undefined; return c ? `“${labelOf(c)}”` : `${rootLabel}, ${media ? "in no collection" : "at the top level"}`; };
  const importAll = (list: FileList | File[], container = here) => {
    if (home) { toast("Open a project to import photos", { tone: "info" }); return; }
    previewImport(root, list, container, whereOf(container));
  };
  const fromComputer = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

  // ---- Menus.
  const collectionEntries = (list: FileRec[]): (MenuEntry | false)[] => {
    const photos = photosIn(list);
    if (home || !photos.length) return [];
    return [
      { separator: true },
      { id: "group", label: photos.length > 1 ? `Group ${photos.length} into a collection…` : "New collection with it…", icon: "layers", run: () => void groupInto(root, all, photos).then(b.clear) },
      { id: "addto", label: "Add to collection…", icon: "plus", run: () => addToCollection(root, all, photos) },
      photos.some((f) => collectionOf(f, map)) && { id: "out", label: "Remove from the collection", icon: "arrow-up", run: () => void takeOut(root, all, photos).then(b.clear) },
    ];
  };
  const fileMenu = (f: FileRec, e: MouseEvent) => {
    if (!b.sel.includes(f.id)) b.selectOnly(f.id);
    const list = group(f), many = list.length > 1;
    const t = targetOf(f, map);
    const pinned = pins.some((p) => "file" in p && p.file === f.id);
    contextMenu(e, [
      !many && { id: "open", label: "Open", icon: "external", kbd: keyFor("files", "open"), run: () => open(f) },
      !many && kindOf(f.type).holds && { id: "window", label: "Open in a new window", icon: "window", kbd: keyFor("files", "newWindow"), run: () => windowOf.place(f.id, f.home) },
      !many && f.type === "shortcut" && t && "file" in t && { id: "reveal", label: "Show what it opens", icon: "folder-open", run: () => { go({ folder: t.file.container }); b.selectOnly(t.file.id); } },
      !many && f.type === "photo" && !home && { id: "canvas", label: "Make a canvas", icon: "brush", run: () => void ops.canvasFromPhoto(f, map) },
      !many && f.type === "photo" && !!f.photo?.stored.original && { id: "orig", label: "Download the original", icon: "download", run: () => { const a = document.createElement("a"); a.href = imageUrl(f.id, "original"); a.download = f.name; a.click(); } },
      !many && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("files", "rename"), disabled: !!f.fixed, run: () => b.naming.rename(f) },
      !many && { id: "copy", label: "Duplicate", icon: "copy", disabled: !!f.fixed, run: () => void ops.duplicateFile(f) },
      !many && f.type === "folder" && makeableIn(f, home).some((m) => m.type === "folder") && { id: "newin", label: "New folder inside", icon: "folder-plus", run: () => void newInside(f) },
      !many && f.type === "collection" && { id: "ungroup", label: "Ungroup", icon: "layers", run: () => void ungroup(root, all, f) },
      ...collectionEntries(list),
      { separator: true },
      { id: "move", label: "Move to…", icon: "folder", run: () => ops.moveFilesTo(root, all, list, rootLabel) },
      { id: "top", label: "Move to the top level", icon: "arrow-up", disabled: list.every((x) => x.container === null), run: () => void ops.moveFiles(root, all, list, null) },
      !home && desktop && { id: "desk", label: "Move to the desktop", icon: "desktop", disabled: list.every((x) => x.container === desktop.id), run: () => void ops.moveFiles(root, all, list, desktop.id) },
      !home && desktop && !many && f.type !== "shortcut" && { id: "short", label: "New shortcut on the desktop", icon: "shortcut", run: () => void ops.makeShortcut(root, all, { file: f }, desktop.id) },
      !home && !many && { id: "pin", label: pinned ? "Unpin from taskbar" : "Pin to taskbar", icon: pinned ? "pinned" : "pin", run: () => togglePin(f) },
      { separator: true },
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("files", "remove"), disabled: list.every((x) => !!x.fixed), run: () => { void ops.binFiles(root, list); b.clear(); } },
    ]);
  };
  const emptyMenu = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("tr, .oc-filecard, .oc-browser__fold")) return;
    contextMenu(e, [
      !home && { id: "import", label: "Import photos…", icon: "upload", run: () => picker.current?.click() },
      ...makeable.map((m): MenuEntry => ({ id: `new-${m.type}`, label: `New ${m.label.toLowerCase()}`, icon: m.icon, kbd: m.kbd, run: () => void make(m.type) })),
      { separator: true },
      { id: "all", label: "Select everything listed", icon: "check", kbd: keyFor("files", "all"), disabled: !b.ids.length, run: () => b.setSel(b.ids) },
    ]);
  };

  // ---- Dragging: rows and cards carry the selected files (or themselves); folders, collections, the tree and the path take them.
  // The browser's own drag and drop brings files in from the computer, nothing else.
  const drops = useDropTargets();
  const on = (key: string) => dropOn === key || drops.over === key;
  const dropTarget = (key: string, container: string | null, toHome = home) => {
    // Nothing crosses between a project and an account home, and what this window lists is not dropped into its own list.
    const taken = (d: Dragged) => (toHome !== home ? [] : (ops.FILES.in(d) ?? []).filter((id) => id !== container && !(key === "here" && b.items.some((f) => f.id === id))).map((id) => map.get(id)).filter((f): f is FileRec => !!f && f.container !== container));
    return {
      ...drops.target(key, { accepts: (d) => taken(d).length > 0, onDrop: (d) => void ops.moveFiles(root, all, taken(d), container).then((ok) => ok && b.clear()) }),
      onDragOver: (e: DragEvent) => { if (!fromComputer(e) || toHome) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer!.dropEffect = "copy"; if (dropOn !== key) setDropOn(key); },
      onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropOn((d) => (d === key ? null : d)); },
      onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setDropOn(null); if (fromComputer(e) && !toHome) importAll(e.dataTransfer!.files, container); },
    };
  };
  // A collection opened with its order set by hand: its photos are reordered by dragging them.
  const handOrder = !!openColl && b.view === "cards" && (openColl.body as { order?: string } | undefined)?.order === "manual" && !b.narrowed;
  const item = (id: string) => {
    const f = map.get(id)!;
    return {
      onPointerDown: f.fixed ? undefined : (e: PointerEvent) => ops.dragFiles(e, map, () => group(f)),
      onContextMenu: (e: MouseEvent) => fileMenu(f, e),
      // In lanes a drop is for the lane: a collection's card there would take the file into the collection instead.
      ...(kindOf(f.type).holds ? { ...(b.view === "lanes" ? {} : dropTarget(f.id, f.id)), ...opensNew(() => windowOf.place(f.id, f.home)) } : {}),
      className: on(f.id) ? "is-drop" : undefined,
    };
  };

  useKeys(bind("files", {
    search: () => b.search.current?.querySelector("input")?.focus(),
    down: () => { const i = b.cur ? b.ids.indexOf(b.cur) : -1; if (b.ids.length) b.selectOnly(b.ids[Math.min(b.ids.length - 1, i + 1)]); },
    up: () => { const i = b.cur ? b.ids.indexOf(b.cur) : b.ids.length; if (b.ids.length) b.selectOnly(b.ids[Math.max(0, i - 1)]); },
    open: () => { if (chosen.length === 1) open(chosen[0]); else return false; },
    parent: () => { if (here) go({ folder: mode === "folders" ? map.get(here)?.container ?? null : null }); else return false; },
    rename: () => { if (chosen.length === 1) b.naming.rename(chosen[0]); else return false; },
    remove: () => { if (chosen.length) { void ops.binFiles(root, chosen); b.clear(); } else return false; },
    newFolder: () => { if (makeable.some((m) => m.type === "folder")) void make("folder"); else return false; },
    all: () => b.setSel(b.ids),
    clear: () => { if (b.sel.length || b.cur) b.clear(); else return false; },
  }), nav === "all");

  // ---- Sidebar.
  const filterNav = b.filters.length ? [{ label: "Filters", items: b.filters.map((f) => ({ id: `filter:${f.id}`, label: labelOf(f), icon: "filter" as const })) }] : [];
  const filterAt = b.saved ? `filter:${b.saved.id}` : undefined;
  const pickFilter = (id: string) => { showFilter(id.slice(7)); setNav("all"); };
  const quick = <SidebarNav value={typed ? entry : undefined} onChange={(id) => onEntry(id as Entry)} itemProps={(id) => sidePlace(() => onEntry(id as Entry), () => windowOf.entry(id))} sections={[{ label: "Quick access", items: [...(typed ? [{ id: "files", label: "Folders", icon: "folder" as const }] : []), ...QUICK] }]} />;
  /** A folder tree with its root; one of them is this window's (`inHome` is where the window stands). */
  const tree = (top: string, label: string, icon: IconName, inHome: boolean) => {
    const mine = inHome === home, to = (id: string) => (id === top ? null : id);
    return (
      <Tree nodes={[{ id: top, label, icon, children: mine ? b.tree : [] }]} defaultExpanded={mine ? [top] : []} expanded={mine ? [top, ...path.map((f) => f.id)] : []}
        selected={nav === "all" && mine && mode === "folders" ? here ?? top : undefined} onSelect={(id) => go({ home: inHome, folder: to(id), ...(typed ? { mode: "folders" as const } : {}) })}
        rowProps={(id) => ({
          ...sidePlace(() => go({ home: inHome, folder: to(id), ...(typed ? { mode: "folders" as const } : {}) }), () => windowOf.place(to(id), inHome)),
          ...(mine ? { ...dropTarget(`tree-${id}`, to(id)), className: on(`tree-${id}`) ? "is-drop" : undefined } : {}),
        })} />
    );
  };
  const projectTree = tree("root", project?.name ?? "Project", "slate", false);
  const total = all.filter((f) => f.type === (media ? "photo" : only) && !f.internal_of).length;
  const goMode = (id: string) => { if (id.startsWith("coll:")) go({ folder: id.slice(5) }); else go({ folder: null, mode: id as Mode }); };
  const allNav = { id: "all", label: `All ${plural.toLowerCase()}`, icon: media ? "image" as const : only ? kindOf(only).glyph : "file" as const, count: total };
  const sidebar = typed ? (
    <div className="st-side">
      {quick}
      {projectTree}
      <SidebarNav value={openColl ? `coll:${openColl.id}` : mode} onChange={goMode} itemProps={(id) => (id.startsWith("coll:") ? sidePlace(() => goMode(id), () => windowOf.place(id.slice(5))) : undefined)} sections={[
        { items: [allNav, ...(media ? [{ id: "collections", label: "Collections", icon: "layers" as const, count: collections.length }, { id: "loose", label: "Not in a collection", icon: "file" as const }] : [])] },
        ...(media && collections.length ? [{ label: "Collections", items: collections.map((c) => ({ id: `coll:${c.id}`, label: labelOf(c), icon: "layers" as const, count: photosOf(c, all).length })) }] : []),
      ]} />
      {filterNav.length > 0 && <SidebarNav value={filterAt} onChange={pickFilter} sections={filterNav} />}
    </div>
  ) : (
    <div className="st-side">
      {projectTree}
      {tree("home", homeLabel, "home", true)}
      <SidebarNav value={nav === "bin" ? "bin" : filterAt} onChange={(id) => { if (id === "bin") { setNav("bin"); b.clear(); } else pickFilter(id); }}
        sections={[...filterNav, { items: [{ id: "bin", label: "Recycle bin", icon: "trash", count: bin?.length || undefined }] }]} />
      {quick}
    </div>
  );
  const placesPanel = { id: "nav", title: media ? "Media" : "Folders", icon: media ? "image" as const : "folder" as const };
  // The bin has its own list, toolbar and status bar.
  if (nav === "bin") return <BrowserLayout dock={{ layout: panels, onLayoutChange: setPanels, zoneSizes: { left: 220, right: 300, bottom: 220 }, panels: [{ ...placesPanel, body: sidebar }] }}><BinView root={root} /></BrowserLayout>;

  // The map is offered where it can show something: Locations always, elsewhere once a file here has a position.
  const mapped = !home && (entry === "locations" || b.items.some((f) => positionOf(f, b.defs)));
  const byId = (id: string) => map.get(id)!;
  const other = !b.items.length ? undefined : b.view === "map" && mapped ? () => <MapView items={b.items} defs={b.defs} current={b.cur} onCurrent={b.selectOnly} onOpen={open} onAddPosition={home ? undefined : () => void addStarter(projectId, files, "position").catch(toastError)} />
    : b.view === "lanes" && !home ? (card: (id: string) => preact.ComponentChildren) => (b.laneBy
        ? <Lanes projectId={projectId} items={b.items} files={files} map={map} by={b.laneBy} from={b.laneDefs} standsFor={b.standsFor} photosOf={b.photosIn} layout={lanes} onLayout={setLanes} selected={b.sel} icon={b.art.icon} onOpen={open} card={(f) => card(f.id)} />
        : <NoLanes defs={b.defs} types={b.listedTypes} />)
    : undefined;
  const empty = error && !files ? <EmptyState icon="cloud-off" title="Could not load the files" action={<Button onClick={() => void store.loadRoot(root).catch(toastError)}>Try again</Button>}>{error}</EmptyState>
    : !files ? null
    : b.narrowed ? <EmptyState icon="search" title="Nothing matches" action={<Button onClick={() => { b.setQ(""); b.clearFilter(); }}>Show all files</Button>}>{here ? `Searched in “${labelOf(byId(here))}” and below.` : ""}</EmptyState>
    : media ? <EmptyState icon="image" title={openColl ? "This collection is empty" : "No photos yet"} action={<Button variant="primary" icon="upload" onClick={() => picker.current?.click()}>Import photos</Button>}>Drop JPEG, PNG or WebP files here.</EmptyState>
    : <EmptyState icon="folder-open" title="Nothing here yet" action={makeable.some((m) => m.type === "folder") ? <Button icon="folder-plus" onClick={() => void make("folder")}>New folder</Button> : undefined}>{typed ? "" : "Drop files or images here, or make a folder."}</EmptyState>;

  // ---- Properties: nothing selected, one file, or several.
  const one = chosen.length === 1 ? chosen[0] : null, targets = editTargets(chosen, b.photosIn);
  const info = (
    <div className="st-info">
      {!chosen.length ? <EmptyState icon="info" title={here ? labelOf(byId(here)) : mode === "folders" ? rootLabel : modeLabel}>{count(b.items.length, "file")}. Select one to see its properties.</EmptyState>
        : one ? <OneFile key={one.id} f={one} files={all} map={map} facts={b.facts(one)} where={b.where(one)} who={(id) => (id === me?.id ? "You" : (id && people.get(id)) || "Someone else")} onOpen={() => open(one)} icon={b.art.icon(one, 48)}
          props={!home ? <PropertySections projectId={projectId} targets={[one]} defs={b.defs} files={all} /> : null} />
        : (
          <>
            <header className="st-info__head">
              <span className="st-info__icon"><Icon name="files" size={20} /><strong>{count(chosen.length, "file")} selected</strong></span>
              <span className="st-note">{[...new Set(chosen.map((f) => kindOf(f.type).plural))].join(", ")}</span>
              {!home && targets.collections.length > 0 && <span className="st-note">{targetsLine(targets)}</span>}
            </header>
            <div className="st-info__acts">
              {!home && photosIn(chosen).length > 0 && <Button size="sm" icon="layers" onClick={() => void groupInto(root, all, photosIn(chosen)).then(b.clear)}>Group into a collection…</Button>}
              {!home && photosIn(chosen).length > 0 && <Button size="sm" icon="plus" onClick={() => addToCollection(root, all, photosIn(chosen))}>Add to collection…</Button>}
              <Button size="sm" icon="folder" onClick={() => ops.moveFilesTo(root, all, chosen, rootLabel)}>Move to…</Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => { void ops.binFiles(root, chosen); b.clear(); }}>To the recycle bin</Button>
            </div>
            {!home && <PropertyList><PropertySections projectId={projectId} targets={chosen} defs={b.defs} files={all} /></PropertyList>}
          </>
        )}
    </div>
  );

  const waiting = [...uploads.values()];
  const stuck = waiting.filter((u) => u.state === "stuck");
  const crumbs = [
    mode === "folders" ? { id: "root", label: rootLabel } : { id: "root", label: modeLabel },
    ...(mode === "folders" ? path : openColl ? [openColl] : []).map((f) => ({ id: f.id, label: labelOf(f) })),
  ];
  const crumbTo = (id: string) => (id === "root" ? null : id);
  return (
    <FileBrowser {...b.listing} places={sidebar} inspector={info} tools={b.tools} other={other} empty={empty} item={item}
      frame={{
        kind: "window", slate: appSlate("files"), name: plural,
        action: (
          <>
            {!home && !only && <Button size="sm" variant={media ? "primary" : "secondary"} icon="upload" aria-label="Import photos" onClick={() => picker.current?.click()}><span className="st-wide">Import</span></Button>}
            {only ? makeable.map((m) => <Button key={m.type} size="sm" variant="primary" icon="plus" onClick={() => void make(m.type)}>New {m.label.toLowerCase()}</Button>)
              : makeable.length > 0 && <DropdownMenu size="sm" variant="primary" icon="plus" label="New" align="end" items={makeable.map((m) => ({ id: m.type, label: m.label, icon: m.icon, kbd: m.kbd }))} onSelect={(type) => void make(type)} />}
            <input ref={picker} type="file" accept={IMAGE_TYPES} multiple hidden onChange={(e) => { const t = e.currentTarget; if (t.files?.length) importAll(t.files); t.value = ""; }} />
          </>
        ),
        dock: { layout: panels, onLayoutChange: setPanels, onReset: resetPanels }, panels: { places: placesPanel, inspector: { id: "info" } },
      }}
      views={<>
        {b.groupMenu}
        {b.collectionSwitch}
        {b.viewSwitch({ lanes: !home, map: mapped })}
      </>}
      path={{
        items: crumbs, onNavigate: (id) => { go({ folder: crumbTo(id) }); },
        itemProps: (id) => (mode === "folders" ? { ...dropTarget(`crumb-${id}`, crumbTo(id)), className: on(`crumb-${id}`) ? "is-drop" : undefined } : undefined),
      }}
      pathEnd={typed && <Segmented label="Listed" value={mode} onChange={(m) => go({ folder: null, mode: m as Mode })} options={[{ value: "folders", label: "Folders" }, { value: "all", label: allNav.label }]} />}
      onReorder={handOrder ? (from, to) => void setOrder(openColl!, all, "manual", moved(b.ids, from, to)) : undefined}
      pane={{ ...dropTarget("here", here), className: on("here") ? "is-drop" : undefined, onContextMenu: emptyMenu }}
      status={<>
        {count(b.items.length, "file")}{b.scope}{b.sel.length > 0 && <> · <strong>{b.sel.length} selected</strong> <Chip icon="close" onToggle={b.clear}>Clear</Chip></>}
        {waiting.length > 0 && <> · {count(waiting.length - stuck.length, "upload")} running</>}
        {stuck.length > 0 && <> · <strong>{stuck.length} stuck</strong> ({stuck[0].error}) <Chip icon="refresh" onToggle={retryUploads}>Try again</Chip> <Chip icon="close" onToggle={dropStuck}>Remove</Chip></>}
        {handOrder && <> · drag photos to set their order</>}
      </>} />
  );
}

/** The properties of one file: its name (editable), what it is, its facts or settings, its system properties, and where it is used. */
function OneFile({ f, files, map, facts, where, who, onOpen, icon, props }: { f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; facts: string; where: string; who: (id: string | null) => string; onOpen: () => void; icon: preact.ComponentChildren; props?: preact.ComponentChildren }) {
  const [uses, setUses] = useState<FileUse[] | null>(null);
  useEffect(() => { let on = true; void fetchUses(f.id).then((u) => { if (on) setUses(u); }, () => {}); return () => { on = false; }; }, [f.id, f.updated_at]);
  const k = kindOf(f.type);
  const thumb = f.type === "photo" && f.photo?.stored.preview ? imageUrl(f.id, "preview") : thumbOf(f, files);
  return (
    <>
      <header className="st-info__head">
        {thumb ? <img className="st-info__pic" src={thumb} alt="" onDblClick={onOpen} /> : <span className="st-info__icon">{icon}</span>}
        <TextInput value={f.name} required disabled={!!f.fixed} aria-label="Name" maxLength={120} onCommit={(to) => store.rename(f, to).catch(toastError)} />
        <span className="st-info__type"><AppIcon {...fileSlate(f)} size={20} />{k.label}{f.fixed && " · fixed folder"}<span style={{ flex: 1 }} /><Button size="sm" variant="quiet" onClick={onOpen}>Open</Button></span>
      </header>
      <PropertyList>
        {f.type === "photo" ? <PhotoFactsSections f={f} map={map} /> : f.type === "collection" ? <CollectionSections c={f} files={files} /> : (
          <PropertySection title={k.label} icon="info">
            <PropertyRow label={k.holds ? "Holds" : f.type === "shortcut" ? "Opens" : "Kind"} value={facts} />
          </PropertySection>
        )}
        {props}
        <PropertySection title="System" icon="clock" defaultOpen={f.type !== "photo"}>
          <PropertyRow label="In" value={where} overflow="truncate" />
          <PropertyRow label="Created" value={day(f.created_at)} />
          <PropertyRow label="Created by" value={who(f.created_by)} />
          {f.updated_at && <PropertyRow label="Changed" value={day(f.updated_at)} />}
        </PropertySection>
        {uses && uses.length > 0 && (
          <PropertySection title={`Used in · ${uses.length}`} icon="link">
            {uses.map((u) => <PropertyRow key={`${u.id}-${u.kind}`} label={kindOf(u.type).label} value={map.has(u.id) ? labelOf(map.get(u.id)!) : u.name} overflow="truncate" />)}
          </PropertySection>
        )}
      </PropertyList>
    </>
  );
}
