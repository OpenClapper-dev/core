import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { BREAKDOWN_TYPES, definitionsAmong, isBreakdownType, systemDef, type BreakdownType } from "@openclapper/model";
import { BAR_GAP, commandsOf, dockShow, Button, Chip, EmptyState, FileBrowser, Places, Segmented, type Command, type CommandEntry, type CommandMenu, SidebarNav, Tree, TYPE_GLYPHS, moved, useDropTargets, type Dragged, type DropMode, type IconName } from "@openclapper/design";
import { FileInspector } from "../FileInspector";
import { remember, remembered, useBrowser, useRemembered } from "../browser";
import { Lanes, LANES_DEFAULT, NoLanes, type LanesLayout } from "../Lanes";
import { addStarter, labelOf } from "../props";
import type { FileRec, Root } from "../api";
import { addToCollection, collectionOf, groupInto, photosOf, setOrder, takeOut, ungroup } from "../collections";
import { hasWindow, kindOf, makeableIn, newEntries, newSubmenu, targetOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { useBar } from "../Frame";
import { contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { keyFor } from "../shortcuts";
import { count } from "../count";
import { dropStuck, imageUrl, retryUploads, useUploads } from "../media";
import { download } from "../pages";
import { importScripts, isScriptFile, SCRIPT_FILES } from "../script/importScript";
import { previewImport } from "../importDialog";
import { usePanels } from "../panels";
import { MapView, positionOf } from "../places/map";
import { usePrefs, type Pin } from "../prefs";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { pinsOf, togglePin as togglePinIn } from "../wm/Taskbar";
import * as wm from "../wm/wm";
import { templateFilters } from "../composition/facts";
import { BIN_BAR, useBin } from "./BinView";
import { appSlate, launch, type AppProps } from "./registry";

/** Which of the browser's entries this window is (docs/rewrite/09-shells.md): all files, or narrowed to a type. */
export type Entry = "files" | "media" | "shots" | "sets" | "locations" | "sketches" | "compositions" | "templates" | "boards" | "shotlists" | "timelines" | "scripts" | `all-${BreakdownType}`;
/** The entries set to one file type. */
const TYPED: Partial<Record<Entry, string>> = { shots: "shot", sets: "set", locations: "location", sketches: "sketch", compositions: "composition", templates: "template", boards: "board", shotlists: "shotlist", timelines: "timeline", scripts: "script", ...Object.fromEntries(BREAKDOWN_TYPES.map((t) => [`all-${t}`, t])) };
/** What a type's entry lists: the folders that hold the type (the default), or everything without folders; Photos also its collections, or the photos in none. */
type Mode = "folders" | "all" | "collections" | "loose";
/** `folder`: a folder or a collection; `show`: a file to select in it. */
interface Launch { entry?: Entry; folder?: string | null; show?: string; home?: boolean; bin?: boolean; filter?: string }
const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
const PHOTOS = ["photo", "collection"];

/** The quick-access entries of the side bar (#426): the one browser set to a type, like an OS's Pictures or Documents. */
const QUICK: { id: Entry; label: string; icon: IconName }[] = [
  { id: "media", label: "Photos", icon: TYPE_GLYPHS.photo }, { id: "shots", label: "Shots", icon: TYPE_GLYPHS.shot }, { id: "sets", label: "Sets", icon: TYPE_GLYPHS.set }, { id: "locations", label: "Locations", icon: TYPE_GLYPHS.location }, { id: "sketches", label: "Sketches", icon: TYPE_GLYPHS.sketch }, { id: "compositions", label: "Compositions", icon: TYPE_GLYPHS.composition }, { id: "templates", label: "Templates", icon: TYPE_GLYPHS.template }, { id: "boards", label: "Boards", icon: TYPE_GLYPHS.board }, { id: "shotlists", label: "Shot lists", icon: TYPE_GLYPHS.shotlist }, { id: "timelines", label: "Timelines", icon: TYPE_GLYPHS.timeline }, { id: "scripts", label: "Scripts", icon: TYPE_GLYPHS.script },
];
/** What a script's breakdown makes, under a heading of its own once the project has a script or one of them. */
const breakdown = (): typeof QUICK => BREAKDOWN_TYPES.map((t) => ({ id: `all-${t}`, label: kindOf(t).plural, icon: kindOf(t).glyph }));

/** The entry that is Files narrowed to a type; null where there is none. */
export const entryOf = (type: string): Entry | null => (type === "photo" ? "media" : (Object.keys(TYPED) as Entry[]).find((e) => TYPED[e] === type) ?? null);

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

/** How a type's entry lists its files: as last chosen. What a breakdown makes lies in one folder: it is listed at once. */
const usualMode = (e: Entry): Mode => { const only = TYPED[e]; return e === "files" ? "folders" : remembered<Mode>(`${e}.mode`, only && isBreakdownType(only) ? "all" : "folders"); };

/**
 * The Files app: one file browser (docs/rewrite/ux-1-files.md) in its entries: **Files**, the folder trees of a project
 * and of the account home; **Photos**, **Shots** and so on, the project narrowed to a type. Each has its own sort, view
 * and columns; the window, its panels and the list of places stay the same whichever is shown (#709). The list itself,
 * its search, filters and groups are `useBrowser`'s; here is what this app does with files: open, name, move, import,
 * delete them, and where its window stands.
 */
export function FilesApp({ win, projectId, setTitle, setRoute }: AppProps) {
  const asked = win.state as Launch | undefined;
  const [entry, setEntry] = useState<Entry>(asked?.entry ?? "files");
  const media = entry === "media", typed = entry !== "files";
  const only = TYPED[entry] ?? null;
  const plural = media ? "Photos" : only ? kindOf(only).plural : "Files";
  const [home, setHome] = useState(!typed && !!asked?.home);
  const [folder, setFolder] = useState<string | null>(asked?.folder ?? null);
  const [nav, setNav] = useState<"all" | "bin">(asked?.bin ? "bin" : "all");
  // A folder asked for is shown among the folders, whatever was used last.
  const [mode, setModeState] = useState<Mode>(() => (asked?.folder ? "folders" : usualMode(entry)));
  const setMode = (m: Mode) => { setModeState(m); if (m === "folders" || m === "all") remember(`${entry}.mode`, m); };

  const root: Root = home ? "home" : { project: projectId };
  const { files, bin, error } = store.useRoot(root), inBin = nav === "bin", trash = useBin(root, inBin);
  const uploads = useUploads();
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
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
  const [panels, setPanels, resetPanels] = usePanels("files", { left: { tabs: ["nav"] }, right: { tabs: ["info"] } });
  const picker = useRef<HTMLInputElement>(null);
  const collections = all.filter((f) => f.type === "collection" && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  /** The lists of Photos that are no folder's: a collection in its order, every photo, the collections, the photos in none. */
  const photoList = () => {
    if (openColl) return photosOf(openColl, all);
    const photos = all.filter((f) => f.type === "photo" && !f.internal_of);
    return mode === "collections" ? collections : mode === "loose" ? photos.filter((f) => !collectionOf(f, map)) : [...collections, ...photos];
  };
  /** Scenes stand in the script's order until another is chosen. */
  const byNumber = only === "scene" ? systemDef(definitionsAmong(all), "scene.number")?.id : undefined;
  const b = useBrowser({
    root, keep: entry, columns: home ? "home" : entry, offer: media ? PHOTOS : only ? [only] : null, folder: here, flat: mode !== "folders", ordered: !!openColl, filter: asked?.filter, ready: only === "composition" ? templateFilters(store.byId(all)) : undefined,
    own: media && (openColl || mode !== "folders") ? photoList : undefined, whole: media && mode === "collections", laneBy: lanes.by, first: media ? { view: "cards", sort: { key: "taken", dir: "desc" } } : byNumber ? { sort: { key: `p:${byNumber}`, dir: "asc" } } : undefined, onOpen: (f) => open(f),
  });
  const { chosen } = b;
  /** Shows one of the entries, from its start or at a place in it. */
  const arrive = (to: Launch) => {
    const e = to.entry ?? "files";
    setEntry(e); setHome(e === "files" && !!to.home); setFolder(to.folder ?? null); setModeState(to.folder ? "folders" : usualMode(e));
    b.restart(to.filter);
    if (to.bin) trash.restart();
    setNav(to.bin ? "bin" : "all");
    if (to.show) b.selectOnly(to.show);
  };
  useEffect(() => { if (win.stateSeq && win.state) arrive(win.state as Launch); }, [win.stateSeq]);
  // A file asked for is selected once the files are there.
  const toShow = useRef(asked?.show);
  useEffect(() => { if (files && toShow.current) { b.selectOnly(toShow.current); toShow.current = undefined; } }, [files]);
  // The window names the folder or collection it shows, so opening that one elsewhere brings this window up (one window per folder).
  const shows = typed ? openColl : here ? map.get(here) : undefined;
  useEffect(() => { wm.setResource(win.id, shows ? { type: shows.type, id: shows.id } : null); }, [shows?.id]);
  const path = store.pathOf(all, here);
  const modeLabel = mode === "collections" ? "Collections" : mode === "loose" ? "Not in a collection" : `All ${plural.toLowerCase()}`;

  const place = inBin ? "Files · Recycle bin" : `${plural} · ${b.saved ? labelOf(b.saved) : here ? labelOf(map.get(here)!) : mode === "folders" || mode === "all" ? rootLabel : modeLabel}`;
  const bar = useBar("files", ["filter", BAR_GAP, "collections", "view", "import", "new", ...(only ? [`new-${only}`] : [])]), binToolbar = useBar("bin", BIN_BAR);
  useEffect(() => {
    setTitle(place);
    const name = media ? "photos" : typed ? entry : home ? "home" : "";
    setRoute(inBin ? "bin" : b.saved && !typed ? `filter/${b.saved.id}` : [name, here].filter(Boolean).join("/"));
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
  const makeable = media ? [] : makeableIn(here ? map.get(here)! : null, home).filter((m) => !only || m.type === only);
  /** Makes one and names it in place. */
  const make = async (type: string, container = here) => { const f = await b.naming.make(root, type, container); if (f) b.selectOnly(f.id); };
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
    // Its properties are all there is to open: they are beside the list.
    if (!hasWindow(f.type)) { b.selectOnly(f.id); setPanels(dockShow(panels, "info")); return; }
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
    if (home) { toast("Open a project to import files", { tone: "info" }); return; }
    // Screenplays become scripts, everything else is taken as a photo; a script does not lie in a collection.
    const all = [...list], scripts = media ? [] : all.filter(isScriptFile), into = container && map.get(container)?.type === "collection" ? null : container;
    if (scripts.length) void importScripts(root, scripts, into, (f) => ops.openFile(f, store.byId([...map.values(), f])));
    if (scripts.length < all.length) previewImport(root, all.filter((f) => !scripts.includes(f)), container, whereOf(container));
  };
  const fromComputer = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");

  // ---- Menus.
  const collectionEntries = (list: FileRec[]): (MenuEntry | false)[] => {
    const photos = photosIn(list);
    if (home || !photos.length) return [];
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
    const pinned = pins.some((p) => "file" in p && p.file === f.id);
    contextMenu(e, [
      !many && { id: "open", label: "Open", icon: "external", kbd: keyFor("files", "open"), run: () => open(f) },
      !many && kindOf(f.type).holds && { id: "window", label: "Open in a new window", icon: "window", kbd: keyFor("files", "newWindow"), run: () => windowOf.place(f.id, f.home) },
      !many && f.type === "shortcut" && t && "file" in t && { id: "reveal", label: "Show what it opens", icon: "folder-open", run: () => { go({ folder: t.file.container }); b.selectOnly(t.file.id); } },
      !many && f.type === "scene" && !home && { id: "shot", label: "New shot", icon: "film-frame", run: () => void ops.newShotIn(f) },
      !many && f.type === "photo" && !home && { id: "framing", label: "Open in framing", icon: "frame", run: () => ops.openFraming(f) },
      !many && f.type === "photo" && !home && { id: "sketch", label: "Make a sketch", icon: "brush", run: () => void ops.sketchFromPhoto(f, map) },
      !many && f.type === "photo" && !!f.photo?.stored.original && { id: "orig", label: "Download the original", icon: "download", run: () => { download(imageUrl(f.id, "original"), f.name); } },
      !many && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("files", "rename"), disabled: !!f.fixed, run: () => b.naming.rename(f) },
      !many && { id: "copy", label: "Duplicate", icon: "copy", disabled: !!f.fixed, run: () => void ops.duplicateFile(f) },
      !many && f.type === "folder" && makeableIn(f, home).some((m) => m.type === "folder") && { id: "newin", label: "New folder inside", icon: "folder-plus", run: () => void newInside(f) },
      !many && f.type === "collection" && { id: "ungroup", label: "Ungroup", icon: "collection", run: () => void ungroup(root, all, f) },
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
      !home && { id: "import", label: media ? "Import photos…" : "Import photos or a script…", icon: "upload", run: () => picker.current?.click() },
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
  }), !inBin);

  // ---- The places. A click on one must not move it (#709): the order is the same on every entry, with what is always
  // there on top, and only what stands below a place may change with a click on it (`Places` keeps the scroll).
  const filterNav = b.filters.length ? [{ label: "Filters", items: b.filters.map((f) => ({ id: `filter:${f.id}`, label: labelOf(f), icon: "filter" as const })) }] : [];
  const filterAt = b.saved ? `filter:${b.saved.id}` : undefined;
  const pickFilter = (id: string) => { showFilter(id.slice(7)); setNav("all"); };
  const broken = (only && isBreakdownType(only)) || (store.getRoot({ project: projectId }).files ?? []).some((f) => f.type === "script" || isBreakdownType(f.type));
  const enter = (id: string) => arrive({ entry: id as Entry });
  const quick = <SidebarNav value={inBin ? undefined : entry} onChange={enter} itemProps={(id) => sidePlace(() => enter(id), () => windowOf.entry(id))} sections={[{ label: "Quick access", items: [{ id: "files", label: "Folders", icon: "folder" }, ...QUICK] }, ...(broken ? [{ label: "Breakdown", items: breakdown() }] : [])]} />;
  /** A folder tree with its root; one of them is this window's (`inHome` is where the window stands), the other keeps its folders in sight. */
  const tree = (top: string, label: string, icon: IconName, inHome: boolean) => {
    const mine = inHome === home, to = (id: string) => (id === top ? null : id);
    return (
      <Tree nodes={[{ id: top, label, icon, children: mine ? b.tree : ops.folderNodes(store.getRoot(inHome ? "home" : { project: projectId }).files ?? [], null) }]} defaultExpanded={mine ? [top] : []} expanded={mine ? [top, ...path.map((f) => f.id)] : []}
        selected={!inBin && mine && mode === "folders" ? here ?? top : undefined} onSelect={(id) => go({ home: inHome, folder: to(id), ...(typed ? { mode: "folders" as const } : {}) })}
        rowProps={(id) => ({
          ...sidePlace(() => go({ home: inHome, folder: to(id), ...(typed ? { mode: "folders" as const } : {}) }), () => windowOf.place(to(id), inHome)),
          ...(mine ? { ...dropTarget(`tree-${id}`, to(id)), className: on(`tree-${id}`) ? "is-drop" : undefined } : {}),
        })} />
    );
  };
  const projectTree = tree("root", project?.name ?? "Project", "reel", false);
  const total = all.filter((f) => f.type === (media ? "photo" : only) && !f.internal_of).length;
  const goMode = (id: string) => { if (id.startsWith("coll:")) go({ folder: id.slice(5) }); else go({ folder: null, mode: id as Mode }); };
  const allNav = { id: "all", label: `All ${plural.toLowerCase()}`, icon: media ? "image" as const : only ? kindOf(only).glyph : "file" as const, count: total };
  const goBin = () => { trash.restart(); setNav("bin"); b.clear(); };
  const sidebar = (
    <Places className="st-side">
      {quick}
      {projectTree}
      {typed ? <SidebarNav value={openColl ? `coll:${openColl.id}` : mode} onChange={goMode} itemProps={(id) => (id.startsWith("coll:") ? sidePlace(() => goMode(id), () => windowOf.place(id.slice(5))) : undefined)} sections={[
        { items: [allNav, ...(media ? [{ id: "collections", label: "Collections", icon: "collection" as const, count: collections.length }, { id: "loose", label: "Not in a collection", icon: "file" as const }] : [])] },
        ...(media && collections.length ? [{ label: "Collections", items: collections.map((c) => ({ id: `coll:${c.id}`, label: labelOf(c), icon: "collection" as const, count: photosOf(c, all).length })) }] : []),
      ]} /> : tree("home", homeLabel, "home", true)}
      {(!typed || filterNav.length > 0) && <SidebarNav value={inBin ? "bin" : filterAt} onChange={(id) => (id === "bin" ? goBin() : pickFilter(id))}
        sections={[...filterNav, ...(typed ? [] : [{ items: [{ id: "bin", label: "Recycle bin", icon: "trash" as const, count: bin?.length || undefined }] }])]} />}
    </Places>
  );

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

  const waiting = [...uploads.values()];
  const stuck = waiting.filter((u) => u.state === "stuck");
  const crumbs = [
    mode === "folders" ? { id: "root", label: rootLabel } : { id: "root", label: modeLabel },
    ...(mode === "folders" ? path : openColl ? [openColl] : []).map((f) => ({ id: f.id, label: labelOf(f) })),
  ];
  const crumbTo = (id: string) => (id === "root" ? null : id);
  // ---- The window's menus: what the right-click menus offer, for what is selected.
  const one = chosen.length === 1 ? chosen[0] : null, none = !chosen.length, photos = photosIn(chosen), is = (...types: string[]) => !!one && types.includes(one.type), pinned = !!one && pins.some((p) => "file" in p && p.file === one.id);
  const key = (a: Parameters<typeof keyFor<"files">>[1]) => keyFor("files", a);
  const single = only ? makeable.map((m): Command => ({ id: `new-${m.type}`, label: `New ${kindOf(m.type).label.toLowerCase()}`, icon: "plus", button: { text: true, primary: true }, run: () => void make(m.type) })) : [];
  const places: CommandEntry[] = [
    { id: "parent", label: "Up to the folder above", icon: "arrow-up", kbd: key("parent"), disabled: inBin || !here, run: () => { if (here) go({ folder: mode === "folders" ? map.get(here)?.container ?? null : null }); } },
    { id: "search", label: "Search", icon: "search", kbd: key("search"), button: false, disabled: inBin, run: () => b.search.current?.querySelector("input")?.focus() },
    { id: "quick", label: "Quick access", items: [{ id: "go-files", label: "Folders", icon: "folder", button: false, run: () => enter("files") }, ...QUICK.map((q): Command => ({ id: `go-${q.id}`, label: q.label, icon: q.icon, button: false, run: () => enter(q.id) }))] },
    broken && { id: "go-breakdown", label: "Breakdown", items: breakdown().map((q) => ({ id: `go-${q.id}`, label: q.label, icon: q.icon, button: false, run: () => enter(q.id) })) },
    { id: "go-bin", label: "Recycle bin", icon: "trash", button: false, disabled: inBin, run: goBin },
  ];
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      ...(only ? single : [{ id: "new", label: "New", icon: "plus", disabled: !news.length, button: { text: true, primary: true }, items: commandsOf(news) } satisfies Command]),
      (!only || only === "script") && { id: "import", label: media ? "Import photos…" : only ? "Import a script…" : "Import photos or a script…", icon: "upload", disabled: home, button: { text: "Import" }, run: () => picker.current?.click() }, "-",
      { id: "open", label: "Open", icon: "external", kbd: key("open"), disabled: !one, run: () => { if (one) open(one); } },
      { id: "open-window", label: "Open in a new window", icon: "window", kbd: key("newWindow"), disabled: !one || !kindOf(one.type).holds, run: () => { if (one) windowOf.place(one.id, one.home); } },
      { id: "from", label: "Make from it", disabled: !one, items: [
        { id: "make-sketch", label: "Sketch", icon: "brush", disabled: !is("photo") || home, run: () => { if (one) void ops.sketchFromPhoto(one, map); } },
        { id: "make-frames", label: "Framing", icon: "frame", disabled: !is("photo") || home, run: () => { if (one) ops.openFraming(one); } },
        { id: "make-shot", label: "Shot of the scene", icon: "film-frame", disabled: !is("scene") || home, run: () => { if (one) void ops.newShotIn(one); } },
        { id: "make-folder", label: "Folder inside", icon: "folder-plus", disabled: !is("folder") || !one || !makeableIn(one, home).some((m) => m.type === "folder"), run: () => { if (one) void newInside(one); } },
        { id: "make-shortcut", label: "Shortcut on the desktop", icon: "shortcut", disabled: home || !desktop || !one || is("shortcut"), run: () => { if (one && desktop) void ops.makeShortcut(root, all, { file: one }, desktop.id); } },
      ] }, "-",
      { id: "file-rename", label: "Rename", icon: "edit", kbd: key("rename"), disabled: !one || !!one.fixed, run: () => { if (one) b.naming.rename(one); } },
      { id: "duplicate", label: "Duplicate", icon: "copy", disabled: !one || !!one.fixed, run: () => { if (one) void ops.duplicateFile(one); } },
      { id: "move", label: "Move", disabled: none, items: [
        { id: "move-to", label: "Move to…", icon: "folder", run: () => ops.moveFilesTo(root, all, chosen, rootLabel) },
        { id: "move-top", label: "To the top level", icon: "arrow-up", disabled: chosen.every((x) => x.container === null), run: () => void ops.moveFiles(root, all, chosen, null) },
        { id: "move-desktop", label: "To the desktop", icon: "desktop", disabled: home || !desktop || chosen.every((x) => x.container === desktop.id), run: () => { if (desktop) void ops.moveFiles(root, all, chosen, desktop.id); } },
      ] },
      { id: "pin", label: "Pinned to the taskbar", icon: "pin", checked: pinned, disabled: home || !one, run: () => { if (one) togglePin(one); } },
      { id: "original", label: "Download the original", icon: "download", disabled: !is("photo") || !one?.photo?.stored.original, run: () => { if (one) download(imageUrl(one.id, "original"), one.name); } }, "-",
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: key("remove"), disabled: none || chosen.every((x) => !!x.fixed), run: () => { void ops.binFiles(root, chosen); b.clear(); } },
    ] },
    { id: "edit", label: "Edit", entries: [
      { id: "all", label: "Select everything listed", icon: "check", kbd: key("all"), disabled: !b.ids.length, run: () => b.setSel(b.ids) }, { id: "none", label: "Clear the selection", kbd: key("clear"), disabled: none, run: b.clear }, "-",
      { id: "collect", label: "Group into a collection…", icon: "collection", disabled: home || !photos.length, run: () => void groupInto(root, all, photos).then(b.clear) },
      { id: "add-to", label: "Add to collection…", icon: "plus", disabled: home || !photos.length, run: () => addToCollection(root, all, photos) },
      { id: "take-out", label: "Remove from the collection", icon: "arrow-up", disabled: home || !photos.some((x) => collectionOf(x, map)), run: () => void takeOut(root, all, photos).then(b.clear) },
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
    <FileBrowser {...b.listing} places={sidebar} inspector={inBin ? trash.inspector : <FileInspector b={b} root={root} projectId={projectId} rootLabel={rootLabel} title={here ? labelOf(byId(here)) : mode === "folders" ? rootLabel : modeLabel} open={open} />} instead={inBin ? trash.list : undefined} other={other} empty={empty} item={item}
      frame={{
        kind: "window", slate: appSlate("files"), name: place, ...(inBin ? { ...binBar, menus: [...binMenus, { id: "view", label: "View", entries: places }], toolbar: binToolbar, search: binSearch } : { menus, toolbar: bar, search: <>
          {b.windowSearch(bar)}
          <input ref={picker} type="file" accept={media ? IMAGE_TYPES : only === "script" ? SCRIPT_FILES : `${IMAGE_TYPES},${SCRIPT_FILES}`} multiple hidden onChange={(e) => { const t = e.currentTarget; if (t.files?.length) importAll(t.files); t.value = ""; }} />
        </> }),
        dock: { layout: panels, onLayoutChange: setPanels, onReset: resetPanels }, panels: { places: { id: "nav", title: "Folders", icon: "folder" }, inspector: { id: "info" } },
      }}
      path={{
        items: crumbs, onNavigate: (id) => { go({ folder: crumbTo(id) }); },
        itemProps: (id) => (mode === "folders" ? { ...dropTarget(`crumb-${id}`, crumbTo(id)), className: on(`crumb-${id}`) ? "is-drop" : undefined } : undefined),
      }}
      pathEnd={typed && <Segmented label="Listed" value={mode} onChange={(m) => go({ folder: null, mode: m as Mode })} options={[{ value: "folders", label: "Folders" }, { value: "all", label: allNav.label }]} />}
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
