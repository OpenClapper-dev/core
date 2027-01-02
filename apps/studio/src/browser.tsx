// The Studio's half of the file browser (#574, docs/design.md "The file browser"): `FileBrowser` of @openclapper/design
// draws and selects, this gives it a project's files. What is listed in a folder, below it while something is searched
// or filtered, or without folders; in which order and groups; what a row and a card show; the search, the Filter menu
// and the choices kept per browser. What one does with the files (menus, dragging, opening) is the caller's: the Files
// app moves and names them, a panel docked in another window hands them to that window.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, Badge, inBar, type BarChoice, type CommandEntry, CollectionTag, colorCss, DropdownMenu, Highlight, Icon, SearchInput, Segmented, shownIds, UploadBadge,
  type BrowserScroll, type BrowserSection, type FileBrowserProps, type HeaderMenuAt, type IconName, type TreeNodeData,
} from "@openclapper/design";
import {
  attachedTo, belongings, canGroup, canLane, entriesIn, evaluate, filesBelow, fileTypes, fixedRank, groupFiles, holdersOf, holdsText, isDefaultFolder, isGroup, matchesSearch, matchingValue, ownerOf, periodsCount, sortFiles, stackCollections, STATE_LABELS, templateOf,
  type FilterBody, type FilterGroup, type Period, type ShotState, type SortKey,
} from "@openclapper/model";
import type { FileRec, Root } from "./api";
import { appDef } from "./apps/registry";
import { collectionOf, photosOf, tintOf } from "./collections";
import { Repeated } from "./composed";
import { ContactLink } from "./contact";
import { count } from "./count";
import { useFileArt } from "./fileArt";
import { fileSlate, kindOf, lookOf, targetOf, typeFacts, type TypeFact } from "./fileKinds";
import { folderNodes } from "./fileOps";
import * as store from "./files";
import { filterFields, ruleCount } from "./FilterBuilder";
import { FilterMenu } from "./FilterMenu";
import { contextMenu, toast, toastError, type MenuEntry } from "./hosts";
import { FileLabel } from "./labels";
import { useUploads } from "./media";
import { useNaming } from "./naming";
import { setPrefs, useAppView, usePrefs } from "./prefs";
import { labelOf, ownNameOf, readerOf, type Definition } from "./props";

const VIEWS = ["list", "cards", "lanes", "map"] as const;
export type BrowserView = (typeof VIEWS)[number];
/** A column a list is ordered by: one of the browser's own ("name", "type", "created", "taken") or a property ("p:<id>"). */
export interface Sort { key: string; dir: "asc" | "desc" }
/** Files a person does not browse among the others: they live in a Settings folder and open in Settings. */
const SETTINGS_TYPES = ["property", "naming", "settings", "preferences"];
/** Records that are reached through their settings page, never listed (#426: one file per settings tab). */
const HIDDEN_TYPES = ["property", "naming", "preferences"];

export const remembered = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
export const remember = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };
/** A state kept in this browser under a key; under another key it is what was kept there. */
export function useRemembered<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [at, set] = useState(() => ({ key, v: remembered(key, fallback) }));
  const now = at.key === key ? at : { key, v: remembered(key, fallback) };
  if (now !== at) set(now);
  return [now.v, (v) => { set({ key, v }); remember(key, v); }];
}
export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
const byName = (a: FileRec, b: FileRec) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
/** The collection among what a search reads of a photo, beside the ids of its properties. */
const COLLECTION = "collection";
/** A shot's state in a shot list, from what its entry carries there. */
const stateIn = (data: Readonly<Record<string, unknown>>): ShotState => (data.state === "done" || data.state === "skipped" ? data.state : "left");
const STATE_ICONS: Record<ShotState, IconName> = { left: "circle", done: "check", skipped: "skip-forward" };
const NO_FILTER: FilterGroup = { match: "all", rules: [] };
/** A filter that is ready to pick, above the saved ones ("In this shot"). */
export interface ReadyFilter { id: string; label: string; /** What it stands for here: the set's name. */ sub?: string; icon: IconName; group: FilterGroup }
/** What a browser has selected, searched and filtered, for whoever shows it again later (a docked panel is gone while it is folded). */
export interface BrowserSession { q: string; filterFile: string | null; rules: FilterGroup; types: string[]; sel: string[]; cur: string | null; scroll: BrowserScroll }
/** Whether a filter asks for what belongs to this file. */
export const asksFor = (g: FilterGroup, id: string): boolean => g.rules.some((r) => (isGroup(r) ? asksFor(r, id) : !!ownerOf(r.field) && Array.isArray(r.value) && r.value.includes(id)));

