/**
 * How a list of files is narrowed, ordered and grouped (#574, #577): the pure half of the file browser, the same in
 * every client.
 */
import { attachedTo, type Named, type PropertyDef } from "./properties.ts";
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

/** Whether a list can be grouped by this property: every file has at most one value of it, and files share values. */
export const canGroup = (def: PropertyDef): boolean => def.field === "choice" || def.field === "yesno" || (def.field === "reference" && !def.many);

/** Files with the same value; `value` is undefined for those without one. */
export interface FileGroup<F> { id: string; value: unknown; label: string; files: F[] }
/** The id of the group of the files without a value. */
export const NO_VALUE = "none";

/**
 * Files in groups by a property's value, each keeping the order they came in. The groups stand as the property's contract
 * orders its values, the files without one ("No value", also those that do not carry the property) last.
 */
export function groupFiles<F extends PropertyFile>(files: readonly F[], by: Named, read: PropertyReader): FileGroup<F>[] {
  const groups = new Map<string, FileGroup<F> & { key: SortKey | null }>();
  for (const f of files) {
    const v = attachedTo(by.def, f.type) ? read.value(f, by) : undefined, label = v === undefined ? "" : read.text(f, by);
    const id = label ? `v:${String(v)}` : NO_VALUE;
    const g = groups.get(id);
    if (g) g.files.push(f);
    else groups.set(id, { id, value: label ? v : undefined, label: label || "No value", key: label ? read.sort(f, by) : null, files: [f] });
  }
  return [...groups.values()].sort((a, b) => bySortKey(a.key, b.key) || (a.id < b.id ? -1 : 1)).map(({ key: _key, ...g }) => g);
}
