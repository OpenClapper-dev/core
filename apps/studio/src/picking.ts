import { dragKind, type Dragged } from "@openclapper/design";
import type { FileRec } from "./api";
import { photosOf } from "./collections";
import { FILES } from "./fileOps";
import type { PicRef } from "./shots/picture";

/** What a progression shows and a shot gathers. */
export const PICTURES = ["photo", "canvas"];

/** One picture of a file, dragged out of the Files panel's preview: a frame of a canvas. */
export const PICTURE = dragKind<PicRef>("picture");

/** Files with each collection replaced by its photos, in its order; every file once. A collection is never added itself (docs/features/shots.md). */
export function withPhotos(list: readonly FileRec[], photosIn: (c: FileRec) => readonly FileRec[]): FileRec[] {
  return [...new Map(list.flatMap((f) => (f.type === "collection" ? [...photosIn(f)] : [f])).map((f) => [f.id, f])).values()];
}

/** What a drag brings to a place that takes files of these types: from the Files panel, a Files window or the desktop. */
export function picksIn(d: Dragged, files: ReadonlyMap<string, FileRec>, takes: readonly string[]): PicRef[] {
  const one = PICTURE.in(d);
  if (one) return takes.includes(files.get(one.to)?.type ?? "") ? [one] : [];
  const list = (FILES.in(d) ?? []).map((id) => files.get(id)).filter((f): f is FileRec => !!f && !f.deleted_at);
  if (!list.length) return [];
  let live: FileRec[] | undefined;
  return withPhotos(list, (c) => photosOf(c, live ??= [...files.values()].filter((f) => !f.deleted_at))).filter((f) => takes.includes(f.type)).map((f) => ({ to: f.id }));
}
