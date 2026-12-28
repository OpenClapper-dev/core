/**
 * How a list of files is narrowed, ordered and grouped (#574, #577): the pure half of the file browser, the same in
 * every client.
 */
import { attachedTo, type Colour, type Named, type PropertyDef } from "./properties.ts";
import { bySortKey, type PropertyFile, type PropertyReader, type SortKey } from "./values.ts";

type Placed = { id: string; container: string | null };

/** The containers that hold something wanted at any depth: the folder tree narrowed to a file type shows these and no others. */
export function holdersOf<F extends Placed>(files: readonly F[], wanted: (f: F) => boolean): Set<string> {
  const parent = new Map(files.map((f) => [f.id, f.container])), out = new Set<string>();
  for (const f of files) if (wanted(f)) for (let c = f.container; c && !out.has(c); c = parent.get(c) ?? null) out.add(c);
  return out;
}

/** The files in a folder and in everything inside it, without the folder itself; null is the top level, so all of them. */
export function filesBelow<F extends Placed>(files: readonly F[], folder: string | null): F[] {
  if (folder === null) return [...files];
  const parent = new Map(files.map((f) => [f.id, f.container]));
  const inside = new Map<string, boolean>([[folder, true]]);
  const within = (id: string): boolean => {
    const known = inside.get(id);
    if (known !== undefined) return known;
    inside.set(id, false); // a way back to itself ends here
    const c = parent.get(id), yes = !!c && within(c);
    inside.set(id, yes);
    return yes;
  };
  return files.filter((f) => !!f.container && within(f.container));
}

/** Files by one key; those without one last. The same key, whichever the direction: by name, then the older first. */
export function sortFiles<F extends { id: string; name: string; created_at: string }>(files: readonly F[], keyOf: (f: F) => SortKey | null, dir: 1 | -1 = 1): F[] {
  const keys = new Map(files.map((f) => [f.id, keyOf(f)]));
  return [...files].sort((a, b) => bySortKey(keys.get(a.id)!, keys.get(b.id)!, dir) || bySortKey(a.name, b.name) || bySortKey(a.created_at, b.created_at) || (a.id < b.id ? -1 : 1));
}

/** How many files an app's start screen lists; Files has them all. */
export const START_FILES = 24;
/** Two moments as the server writes them (ISO, UTC), the earlier first. Not `localeCompare`: on the tablet it took 170 ms for a thousand photos, this 2. */
export const byTime = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** The files changed last first: what a start screen lists. */
export const changedLast = <F extends { created_at: string; updated_at?: string | null }>(files: readonly F[]): F[] => {
  const changed = (f: F) => f.updated_at ?? f.created_at;
  return [...files].sort((a, b) => byTime(changed(b), changed(a)));
};

/** Whether a list can be grouped by this property: every file has at most one value of it, and files share values. */
export const canGroup = (def: PropertyDef): boolean => def.field === "choice" || def.field === "yesno" || (def.field === "reference" && !def.many);

/** Files with the same value; `value` is undefined for those without one. */
export interface FileGroup<F> { id: string; value: unknown; label: string; files: F[] }
/** The id of the group of the files without a value. */
export const NO_VALUE = "none";

/**
 * Files in groups by a property's value, each keeping the order they came in. The groups stand as the property's contract
 * orders its values, the files without one ("No value", also those that do not carry the property) last. `as`: the file
 * whose value counts for another (a collection's photo, for the collection).
 */
export function groupFiles<F extends PropertyFile>(files: readonly F[], by: Named, read: PropertyReader, as: (f: F) => F = (f) => f): FileGroup<F>[] {
  const groups = new Map<string, FileGroup<F> & { key: SortKey | null }>();
  for (const f of files) {
    const x = as(f), v = attachedTo(by.def, x.type) ? read.value(x, by) : undefined, label = v === undefined ? "" : read.text(x, by);
    const id = label ? `v:${String(v)}` : NO_VALUE;
    const g = groups.get(id);
    if (g) g.files.push(f);
    else groups.set(id, { id, value: label ? v : undefined, label: label || "No value", key: label ? read.sort(x, by) : null, files: [f] });
  }
  return [...groups.values()].sort((a, b) => bySortKey(a.key, b.key) || (a.id < b.id ? -1 : 1)).map(({ key: _key, ...g }) => g);
}

// ---------- Lanes (#579) ----------

/** Whether files can stand in lanes by this property: each in one lane, and a drop on a lane says one thing. */
export const canLane = (def: PropertyDef): boolean => def.field === "choice" || (def.field === "reference" && !def.many);

