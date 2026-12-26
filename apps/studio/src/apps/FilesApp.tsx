import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, Badge, Breadcrumb, BrowserLayout, Button, Chip, clickSelect, CollectionTag, colorCss, DropdownMenu, EmptyState, FileCard, FileGrid, Highlight, Icon, PropertyList, PropertyRow, PropertySection, SearchInput, Segmented, SidebarNav,
  StatusBar, Table, TextInput, Toolbar, ToolbarSpacer, Tree, UploadBadge, moved, useDropTargets, useMarquee, useSort, type Dragged, type HeaderMenuAt,
} from "@openclapper/design";
import { bySortKey, evaluate, fileTypes, holdsText, matchesSearch, matchingValue, type FilterBody, type FilterGroup } from "@openclapper/model";
import { Board, BOARD_DEFAULT, type BoardLayout } from "../Board";
import { FilterBuilder, filterFields, ruleCount } from "../FilterBuilder";
import { PropertySections } from "../propertyEditors";
import { Repeated } from "../composed";
import { addStarter, labelOf, ownNameOf, readerOf, type Definition } from "../props";
import { fetchUses, type FileRec, type FileUse, type Root } from "../api";
import { addToCollection, collectionOf, groupInto, photosOf, setOrder, takeOut, tintOf, ungroup } from "../collections";
import { useFileArt } from "../fileArt";
import { fileSlate, kindOf, lookOf, makeableIn, targetOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { keyFor } from "../shortcuts";
import { count } from "../count";
import { dropStuck, imageUrl, retryUploads, useUploads } from "../media";
import { previewImport } from "../importDialog";
import { useNaming } from "../naming";
import { usePanels } from "../panels";
import { usePeople } from "../people";
import { CollectionSections, PhotoFactsSections, thumbOf } from "../photoParts";
import { MapView, positionOf } from "../places/map";
import { setPrefs, usePrefs, type Pin } from "../prefs";
import { useProjects } from "../projects";
import { useUser } from "../user";
import { pinsOf, togglePin as togglePinIn } from "../wm/Taskbar";
import * as wm from "../wm/wm";
import { BinView } from "./BinView";
import { appDef, launch, type AppProps } from "./registry";
import { FileLabel } from "../labels";

type View = "list" | "grid" | "board" | "map";
/** A column a list is ordered by: one of the browser's own ("name", "type", "created", "taken") or a property ("p:<id>"). */
interface Sort { key: string; dir: "asc" | "desc" }
/** Which of the browser's entries this window is (docs/rewrite/09-shells.md): the same browser, set to all files or to photos. */
export type Entry = "files" | "media" | "shots" | "sets" | "locations";
/** The entries set to one file type: the shot list, the sets, the locations. */
const TYPED: Partial<Record<Entry, string>> = { shots: "shot", sets: "set", locations: "location" };
/** Media's side bar: everything, the collections, the photos in none, or one collection's photos. */
type MediaNav = "all" | "collections" | "loose" | `coll:${string}`;
interface Launch { entry?: Entry; folder?: string | null; home?: boolean; bin?: boolean; collection?: string; filter?: string }
/** Files a person does not browse among the others: they live in a Settings folder and open in Settings. */
const SETTINGS_TYPES = ["property", "naming", "settings", "preferences"];
/** Records that are reached through their settings page, never listed (#426: one file per settings tab). */
const HIDDEN_TYPES = ["property", "naming", "preferences"];

const remembered = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
const remember = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const IMAGE_TYPES = "image/jpeg,image/png,image/webp";

/** What follows `#/files` in the address bar, as a launch. */
export function filesFromRoute(rest: string): { state: Launch } {
  const [a, b] = rest.split("/");
  if (a === "photos") return { state: { entry: "media", collection: b || undefined } };
  if (a === "shots" || a === "sets" || a === "locations") return { state: { entry: a } };
  if (a === "bin") return { state: { bin: true } };
  if (a === "home") return { state: { home: true, folder: b || null } };
  if (a === "filter" && b) return { state: { filter: b } };
  return { state: { folder: a || null } };
}
/** The quick-access entries of the side bar (#426): the one browser set to photos, shots, sets or locations, like an OS's Pictures or Documents. */
const QUICK: { id: Entry; label: string; icon: "image" | "slate" | "home" | "location" }[] = [
  { id: "media", label: "Photos", icon: "image" }, { id: "shots", label: "Shots", icon: "slate" }, { id: "sets", label: "Sets", icon: "home" }, { id: "locations", label: "Locations", icon: "location" },
];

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
 * The file browser (docs/rewrite/ux-1-files.md) in its entries: **Files**, the folder trees of a
 * project and of the account home; **Media**, the project's photos and collections. A list or a
 * grid, search, a properties panel; selecting is an OS file manager's (a click, Ctrl/Shift-click,
 * a rectangle on the empty part), and the panel shows what is selected. Photos are imported by dropping image files or with Import.
 */
