import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BREAKDOWN_FOLDER, defaultFolderAt, defaultFolderOf, definitionsAmong, systemDef } from "@openclapper/model";
import { AppIcon, BAR_GAP, commandsOf, Button, Chip, EmptyState, FileBrowser, Places, type CommandEntry, type CommandMenu, SidebarNav, Tree, moved, useDropTargets, type Dragged, type DropMode, type IconName } from "@openclapper/design";
import { FileInspector } from "../FileInspector";
import { useBrowser, useRemembered } from "../browser";
import { Lanes, LANES_DEFAULT, NoLanes, type LanesLayout } from "../Lanes";
import { addStarter, labelOf } from "../props";
import type { FileRec, Root } from "../api";
import { addToCollection, collectionOf, groupInto, photosOf, setOrder, takeOut, ungroup } from "../collections";
import { fileSlate, kindOf, makeableIn, newEntries, newSubmenu, targetOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { useBar } from "../Frame";
import { contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { keyFor } from "../shortcuts";
import { copyOutEntry } from "../CopyToProject";
import { count } from "../count";
import { dropStuck, imageUrl, retryUploads, useUploads } from "../media";
import { download } from "../pages";
import { importScripts, isScriptFile, SCRIPT_FILES } from "../script/importScript";
import { previewImport } from "../importDialog";
import { usePanels } from "../panels";
import { MapView, positionOf } from "../places/map";
import { setPrefs, usePrefs, type Pin } from "../prefs";
import { useProjects } from "../projects";
import { isHome } from "../place";
import { pinsOf, togglePin as togglePinIn } from "../wm/Taskbar";
import * as wm from "../wm/wm";
import { templateFilters } from "../composition/facts";
import { BIN_BAR, useBin } from "./BinView";
import { appSlate, launch, type AppProps } from "./registry";
import { placeRoot } from "../place";

/** `folder`: a folder or a collection; `show`: a file to select in it; `types`: narrowed to these from the start, wherever they lie. */
interface Launch { folder?: string | null; show?: string; home?: boolean; bin?: boolean; filter?: string; types?: string[] }
const IMAGE_TYPES = "image/jpeg,image/png,image/webp";

/** What follows `#/files` in the address bar, as a launch. */
export function filesFromRoute(rest: string): { state: Launch } {
  const [a, b] = rest.split("/");
  if (a === "bin") return { state: { bin: true } };
  if (a === "home") return { state: { home: true, folder: b || null } };
  if (a === "filter" && b) return { state: { filter: b } };
  return { state: { folder: a || null } };
}

/**
 * The Files app: one file browser (docs/rewrite/ux-1-files.md) over the folder trees of a project and of the account home.
 * A project starts with a default folder per type (#746, docs/features/files.md); in one of those, and in a collection, the
 * list has the columns, the order and the view of its type, kept for that type. The list itself, its search, filters and
 * groups are `useBrowser`'s; here is what this app does with files: open, name, move, import, delete them, and where its
 * window stands.
 */
export function FilesApp({ win, projectId, setTitle, setRoute }: AppProps) {
  const asked = win.state as Launch | undefined;
  // The window shows the place one is in (#748). In a project it can look at the home's folders (`guest`): what it does with files is the home's own then.
  const inHome_ = isHome(projectId), [asks, setHome] = useState(!!asked?.home), home = inHome_ || asks, guest = home && !inHome_;
  const [folder, setFolder] = useState<string | null>(asked?.folder ?? null);
  const [nav, setNav] = useState<"all" | "bin">(asked?.bin ? "bin" : "all");

  const root: Root = home ? "home" : placeRoot(projectId);
  const { files, bin, error } = store.useRoot(root), inBin = nav === "bin", trash = useBin(root, inBin);
  const uploads = useUploads();
  const project = useProjects().list?.find((p) => p.id === projectId);
  const prefs = usePrefs();
  const homeLabel = "Home";
  const rootLabel = home ? homeLabel : project?.name ?? "Project";

  const all = files ?? [];
  const map = useMemo(() => store.byId(all), [files]);
  const at = folder ? map.get(folder) : undefined;
  const openColl = at?.type === "collection" ? at : undefined;
  // A folder or collection that is gone (binned elsewhere) leaves the window at the top level.
  const here = at && kindOf(at.type).holds ? at.id : null;
  useEffect(() => { if (files && folder && !here) setFolder(null); }, [files, folder, here]);
  /** The default folder the window stands in, at any depth, and the type it is for: what is listed is mostly of it. */
  const inside = defaultFolderAt(map, here), about = openColl ? "photo" : inside && inside.fixed !== BREAKDOWN_FOLDER ? inside.fixed : null;
  const keep = about ?? "files";

  const [lanes, setLanes] = useRemembered<LanesLayout>(`${keep}.lanes`, LANES_DEFAULT);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [panels, setPanels, resetPanels] = usePanels("files", { left: { tabs: ["nav"] }, right: { tabs: ["info"] } });
  const picker = useRef<HTMLInputElement>(null);

  /** Scenes stand in the script's order until another is chosen. */
  const byNumber = about === "scene" ? systemDef(definitionsAmong(all), "scene.number")?.id : undefined;
  const b = useBrowser({
    root, keep, columns: keep, offer: null, mostly: about, folder: here, ordered: !!openColl, filter: asked?.filter, types: asked?.types, ready: about === "composition" ? templateFilters(store.byId(all)) : undefined,
    // A collection's photos in its own order.
    own: openColl ? () => photosOf(openColl, all) : undefined, laneBy: lanes.by, first: about === "photo" ? { view: "cards", sort: { key: "taken", dir: "desc" } } : byNumber ? { sort: { key: `p:${byNumber}`, dir: "asc" } } : undefined, onOpen: (f) => open(f),
  });
  const { chosen } = b;
  /** Shows a place from its start. */
  const arrive = (to: Launch) => {
    setHome(!!to.home); setFolder(to.folder ?? null);
    b.restart(to.filter, to.types);
    if (to.bin) trash.restart();
    setNav(to.bin ? "bin" : "all");
    if (to.show) b.selectOnly(to.show);
  };
  useEffect(() => { if (win.stateSeq && win.state) arrive(win.state as Launch); }, [win.stateSeq]);
  // A file asked for is selected once the files are there.
  const toShow = useRef(asked?.show);
  useEffect(() => { if (files && toShow.current) { b.selectOnly(toShow.current); toShow.current = undefined; } }, [files]);
  // The window names the folder or collection it shows, so opening that one elsewhere brings this window up (one window per folder).
  const shows = here ? map.get(here) : undefined;
  useEffect(() => { wm.setResource(win.id, shows ? { type: shows.type, id: shows.id } : null); }, [shows?.id]);
  const path = store.pathOf(all, here);

  const place = inBin ? "Files · Recycle bin" : `Files · ${b.saved ? labelOf(b.saved) : shows ? labelOf(shows) : rootLabel}`;
  const bar = useBar("files", ["filter", BAR_GAP, "collections", "view", "import", "new"]), binToolbar = useBar("bin", BIN_BAR);
  useEffect(() => {
    setTitle(place);
    setRoute(inBin ? "bin" : b.saved ? `filter/${b.saved.id}` : [guest && "home", here].filter(Boolean).join("/"));
  }, [nav, home, here, rootLabel, here && map.get(here)?.name, b.saved?.name]);

  // ---- Going somewhere.
  /** Brings up the window that shows a folder or collection, when that is another one than this (one window per folder, #426). */
  const elsewhere = (id: string | null | undefined): boolean => {
    if (!id) return false;
    const other = wm.getAllWindows().find((w) => w.app === "files" && w.id !== win.id && w.resource?.id === id);
    if (other) wm.focus(other.id);
    return !!other;
  };
  /** Shows a folder here, the filter in force kept; false when another window has it, which comes to the front instead. */
  const go = (to: { home?: boolean; folder?: string | null }): boolean => {
    if (elsewhere(to.folder)) return false;
    if (to.home !== undefined) setHome(to.home);
    setFolder(to.folder ?? null); setNav("all"); b.setQ(""); b.clear();
    return true;
  };
  /** Opens a filter as a file: over everything, wherever one was. In the Filter menu it narrows the open folder. */
  const showFilter = (id: string) => { setFolder(null); b.openFilter(id); };
  /** A folder or a collection in a window of its own (#594); null: the top level. */
  const windowOf = (id: string | null, inHome = home) => ops.openFolder(id, inHome, (id && map.get(id)?.type) || undefined);
  /** A middle click or Ctrl + click on what stands for a place opens it in a new window, as a link in a browser. */
  const opensNew = (run: () => void) => ({
    // The press of a middle click would start the browser's scrolling.
    onMouseDown: (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); },
    onAuxClick: (e: MouseEvent) => { if (e.button === 1) { e.preventDefault(); run(); } },
    // On the way down, so the click neither selects nor goes there. With Shift it stays a selection.
    onClickCapture: (e: MouseEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey) { e.stopPropagation(); run(); } },
  });
  /** The same for a row of the side bar, with a right click's menu. */
  const sidePlace = (go: () => void, run: () => void, more?: MenuEntry) => ({
    ...opensNew(run),
    onContextMenu: (e: MouseEvent) => contextMenu(e, [
      { id: "open", label: "Open", icon: "external", run: go },
      { id: "window", label: "Open in a new window", icon: "window", kbd: keyFor("files", "newWindow"), run },
      more,
    ]),
  });
  // ---- New: what can be made here, offered alike by the New button and the right-click on empty space (#586).
  const canMake = makeableIn(here ? map.get(here)! : null, home);
  // In a default folder its own type comes first.
  const makeable = [...canMake.filter((m) => m.type === about), ...canMake.filter((m) => m.type !== about)];
  /** Where what is made or imported at the top of the project goes: to its type's default folder, unless the person wants it here (Settings › Files). */
  const startsIn = (type: string) => (here || prefs.newAtTop ? here : defaultFolderOf(all, type)?.id ?? null);
  /** Makes one and names it in place; the window goes along to its type's default folder. */
  const make = async (type: string, container = startsIn(type)) => {
    if (container !== here && !go({ folder: container })) {
      // Another window shows that folder: the file is made and selected there.
      const f = await ops.newFile(root, type, container);
      if (f) ops.openFolder(container, home, "folder", f.id);
      return;
    }
    const f = await b.naming.make(root, type, container);
    if (f) b.selectOnly(f.id);
  };
  const news = newEntries(makeable, (type) => void make(type), keyFor("files", "newFolder"));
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
  /** Folders and collections pinned to the side bar. */
  const kept = prefs.sidePins[projectId] ?? [];
  const toggleSide = (f: FileRec) => setPrefs({ sidePins: { ...prefs.sidePins, [projectId]: kept.includes(f.id) ? kept.filter((id) => id !== f.id) : [...kept, f.id] } });

  // ---- Import: image files dropped from the computer, or chosen with Import, go into what is open, at the top of the
  // project into their type's default folder, after a look in the import dialog (#521), where that can be changed.
  const importAll = (list: FileList | File[], container = here) => {
    if (guest) { toast("Go to Home to import files there", { tone: "info" }); return; }
    // Screenplays become scripts, everything else is taken as a photo; a script does not lie in a collection.
    const given = [...list], scripts = given.filter(isScriptFile), at_ = container ? map.get(container) : undefined;
    const into = (type: string) => (at_ ?? null) ? container : prefs.newAtTop ? null : defaultFolderOf(all, type)?.id ?? null;
    if (scripts.length) void importScripts(root, scripts, at_?.type === "collection" ? undefined : into("script"), (f) => ops.openFile(f, store.byId([...map.values(), f])));
    if (scripts.length < given.length) previewImport(root, given.filter((f) => !scripts.includes(f)), into("photo"));
  };
  const fromComputer = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

  // ---- Menus.
  const collectionEntries = (list: FileRec[]): (MenuEntry | false)[] => {
    const photos = photosIn(list);
    if (!photos.length) return [];
    return [
      { separator: true },
      { id: "group", label: photos.length > 1 ? `Group ${photos.length} into a collection…` : "New collection with it…", icon: "collection", run: () => void groupInto(root, all, photos).then(b.clear) },
      { id: "addto", label: "Add to collection…", icon: "plus", run: () => addToCollection(root, all, photos) },
      photos.some((f) => collectionOf(f, map)) && { id: "out", label: "Remove from the collection", icon: "arrow-up", run: () => void takeOut(root, all, photos).then(b.clear) },
    ];
  };
  const fileMenu = (f: FileRec, e: MouseEvent) => {
    if (!b.sel.includes(f.id)) b.selectOnly(f.id);
    const list = group(f), many = list.length > 1;
    const t = targetOf(f, map);
    const pinned = pins.some((p) => "file" in p && p.file === f.id), free = list.filter((x) => !x.fixed), why = free.length ? undefined : ops.fixedWhy(f);
    contextMenu(e, [
      !many && { id: "open", label: "Open", icon: "external", kbd: keyFor("files", "open"), run: () => open(f) },
      !many && kindOf(f.type).holds && { id: "window", label: "Open in a new window", icon: "window", kbd: keyFor("files", "newWindow"), run: () => windowOf(f.id, f.home) },
      !many && f.type === "shortcut" && t && "file" in t && { id: "reveal", label: "Show what it opens", icon: "folder-open", run: () => { go({ folder: t.file.container }); b.selectOnly(t.file.id); } },
      !many && f.type === "scene" && !home && { id: "shot", label: "New shot", icon: "film-frame", run: () => void ops.newShotIn(f) },
      !many && f.type === "photo" && !guest && { id: "framing", label: "Open in framing", icon: "frame", run: () => ops.openFraming(f) },
      !many && f.type === "photo" && !guest && { id: "sketch", label: "Make a sketch", icon: "brush", run: () => void ops.sketchFromPhoto(f, map) },
      !many && f.type === "photo" && !!f.photo?.stored.original && { id: "orig", label: "Download the original", icon: "download", run: () => { download(imageUrl(f.id, "original"), f.name); } },
      !many && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("files", "rename"), disabled: !!f.fixed, title: why, run: () => b.naming.rename(f) },
      !many && { id: "copy", label: "Duplicate", icon: "copy", disabled: !!f.fixed, title: why, run: () => void ops.duplicateFile(f) },
      !many && f.type === "folder" && makeableIn(f, home).some((m) => m.type === "folder") && { id: "newin", label: "New folder inside", icon: "folder-plus", run: () => void newInside(f) },
      !many && f.type === "collection" && { id: "ungroup", label: "Ungroup", icon: "collection", run: () => void ungroup(root, all, f) },
      ...collectionEntries(list),
      { separator: true },
      !many && copyOutEntry(f),
      { id: "move", label: "Move to…", icon: "folder", disabled: !free.length, title: why, run: () => ops.moveFilesTo(root, all, list, rootLabel) },
      { id: "top", label: "Move to the top level", icon: "arrow-up", disabled: free.every((x) => x.container === null), title: why, run: () => void ops.moveFiles(root, all, list, null) },
      desktop && { id: "desk", label: "Move to the desktop", icon: "desktop", disabled: free.every((x) => x.container === desktop.id), title: why, run: () => void ops.moveFiles(root, all, list, desktop.id) },
      desktop && !many && f.type !== "shortcut" && { id: "short", label: "New shortcut on the desktop", icon: "shortcut", run: () => void ops.makeShortcut(root, all, { file: f }, desktop.id) },
      !guest && !many && kindOf(f.type).holds && { id: "side", label: kept.includes(f.id) ? "Unpin from the side bar" : "Pin to the side bar", icon: kept.includes(f.id) ? "pinned" : "pin", run: () => toggleSide(f) },
      !guest && !many && { id: "pin", label: pinned ? "Unpin from taskbar" : "Pin to taskbar", icon: pinned ? "pinned" : "pin", run: () => togglePin(f) },
      { separator: true },
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("files", "remove"), disabled: !free.length, title: why, run: () => { void ops.binFiles(root, list); b.clear(); } },
    ]);
  };
  const emptyMenu = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("tr, .oc-filecard, .oc-browser__fold")) return;
    contextMenu(e, [
      !guest && { id: "import", label: openColl ? "Import photos…" : "Import photos or a script…", icon: "upload", run: () => picker.current?.click() },
      ...newSubmenu(news),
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
    const taken = (d: Dragged, mode: DropMode) => (toHome !== home ? [] : (ops.FILES.in(d) ?? []).filter((id) => !(mode === "move" && key === "here" && b.items.some((f) => f.id === id))).map((id) => map.get(id)).filter((f): f is FileRec => !!f));
    return {
      ...drops.target(key, {
        takes: (d, mode) => ops.dropSays(root, map, taken(d, mode), container, mode, rootLabel),
        onDrop: (d, _e, _el, mode) => void ops.dropFiles(root, map, taken(d, mode), container, mode).then((there) => { if (there.length && mode === "move") b.clear(); }),
      }),
      onDragOver: (e: DragEvent) => { if (!fromComputer(e) || (toHome && !inHome_)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer!.dropEffect = "copy"; if (dropOn !== key) setDropOn(key); },
      onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropOn((d) => (d === key ? null : d)); },
      onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setDropOn(null); if (fromComputer(e) && (!toHome || inHome_)) importAll(e.dataTransfer!.files, container); },
    };
  };
  // A collection opened with its order set by hand: its photos are reordered by dragging them.
  const handOrder = !!openColl && b.view === "cards" && (openColl.body as { order?: string } | undefined)?.order === "manual" && !b.narrowed;
  const item = (id: string) => {
    const f = map.get(id)!;
    return {
      onPointerDown: (e: PointerEvent) => ops.dragFiles(e, map, () => group(f)),
      onContextMenu: (e: MouseEvent) => fileMenu(f, e),
      // In lanes a drop is for the lane: a collection's card there would take the file into the collection instead.
      ...(kindOf(f.type).holds ? { ...(b.view === "lanes" ? {} : dropTarget(f.id, f.id)), ...opensNew(() => windowOf(f.id, f.home)) } : {}),
      className: on(f.id) ? "is-drop" : undefined,
    };
  };

  useKeys(bind("files", {
    search: () => b.search.current?.querySelector("input")?.focus(),
    down: () => { const i = b.cur ? b.ids.indexOf(b.cur) : -1; if (b.ids.length) b.selectOnly(b.ids[Math.min(b.ids.length - 1, i + 1)]); },
    up: () => { const i = b.cur ? b.ids.indexOf(b.cur) : b.ids.length; if (b.ids.length) b.selectOnly(b.ids[Math.max(0, i - 1)]); },
    open: () => { if (chosen.length === 1) open(chosen[0]); else return false; },
    parent: () => { if (here) go({ folder: map.get(here)?.container ?? null }); else return false; },
    rename: () => { if (chosen.length === 1) b.naming.rename(chosen[0]); else return false; },
    remove: () => { if (!chosen.length) return false; if (chosen.some((f) => !f.fixed)) { void ops.binFiles(root, chosen); b.clear(); } return undefined; },
    newFolder: () => { if (makeable.some((m) => m.type === "folder")) void make("folder"); else return false; },
    all: () => b.setSel(b.ids),
    clear: () => { if (b.sel.length || b.cur) b.clear(); else return false; },
  }), !inBin);

  // ---- The places: what the person pinned, the project's folders, the home's, the saved filters, the bin. A click on one
  // must not move it (#709): only what stands below a place may change with a click on it (`Places` keeps the scroll).
  const filterNav = b.filters.length ? [{ label: "Filters", items: b.filters.map((f) => ({ id: `filter:${f.id}`, label: labelOf(f), icon: "filter" as const })) }] : [];
  const filterAt = b.saved ? `filter:${b.saved.id}` : undefined;
  const pickFilter = (id: string) => { showFilter(id.slice(7)); setNav("all"); };
  const projectFiles = store.getRoot(placeRoot(projectId)).files ?? [], pinnedHere = kept.map((id) => projectFiles.find((f) => f.id === id)).filter((f): f is FileRec => !!f);
  const goPinned = (id: string) => go({ home: false, folder: id });
  const pinnedNav = pinnedHere.length > 0 && <SidebarNav value={inBin || guest ? undefined : here ?? undefined} onChange={goPinned} sections={[{ label: "Pinned", items: pinnedHere.map((f) => ({ id: f.id, label: labelOf(f), icon: <AppIcon {...fileSlate(f)} size={16} /> })) }]}
    itemProps={(id) => ({ ...sidePlace(() => goPinned(id), () => windowOf(id, inHome_), { id: "unpin", label: "Unpin from the side bar", icon: "pinned", run: () => toggleSide(pinnedHere.find((f) => f.id === id)!) }), ...(guest ? {} : { ...dropTarget(`pin-${id}`, id), className: on(`pin-${id}`) ? "is-drop" : undefined }) })} />;
  /** A folder tree with its root; one of them is this window's (`inHome` is where the window stands), the other keeps its folders in sight. */
  const tree = (top: string, label: string, icon: IconName, inHome: boolean) => {
    const mine = inHome === home, to = (id: string) => (id === top ? null : id);
    return (
      <Tree nodes={[{ id: top, label, icon, children: mine ? b.tree : ops.folderNodes(store.getRoot(inHome ? "home" : placeRoot(projectId)).files ?? [], null) }]} defaultExpanded={mine ? [top] : []} expanded={mine ? [top, ...path.map((f) => f.id)] : []}
        selected={!inBin && mine ? here ?? top : undefined} onSelect={(id) => { const f = mine && id !== top ? map.get(id) : undefined; if (f && !kindOf(f.type).holds) ops.openFile(f, map); else go({ home: inHome, folder: to(id) }); }}
        rowProps={(id) => {
          const f = mine ? map.get(id) : inHome ? undefined : projectFiles.find((x) => x.id === id);
          // A file with content folders, or one of those (Settings › Files): it opens in its window, and takes what its content does.
          if (mine && f && !kindOf(f.type).holds) return { ...dropTarget(`tree-${id}`, id), className: on(`tree-${id}`) ? "is-drop" : undefined, onPointerDown: (e: PointerEvent) => ops.dragFiles(e, map, () => [f]), onContextMenu: (e: MouseEvent) => { e.preventDefault(); contextMenu(e, [{ id: "open", label: "Open", icon: "external", run: () => ops.openFile(f, map) }]); } };
          return {
            ...sidePlace(() => go({ home: inHome, folder: to(id) }), () => windowOf(to(id), inHome), f && (!inHome || inHome_) ? { id: "side", label: kept.includes(id) ? "Unpin from the side bar" : "Pin to the side bar", icon: kept.includes(id) ? "pinned" : "pin", run: () => toggleSide(f) } : undefined),
            ...(mine ? { ...dropTarget(`tree-${id}`, to(id)), className: on(`tree-${id}`) ? "is-drop" : undefined, ...(f ? { onPointerDown: (e: PointerEvent) => ops.dragFiles(e, map, () => [f]) } : {}) } : {}),
          };
        }} />
    );
  };
  const projectTree = !inHome_ && tree("root", project?.name ?? "Project", "reel", false);
  const goBin = () => { trash.restart(); setNav("bin"); b.clear(); };
  const sidebar = (
    <Places className="st-side">
      {pinnedNav}
      {projectTree}
      {(inHome_ || guest || prefs.homeInFiles) && tree("home", homeLabel, "home", true)}
      <SidebarNav value={inBin ? "bin" : filterAt} onChange={(id) => (id === "bin" ? goBin() : pickFilter(id))} sections={[...filterNav, { items: [{ id: "bin", label: "Recycle bin", icon: "trash" as const, count: bin?.length || undefined }] }]} />
    </Places>
  );

  // The map is offered where it can show something: in Locations always, elsewhere once a file here has a position.
  const mapped = !home && (about === "location" || b.items.some((f) => positionOf(f, b.defs)));
  const byId = (id: string) => map.get(id)!;
  const other = !b.items.length ? undefined : b.view === "map" && mapped ? () => <MapView items={b.items} defs={b.defs} current={b.cur} onCurrent={b.selectOnly} onOpen={open} onAddPosition={home ? undefined : () => void addStarter(projectId, files, "position").catch(toastError)} />
    : b.view === "lanes" && !home ? (card: (id: string) => preact.ComponentChildren) => (b.laneBy
        ? <Lanes projectId={projectId} items={b.items} files={files} map={map} by={b.laneBy} from={b.laneDefs} standsFor={b.standsFor} photosOf={b.photosIn} layout={lanes} onLayout={setLanes} selected={b.sel} icon={b.art.icon} onOpen={open} card={(f) => card(f.id)} />
        : <NoLanes defs={b.defs} types={b.listedTypes} />)
    : undefined;
  const empty = error && !files ? <EmptyState icon="cloud-off" title="Could not load the files" action={<Button onClick={() => void store.loadRoot(root).catch(toastError)}>Try again</Button>}>{error}</EmptyState>
    : !files ? null
    : b.narrowed ? <EmptyState icon="search" title="Nothing matches" action={<Button onClick={() => { b.setQ(""); b.clearFilter(); }}>Show all files</Button>}>{here ? `Searched in “${labelOf(byId(here))}” and below.` : ""}</EmptyState>
    : openColl || (about === "photo" && at?.fixed) ? <EmptyState icon="image" title={openColl ? "This collection is empty" : "No photos yet"} action={<Button variant="primary" icon="upload" onClick={() => picker.current?.click()}>Import photos</Button>}>{openColl ? "Drop JPEG, PNG or WebP files here." : "New photos start here: what is imported, and what is taken with the phone. Folders of your own go in too."}</EmptyState>
    // A default folder says what belongs there and offers the one action.
    : about && at?.fixed ? <EmptyState icon={kindOf(about).glyph} title={`No ${kindOf(about).plural.toLowerCase()} yet`} action={makeable[0]?.type === about ? <Button variant="primary" icon="plus" onClick={() => void make(about)}>New {kindOf(about).label.toLowerCase()}</Button> : undefined}>New ones start here. Folders of your own go in too.</EmptyState>
    : <EmptyState icon="folder-open" title="Nothing here yet" action={makeable.some((m) => m.type === "folder") ? <Button icon="folder-plus" onClick={() => void make("folder")}>New folder</Button> : undefined}>Drop files or images here, or make a folder.</EmptyState>;

  const waiting = [...uploads.values()];
  const stuck = waiting.filter((u) => u.state === "stuck");
  const crumbs = [{ id: "root", label: rootLabel }, ...path.map((f) => ({ id: f.id, label: labelOf(f) }))];
  const crumbTo = (id: string) => (id === "root" ? null : id);
  // ---- The window's menus: what the right-click menus offer, for what is selected.
  const one = chosen.length === 1 ? chosen[0] : null, none = !chosen.length, photos = photosIn(chosen), is = (...types: string[]) => !!one && types.includes(one.type), pinned = !!one && pins.some((p) => "file" in p && p.file === one.id);
  const key = (a: Parameters<typeof keyFor<"files">>[1]) => keyFor("files", a);
  const free = chosen.filter((f) => !f.fixed), why = free.length ? undefined : ops.fixedWhy(chosen[0]);
  const places: CommandEntry[] = [
    { id: "parent", label: "Up to the folder above", icon: "arrow-up", kbd: key("parent"), disabled: inBin || !here, run: () => { if (here) go({ folder: map.get(here)?.container ?? null }); } },
    { id: "search", label: "Search", icon: "search", kbd: key("search"), button: false, disabled: inBin, run: () => b.search.current?.querySelector("input")?.focus() },
    { id: "go-bin", label: "Recycle bin", icon: "trash", button: false, disabled: inBin, run: goBin },
  ];
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "new", label: "New", icon: "plus", disabled: !news.length, button: { text: true, primary: true }, items: commandsOf(news) },
      { id: "import", label: openColl ? "Import photos…" : "Import photos or a script…", icon: "upload", disabled: guest, button: { text: "Import" }, run: () => picker.current?.click() }, "-",
      { id: "open", label: "Open", icon: "external", kbd: key("open"), disabled: !one, run: () => { if (one) open(one); } },
      { id: "open-window", label: "Open in a new window", icon: "window", kbd: key("newWindow"), disabled: !one || !kindOf(one.type).holds, run: () => { if (one) windowOf(one.id, one.home); } },
      { id: "from", label: "Make from it", disabled: !one, items: [
        { id: "make-sketch", label: "Sketch", icon: "brush", disabled: !is("photo") || guest, run: () => { if (one) void ops.sketchFromPhoto(one, map); } },
        { id: "make-frames", label: "Framing", icon: "frame", disabled: !is("photo") || guest, run: () => { if (one) ops.openFraming(one); } },
        { id: "make-shot", label: "Shot of the scene", icon: "film-frame", disabled: !is("scene") || home, run: () => { if (one) void ops.newShotIn(one); } },
        { id: "make-folder", label: "Folder inside", icon: "folder-plus", disabled: !is("folder") || !one || !makeableIn(one, home).some((m) => m.type === "folder"), run: () => { if (one) void newInside(one); } },
        { id: "make-shortcut", label: "Shortcut on the desktop", icon: "shortcut", disabled: !desktop || !one || is("shortcut"), run: () => { if (one && desktop) void ops.makeShortcut(root, all, { file: one }, desktop.id); } },
      ] }, "-",
      { id: "file-rename", label: "Rename", icon: "edit", kbd: key("rename"), disabled: !one || !!one.fixed, title: why, run: () => { if (one) b.naming.rename(one); } },
      { id: "duplicate", label: "Duplicate", icon: "copy", disabled: !one || !!one.fixed, title: why, run: () => { if (one) void ops.duplicateFile(one); } },
      ...(home || is("person") ? [copyOutEntry(one) || { id: "copy-to", label: "Copy to a project…", icon: "reel" as const, disabled: true, run: () => {} }] : []),
      { id: "move", label: "Move", disabled: !free.length, items: [
        { id: "move-to", label: "Move to…", icon: "folder", run: () => ops.moveFilesTo(root, all, chosen, rootLabel) },
        { id: "move-top", label: "To the top level", icon: "arrow-up", disabled: chosen.every((x) => x.container === null), run: () => void ops.moveFiles(root, all, chosen, null) },
        { id: "move-desktop", label: "To the desktop", icon: "desktop", disabled: !desktop || chosen.every((x) => x.container === desktop.id), run: () => { if (desktop) void ops.moveFiles(root, all, chosen, desktop.id); } },
      ] },
      { id: "side", label: "Pinned to the side bar", checked: !!one && kept.includes(one.id), disabled: guest || !one || !kindOf(one.type).holds, run: () => { if (one) toggleSide(one); } },
      { id: "pin", label: "Pinned to the taskbar", icon: "pin", checked: pinned, disabled: guest || !one, run: () => { if (one) togglePin(one); } },
      { id: "original", label: "Download the original", icon: "download", disabled: !is("photo") || !one?.photo?.stored.original, run: () => { if (one) download(imageUrl(one.id, "original"), one.name); } }, "-",
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: key("remove"), disabled: !free.length, title: why, run: () => { void ops.binFiles(root, chosen); b.clear(); } },
    ] },
    { id: "edit", label: "Edit", entries: [
      { id: "all", label: "Select everything listed", icon: "check", kbd: key("all"), disabled: !b.ids.length, run: () => b.setSel(b.ids) }, { id: "none", label: "Clear the selection", kbd: key("clear"), disabled: none, run: b.clear }, "-",
      { id: "collect", label: "Group into a collection…", icon: "collection", disabled: !photos.length, run: () => void groupInto(root, all, photos).then(b.clear) },
      { id: "add-to", label: "Add to collection…", icon: "plus", disabled: !photos.length, run: () => addToCollection(root, all, photos) },
      { id: "take-out", label: "Remove from the collection", icon: "arrow-up", disabled: !photos.some((x) => collectionOf(x, map)), run: () => void takeOut(root, all, photos).then(b.clear) },
      { id: "ungroup", label: "Ungroup", disabled: !is("collection"), run: () => { if (one) void ungroup(root, all, one); } },
    ] },
    { id: "view", label: "View", entries: [
      ...b.viewCommands({ lanes: !home, map: mapped }),
      b.view === "lanes" && !home && { id: "lanes", label: "Lanes", items: [
        { id: "lanes-by", label: "By", inline: true, button: false, value: b.laneBy?.id ?? null, pick: (by) => setLanes({ ...lanes, by }), options: b.laneDefs.map((d) => ({ value: d.id, label: d.name })) }, "-",
        { id: "lanes-dir", label: "Lanes", inline: true, button: false, value: lanes.dir, pick: (dir) => setLanes({ ...lanes, dir: dir as LanesLayout["dir"] }), options: [{ value: "columns", label: "Side by side" }, { value: "rows", label: "Stacked" }] }, "-",
        { id: "lanes-empty", label: "Hide empty lanes", checked: !!lanes.hideEmpty, run: () => setLanes({ ...lanes, hideEmpty: !lanes.hideEmpty }) },
      ] }, "-", ...places,
    ] },
  ];
  // The bin has its own list, menus and status bar, in the same window; from it one can go on to any place.
  const { status: binStatus, search: binSearch, menus: binMenus, ...binBar } = trash.frame;
  return (
    <FileBrowser {...b.listing} places={sidebar} inspector={inBin ? trash.inspector : <FileInspector b={b} root={root} projectId={projectId} rootLabel={rootLabel} title={here ? labelOf(byId(here)) : rootLabel} open={open} />} instead={inBin ? trash.list : undefined} other={other} empty={empty} item={item}
      frame={{
        kind: "window", slate: shows && !inBin ? fileSlate(shows) : appSlate("files"), name: shows && !inBin ? labelOf(shows) : place, ...(inBin ? { ...binBar, menus: [...binMenus, { id: "view", label: "View", entries: places }], toolbar: binToolbar, search: binSearch } : { menus, toolbar: bar, search: <>
          {b.windowSearch(bar)}
          <input ref={picker} type="file" accept={openColl ? IMAGE_TYPES : `${IMAGE_TYPES},${SCRIPT_FILES}`} multiple hidden onChange={(e) => { const t = e.currentTarget; if (t.files?.length) importAll(t.files); t.value = ""; }} />
        </> }),
        dock: { layout: panels, onLayoutChange: setPanels, onReset: resetPanels }, panels: { places: { id: "nav", title: "Folders", icon: "folder" }, inspector: { id: "info" } },
      }}
      path={{
        items: crumbs, onNavigate: (id) => { go({ folder: crumbTo(id) }); },
        itemProps: (id) => ({ ...dropTarget(`crumb-${id}`, crumbTo(id)), className: on(`crumb-${id}`) ? "is-drop" : undefined }),
      }}
      onReorder={handOrder ? (from, to) => void setOrder(openColl!, all, "manual", moved(b.ids, from, to)) : undefined}
      pane={{ ...dropTarget("here", here), className: on("here") ? "is-drop" : undefined, onContextMenu: emptyMenu }}
      status={inBin ? binStatus : <>
        {count(b.items.length, "file")}{b.scope}{b.sel.length > 0 && <> · <strong>{b.sel.length} selected</strong> <Chip icon="close" onToggle={b.clear}>Clear</Chip></>}
        {waiting.length > 0 && <> · {count(waiting.length - stuck.length, "upload")} running</>}
        {stuck.length > 0 && <> · <strong>{stuck.length} stuck</strong> ({stuck[0].error}) <Chip icon="refresh" onToggle={retryUploads}>Try again</Chip> <Chip icon="close" onToggle={() => dropStuck()}>Remove</Chip></>}
        {handOrder && <> · drag photos to set their order</>}
      </>} />
  );
}