/** Which files a browser is about and where it stands. */
export interface BrowserScope {
  root: Root;
  /** Its choices (sort, view, grouping) are kept under this name, its columns under `columns`. */
  keep: string;
  columns: string;
  /** The file types it lists, folders shown only where one of them lies; null: everything. */
  offer: readonly string[] | null;
  /** The folder it shows; null: the top level. */
  folder: string | null;
  /** Files of every type are listed, mostly this one (a default folder, a collection's photos): the list has its type's columns, and lanes and a map look through its folders. */
  mostly?: string | null;
  /** A list of the caller's own in place of the folder's (a collection's photos); `narrowed` while something is searched or filtered. */
  own?: (narrowed: boolean) => FileRec[];
  /** The property the lanes are by; the first that can make lanes when the files listed do not carry it. */
  laneBy?: string | null;
  /** The caller's list has an order of its own: it is neither sorted nor grouped. */
  ordered?: boolean;
  first?: { sort?: Sort; view?: BrowserView; /** The property the list is grouped by until the person picks another, or none. */ group?: string };
  /** A filter file to start with, or types. */
  filter?: string | null;
  types?: readonly string[];
  /** The file its window is about: never offered to itself, and what is internal to it is listed while a filter asks for what belongs to it. */
  about?: string;
  /** Filters ready to pick, above the saved ones. */
  ready?: readonly ReadyFilter[];
  /** The columns shown until the person picks others, beside the name. */
  visible?: readonly string[];
  /** The files in groups of the caller's own, in their order, in place of a property's (a start screen's "Coming" and "Past"); null: none for what is listed now. They fold. */
  parts?: (files: FileRec[], rules: FilterGroup) => { id: string; label: string; icon: IconName; files: FileRec[] }[] | null;
  /** The line of facts on a card, where the usual one says nothing (a list of one type). */
  meta?: (f: FileRec) => string;
  /** What its files say of themselves, for a list of more than one type (Compositions); a list of one type has its type's. */
  said?: readonly TypeFact[];
  /** More at the end of a file's name in the list, and over its picture on a card: that it is in the content, a button. */
  mark?: (f: FileRec) => ComponentChildren;
  /** What a file goes by beside its name (a shot's ID in a shot list): drawn before the name in the list and over its picture on a card; null: nothing. */
  tag?: (f: FileRec) => { text: string; body: (query: string) => ComponentChildren } | null;
  /** Kept by the caller: starts from it and leaves its state there. */
  session?: { current: BrowserSession | null };
  onOpen: (f: FileRec) => void;
}