function Browser({ win, projectId, setTitle, setRoute, entry, start, onEntry }: AppProps & { entry: Entry; start: Launch | undefined; onEntry: (e: Entry) => void }) {
  const media = entry === "media";
  // Shots, Sets, Locations: the browser set to one type, flat, with that type's properties as columns.
  const only = TYPED[entry] ?? null;
  const shotsOnly = !!only;
  const onlyKind = only ? kindOf(only) : null;
  const asked = start;
  const [home, setHome] = useState(!media && !!asked?.home);
  const [folder, setFolder] = useState<string | null>(asked?.folder ?? null);
  const [nav, setNav] = useState<"all" | "bin">(asked?.bin ? "bin" : "all");
  const [mnav, setMnav] = useState<MediaNav>(asked?.collection ? `coll:${asked.collection}` : "all");
  useEffect(() => {
    const again = win.state as Launch | undefined;
    if (!again || !win.stateSeq || (again.entry ?? "files") !== entry) return;
    if (media) setMnav(again.collection ? `coll:${again.collection}` : "all");
    else { setHome(!!again.home); setFolder(again.folder ?? null); setNav(again.bin ? "bin" : "all"); setFilterFile(again.filter ?? null); }
    clear();
  }, [win.stateSeq]);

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

  const [q, setQ] = useState("");
  // A filter: built here, or a filter file opened (its body, editable and saved back).
  const [filterFile, setFilterFile] = useState<string | null>(asked?.filter ?? null);
  const [filter, setFilter] = useState<FilterGroup>({ match: "all", rules: [] });
  const [filterOpen, setFilterOpen] = useState(false);
  const [board, setBoardState] = useState<BoardLayout>(() => remembered(`${entry}.board`, BOARD_DEFAULT));
  const setBoard = (b: BoardLayout) => { setBoardState(b); remember(`${entry}.board`, b); };
  const [types, setTypes] = useState<string[]>([]);
  const [sort, setSortState] = useState<Sort>(() => remembered(`${entry}.sort`, media ? { key: "taken", dir: "desc" } : { key: "name", dir: "asc" }));
  const [view, setViewState] = useState<View>(() => remembered(`${entry}.view`, media ? "grid" : entry === "locations" ? "map" : "list"));
  const read = readerOf(files), defs = read.defs;
  const [spread, setSpreadState] = useState<boolean>(() => remembered("media.spread", false));
  const setSort = (s: Sort) => { setSortState(s); remember(`${entry}.sort`, s); };
  const setView = (v: View) => { setViewState(v); remember(`${entry}.view`, v); };
  const setSpread = (v: boolean) => { setSpreadState(v); remember("media.spread", v); };
  // The selection (what the panel shows and actions act on) and its anchor: the file last clicked or reached with the keys.
  const [cur, setCur] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const clear = () => { setSel([]); setCur(null); };
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [panels, setPanels, resetPanels] = usePanels("files", { left: { tabs: ["nav"] }, right: { tabs: ["info"] } }, entry === "files" ? undefined : entry);
  const search = useRef<HTMLSpanElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const pane = useRef<HTMLDivElement>(null);

  const all = files ?? [];
  const map = useMemo(() => store.byId(all), [files]);
  const art = useFileArt(files, map);
  const naming = useNaming(pane, map, (f) => open(f));
  // A folder or collection that is gone (binned elsewhere) leaves the window at the top level.
  const here = !media && folder && map.get(folder) && kindOf(map.get(folder)!.type).holds ? folder : null;
  useEffect(() => { if (files && folder && !here && !media) setFolder(null); }, [files, folder, here]);
  const openColl = mnav.startsWith("coll:") ? map.get(mnav.slice(5)) : undefined;
  useEffect(() => { if (files && mnav.startsWith("coll:") && !openColl) setMnav("all"); }, [files, mnav, openColl]);
  // The window names the folder or collection it shows, so opening that one elsewhere brings this window up (one window per folder).
  const shows = media ? openColl : entry === "files" && here ? map.get(here) : undefined;
  useEffect(() => { wm.setResource(win.id, shows ? { type: shows.type, id: shows.id } : null); }, [shows?.id]);
  const path = store.pathOf(all, here);
  const savedFilter = filterFile ? map.get(filterFile) ?? null : null;
  useEffect(() => { if (savedFilter) { const b = savedFilter.body as unknown as FilterBody; setFilter({ match: b.match, rules: b.rules }); setTypes(b.types ?? []); setQ(b.q ?? ""); setFilterOpen(true); } }, [savedFilter?.id, savedFilter?.updated_at]);
  useEffect(() => { if (files && filterFile && !savedFilter) setFilterFile(null); }, [files, filterFile, savedFilter]);
  const filtering = ruleCount(filter) > 0;
  const flat = q !== "" || types.length > 0 || filtering || shotsOnly;
  /** What search reads of a file: its name and its property values as text. */
  const texts = (f: FileRec) => [f.name, ...read.texts(f).map((v) => v.text)];
  const matches = (f: FileRec) => evaluate(filter, { name: f.name, type: f.type, created_at: f.created_at, updated_at: f.updated_at ?? f.created_at, container: f.container, taken: f.photo?.taken_at ?? null, aov: f.photo?.angle_of_view?.horizontal ?? null, valueOf: (id) => { const d = defs.find((x) => x.id === id); return d && read.value(f, d); } });
  const mark = prefs.collectionMark;

  useEffect(() => {
    if (shotsOnly) { setTitle(`${onlyKind!.plural} · ${savedFilter ? savedFilter.name : rootLabel}`); setRoute(entry); return; }
    if (savedFilter && !media) { setTitle(`Files · ${savedFilter.name}`); setRoute(`filter/${savedFilter.id}`); return; }
    if (media) { setTitle(`Photos · ${openColl ? openColl.name : mnav === "collections" ? "Collections" : mnav === "loose" ? "Not in a collection" : rootLabel}`); setRoute(openColl ? `photos/${openColl.id}` : "photos"); return; }
    setTitle(nav === "bin" ? "Files · Recycle bin" : `Files · ${path.length ? path[path.length - 1].name : rootLabel}`);
    setRoute(nav === "bin" ? "bin" : `${home ? "home" : ""}${home && here ? "/" : ""}${here ?? ""}`);
  }, [media, mnav, openColl?.name, nav, home, here, rootLabel, path.map((f) => f.name).join("/"), savedFilter?.name]);

  const takenOf = (f: FileRec) => f.photo?.taken_at ?? f.created_at;
  const items = useMemo(() => {
    let out: FileRec[];
    // The file being named stays listed whatever is searched or filtered: a new one matches nothing yet.
    const kept = (f: FileRec) => f.id === naming.id;
    if (media) {
      const photos = all.filter((f) => f.type === "photo" && !f.internal_of);
      const loose = photos.filter((f) => !collectionOf(f, map));
      if (openColl) return photosOf(openColl, all).filter((f) => kept(f) || ((!q || matchesSearch(q, texts(f))) && matches(f)));
      out = mnav === "collections" ? all.filter((f) => f.type === "collection" && !f.internal_of)
        : mnav === "loose" ? loose
        : spread || q ? photos : [...all.filter((f) => f.type === "collection" && !f.internal_of), ...loose];
    } else if (shotsOnly) out = all.filter((f) => f.type === only && !f.internal_of);
    else out = all.filter((f) => !f.internal_of && !HIDDEN_TYPES.includes(f.type) && (flat ? !f.fixed && !SETTINGS_TYPES.includes(f.type) : f.container === here));
    if (types.length) out = out.filter((f) => kept(f) || types.includes(f.type));
    if (q) out = out.filter((f) => kept(f) || matchesSearch(q, texts(f)));
    if (filtering) out = out.filter((f) => kept(f) || matches(f));
    // A collection is as old as its newest photo, so it sits among them by time.
    const newest = (f: FileRec) => (f.type === "collection" ? photosOf(f, all).map(takenOf).sort().pop() ?? f.created_at : takenOf(f));
    const k = (f: FileRec) => (sort.key === "type" ? kindOf(f.type).label : sort.key === "created" ? f.created_at : sort.key === "taken" ? newest(f) : "") + "\u0000" + f.name;
    const dir = sort.dir === "asc" ? 1 : -1;
    // Folders first, whatever the order: a folder is where one goes, not what one looks for.
    const first = (f: FileRec) => Number(f.type !== "photo" && kindOf(f.type).holds && !media);
    const by = sort.key.startsWith("p:") ? defs.find((d) => d.id === sort.key.slice(2)) : undefined, keys = new Map(by ? out.map((f) => [f.id, read.sort(f, by)]) : []);
    return [...out].sort((a, b) => first(b) - first(a) || (by ? bySortKey(keys.get(a.id)!, keys.get(b.id)!, dir) : 0) || dir * k(a).localeCompare(k(b), undefined, { numeric: true, sensitivity: "base" }));
  }, [files, here, q, types.join(), sort.key, sort.dir, flat, media, mnav, spread, openColl, JSON.stringify(filter), naming.id]);
  const ids = items.map((f) => f.id);
  const chosen = sel.map((id) => map.get(id)).filter((f): f is FileRec => !!f);
  const one = chosen.length === 1 ? chosen[0] : null;
  const photosIn = (list: FileRec[]) => list.filter((f) => f.type === "photo");

  const resetFilter = () => { setFilter({ match: "all", rules: [] }); setFilterFile(null); setFilterOpen(false); };
  /** Brings up the window that shows a folder or collection, when that is another one than this (one window per folder, #426). */
  const elsewhere = (id: string | null | undefined): boolean => {
    const other = id ? wm.getAllWindows().find((w) => w.app === "files" && w.id !== win.id && w.resource?.id === id) : undefined;
    if (other) wm.focus(other.id);
    return !!other;
  };
  /** Shows a folder here; false when another window has it, which comes to the front instead. */
  const go = (to: { home?: boolean; folder?: string | null }): boolean => {
    if (elsewhere(to.folder)) return false;
    if (to.home !== undefined) setHome(to.home); setFolder(to.folder ?? null); setNav("all"); setQ(""); setTypes([]); resetFilter(); clear();
    return true;
  };
  /** Shows a part of Photos here, unless it is a collection another window has. */
  const goMedia = (to: MediaNav) => { if (elsewhere(to.startsWith("coll:") ? to.slice(5) : null)) return; setMnav(to); clear(); };
  // ---- A window of its own (#594): for the quick-access entries, folders and collections.
  const windowOf = {
    entry: (id: string) => { launch({ app: "files", state: { entry: id as Entry } }); },
    /** null: the top level. */
    folder: (id: string | null, inHome = home) => ops.openFolder(id, inHome, id ? map.get(id)?.type : undefined),
    collection: (id: string) => { launch({ app: "files", resource: { type: "collection", id }, state: { entry: "media", collection: id } }); },
    file: (f: FileRec) => (media ? windowOf.collection(f.id) : windowOf.folder(f.id, f.home)),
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
  /** The filter as a file's body. */
  const filterBody = (): FilterBody => ({ ...filter, ...(types.length ? { types } : {}), ...(q ? { q } : {}) });
  const saveFilter = async () => {
    try {
      if (savedFilter) { await store.saveBody(savedFilter, filterBody() as unknown as Record<string, unknown>); toast(`“${savedFilter.name}” saved`); return; }
      const id = crypto.randomUUID();
      await store.create(root, "filter", { id, container: shotsOnly || media ? null : here, body: filterBody() as unknown as Record<string, unknown> });
      setFilterFile(id);
      toast("Saved as a filter");
    } catch (e) { toastError(e); }
  };
  // ---- New: what can be made here, offered alike by the New button and the right-click on empty space (#586).
  const makeable = media ? [] : makeableIn(only || !here ? null : map.get(here)!, home).filter((m) => !only || m.type === only)
    .map((m) => { const k = kindOf(m.type); return { ...m, label: k.label, icon: m.type === "folder" ? "folder-plus" as const : k.glyph, kbd: m.type === "folder" ? keyFor("files", "newFolder") : undefined }; });
  /** Makes one and names it in place. */
  const make = async (type: string, container = only ? null : here) => { const f = await naming.make(root, type, container); if (f) selectOnly(f.id); };
  const newInside = async (f: FileRec) => {
    if (go({ folder: f.id })) { await make("folder", f.id); return; }
    // Another window shows that folder: the new one is not in sight here.
    const made = await ops.newFile(root, "folder", f.id);
    if (made) void ops.renameFile(made);
  };
  const open = (f: FileRec) => {
    if (f.type === "collection" && media) { if (elsewhere(f.id)) return; setMnav(`coll:${f.id}`); setQ(""); clear(); return; }
    if (kindOf(f.type).holds && !media) { go({ folder: f.id }); return; }
    if (f.type === "filter") { setQ(""); setTypes([]); setFilterFile(f.id); clear(); return; }
    if (f.type === "photo") { launch({ app: "photo", resource: { type: "photo", id: f.id }, title: f.name, state: { list: ids.filter((id) => map.get(id)?.type === "photo") } }); return; }
    ops.openFile(f, map);
  };
  const pick = (id: string, e: MouseEvent) => { setSel(clickSelect(ids, sel, cur, id, e)); if (!e.shiftKey) setCur(id); };
  /** One file selected and the anchor on it (the keys, a right-click outside the selection). */
  const selectOnly = (id: string) => { setSel([id]); setCur(id); };
  const marquee = useMarquee({ items: "[data-file-id]", attr: "data-file-id", selected: sel, onSelect: setSel });
  /** What an action on `f` acts on: every selected file when `f` is one of them, else `f` alone. */
  const group = (f: FileRec) => (sel.includes(f.id) ? chosen : [f]);
  const desktop = store.fixedFolder(all, "desktop");
  const pins = pinsOf(projectId, prefs.pins);
  const togglePin = (f: FileRec) => togglePinIn(projectId, prefs.pins, { file: f.id } as Pin);

  // ---- Import: image files dropped from the computer, or chosen with Import, go into what is open, after a look in
  // the import dialog (#521).
  const importTo = () => (media ? openColl?.id ?? null : here);
  /** What a container is called in the import dialog ("into …"). */
  const whereOf = (container: string | null) => { const c = container ? map.get(container) : undefined; return c ? `“${labelOf(c)}”` : media ? `${rootLabel}, in no collection` : `${rootLabel}, at the top level`; };
  const importAll = (list: FileList | File[], container = importTo()) => {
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
      { id: "group", label: photos.length > 1 ? `Group ${photos.length} into a collection…` : "New collection with it…", icon: "layers", run: () => void groupInto(root, all, photos).then(clear) },
      { id: "addto", label: "Add to collection…", icon: "plus", run: () => addToCollection(root, all, photos) },
      photos.some((f) => collectionOf(f, map)) && { id: "out", label: "Remove from the collection", icon: "arrow-up", run: () => void takeOut(root, all, photos).then(clear) },
    ];
  };
  const fileMenu = (f: FileRec, e: MouseEvent) => {
    if (!sel.includes(f.id)) selectOnly(f.id);
    const list = group(f), many = list.length > 1;
    const t = targetOf(f, map);
    const pinned = pins.some((p) => "file" in p && p.file === f.id);
    contextMenu(e, [
      !many && { id: "open", label: "Open", icon: "external", kbd: keyFor("files", "open"), run: () => open(f) },
      !many && kindOf(f.type).holds && { id: "window", label: "Open in a new window", icon: "window", kbd: keyFor("files", "newWindow"), run: () => windowOf.file(f) },
      !many && f.type === "shortcut" && t && "file" in t && { id: "reveal", label: "Show what it opens", icon: "folder-open", run: () => { go({ folder: t.file.container }); setCur(t.file.id); } },
      !many && f.type === "photo" && !home && { id: "canvas", label: "Make a canvas", icon: "brush", run: () => void ops.canvasFromPhoto(f, map) },
      !many && f.type === "photo" && !!f.photo?.stored.original && { id: "orig", label: "Download the original", icon: "download", run: () => { const a = document.createElement("a"); a.href = imageUrl(f.id, "original"); a.download = f.name; a.click(); } },
      !many && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("files", "rename"), disabled: !!f.fixed, run: () => naming.rename(f) },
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
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("files", "remove"), disabled: list.every((x) => !!x.fixed), run: () => { void ops.binFiles(root, list); clear(); } },
    ]);
  };
  const emptyMenu = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest("tr, .oc-filecard")) return;
    contextMenu(e, [
      !home && { id: "import", label: "Import photos…", icon: "upload", run: () => picker.current?.click() },
      ...makeable.map((m): MenuEntry => ({ id: `new-${m.type}`, label: `New ${m.label.toLowerCase()}`, icon: m.icon, kbd: m.kbd, run: () => void make(m.type) })),
      { separator: true },
      { id: "all", label: "Select everything listed", icon: "check", kbd: keyFor("files", "all"), disabled: !ids.length, run: () => setSel(ids) },
    ]);
  };

  // ---- Dragging: rows and cards carry the selected files (or themselves); folders, collections, the tree and the path take them.
  // The browser's own drag and drop brings files in from the computer, nothing else.
  const drops = useDropTargets();
  const on = (key: string) => dropOn === key || drops.over === key;
  const dropTarget = (key: string, container: string | null, toHome = home) => {
    // Nothing crosses between a project and an account home, and what this window lists is not dropped into its own list.
    const taken = (d: Dragged) => (toHome !== home ? [] : (ops.FILES.in(d) ?? []).filter((id) => id !== container && !(key === "here" && ids.includes(id))).map((id) => map.get(id)).filter((f): f is FileRec => !!f && f.container !== container));
    return {
      ...drops.target(key, { accepts: (d) => taken(d).length > 0, onDrop: (d) => void ops.moveFiles(root, all, taken(d), container).then((ok) => ok && clear()) }),
      onDragOver: (e: DragEvent) => { if (!fromComputer(e) || toHome) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer!.dropEffect = "copy"; if (dropOn !== key) setDropOn(key); },
      onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setDropOn((d) => (d === key ? null : d)); },
      onDrop: (e: DragEvent) => { e.preventDefault(); e.stopPropagation(); setDropOn(null); if (fromComputer(e) && !toHome) importAll(e.dataTransfer!.files, container); },
    };
  };
  // A collection opened with its order set by hand: its photos are reordered by dragging them.
  const handOrder = !!openColl && (openColl.body as { order?: string } | undefined)?.order === "manual" && !q;
  const sort_ = useSort("grid", (from, to) => { if (openColl) void setOrder(openColl, all, "manual", moved(ids, from, to)); });
  const rowDrag = (f: FileRec, i?: number) => ({
    ...(handOrder && i !== undefined ? { "data-sort": true, style: sort_.style(i), onPointerDown: sort_.start(i), onKeyDown: sort_.keys(i) } : { onPointerDown: f.fixed ? undefined : (e: PointerEvent) => ops.dragFiles(e, map, () => group(f)) }),
    onContextMenu: (e: MouseEvent) => fileMenu(f, e),
    ...(kindOf(f.type).holds ? { ...dropTarget(f.id, f.id), ...opensNew(() => windowOf.file(f)) } : {}),
    className: on(f.id) ? "is-drop" : undefined,
  });

  useKeys(bind("files", {
    search: () => search.current?.querySelector("input")?.focus(),
    down: () => { const i = cur ? ids.indexOf(cur) : -1; if (ids.length) selectOnly(ids[Math.min(ids.length - 1, i + 1)]); },
    up: () => { const i = cur ? ids.indexOf(cur) : ids.length; if (ids.length) selectOnly(ids[Math.max(0, i - 1)]); },
    open: () => { if (one) open(one); else return false; },
    parent: () => { if (here) go({ folder: map.get(here)?.container ?? null }); else if (openColl) setMnav("all"); else return false; },
    rename: () => { if (one) naming.rename(one); else return false; },
    remove: () => { if (chosen.length) { void ops.binFiles(root, chosen); clear(); } else return false; },
    newFolder: () => { if (makeable.some((m) => m.type === "folder")) void make("folder"); else return false; },
    all: () => setSel(ids),
    clear: () => { if (sel.length || cur) clear(); else return false; },
  }), nav === "all");

  // The map is offered where it can show something: Locations always, elsewhere once a file here has a position.
  const mapped = !home && (entry === "locations" || items.some((f) => positionOf(f, defs)));
  const shownView: View = view === "map" && !mapped ? "list" : view;
  // ---- Sidebar.
  const collections = all.filter((f) => f.type === "collection" && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  // Saved filters of the project: opened in this window, where they list what matches now.
  const filters = home ? [] : all.filter((f) => f.type === "filter" && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const filterNav = filters.length ? [{ label: "Filters", items: filters.map((f) => ({ id: `filter:${f.id}`, label: f.name, icon: "filter" as const })) }] : [];
  const pickFilter = (id: string) => { const fid = id.slice(7); setQ(""); setTypes([]); setFilterFile(fid); setNav("all"); clear(); };
  const quick = <SidebarNav value={entry === "files" ? undefined : entry} onChange={(id) => onEntry(id as Entry)} itemProps={(id) => sidePlace(() => onEntry(id as Entry), () => windowOf.entry(id))} sections={[{ label: "Quick access", items: [...(entry === "files" ? [] : [{ id: "files", label: "Folders", icon: "folder" as const }]), ...QUICK] }]} />;
  const treePlace = (id: string, inHome: boolean) => { const folder = id === "root" || id === "home" ? null : id; return sidePlace(() => go({ home: inHome, folder }), () => windowOf.folder(folder, inHome)); };
  const sidebar = shotsOnly ? (
    <div className="st-side">
      {quick}
      <SidebarNav value={savedFilter ? `filter:${savedFilter.id}` : "all"} onChange={(id) => (id === "all" ? (resetFilter(), clear()) : pickFilter(id))} sections={[
        { items: [{ id: "all", label: `All ${onlyKind!.plural.toLowerCase()}`, icon: onlyKind!.glyph, count: all.filter((f) => f.type === only && !f.internal_of).length }] },
        ...filterNav,
      ]} />
    </div>
  ) : media ? (
    <div className="st-side">
      {quick}
      <SidebarNav value={mnav} onChange={(id) => goMedia(id as MediaNav)} itemProps={(id) => (id.startsWith("coll:") ? sidePlace(() => goMedia(id as MediaNav), () => windowOf.collection(id.slice(5))) : undefined)} sections={[
        { items: [{ id: "all", label: "All photos", icon: "image", count: all.filter((f) => f.type === "photo").length }, { id: "collections", label: "Collections", icon: "layers", count: collections.length }, { id: "loose", label: "Not in a collection", icon: "file" }] },
        ...(collections.length ? [{ label: "Collections", items: collections.map((c) => ({ id: `coll:${c.id}`, label: labelOf(c), icon: "layers" as const, count: photosOf(c, all).length })) }] : []),
      ]} />
    </div>
  ) : (
    <div className="st-side">
      <Tree nodes={[{ id: "root", label: project?.name ?? "Project", icon: "slate", children: ops.folderNodes(home ? [] : all, null) }]} defaultExpanded={["root"]} expanded={home ? [] : ["root", ...path.map((f) => f.id)]}
        selected={nav === "all" && !home ? here ?? "root" : undefined} onSelect={(id) => go({ home: false, folder: id === "root" ? null : id })}
        rowProps={(id) => ({ ...treePlace(id, false), ...(home ? {} : { ...dropTarget(`tree-${id}`, id === "root" ? null : id), className: on(`tree-${id}`) ? "is-drop" : undefined }) })} />
      <Tree nodes={[{ id: "home", label: homeLabel, icon: "home", children: ops.folderNodes(home ? all : [], null) }]} defaultExpanded={[]} expanded={home ? ["home", ...path.map((f) => f.id)] : []}
        selected={nav === "all" && home ? here ?? "home" : undefined} onSelect={(id) => go({ home: true, folder: id === "home" ? null : id })}
        rowProps={(id) => ({ ...treePlace(id, true), ...(home ? { ...dropTarget(`tree-${id}`, id === "home" ? null : id), className: on(`tree-${id}`) ? "is-drop" : undefined } : {}) })} />
      <SidebarNav value={nav === "bin" ? "bin" : savedFilter ? `filter:${savedFilter.id}` : undefined} onChange={(id) => { if (id === "bin") { setNav("bin"); clear(); } else pickFilter(id); }}
        sections={[...filterNav, { items: [{ id: "bin", label: "Recycle bin", icon: "trash", count: bin?.length || undefined }] }]} />
      {quick}
    </div>
  );

  // ---- Toolbar.
  const allTypes = fileTypes().filter((t) => all.some((f) => f.type === t.type && !f.fixed));
  const crumbs = media
    ? [{ id: "all", label: "Photos" }, ...(openColl ? [{ id: openColl.id, label: labelOf(openColl) }] : mnav === "collections" ? [{ id: "collections", label: "Collections" }] : mnav === "loose" ? [{ id: "loose", label: "Not in a collection" }] : [])]
    : [{ id: "root", label: rootLabel }, ...path.map((f) => ({ id: f.id, label: labelOf(f) }))];
  // ---- Columns (#426): every column this kind of list can show, the ones shown, their order and widths, kept with the account
  // per kind (folders, Photos, Shots, Sets, Locations). Properties are columns too; the Shots list starts with its own.
  const listKind = home ? "home" : entry;
  const typeDefs = (type: string) => defs.filter((d) => d.def.attached.some((a) => a.type === type));
  const propCols = (media ? typeDefs("photo") : only ? typeDefs(only) : defs).map((d) => ({ key: `p:${d.id}`, label: d.name, sortable: true, def: d }));
  const baseCols: { key: string; label: string; sortable?: boolean; mono?: boolean; numeric?: boolean; width?: number }[] = media
    ? [{ key: "name", label: "Name", sortable: true, width: 280 }, { key: "coll", label: "Collection" }, { key: "taken", label: "Taken", sortable: true, mono: true, width: 150 }, { key: "size", label: "Size", numeric: true, width: 130 }, { key: "created", label: "Created", sortable: true, mono: true, width: 150 }]
    : only ? [{ key: "name", label: "Name", sortable: true, width: 280 }, { key: "created", label: "Created", sortable: true, mono: true, width: 150 }]
    : [{ key: "name", label: "Name", sortable: true, width: 280 }, { key: "type", label: "Type", sortable: true, width: 150 }, ...(flat ? [{ key: "where", label: "In" }] : []), { key: "created", label: "Created", sortable: true, mono: true, width: 150 }];
  const defaultCols = [...baseCols.slice(0, 1), ...(only ? propCols.map(({ def: _d, ...c }) => c) : []), ...baseCols.slice(1), ...(only ? [] : propCols.map(({ def: _d, ...c }) => c))];
  const defaultVisible = media ? ["name", "coll", "taken", "size"] : only ? ["name", ...propCols.filter((c) => c.def.def.attached.some((a) => a.type === only && !a.hidden)).map((c) => c.key), "created"] : ["name", "type", "where", "created"];
  const setup = prefs.columns[listKind] ?? {};
  // The user's order first; a column it does not name (a new property) keeps its default place after them.
  const rank = (key: string, i: number) => { const at = setup.order?.indexOf(key) ?? -1; return at >= 0 ? at : 10_000 + i; };
  const allCols = defaultCols.map((c, i) => ({ c, n: rank(c.key, i) })).sort((a, b) => a.n - b.n).map((x) => x.c);
  const visible = new Set(["name", ...(setup.visible ?? defaultVisible)]);
  const shownCols = allCols.filter((c) => visible.has(c.key)).map((c) => ({ ...c, width: setup.widths?.[c.key] ?? (c as { width?: number }).width }));
  const columnDefs = propCols.filter((c) => visible.has(c.key)).map((c) => c.def);
  const setColumns = (patch: { visible?: string[]; widths?: Record<string, number>; order?: string[] }) => setPrefs({ columns: { ...prefs.columns, [listKind]: { ...setup, ...patch } } });
  // The shown columns in their new order, the hidden ones keeping their places among them.
  const reorderColumns = (keys: string[]) => { let j = 0; setColumns({ order: allCols.map((c) => (visible.has(c.key) ? keys[j++] : c.key)) }); };
  const toggleColumn = (key: string) => setColumns({ visible: allCols.map((c) => c.key).filter((k) => k !== "name" && (k === key ? !visible.has(k) : visible.has(k))) });
  /** The menu of the header row (#582): what the column under the pointer can do, then every column to show or hide. */
  const headerMenu = (at: HeaderMenuAt, key: string | null, fit: (() => void) | null) => {
    const col = key ? allCols.find((c) => c.key === key) : undefined;
    const sorts = !openColl && !!col && "sortable" in col && !!col.sortable;
    const by = (dir: Sort["dir"], label: string, icon: "arrow-up" | "arrow-down"): MenuEntry => ({ id: dir, label, icon, checked: sort.key === key && sort.dir === dir ? true : undefined, run: () => setSort({ key: key!, dir }) });
    contextMenu(at, [
      sorts && by("asc", "Sort ascending", "arrow-up"),
      sorts && by("desc", "Sort descending", "arrow-down"),
      !!fit && { id: "fit", label: "Size to fit", icon: "columns", run: fit },
      !!fit && { separator: true },
      { heading: "Columns" },
      ...allCols.map((c): MenuEntry => ({ id: `col-${c.key}`, label: c.label, checked: visible.has(c.key), disabled: c.key === "name", run: () => toggleColumn(c.key) })),
      { separator: true },
      { id: "reset", label: "Reset columns", icon: "refresh", run: () => setColumns({ visible: undefined, widths: undefined, order: undefined }) },
    ]);
  };
  // A search that matched in a property says so where the property is not shown: a row without its column, a card.
  const hiddenMatch = (f: FileRec, shown: (id: string) => boolean) => {
    if (!q) return null;
    const values = read.texts(f), seen = [f.name, labelOf(f), ...values.filter((v) => shown(v.id)).map((v) => v.text)].join("\n");
    const v = matchingValue(q, seen, values.filter((x) => !shown(x.id)));
    return v && <>{v.label}: <Highlight text={v.text} query={q} /></>;
  };
  const toolbar = nav === "bin" ? null : (
    <Toolbar>
      <Breadcrumb items={crumbs} onNavigate={(id) => (media ? (id === "all" ? setMnav("all") : undefined) : go({ folder: id === "root" ? null : id }))}
        itemProps={(id) => (media ? undefined : { ...dropTarget(`crumb-${id}`, id === "root" ? null : id), className: on(`crumb-${id}`) ? "is-drop" : undefined })} />
      {flat && !media && !shotsOnly && <Badge>{home ? "whole home" : "whole project"}</Badge>}
      <ToolbarSpacer />
      <span ref={search}><SearchInput size="sm" value={q} onChange={setQ} placeholder={home ? "Names" : "Names and properties"} style={{ width: 190 }} /></span>
      {!home && <Button size="sm" variant={filterOpen || filtering ? "secondary" : "quiet"} icon="filter" selected={filterOpen} onClick={() => setFilterOpen(!filterOpen)}>{savedFilter ? savedFilter.name : filtering ? `Filter · ${ruleCount(filter)}` : "Filter"}</Button>}
      {!media && !shotsOnly && allTypes.length > 1 && <DropdownMenu size="sm" variant="quiet" icon="filter" label={types.length ? count(types.length, "type") : "Types"} align="end"
        items={allTypes.map((t) => ({ id: t.type, label: t.plural, checked: types.includes(t.type) }))} onSelect={(id) => setTypes(types.includes(id) ? types.filter((t) => t !== id) : [...types, id])} />}
      {media && mnav === "all" && !q && <Segmented label="Collections" value={spread ? "spread" : "stack"} onChange={(v) => setSpread(v === "spread")} options={[{ value: "stack", icon: "layers", title: "Collections as one card" }, { value: "spread", icon: "grid", title: "Collections spread out" }]} />}
      <Segmented label="View" value={shownView} onChange={(v) => setView(v as View)} options={[{ value: "list", icon: "list", title: "List" }, { value: "grid", icon: "grid", title: "Grid" }, ...(!home ? [{ value: "board", icon: "columns" as const, title: "Board: lanes by a property" }] : []), ...(mapped ? [{ value: "map", icon: "pin" as const, title: "Map: the files with a position" }] : [])]} />
      {!home && !shotsOnly && <Button size="sm" variant={media ? "primary" : "secondary"} icon="upload" onClick={() => picker.current?.click()}>Import</Button>}
      {only ? makeable.map((m) => <Button key={m.type} size="sm" variant="primary" icon="plus" onClick={() => void make(m.type)}>New {m.label.toLowerCase()}</Button>)
        : makeable.length > 0 && <DropdownMenu size="sm" variant="primary" icon="plus" label="New" align="end" items={makeable.map((m) => ({ id: m.type, label: m.label, icon: m.icon, kbd: m.kbd }))} onSelect={(type) => void make(type)} />}
      <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={[{ id: "panels", label: "Reset panels", icon: "refresh" }]} onSelect={resetPanels} />
      <input ref={picker} type="file" accept={IMAGE_TYPES} multiple hidden onChange={(e) => { const t = e.currentTarget; if (t.files?.length) importAll(t.files); t.value = ""; }} />
    </Toolbar>
  );

  // ---- Main area.
  const where = (f: FileRec) => (f.container ? (map.has(f.container) ? labelOf(map.get(f.container)!) : "") : "Top level");
  const facts = (f: FileRec) => {
    if (f.type === "collection") return count(photosOf(f, all).length, "photo");
    if (f.type === "photo") { const c = collectionOf(f, map); return c && (media ? !openColl : true) ? labelOf(c) : f.photo ? new Date(f.photo.taken_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Photo"; }
    if (kindOf(f.type).holds) return holdsText(all.filter((c) => !HIDDEN_TYPES.includes(c.type)), f.id);
    if (f.type === "filter") return `Filter · ${ruleCount(f.body as unknown as FilterGroup)} rules`;
    if (f.type === "shortcut") { const t = targetOf(f, map); return !t ? "Opens something that is gone" : "app" in t ? `Opens ${appDef(t.app)?.name}` : `To ${kindOf(t.file.type).label.toLowerCase()} “${labelOf(t.file)}”`; }
    return kindOf(f.type).label;
  };
  const uploadOf = (f: FileRec) => uploads.get(f.id)?.state ?? (f.type === "photo" && f.photo && !f.photo.stored.original ? (f.photo.stored.preview ? "preview" : "waiting") : undefined);
  const nameClick = (e: MouseEvent, f: FileRec) => naming.click(e, f.id, sel.length === 1 && sel[0] === f.id);
  const card = (f: FileRec, i: number) => {
    const coll = f.type === "collection" ? f : collectionOf(f, map);
    return (
      <FileCard key={f.id} name={labelOf(f)} own={ownNameOf(f)} query={q} meta={hiddenMatch(f, () => false) ?? facts(f)} {...art.card(f)}
        tint={coll && !(openColl && f.type === "photo") ? tintOf(coll) : undefined} mark={mark} upload={uploadOf(f)}
        title={f.type === "photo" && coll && f.type !== coll.type ? `In the collection “${labelOf(coll)}”` : undefined}
        selected={sel.includes(f.id)} dropTarget={on(f.id)} nameEdit={naming.edit(f)} onClick={(e) => { nameClick(e, f); pick(f.id, e); }} onOpen={() => open(f)} data-file-id={f.id} {...rowDrag(f, i)} />
    );
  };
  const nameCell = (f: FileRec) => {
    const up = uploadOf(f);
    const hit = hiddenMatch(f, (id) => visible.has(`p:${id}`));
    return <span className="st-name">{art.icon(f)}{naming.edit(f) ?? <span data-filename><FileLabel f={f} query={q} /></span>}{lookOf(f, map).shortcut && <Icon name="shortcut" size={12} label="Shortcut" />}{up && <UploadBadge state={up} />}{hit && <span className="st-note st-hit">· {hit}</span>}</span>;
  };
  const valueCell = (d: Definition, f: FileRec) => {
    const v = read.value(f, d);
    if (v === undefined) return <span className="st-note">–</span>;
    if (d.def.field === "choice" || d.def.field === "multi") return <span className="st-tags">{(Array.isArray(v) ? v : [v]).map((id) => { const o = d.def.options?.find((x) => x.id === id); return o ? <span key={o.id} className="st-tag st-tag--static"><i style={{ background: colorCss(o.color) }} /><Highlight text={o.label} query={q} /></span> : null; })}</span>;
    const text = <Highlight text={read.text(f, d)} query={q} />;
    return read.repeated(f, d) ? <span className="st-inline">{text}<Repeated /></span> : text;
  };
  const collCell = (f: FileRec) => { const c = f.type === "collection" ? f : collectionOf(f, map); return c ? <CollectionTag tint={tintOf(c)!}>{f.type === "collection" ? count(photosOf(f, all).length, "photo") : labelOf(c)}</CollectionTag> : <span className="st-note">–</span>; };
  const empty = media
    ? <EmptyState icon={q ? "search" : "image"} title={q ? "Nothing matches" : openColl ? "This collection is empty" : "No photos yet"} action={!q ? <Button variant="primary" icon="upload" onClick={() => picker.current?.click()}>Import photos</Button> : undefined}>{q ? "" : "Drop JPEG, PNG or WebP files here."}</EmptyState>
    : <EmptyState icon={q ? "search" : "folder-open"} title={q || types.length ? "Nothing matches" : "Nothing here yet"} action={!flat && makeable.some((m) => m.type === "folder") ? <Button icon="folder-plus" onClick={() => void make("folder")}>New folder</Button> : undefined}>{q ? "Search looks at names, in every folder." : !flat ? "Drop files or images here, or make a folder." : ""}</EmptyState>;
  const main = error && !files ? <EmptyState icon="cloud-off" title="Could not load the files" action={<Button onClick={() => void store.loadRoot(root).catch(toastError)}>Try again</Button>}>{error}</EmptyState>
    : !files ? null
    : !items.length ? empty
    : shownView === "map" ? <MapView items={items} defs={defs} current={cur} onCurrent={selectOnly} onOpen={open} onAddPosition={home ? undefined : () => void addStarter(projectId, files, "position").catch(toastError)} />
    : shownView === "board" && !home ? <Board projectId={projectId} items={items} files={files} defs={defs} layout={board} onLayout={setBoard} selected={sel} card={card} />
    : shownView === "list" ? (
      <Table selectable selected={sel} onSelect={setSel} cursor={cur ?? undefined} onCursor={setCur} onOpen={(id) => open(map.get(id)!)} sort={openColl ? undefined : sort} onSort={(s) => setSort(s as Sort)} rowProps={(id) => ({ ...rowDrag(map.get(id)!), "data-file-id": id, onClick: (e: MouseEvent) => nameClick(e, map.get(id)!) })}
        columns={shownCols} onResize={(key, w) => setColumns({ widths: { ...setup.widths, [key]: w } })} onReorder={reorderColumns} onHeaderMenu={headerMenu}
        rows={items.map((f) => ({
          ...Object.fromEntries(columnDefs.map((d) => [`p:${d.id}`, valueCell(d, f)])),
          id: f.id, name: nameCell(f), type: kindOf(f.type).label, where: where(f), created: day(f.created_at), coll: collCell(f),
          taken: f.photo ? day(f.photo.taken_at) : "", size: f.photo ? `${f.photo.width} × ${f.photo.height}` : "",
        }))} />
    ) : <FileGrid>{items.map(card)}{handOrder && sort_.ghost((from) => <div className="st-ghost">{card(items[from], -1)}</div>)}</FileGrid>;

  // ---- Properties: nothing chosen, one file, or several.
  const info = (
    <div className="st-info">
      {!chosen.length ? <EmptyState icon="info" title={media ? (openColl ? labelOf(openColl) : "Media") : path.length ? labelOf(path[path.length - 1]) : rootLabel}>{count(items.length, "file")}. Select one to see its properties.</EmptyState>
        : one ? <OneFile key={one.id} f={one} files={all} map={map} facts={facts(one)} where={where(one)} who={(id) => (id === me?.id ? "You" : (id && people.get(id)) || "Someone else")} onOpen={() => open(one)} icon={art.icon(one, 48)}
          props={!home ? <PropertySections projectId={projectId} targets={[one]} defs={defs} files={all} /> : null} />
        : (
          <>
            <header className="st-info__head">
              <span className="st-info__icon"><Icon name="files" size={20} /><strong>{count(chosen.length, "file")} selected</strong></span>
              <span className="st-note">{[...new Set(chosen.map((f) => kindOf(f.type).plural))].join(", ")}</span>
            </header>
            <div className="st-info__acts">
              {!home && photosIn(chosen).length > 0 && <Button size="sm" icon="layers" onClick={() => void groupInto(root, all, photosIn(chosen)).then(clear)}>Group into a collection…</Button>}
              {!home && photosIn(chosen).length > 0 && <Button size="sm" icon="plus" onClick={() => addToCollection(root, all, photosIn(chosen))}>Add to collection…</Button>}
              <Button size="sm" icon="folder" onClick={() => ops.moveFilesTo(root, all, chosen, rootLabel)}>Move to…</Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => { void ops.binFiles(root, chosen); clear(); }}>To the recycle bin</Button>
            </div>
            {!home && <PropertyList><PropertySections projectId={projectId} targets={chosen} defs={defs} files={all} /></PropertyList>}
          </>
        )}
    </div>
  );

  const waiting = [...uploads.values()];
  const stuck = waiting.filter((u) => u.state === "stuck");
  return (
    <BrowserLayout toolbar={toolbar}
      dock={{ layout: panels, onLayoutChange: setPanels, zoneSizes: { left: 220, right: 300, bottom: 220 }, panels: [{ id: "nav", title: media ? "Media" : "Folders", icon: media ? "image" : "folder", body: sidebar }, ...(nav === "all" ? [{ id: "info", title: "Properties", icon: "info" as const, body: info }] : [])] }}
      statusBar={nav === "bin" ? undefined : (
        <StatusBar>
          {count(items.length, "file")}{sel.length > 0 && <> · <strong>{sel.length} selected</strong> <Chip icon="close" onToggle={() => setSel([])}>Clear</Chip></>}
          {waiting.length > 0 && <> · {count(waiting.length - stuck.length, "upload")} running</>}
          {stuck.length > 0 && <> · <strong>{stuck.length} stuck</strong> ({stuck[0].error}) <Chip icon="refresh" onToggle={retryUploads}>Try again</Chip> <Chip icon="close" onToggle={dropStuck}>Remove</Chip></>}
          {handOrder && <> · drag photos to set their order</>}
        </StatusBar>
      )}>
      {nav === "bin" ? <BinView root={root} /> : (
        <div ref={pane} className={`st-scroll${on("here") ? " is-drop" : ""}`} {...dropTarget("here", importTo())} onContextMenu={emptyMenu} onPointerDown={marquee.onPointerDown}>
          {filterOpen && !home && (
            <div className="st-filterbar" data-no-marquee>
              <FilterBuilder group={filter} fields={filterFields(defs, all)} onChange={setFilter} />
              <div className="st-filterbar__foot">
                <span className="st-note">{count(items.length, "file")} match{savedFilter ? ` · the filter “${savedFilter.name}”` : ""}</span>
                <span style={{ flex: 1 }} />
                <Button size="sm" variant="quiet" disabled={!filtering && !savedFilter} onClick={resetFilter}>{savedFilter ? "Close the filter" : "Clear"}</Button>
                <Button size="sm" variant="primary" icon="save" disabled={!filtering && !q && !types.length} onClick={() => void saveFilter()}>{savedFilter ? "Save" : "Save as a filter"}</Button>
              </div>
            </div>
          )}
          {main}
          {marquee.band}
        </div>
      )}
    </BrowserLayout>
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
