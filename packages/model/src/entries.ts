/**
 * Entry values (#622): what an entry carries in one list only, like how long a shot takes on that day and whether it is
 * done. The file type of the list declares them (`FileType.entries`), nobody defines their own; inside the list they show
 * and edit like properties, and a filter can ask for them. They change through a route of their own (`docs/api.md`),
 * entry by entry: a save of the list says which entries there are and in which order, and never puts an old value back.
 */
import { fileType, type RefKind } from "./files.ts";

/** One value of an entry. */
export interface EntryField {
  id: string;
  label: string;
  kind: "number" | "choice";
  /** A number: its unit, limits and the step of its field. Whole numbers only. */
  unit?: string; min?: number; max?: number; step?: number;
  /** A choice: `filesOnly` ones are not for the list's own entries. */
  options?: readonly { id: string; label: string; filesOnly?: boolean }[];
  /** A choice: what an entry without a stored value has. */
  initial?: string;
}
/** Which entries a list-like type has and what they carry. */
export interface EntryList {
  /** The references that are its entries, each file once; their values are in the reference's `data`. */
  ref: RefKind;
  /** Entries of its own that are no file: the list in the body that holds them (each with an `id`), and what stands before that id in an entry's key. */
  own?: { list: string; prefix: string; label: string };
  fields: readonly EntryField[];
}
/** New values of an entry by the field's id; null or a choice's initial one stores nothing. */
export type EntryValues = Record<string, number | string | null>;
/** What `POST /api/files/:id/entries` takes: the same values for these entries, by key (a file's id, or the prefix and an own one's). */
export interface EntryChange { entries: string[]; values: EntryValues }
export const MAX_ENTRY_CHANGES = 100;

/** Null when the values fit the list's fields, else what is wrong; `own`: they are for an entry that is no file. */
export function entryValuesError(list: EntryList, values: Readonly<Record<string, unknown>>, own = false): string | null {
  const what = own ? list.own?.label ?? "entry" : "entry";
  for (const [id, v] of Object.entries(values)) {
    const f = list.fields.find((x) => x.id === id);
    if (!f) return `${what === "entry" ? "an" : "a"} ${what} of the list has no "${id}"`;
    if (v === null || v === undefined) continue;
    if (f.kind === "number") {
      const min = f.min ?? 0, max = f.max ?? Number.MAX_SAFE_INTEGER;
      if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) return `${f.id} is a whole number from ${min} to ${max}`;
    } else {
      const o = f.options?.find((x) => x.id === v);
      if (!o || (own && o.filesOnly)) return `the ${f.id} of ${own ? `a ${what}` : "an entry"} is one of: ${f.options?.filter((x) => !own || !x.filesOnly).map((x) => x.id).join(", ")}`;
    }
  }
  return null;
}

/** The values as they are stored: null for whatever is not kept (nothing, or what an entry starts with). */
export const storedEntryValues = (list: EntryList, values: Readonly<Record<string, unknown>>): EntryValues =>
  Object.fromEntries(Object.entries(values).map(([id, v]) => [id, v === undefined || v === list.fields.find((f) => f.id === id)?.initial ? null : (v as number | string | null)]));

/** An entry of a list as a filter sees it from the file: the list, its type and what it carries there. */
export interface EntryOf { list: string; type: string; data: Readonly<Record<string, unknown>> }
interface ListFile { id: string; type: string; deleted_at?: string | null; refs?: readonly { kind: string; to: string; data?: Record<string, unknown> | null }[] | null }

/** Answers for a file in which lists it is an entry, and with what values. Made once per state of the files. */
export function entriesIn(files: Iterable<ListFile>): (id: string) => readonly EntryOf[] {
  const by = new Map<string, EntryOf[]>();
  for (const f of files) {
    const list = f.deleted_at ? undefined : fileType(f.type)?.entries;
    if (!list) continue;
    for (const r of f.refs ?? []) if (r.kind === list.ref) {
      const e = { list: f.id, type: f.type, data: r.data ?? {} }, had = by.get(r.to);
      if (had) had.push(e); else by.set(r.to, [e]);
    }
  }
  return (id) => by.get(id) ?? [];
}

/** The field a filter's rule asks about, as its id says it: "entry:<list type>:<field>". */
export function entryField(rule: string): { type: string; field: EntryField } | null {
  const m = /^entry:([a-z][a-z0-9-]*):([a-z]+)$/.exec(rule), field = m && fileType(m[1])?.entries?.fields.find((f) => f.id === m[2]);
  return field ? { type: m![1], field } : null;
}
/** What an entry has for a field, its initial value where nothing is stored. */
export const entryValue = (f: EntryField, data: Readonly<Record<string, unknown>>): unknown => data[f.id] ?? f.initial ?? null;
