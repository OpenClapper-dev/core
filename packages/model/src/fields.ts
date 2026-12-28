/**
 * A file's fields, for changes made away from the server (docs/features/offline.md): what a change is about, how it lies
 * over a file, and what comes of it when the file was changed elsewhere meanwhile. Per field the last change wins, and
 * what it replaced is named, so whoever sends it can say so; only the fields that were changed are written.
 *
 * | Field | What |
 * | --- | --- |
 * | `name`, `container` | The file's own |
 * | `value:<property>` | A property value (null: none) |
 * | `body:<path>` | One entry of its body, `body:look.frameColor` (null: not there) |
 * | `content` | What a shot, a set or a location holds: the ids, in order |
 * | `doc` | The whole document, `{ body, refs }`, where a body has no fields of its own (a flow) |
 * | `date`, `notes`, `call`, `location`, `rows`, `block:<id>`, `entry:<row>:<value>` | A shot list's: `rows` are the keys of its rows in order, `block:<id>` a block's name, an entry's value is what a row carries |
 */
import type { Body, Ref } from "./files.ts";
import { newShotRow, readShotList, rowKey, shotListBody, shotListRefs, withValues, type ShotListDoc, type ShotListRow } from "./shotlist.ts";

export interface FieldsFile {
  type: string; name: string; container: string | null;
  body?: Body; refs?: readonly { kind: string; to: string; data?: Record<string, unknown> | null }[]; values?: Record<string, unknown>;
}
/** New contents by field. */
export type Changes = Record<string, unknown>;
/** A changed field: what it holds now, and what it held on the server when it was changed first (absent: not known). */
export interface ChangedField { to: unknown; from?: unknown }
/** The whole document of a file. */
export interface Doc { body: Body; refs?: Pick<Ref, "kind" | "to" | "data">[] }

const LIST = ["date", "notes", "call", "location", "rows"];
/** Whether a field of a shot list says which rows there are, their order or the day: saved with the list, not entry by entry. */
export const isListField = (field: string) => LIST.includes(field) || field.startsWith("block:");
/** The row and the value of an `entry:` field. */
export function entryOf(field: string): { row: string; value: string } | null {
  if (!field.startsWith("entry:")) return null;
  const at = field.lastIndexOf(":");
  return { row: field.slice(6, at), value: field.slice(at + 1) };
}

/** Equal as stored: nothing, null and undefined are the same, and the order of an object's keys says nothing. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b || (a == null && b == null)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => sameContent(x, (b as unknown[])[i]));
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => sameContent(x[k], y[k]));
}

const contentOf = (f: FieldsFile) => (f.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to);

/** What a field of a file holds; null for nothing. */
export function fieldOf(f: FieldsFile, field: string): unknown {
  if (field === "name") return f.name;
  if (field === "container") return f.container;
  if (field === "content") return contentOf(f);
  if (field === "doc") return { body: f.body ?? {}, refs: f.refs ?? [] };
  if (field.startsWith("value:")) return f.values?.[field.slice(6)] ?? null;
  if (field.startsWith("body:")) return field.slice(5).split(".").reduce<unknown>((at, k) => (at as Record<string, unknown> | null | undefined)?.[k], f.body) ?? null;
  if (f.type !== "shotlist") return null;
  const d = readShotList(f.body, f.refs), e = entryOf(field);
  if (e) { const r = d.rows.find((x) => rowKey(x) === e.row) as unknown as Record<string, unknown> | undefined; return r?.[e.value] ?? null; }
  if (field.startsWith("block:")) { const r = d.rows.find((x) => rowKey(x) === field); return r?.kind === "block" ? r.name : null; }
  return field === "rows" ? d.rows.map(rowKey) : (d as unknown as Record<string, unknown>)[field] || null;
}

const setAt = (body: Body, path: readonly string[], to: unknown): Body => {
  const [k, ...rest] = path, out = { ...body };
  if (rest.length) out[k] = setAt((out[k] as Body | undefined) ?? {}, rest, to); else if (to === null || to === undefined) delete out[k]; else out[k] = to;
  return out;
};

function withList(d: ShotListDoc, c: Changes): ShotListDoc {
  let rows: ShotListRow[] = d.rows;
  if (Array.isArray(c.rows)) {
    const had = new Map(rows.map((r) => [rowKey(r), r]));
    rows = (c.rows as string[]).map((k) => had.get(k) ?? (k.startsWith("block:") ? { kind: "block", id: k.slice(6), name: "Block", state: "left", minutes: null } : newShotRow(k)));
  }
  rows = rows.map((r) => (r.kind === "block" && typeof c[rowKey(r)] === "string" ? { ...r, name: c[rowKey(r)] as string } : r));
  for (const [field, to] of Object.entries(c)) { const e = entryOf(field); if (e) rows = withValues(rows, [e.row], e.value === "state" ? { state: (to ?? "left") as ShotListRow["state"] } : { minutes: to as number | null }); }
  return {
    rows, date: typeof c.date === "string" ? c.date : d.date, notes: "notes" in c ? ((c.notes as string | null) ?? "") : d.notes,
    call: "call" in c ? (c.call as string | null) : d.call, location: "location" in c ? (c.location as string | null) : d.location,
  };
}