export interface Lane<F> {
  id: string;
  /** What a file dropped here gets: an option's id or a file's; null clears the value. */
  value: string | null;
  label: string;
  /** An option's colour. */
  color?: Colour;
  /** The file a reference's lane stands for; without it (it is gone) nothing can be dropped here. */
  target?: F;
  files: F[];
}

/**
 * Files in lanes by a property, each keeping the order they came in; those that do not carry it are left out. Every
 * option is a lane, and for a reference every file it may refer to (`all`: the project's), so an empty one can be
 * dropped onto. In the order of the property's contract, "No value" last. A reference to any type has lanes only for the
 * files that are named: every file of the project would be one.
 */
export function lanesOf<F extends PropertyFile & { internal_of?: string | null }>(files: readonly F[], by: Named, read: PropertyReader, all: readonly F[], { as = (f: F) => f, hideEmpty = false } = {}): Lane<F>[] {
  const groups = new Map(groupFiles(files.filter((f) => attachedTo(by.def, as(f).type)), by, read, as).map((g) => [g.id, g]));
  const take = (id: string) => { const g = groups.get(id); groups.delete(id); return g?.files ?? []; };
  const none: Lane<F> = { id: NO_VALUE, value: null, label: "No value", files: take(NO_VALUE) };
  let lanes: Lane<F>[];
  if (by.def.field === "choice") lanes = (by.def.options ?? []).map((o) => ({ id: `v:${o.id}`, value: o.id, label: o.label, color: o.color, files: take(`v:${o.id}`) }));
  else {
    const live = new Map(all.filter((f) => !f.deleted_at).map((f) => [f.id, f]));
    lanes = [...live.values()].filter((f) => !f.internal_of && by.def.targets?.includes(f.type)).map((f) => ({ id: `v:${f.id}`, value: f.id, label: read.label(f), target: f, files: take(`v:${f.id}`) }));
    // Named, but not among them: a file that is gone, or of a type the property no longer refers to.
    for (const g of groups.values()) { const id = String((g.value as string[])[0]); lanes.push({ id: g.id, value: id, label: g.label, target: live.get(id), files: g.files }); }
    const key = (l: Lane<F>) => (l.target?.type === "scene" ? read.nameOrder(l.target) : l.label);
    lanes.sort((a, b) => bySortKey(key(a), key(b)) || (a.id < b.id ? -1 : 1));
  }
  return [...lanes, none].filter((l) => !hideEmpty || l.files.length > 0);
}

// ---------- Collections among other files (#580) ----------

type Typed = { id: string; type: string };

/** What a change of properties goes to. */
export interface EditTargets<F> {
  files: F[];
  /** The collections that stand for their photos. */
  collections: F[];
  /** How many of the files are there only through a collection. */
  through: number;
}
/** The files a change of properties on a selection goes to: a collection stands for its photos, and each file counts once. */
export function editTargets<F extends Typed>(selected: readonly F[], photosOf: (collection: F) => readonly F[]): EditTargets<F> {
  const collections = selected.filter((f) => f.type === "collection");
  const files = new Map(selected.filter((f) => f.type !== "collection").map((f) => [f.id, f])), direct = files.size;
  for (const c of collections) for (const p of photosOf(c)) if (!files.has(p.id)) files.set(p.id, p);
  return { files: [...files.values()], collections, through: files.size - direct };
}

/**
 * What a list shows of its files where collections are among them, each photo once: a collection as one card, or
 * (`spread`) its photos in its place. One card stands for all its photos, so whoever acts on it acts on them: where only
 * some of them match, or they do not belong `together` (in one lane, in one group), the matching ones stand on their own.
 * `whole`: a list of collections, which shows no photos of a collection that does not match.
 */
export function stackCollections<F extends Typed>(files: readonly F[], { photosOf, matches, spread = false, whole = false, together = () => true }: {
  photosOf: (collection: F) => readonly F[]; matches: (f: F) => boolean; spread?: boolean; whole?: boolean; together?: (photos: readonly F[]) => boolean;
}): F[] {
  const out: F[] = [], seen = new Set<string>();
  const add = (f: F) => { if (!seen.has(f.id)) { seen.add(f.id); out.push(f); } };
  for (const c of files) {
    if (c.type !== "collection") continue;
    const photos = photosOf(c), fits = matches(c) || (photos.length > 0 && photos.every(matches));
    if (fits && (!photos.length || (!spread && together(photos)))) { add(c); for (const p of photos) seen.add(p.id); }
    else if (!whole || fits) photos.filter(matches).forEach(add);
  }
  for (const f of files) if (f.type !== "collection" && matches(f)) add(f);
  return out;
}