export type Browser = ReturnType<typeof useBrowser>;
/** The state and the parts of one file browser; the caller puts them into `FileBrowser` and adds what one can do. */
export function useBrowser({ root, keep, columns, offer, folder, mostly = null, own, laneBy: askedLanes, ordered, first, filter: startFilter, types: startTypes, about, ready, visible: startCols, parts: ownParts, meta, said: ownFacts, mark, tag, session, onOpen }: BrowserScope) {
  const home = root === "home";
  const { files } = store.useRoot(root);
  const all = files ?? [];
  const map = useMemo(() => store.byId(all), [files]);
  const art = useFileArt(files, map);
  /** A collection's photos, looked for once per state of the files. */
  const photosIn = useMemo(() => { const had = new Map<string, FileRec[]>(); return (c: FileRec) => { let l = had.get(c.id); if (!l) had.set(c.id, l = photosOf(c, all)); return l; }; }, [files]);
  const uploads = useUploads();
  const prefs = usePrefs();
  const read = readerOf(files), defs = read.defs;
  const photosOnly = !!offer?.includes("photo") && offer.every((t) => t === "photo" || t === "collection");
  const photoList = photosOnly || mostly === "photo", only = offer?.length === 1 ? offer[0] : mostly !== "photo" ? mostly : null;
  const [defaultsFirst, setDefaultsFirst] = useAppView("files", "defaultsFirst", true);
  /** What files of the one type listed say of themselves. */
  const said = ownFacts ?? (only ? typeFacts(only) : []);
  const pane = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLSpanElement>(null);
  const naming = useNaming(pane, map, onOpen);

  // ---- What is chosen: the look, kept per browser; the search and the filter; the selection.
  // A property of another project's is no order here.
  const [keptSort, setSort] = useRemembered<Sort | null>(`${keep}.sort`, null), usual = first?.sort ?? { key: "name", dir: "asc" };
  const sort = keptSort && (!keptSort.key.startsWith("p:") || defs.some((d) => d.id === keptSort.key.slice(2))) ? keptSort : usual;
  const [keptView, setView] = useRemembered<BrowserView>(`${keep}.view`, first?.view ?? "list");
  const view = VIEWS.includes(keptView) ? keptView : first?.view ?? "list";
  const [keptGroup, setGroup] = useRemembered<string | null | undefined>(`${keep}.group`, undefined);
  const [folds, setFolds] = useState<string[]>([]);
  const [keptSpread, setSpread] = useRemembered(`${keep}.spread`, false);
  const was = session?.current;
  const [q, setQ] = useState(was?.q ?? "");
  // Rules made here, or a filter file opened (its body, editable and saved back).
  const [filterFile, setFilterFile] = useState<string | null>(startFilter ?? was?.filterFile ?? null);
  const [rules, setRules] = useState<FilterGroup>(was?.rules ?? NO_FILTER);
  const [types, setTypes] = useState<string[]>(was?.types ?? [...(startTypes ?? [])]);
  // The selection (what the inspector shows and actions act on) and its anchor: the file last clicked or reached with the keys.
  const [cur, setCur] = useState<string | null>(was?.cur ?? null);
  const [sel, setSel] = useState<string[]>(was?.sel ?? []);
  if (session) session.current = { q, filterFile, rules, types, sel, cur, scroll: was?.scroll ?? { list: 0, places: 0 } };
  const clear = () => { setSel([]); setCur(null); };
  /** One file selected and the anchor on it (the keys, a right-click outside the selection). */
  const selectOnly = (id: string) => { setSel([id]); setCur(id); };

  const saved = filterFile ? map.get(filterFile) ?? null : null;
  useEffect(() => { if (saved) { const b = saved.body as unknown as FilterBody; setRules({ match: b.match, rules: b.rules }); setTypes(b.types ?? []); setQ(b.q ?? ""); } }, [saved?.id, saved?.updated_at]);
  useEffect(() => { if (files && filterFile && !saved) setFilterFile(null); }, [files, filterFile, saved]);
  /** The start of another list in the same window: nothing searched, folded or selected, no filter but this one. */
  const restart = (filter: string | null = null, of: readonly string[] = []) => { setQ(""); setRules(NO_FILTER); setTypes([...of]); setFolds([]); setFilterFile(filter); clear(); };
  const clearFilter = () => { if (saved) setQ(""); setRules(NO_FILTER); setTypes([]); setFilterFile(null); };
  const openFilter = (id: string | null) => { if (id === null) { clearFilter(); return; } setQ(""); setTypes([]); setFilterFile(id); clear(); };
  /** The filter as a file's body. */
  const body = (): FilterBody => ({ ...rules, ...(types.length ? { types } : {}), ...(q ? { q } : {}) });
  const wasSaved = saved?.body as unknown as FilterBody | undefined;
  const changed = !!wasSaved && JSON.stringify([rules.match, rules.rules, types, q]) !== JSON.stringify([wasSaved.match, wasSaved.rules, wasSaved.types ?? [], wasSaved.q ?? ""]);
  const saveFilter = async () => {
    try {
      if (saved) { await store.saveBody(saved, body() as unknown as Record<string, unknown>); toast(`“${labelOf(saved)}” saved`); return; }
      const id = crypto.randomUUID();
      // A filter lies where one is in Files; a browser of some types is no place in the project's folders.
      await store.create(root, "filter", { id, container: offer ? null : folder, body: body() as unknown as Record<string, unknown> });
      setFilterFile(id);
      toast("Saved as a filter");
    } catch (e) { toastError(e); }
  };

  // ---- What is listed.
  const ownToo = !!about && asksFor(rules, about);
  const visible = useMemo(() => all.filter((f) => (!f.internal_of || (ownToo && f.internal_of === about)) && !HIDDEN_TYPES.includes(f.type)), [files, ownToo, about]);
  const offered = (f: FileRec) => (!offer || offer.includes(f.type)) && f.id !== about;
  const offers = offer?.join() ?? "";
  /** The folders of a browser that offers some types: those that hold one of them, at any depth. */
  const places = useMemo(() => {
    if (!offer) return visible;
    const holding = holdersOf(visible, offered);
    return visible.filter((f) => kindOf(f.type).holds && (holding.has(f.id) || offered(f)));
  }, [visible, offers]);
  const belongsTo = useMemo(() => belongings(defs, all), [files]), entriesOf = useMemo(() => entriesIn(all), [files]);
  const filtering = ruleCount(rules) > 0;
  // Lanes and a map show no folders, so a browser of some types looks through them.
  const through = (!!offer || !!mostly) && !own && (view === "lanes" || view === "map");
  const narrowed = q !== "" || types.length > 0 || filtering, deep = narrowed || through;
  /** The collection a photo is in, where the list is not that collection's own. */
  const collectionBeside = (f: FileRec) => (f.container === folder ? undefined : collectionOf(f, map));
  /** What search reads of a file: its name, its property values as text, and the collection it is in. */
  const texts = (f: FileRec) => { const c = collectionBeside(f); return [f.name, ...read.texts(f).map((v) => v.text), ...(c ? [labelOf(c)] : []), ...said.filter((x) => x.found).map((x) => x.text(f, map))]; };
  const matches = (f: FileRec) => evaluate(rules, {
    name: f.name, type: f.type, created_at: f.created_at, updated_at: f.updated_at ?? f.created_at, container: f.container, taken: f.photo?.taken_at ?? null, aov: f.photo?.angle_of_view?.horizontal ?? null, template: templateOf(f),
    valueOf: (id) => { const d = defs.find((x) => x.id === id); return d && read.value(f, d); }, belongsTo: () => belongsTo(f.id), entriesOf: () => entriesOf(f.id),
  });
  /** Rules about what a collection does not have itself but its photos do: they are asked, or every collection would be "without a Set". */
  const asksPhotos = (g: FilterGroup): boolean => g.rules.some((r) => (isGroup(r) ? asksPhotos(r) : r.field === "taken" || r.field === "aov" || (r.field.startsWith("p:") && !defs.some((d) => `p:${d.id}` === r.field && attachedTo(d.def, "collection")))));
  const photoRules = filtering && asksPhotos(rules);
  /** What is searched or filtered: the open folder and everything below it, and what is internal to the window's file, which lies in no folder. */
  const below = () => (folder && ownToo ? [...filesBelow(visible, folder), ...visible.filter((f) => f.internal_of)] : filesBelow(visible, folder));
  const listed = own ? own(narrowed)
    // A default folder is found by its name; a filter is about what people made.
    : deep ? below().filter((f) => (offer ? offered(f) : (!f.fixed || (isDefaultFolder(f.fixed) && q !== "")) && !SETTINGS_TYPES.includes(f.type)))
    : offer ? [...visible.filter((f) => f.container === folder && offered(f)), ...places.filter((f) => f.container === folder && !offered(f))]
    : visible.filter((f) => f.container === folder);
  // ---- Collections among them (#580): one card each, or spread out into their photos.
  const hasCollections = listed.some((f) => f.type === "collection");
  // A map shows places, which only the photos have; a type picked in the filter says which of the two is wanted.
  const spread = view === "map" || (types.includes("photo") !== types.includes("collection") ? types.includes("photo") : keptSpread);
  const listedTypes = new Set(listed.flatMap((f) => (f.type === "collection" ? [f.type, "photo"] : [f.type])));
  const laneDefs = view === "lanes" && !home ? defs.filter((d) => canLane(d.def) && d.def.attached.some((a) => listedTypes.has(a.type) && !a.hidden)) : [];
  const laneBy = laneDefs.find((d) => d.id === askedLanes) ?? laneDefs[0] ?? null;
  const groupDefs = ordered || home ? [] : defs.filter((d) => canGroup(d.def) && (offer ? offer.some((t) => attachedTo(d.def, t)) : d.def.attached.length > 0));
  // A property of another project's groups nothing here: then it is as if nobody had chosen.
  const askedGroup = view === "list" || view === "cards" ? groupDefs.find((d) => d.id === keptGroup) ?? (keptGroup === null ? undefined : groupDefs.find((d) => d.id === first?.group)) : undefined;
  /** The file whose value of a property counts for this one: a collection's first photo, since its photos share the value where it is one card. */
  const standsFor = (f: FileRec, d: Definition) => (f.type === "collection" && attachedTo(d.def, "photo") ? photosIn(f)[0] ?? f : f);
  const parts = laneBy ?? askedGroup;
  const together = (photos: readonly FileRec[]) => !parts || !attachedTo(parts.def, "photo") || new Set(photos.map((f) => String(read.value(f, parts) ?? ""))).size === 1;
  const lookOfList = [q, types.join(), JSON.stringify(rules), sort.key, sort.dir, view, folder, mostly, defaultsFirst, ordered, offers, spread, parts?.id, naming.id, listed.map((f) => f.id).join()].join("\n");
  const items = useMemo(() => {
    // The file being named stays listed whatever is searched or filtered: a new one matches nothing yet.
    const out = stackCollections(listed, {
      photosOf: photosIn, spread, together,
      matches: (f) => f.id === naming.id || ((!types.length || types.includes(f.type)) && matchesSearch(q, texts(f)) && (!filtering || (matches(f) && !(photoRules && f.type === "collection" && photosIn(f).length > 0)))),
    });
    if (ordered) return out;
    const takenOf = (f: FileRec) => f.photo?.taken_at ?? f.created_at;
    const by = sort.key.startsWith("p:") ? defs.find((d) => d.id === sort.key.slice(2)) : undefined;
    const fact = said.find((x) => `f:${x.key}` === sort.key);
    const key = (f: FileRec): SortKey | null => (fact ? fact.sort(f) : by ? read.sort(f, by) : sort.key === "type" ? kindOf(f.type).label : sort.key === "created" ? f.created_at : sort.key === "changed" ? f.updated_at ?? f.created_at
      // A collection is as old as its newest photo, so it sits among them by time.
      : sort.key === "taken" ? (f.type === "folder" ? null : f.type === "collection" ? photosIn(f).map(takenOf).sort().pop() ?? f.created_at : takenOf(f)) : read.nameOrder(f));
    // Folders first, whatever the order: a folder is where one goes, not what one looks for.
    const place = (f: FileRec) => kindOf(f.type).holds && !offer?.includes(f.type), dir = sort.dir === "asc" ? 1 : -1;
    // The fixed folders keep their own order, whatever the list's is: one is found by its place.
    const fixed = defaultsFirst ? out.filter((f) => f.fixed).sort((a, b) => fixedRank(a.fixed!) - fixedRank(b.fixed!)) : [];
    return [...fixed, ...sortFiles(out.filter((f) => place(f) && !fixed.includes(f)), key, dir), ...sortFiles(out.filter((f) => !place(f)), key, dir)];
  }, [files, lookOfList]);

  // ---- Groups: by a property some of what is listed carries, in the list and on cards.
  const groupBy = askedGroup && items.some((f) => f.type !== "folder" && attachedTo(askedGroup.def, standsFor(f, askedGroup).type)) ? askedGroup : undefined;
  const partsNow = useMemo(() => ownParts?.(items, rules) ?? null, [items, rules, !ownParts]);
  const sections = useMemo((): BrowserSection[] => {
    if (partsNow) return partsNow.filter((p) => p.files.length).map((p) => ({ id: p.id, head: { label: p.label, icon: p.icon }, ids: p.files.map((f) => f.id), folded: folds.includes(`own:${p.id}`) && !p.files.some((f) => f.id === naming.id) }));
    if (!groupBy) {
      // Where default folders are listed they stand apart, under a heading that folds; one's own folders and the files follow.
      const parts = !defaultsFirst || ordered ? [] : [
        { id: "defaults", label: "Default folders", files: items.filter((f) => f.fixed) },
        { id: "folders", label: "Folders", icon: "folder" as IconName, files: items.filter((f) => f.type === "folder" && !f.fixed) },
        { id: "files", label: "Files", icon: "file" as IconName, files: items.filter((f) => f.type !== "folder") },
      ].filter((p) => p.files.length);
      if (parts.length < 2 || parts[0].id !== "defaults") return [{ id: "all", ids: items.map((f) => f.id) }];
      return parts.map((p) => ({ id: p.id, head: { label: p.label, icon: p.icon }, ids: p.files.map((f) => f.id), folded: folds.includes(`place:${p.id}`) && !p.files.some((f) => f.id === naming.id) }));
    }
    const folders = items.filter((f) => f.type === "folder"), target = groupBy.def.targets?.length === 1 ? kindOf(groupBy.def.targets[0]).glyph : undefined;
    const made: BrowserSection[] = [
      ...(folders.length ? [{ id: "folders", head: { label: "Folders", icon: "folder" as IconName }, ids: folders.map((f) => f.id) }] : []),
      ...groupFiles(items.filter((f) => f.type !== "folder"), groupBy, read, (f) => standsFor(f, groupBy)).map((g) => {
        const option = groupBy.def.options?.find((o) => o.id === g.value);
        return { id: g.id, head: { label: g.label, icon: g.value === undefined ? undefined : target, color: option && colorCss(option.color) }, ids: g.files.map((f) => f.id) };
      }),
    ];
    // The group of a file being named is open: the name is edited in it.
    return made.map((s) => ({ ...s, folded: folds.includes(`${groupBy.id}:${s.id}`) && !s.ids.includes(naming.id ?? "") }));
  }, [items, partsNow, groupBy, folds, naming.id, defaultsFirst]);
  const fold = (id: string) => {
    const key = `${partsNow ? "own" : groupBy?.id ?? "place"}:${id}`, folding = !folds.includes(key);
    setFolds(folding ? [...folds, key] : folds.filter((x) => x !== key));
    // What is out of sight is not selected: an action would reach files nobody sees.
    if (folding) { const gone = sections.find((s) => s.id === id)?.ids ?? []; setSel(sel.filter((x) => !gone.includes(x))); if (cur && gone.includes(cur)) setCur(null); }
  };
  // What a search, a filter or another view takes away is not selected either: Delete and the inspector act on what one sees.
  // (A file the store does not have yet, just made, stays.)
  useEffect(() => {
    const there = new Set(items.map((f) => f.id)), gone = (id: string) => map.has(id) && !there.has(id);
    if (sel.some(gone)) setSel(sel.filter((id) => !gone(id)));
    if (cur && gone(cur)) setCur(null);
  }, [items]);
  const ids = shownIds(sections);
  const chosen = sel.map((id) => map.get(id)).filter((f): f is FileRec => !!f);

  // ---- Columns (#426): every column this kind of list can show, the ones shown, their order and widths, kept with the
  // account per kind. Properties are columns too; a list of one type starts with its own.
  const propCols = (offer ? defs.filter((d) => offer.some((t) => (t !== "collection" || !photosOnly) && attachedTo(d.def, t))) : mostly ? [...defs].sort((a, b) => Number(attachedTo(b.def, mostly)) - Number(attachedTo(a.def, mostly))) : defs).map((d) => ({ key: `p:${d.id}`, label: d.name, sortable: true, def: d }));
  const nameCol = { key: "name", label: "Name", sortable: true, width: startCols?.length && !tag ? 220 : 280 }, createdCol = { key: "created", label: "Created", sortable: true, mono: true, width: 150 }, changedCol = { key: "changed", label: "Changed", sortable: true, mono: true, width: 150 };
  const whereCol = [...(only === "shot" ? [{ key: "lists", label: "In a shot list", width: 200 }] : []), ...(deep ? [{ key: "where", label: "In", width: 170 }] : [])], typeCol = offer ? [] : [{ key: "type", label: "Type", sortable: true, width: 150 }];
  const baseCols: { key: string; label: string; sortable?: boolean; mono?: boolean; numeric?: boolean; width?: number }[] = photoList
    ? [nameCol, { key: "coll", label: "Collection" }, { key: "taken", label: "Taken", sortable: true, mono: true, width: 150 }, { key: "size", label: "Size", numeric: true, width: 130 }, ...typeCol, createdCol, changedCol, ...whereCol]
    : only ? [nameCol, ...said.map((x) => ({ key: `f:${x.key}`, label: x.label, width: x.width, numeric: x.numeric, sortable: true })), ...typeCol, createdCol, changedCol, ...whereCol]
    : [nameCol, ...said.map((x) => ({ key: `f:${x.key}`, label: x.label, width: x.width, numeric: x.numeric, sortable: true })), { key: "type", label: "Type", sortable: true, width: 150 }, ...whereCol, createdCol, changedCol];
  const plain = propCols.map(({ def: _def, ...c }) => c);
  const defaultCols = [...baseCols.slice(0, 1 + said.length), ...(only ? plain : []), ...baseCols.slice(1 + said.length), ...(only ? [] : plain)];
  const defaultVisible = startCols ? [...startCols] : photoList ? ["coll", "taken", "size", "where"] : only && said.length ? [...said.map((x) => `f:${x.key}`), "where"] : only ? ["where", ...propCols.filter((c) => c.def.def.attached.some((a) => a.type === only && !a.hidden)).map((c) => c.key), "created"] : ["type", "where", "created"];
  const setup = prefs.columns[columns] ?? {};
  // The user's order first; a column it does not name (a new property) keeps its default place after them.
  const rank = (key: string, i: number) => { const at = setup.order?.indexOf(key) ?? -1; return at >= 0 ? at : 10_000 + i; };
  const allCols = defaultCols.map((c, i) => ({ c, n: rank(c.key, i) })).sort((a, b) => a.n - b.n).map((x) => x.c);
  const shown = new Set(["name", ...(setup.visible ?? defaultVisible)]);
  /** Only names, as in a docked panel: the one column is as wide as the list, whatever that is. */
  const alone = !allCols.some((c) => c.key !== "name" && shown.has(c.key));
  const shownCols = allCols.filter((c) => shown.has(c.key)).map((c) => ({ ...c, sortable: c.sortable && !ordered, width: alone ? undefined : setup.widths?.[c.key] ?? (c as { width?: number }).width }));
  const columnDefs = propCols.filter((c) => shown.has(c.key)).map((c) => c.def);
  const setColumns = (patch: { visible?: string[]; widths?: Record<string, number>; order?: string[] }) => setPrefs({ columns: { ...prefs.columns, [columns]: { ...setup, ...patch } } });
  // The shown columns in their new order, the hidden ones keeping their places among them.
  const reorderColumns = (keys: string[]) => { let j = 0; setColumns({ order: allCols.map((c) => (shown.has(c.key) ? keys[j++] : c.key)) }); };
  const toggleColumn = (key: string) => setColumns({ visible: allCols.map((c) => c.key).filter((k) => k !== "name" && (k === key ? !shown.has(k) : shown.has(k))) });
  /** The menu of the header row (#582): what the column under the pointer can do, then every column to show or hide. */
  const headerMenu = (at: HeaderMenuAt, key: string | null, fit: (() => void) | null) => {
    const sorts = !ordered && !!key && !!allCols.find((c) => c.key === key)?.sortable;
    const by = (dir: Sort["dir"], label: string, icon: "arrow-up" | "arrow-down"): MenuEntry => ({ id: dir, label, icon, checked: sort.key === key && sort.dir === dir ? true : undefined, run: () => setSort({ key: key!, dir }) });
    contextMenu(at, [
      sorts && by("asc", "Sort ascending", "arrow-up"),
      sorts && by("desc", "Sort descending", "arrow-down"),
      !!fit && { id: "fit", label: "Size to fit", icon: "columns", run: fit },
      !!fit && { separator: true },
      { heading: "Columns" },
      ...allCols.map((c): MenuEntry => ({ id: `col-${c.key}`, label: c.label, checked: shown.has(c.key), disabled: c.key === "name", run: () => toggleColumn(c.key) })),
      { separator: true },
      { id: "reset", label: "Reset columns", icon: "refresh", run: () => setColumns({ visible: undefined, widths: undefined, order: undefined }) },
    ]);
  };

  // ---- What a file shows.
  const inCollection = ordered && !!folder && map.get(folder)?.type === "collection";
  const where = (f: FileRec) => (f.internal_of ? (map.has(f.internal_of) ? labelOf(map.get(f.internal_of)!) : "") : f.container ? (map.has(f.container) ? labelOf(map.get(f.container)!) : "") : "Top level");
  const whereCell = (f: FileRec) => { const at = map.get(f.internal_of ?? f.container ?? ""); return <span className="st-name">{at && <AppIcon {...fileSlate(at)} size={16} />}<span className="st-name__at">{where(f)}</span></span>; };
  const facts = (f: FileRec) => {
    if (f.type === "collection") return count(photosIn(f).length, "photo");
    if (f.type === "photo") { const c = collectionOf(f, map); return c && !inCollection ? labelOf(c) : f.photo ? new Date(f.photo.taken_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Photo"; }
    if (kindOf(f.type).holds) return holdsText(all.filter((c) => !HIDDEN_TYPES.includes(c.type)), f.id);
    if (f.type === "filter") return `Filter · ${count(ruleCount(f.body as unknown as FilterGroup), "rule")}`;
    if (f.type === "shortcut") { const t = targetOf(f, map); return !t ? "Opens something that is gone" : "app" in t ? `Opens ${appDef(t.app)?.name}` : `To ${kindOf(t.file.type).label.toLowerCase()} “${labelOf(t.file)}”`; }
    return kindOf(f.type).label;
  };
  const uploadOf = (f: FileRec) => uploads.get(f.id)?.state ?? (f.type === "photo" && f.photo && !f.photo.stored.original ? (f.photo.stored.preview ? "preview" : "waiting") : undefined);
  // A search that matched in a property says so where the property is not shown: a row without its column, a card.
  const hiddenMatch = (f: FileRec, inSight: (id: string) => boolean) => {
    if (!q) return null;
    const c = collectionBeside(f), values = [...read.texts(f), ...(c ? [{ id: COLLECTION, label: "Collection", text: labelOf(c) }] : []), ...said.filter((x) => x.found).map((x) => ({ id: `f:${x.key}`, label: x.label, text: x.text(f, map) }))], seen = [f.name, labelOf(f), tag?.(f)?.text ?? "", ...values.filter((v) => inSight(v.id)).map((v) => v.text)].join("\n");
    const v = matchingValue(q, seen, values.filter((x) => !inSight(x.id)));
    return v && <>{v.label}: <Highlight text={v.text} query={q} /></>;
  };
  const card = (f: FileRec): ReturnType<FileBrowserProps["card"]> => {
    const coll = f.type === "collection" ? f : collectionOf(f, map), drawn = art.card(f), more = mark?.(f), own = tag?.(f)?.body(q);
    return {
      name: labelOf(f), own: ownNameOf(f), query: q, meta: hiddenMatch(f, () => false) ?? (meta ? meta(f) : facts(f)), ...drawn, ...(more || own ? { badge: <>{drawn.badge}{own}{more}</> } : {}),
      tint: coll && !(inCollection && f.type === "photo") ? tintOf(coll) : undefined, mark: prefs.collectionMark, upload: uploadOf(f),
      title: f.type === "photo" && coll ? `In the collection “${labelOf(coll)}”` : undefined, nameEdit: naming.edit(f),
    };
  };
  const nameCell = (f: FileRec) => {
    const up = uploadOf(f), hit = hiddenMatch(f, (id) => shown.has(id === COLLECTION ? "coll" : id.startsWith("f:") ? id : `p:${id}`)), c = shown.has("coll") ? undefined : f.type === "collection" ? f : collectionBeside(f), says = c && (c === f ? "The collection’s colour" : `In the collection “${labelOf(c)}”`);
    return <span className="st-name">{art.icon(f)}{tag?.(f)?.body(q)}{c && <i role="img" className="st-dot" style={{ background: tintOf(c) }} title={says} aria-label={says} />}{naming.edit(f) ?? <span data-filename><FileLabel f={f} query={q} /></span>}{lookOf(f, map).shortcut && <Icon name="shortcut" size={12} label="Shortcut" />}{up && <UploadBadge state={up} />}{hit && <span className="st-note st-hit">· {hit}</span>}{mark && <span className="st-name__mark">{mark(f)}</span>}</span>;
  };
  const valueCell = (d: Definition, f: FileRec) => {
    const v = read.value(f, d);
    if (v === undefined) return <span className="st-note">–</span>;
    if (d.def.field === "choice" || d.def.field === "multi") return <span className="st-tags">{(Array.isArray(v) ? v : [v]).map((id) => { const o = d.def.options?.find((x) => x.id === id); return o ? <span key={o.id} className="st-tag st-tag--static" title={o.label}><i style={{ background: colorCss(o.color) }} /><span><Highlight text={o.label} query={q} /></span></span> : null; })}</span>;
    if (d.def.field === "periods") return <span title={read.text(f, d)}>{periodsCount(v as Period[])}</span>;
    const text = <Highlight text={read.text(f, d)} query={q} />;
    if (d.def.field === "phone" || d.def.field === "email") return <ContactLink field={d.def.field} value={String(v)}>{text}</ContactLink>;
    return read.repeated(f, d) ? <span className="st-inline">{text}<Repeated /></span> : text;
  };
  const collCell = (f: FileRec) => { const c = f.type === "collection" ? f : collectionOf(f, map); return c ? <CollectionTag tint={tintOf(c)!}>{f.type === "collection" ? count(photosIn(f).length, "photo") : <Highlight text={labelOf(c)} query={q} />}</CollectionTag> : <span className="st-note">–</span>; };
  /** The shot lists a shot is in, with its state there; the one the window is about is told by its mark. */
  const listsCell = (f: FileRec) => {
    const at = entriesOf(f.id).filter((e) => e.list !== about && map.has(e.list));
    return at.length ? <span className="st-tags">{at.map((e) => {
      const s = stateIn(e.data), name = labelOf(map.get(e.list)!), badge = <Badge icon={STATE_ICONS[s]} tone={s === "done" ? "success" : "neutral"}>{STATE_LABELS[s]}</Badge>;
      return <span key={e.list} className="st-inlist" title={`${STATE_LABELS[s]} in “${name}”`}>{badge}{name}</span>;
    })}</span> : <span className="st-note">–</span>;
  };
  const factCell = (x: TypeFact, f: FileRec) => (x.found ? <Highlight text={x.text(f, map)} query={q} /> : x.text(f, map));
  const row = (f: FileRec): Record<string, ComponentChildren> => ({
    ...Object.fromEntries(columnDefs.map((d) => [`p:${d.id}`, valueCell(d, f)])),
    ...Object.fromEntries(said.map((x) => [`f:${x.key}`, factCell(x, f)])),
    name: nameCell(f), type: isDefaultFolder(f.fixed) ? "Default folder" : kindOf(f.type).label, where: whereCell(f), created: day(f.created_at), changed: day(f.updated_at ?? f.created_at), coll: collCell(f), lists: only === "shot" ? listsCell(f) : null,
    taken: f.photo ? day(f.photo.taken_at) : "", size: f.photo ? `${f.photo.width} × ${f.photo.height}` : "",
  });

  // ---- The controls.
  const fields = useMemo(() => filterFields(defs, all), [files]);
  const pickable = useMemo(() => (photosOnly || offer?.length === 1 ? [] : fileTypes().filter((t) => !SETTINGS_TYPES.includes(t.type) && visible.some((f) => f.type === t.type && !f.fixed && offered(f)))), [visible, offers]);
  /** The project's saved filters. */
  const filters = useMemo(() => visible.filter((f) => f.type === "filter").sort(byName), [visible]);
  const here = folder ? map.get(folder) : undefined;
  const searchBox = <span ref={search} className="st-search"><SearchInput size="sm" value={q} onChange={setQ} placeholder={here ? `Search in ${labelOf(here)}` : home ? "Names" : "Names and properties"} style={{ width: "100%" }} /></span>;
  const [filterOpen, setFilterOpen] = useState(false);
  const filterMenu = (
      <FilterMenu open={filterOpen} onOpen={setFilterOpen} filter={{ group: rules, types, saved, changed, savable: saved ? changed : filtering || types.length > 0 || q !== "" }} fields={fields} types={pickable} ready={ready} filters={filters} matching={items.length}
        onGroup={setRules} onTypes={setTypes} onPick={openFilter} onReady={(r) => { setFilterFile(null); setQ(""); setTypes([]); setRules(r.group); clear(); }} onClear={clearFilter} onSave={() => void saveFilter()} />
  );
  const tools = <>{searchBox}{filterMenu}</>;
  const groupMenu = groupDefs.length > 0 && (view === "list" || view === "cards") && (
    <DropdownMenu size="sm" variant={groupBy ? "secondary" : "quiet"} icon="rows" label={<span>Group{groupBy && <span className="st-wide">: {groupBy.name}</span>}</span>} align="end"
      items={[{ heading: "Group by" }, { id: "", label: "None", checked: !groupBy }, ...groupDefs.map((d) => ({ id: d.id, label: d.name, checked: d.id === groupBy?.id }))]} onSelect={(id) => setGroup(id || null)} />
  );
  /** List or cards, and the views only some browsers have. */
  const viewSwitch = (more: { lanes?: boolean; map?: boolean } = {}) => (
    <Segmented label="View" value={view === "map" && !more.map ? "list" : view} onChange={(v) => setView(v as BrowserView)} options={[
      { value: "list", icon: "list", title: "List" }, { value: "cards", icon: "grid", title: "Cards" },
      ...(more.lanes ? [{ value: "lanes", icon: "columns" as const, title: "Lanes by a property" }] : []), ...(more.map ? [{ value: "map", icon: "pin" as const, title: "Map: the files with a position" }] : []),
    ]} />
  );
  /** Collections as one card or as their photos, where some are listed. */
  const collectionSwitch = hasCollections && view !== "map" && (
    <Segmented label="Collections" value={keptSpread ? "spread" : "stack"} onChange={(v) => { setSpread(v === "spread"); clear(); }} options={[{ value: "stack", icon: "collection", title: "Collections as one card" }, { value: "spread", icon: "image", title: "Collections spread out" }]} />
  );
  /** The View menu of a window that lists files: how they are shown, in which order, and what is left out. The same is in the docked panel's own bar. */
  const viewCommands = (more: { lanes?: boolean; map?: boolean } = {}): CommandEntry[] => {
    const sorts = allCols.filter((c) => c.sortable);
    return [
      { id: "view", label: "View", inline: true, value: view === "map" && !more.map ? "list" : view, pick: (v) => setView(v as BrowserView), options: [
        { value: "list", icon: "list", label: "List" }, { value: "cards", icon: "grid", label: "Cards" },
        ...(more.lanes ? [{ value: "lanes", icon: "columns" as const, label: "Lanes by a property" }] : []), ...(more.map ? [{ value: "map", icon: "pin" as const, label: "Map" }] : []),
      ] }, "-",
      { id: "sort", label: "Sort by", disabled: ordered || view === "map" || view === "lanes", items: [
        { id: "sort-by", label: "Sort by", inline: true, button: false, value: sort.key, pick: (key) => setSort({ key, dir: sort.dir }), options: sorts.map((c) => ({ value: c.key, label: c.label })) }, "-",
        { id: "sort-dir", label: "Direction", inline: true, button: false, value: sort.dir, pick: (dir) => setSort({ key: sort.key, dir: dir as Sort["dir"] }), options: [{ value: "asc", label: "Ascending" }, { value: "desc", label: "Descending" }] },
      ] },
      groupDefs.length > 0 && { id: "group", label: "Group by", icon: "rows", disabled: view !== "list" && view !== "cards", value: groupBy?.id ?? "", pick: (id) => setGroup(id || null), options: [{ value: "", label: "Nothing" }, ...groupDefs.map((d) => ({ value: d.id, label: d.name }))], button: { draw: () => groupMenu || null } },
      { id: "defaults-first", label: "Default folders first", checked: defaultsFirst, button: false, run: () => setDefaultsFirst(!defaultsFirst) },
      hasCollections && { id: "collections", label: "Collections", disabled: view === "map", value: keptSpread ? "spread" : "stack", pick: (v) => { setSpread(v === "spread"); clear(); }, options: [{ value: "stack", icon: "collection", label: "As one card" }, { value: "spread", icon: "image", label: "Spread out" }] },
      view === "list" && allCols.length > 1 && { id: "columns", label: "Columns", items: [...allCols.filter((c) => c.key !== "name").map((c): CommandEntry => ({ id: `column-${c.key}`, label: c.label, checked: shown.has(c.key), button: false, run: () => toggleColumn(c.key) })), "-", { id: "columns-reset", label: "Reset columns", icon: "refresh", button: false, run: () => { const { [columns]: _was, ...others } = prefs.columns; setPrefs({ columns: others }); } }] },
      { id: "filter", label: "Filter…", icon: "filter", run: () => setFilterOpen(true), button: { draw: () => filterMenu } },
    ];
  };
  /** The search of such a window. The filter is beside it while it is open or in force and has no button in the bar. */
  const windowSearch = (bar: { first: readonly string[]; choice: BarChoice }) => <>{searchBox}{!inBar("filter", bar.first, bar.choice) && (filterOpen || filtering || types.length > 0 || !!saved) && filterMenu}</>;
  const tree: TreeNodeData[] = useMemo(() => folderNodes(offer ? places : all, null, { defaultsFirst, content: !offer && prefs.contentInTree }), [files, places, defaultsFirst, prefs.contentInTree]);

  return {
    files, all, map, art, defs, naming, pane, search,
    q, setQ, narrowed, deep, restart, clearFilter, openFilter, saved, filters, sort, view, setView,
    items, sections, ids, fold, sel, setSel, cur, setCur, selectOnly, clear, chosen,
    facts, where, tools, searchBox, groupMenu, collectionSwitch, viewSwitch, viewCommands, windowSearch,
    /** The property the lanes are by (null: none can make them), those that can, and the types a property has to be on to count. */
    laneBy, laneDefs, listedTypes, standsFor, photosIn,
    /** The folders as tree nodes, without the root's own. */
    tree,
    /** Where a search or a filter looks, for the status bar; empty while the list is one folder's. */
    scope: !deep || own ? "" : here ? ` in “${labelOf(here)}” and below` : home ? " in your home" : " in the whole project",
    /** What `FileBrowser` needs to draw and select the files. */
    listing: {
      view: view === "cards" ? "cards" as const : "list" as const, sections, onFold: fold,
      list: { columns: shownCols, sort: ordered ? undefined : sort, onSort: (s: { key: string; dir: "asc" | "desc" }) => setSort(s), onResize: alone ? undefined : (key: string, w: number) => setColumns({ widths: { ...setup.widths, [key]: w } }), onReorder: reorderColumns, onHeaderMenu: headerMenu },
      row: (id: string) => row(map.get(id)!), card: (id: string) => card(map.get(id)!),
      selected: sel, onSelect: setSel, cursor: cur, onCursor: setCur, onOpen: (id: string) => onOpen(map.get(id)!),
      onItemClick: (id: string, e: MouseEvent) => naming.click(e, id, sel.length === 1 && sel[0] === id), paneRef: pane,
    },
  };
}
