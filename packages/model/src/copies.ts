import { MAX_FILE_NAME } from "./files.ts";

/** What a copy's name ends with: one made on purpose, and what a device saves beside a file that was changed elsewhere too. */
export const COPY = " copy", DEVICE_COPY = " (from this device)";

/** A name without what an earlier copy put behind it: a copy of "Quay copy 2" is another copy of "Quay". */
export function copyStem(name: string, mark = COPY): string {
  const at = name.toLowerCase().lastIndexOf(mark.toLowerCase());
  return at > 0 && /^(?: \d+)?$/.test(name.slice(at + mark.length)) ? name.slice(0, at) : name;
}

/**
 * The name of a copy (#707), one that none of its siblings has: "Quay copy", then "Quay copy 2", "Quay copy 3". The one
 * rule for whatever is copied: files on the server and on both clients, a flow's stages. Case does not tell two names
 * apart. What is too long is cut before the mark, so the number always shows.
 */
export function copyName(name: string, taken: Iterable<string>, mark = COPY, max = MAX_FILE_NAME): string {
  const has = new Set([...taken].map((n) => n.trim().toLowerCase())), stem = copyStem(name.trim(), mark);
  for (let n = 1; ; n++) {
    const tail = `${mark}${n > 1 ? ` ${n}` : ""}`, to = `${stem.slice(0, max - tail.length).trimEnd()}${tail}`;
    if (!has.has(to.toLowerCase())) return to;
  }
}

/** What tells whether two files are listed side by side. */
interface Listed { name: string; type: string; container?: string | null; internal_of?: string | null; deleted_at?: string | null }
/**
 * The names a new file must differ from, among the files of its root: those in the same place, and every file of its
 * type, since each type is also listed as a whole (the flows, the layouts, a start screen).
 */
export const siblingNames = (files: readonly Listed[], at: { type: string; container?: string | null; internal_of?: string | null }): string[] =>
  files.filter((f) => !f.deleted_at && (at.internal_of ? f.internal_of === at.internal_of : !f.internal_of && (f.type === at.type || (f.container ?? null) === (at.container ?? null)))).map((f) => f.name);