/** The file with these fields changed: what a client shows of it, and what it saves. The same file when nothing is. */
export function withFields<T extends FieldsFile>(f: T, changes: Changes): T {
  const fields = Object.entries(changes);
  if (!fields.length) return f;
  const out: T = { ...f };
  for (const [field, to] of fields) {
    if (field === "name") out.name = to as string;
    else if (field === "container") out.container = to as string | null;
    else if (field.startsWith("value:")) { const { [field.slice(6)]: _was, ...rest } = out.values ?? {}; out.values = to === null || to === undefined ? rest : { ...rest, [field.slice(6)]: to }; }
    else if (field.startsWith("body:")) out.body = setAt(out.body ?? {}, field.slice(5).split("."), to);
    else if (field === "doc") { const d = to as Doc; out.body = d.body; if (d.refs) out.refs = d.refs; }
    else if (field === "content") {
      const had = new Map((out.refs ?? []).filter((r) => r.kind === "content").map((r) => [r.to, r]));
      out.refs = [...(out.refs ?? []).filter((r) => r.kind !== "content"), ...(to as string[]).map((id) => had.get(id) ?? { kind: "content", to: id, data: null })];
    }
  }
  if (f.type === "shotlist" && fields.some(([k]) => isListField(k) || entryOf(k))) { const d = withList(readShotList(out.body, out.refs), changes); out.body = shotListBody(d) as unknown as Body; out.refs = shotListRefs(d); }
  return out;
}

/** What was changed between two states of a shot list, as fields. */
export function listChanges(was: ShotListDoc, now: ShotListDoc): Changes {
  const out: Changes = {}, had = new Map(was.rows.map((r) => [rowKey(r), r]));
  for (const k of ["date", "notes", "call", "location"] as const) if ((was[k] || null) !== (now[k] || null)) out[k] = now[k] || null;
  if (!sameContent(was.rows.map(rowKey), now.rows.map(rowKey))) out.rows = now.rows.map(rowKey);
  for (const r of now.rows) {
    const k = rowKey(r), before = had.get(k);
    if (r.kind === "block" && (before?.kind !== "block" || before.name !== r.name)) out[k] = r.name;
    if ((before?.minutes ?? null) !== r.minutes) out[`entry:${k}:minutes`] = r.minutes;
    if ((before?.state ?? "left") !== r.state) out[`entry:${k}:state`] = r.state;
  }
  return out;
}

/**
 * Two orders of one list brought together: what either side added is in it, what either side removed is not, and the
 * order is that of the side that changed it. `clash`: both did, and mine counts.
 */
export function mergeOrder(base: readonly string[], mine: readonly string[], theirs: readonly string[]): { list: string[]; clash: boolean } {
  if (sameContent(theirs, base) || sameContent(mine, theirs)) return { list: [...mine], clash: false };
  if (sameContent(mine, base)) return { list: [...theirs], clash: false };
  const b = new Set(base), m = new Set(mine), t = new Set(theirs);
  const kept = (l: readonly string[]) => l.filter((x) => b.has(x) && m.has(x) && t.has(x)), was = kept(base);
  const iMoved = !sameContent(kept(mine), was), theyMoved = !sameContent(kept(theirs), was);
  const [lead, other, led] = theyMoved && !iMoved ? [theirs, mine, m] : [mine, theirs, t];
  // Gone on the other side stays gone; what is new there comes in after what stands before it there.
  const list = lead.filter((x) => led.has(x) || !b.has(x));
  other.forEach((x, i) => {
    if (b.has(x) || list.includes(x)) return;
    let at = 0;
    for (let k = i - 1; k >= 0; k--) { const j = list.indexOf(other[k]); if (j >= 0) { at = j + 1; break; } }
    list.splice(at, 0, x);
  });
  return { list, clash: iMoved && theyMoved && !sameContent(kept(mine), kept(theirs)) };
}

/** A field that was changed on both sides: what stood there, and what replaced it. */
export interface Overwritten { field: string; theirs: unknown; mine: unknown }
/** Changes against the file as the server has it now: what is left to write, what they replace of others, and those whose row is gone. */
export function mergeFields(server: FieldsFile, changes: Readonly<Record<string, ChangedField>>): { write: Changes; overwritten: Overwritten[]; gone: string[] } {
  const write: Changes = {}, overwritten: Overwritten[] = [], gone: string[] = [];
  for (const [field, c] of Object.entries(changes)) {
    const theirs = fieldOf(server, field);
    if (field === "content" || field === "rows") {
      const { list, clash } = mergeOrder((c.from ?? theirs) as string[], c.to as string[], theirs as string[]);
      if (clash) overwritten.push({ field, theirs, mine: list });
      if (!sameContent(list, theirs)) write[field] = list;
      continue;
    }
    if (sameContent(theirs, c.to)) continue;
    if (c.from !== undefined && !sameContent(theirs, c.from)) overwritten.push({ field, theirs, mine: c.to });
    write[field] = c.to;
  }
  // What a row carries goes with the row.
  if (server.type === "shotlist") {
    const rows = new Set((write.rows ?? fieldOf(server, "rows")) as string[]);
    for (const field of Object.keys(write)) {
      const row = entryOf(field)?.row ?? (field.startsWith("block:") ? field : null);
      if (row !== null && !rows.has(row)) { delete write[field]; gone.push(field); }
    }
    return { write, overwritten: overwritten.filter((o) => !gone.includes(o.field)), gone };
  }
  return { write, overwritten, gone };
}
