// Compositions and templates as the Studio reads them (docs/features/compositions.md): one reader per state of the files,
// so every window, card and picture shares what was worked out.
import { BOARD_UNIT, drawings, holdsComposition, partsShown, roomOf, seated, templateOf, type Drawing, type Drawings, type DrawObject, type TemplateBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { labelOf } from "../props";

export type Files = ReadonlyMap<string, FileRec>;
/** What is placed as a composition: one, or a template, which makes an instance. */
export const PLACES: readonly string[] = ["composition", "template"];
const readers = new WeakMap<object, { shows: string; read: Drawings }>();
/** The reader of these files. */
export function readerIn(files: Files): Drawings {
  let r = readers.get(files);
  const shows = partsShown();
  if (r?.shows !== shows) readers.set(files, r = { shows, read: drawings(files) });
  return r.read;
}
/** Stored objects, each placed composition with the box its original has now. */
export const fitted = (objects: readonly DrawObject[], files: Files, aspect: number): DrawObject[] => objects.map((o) => (o.kind === "file" && o.file ? seated(o, boxIn(o.file, files), aspect) : o));
const boxIn = (id: string, files: Files) => { const d = readerIn(files).of(id); return d && roomOf(d); };
/** A drawing being edited, as whoever places it will see it. */
export function drawingOf(body: Record<string, unknown>, files: Files): Drawing | null {
  const id = "edited", with_ = new Map<string, FileRec>(files);
  with_.set(id, { type: "exposed" in body ? "template" : "composition", body, deleted_at: null } as unknown as FileRec);
  return drawings(with_).of(id);
}

/** How large a drawing is, in px, in words. */
export const sizeText = (d: Drawing | null): string => (d?.box ? `${Math.round(d.box[2] * BOARD_UNIT)} × ${Math.round(d.box[3] * BOARD_UNIT)} px` : "Nothing drawn");
export const templateBody = (f: FileRec): TemplateBody => ({ objects: [], exposed: [], ...(f.body as Partial<TemplateBody> | undefined) });
/** The instances of a template, by name. */
export const instancesOf = (template: string, files: Iterable<FileRec>): FileRec[] =>
  [...files].filter((f) => !f.deleted_at && templateOf(f) === template).sort((a, b) => labelOf(a).localeCompare(labelOf(b), undefined, { numeric: true, sensitivity: "base" }));
/** The files a composition is placed in: drawings, boards, and the progressions and timelines that show it. */
export const placesOf = (id: string, files: Iterable<FileRec>): FileRec[] => [...files].filter((f) => !f.deleted_at && f.id !== id && (f.refs ?? []).some((r) => r.to === id && (r.kind === "placed" || r.kind === "clip")));
/** Why a composition or a template cannot be placed in this one, in words; null: it can. */
export function circleIn(f: FileRec, host: FileRec, files: Files): string | null {
  if (f.id === host.id) return `“${labelOf(host)}” cannot be placed in itself`;
  return holdsComposition(f.id, host.id, files) ? `“${labelOf(f)}” holds “${labelOf(host)}”, so it cannot be used in it` : null;
}
/** The next free name of an instance: "Car 4". */
export function instanceName(template: FileRec, files: Iterable<FileRec>): string {
  const base = template.name.slice(0, 110), taken = new Set([...files].filter((f) => f.type === "composition" && !f.deleted_at).map((f) => f.name));
  for (let n = 1; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}
