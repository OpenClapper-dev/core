import type { Dragged } from "@openclapper/design";
import type { FileRec } from "./api";
import { photosOf } from "./collections";
import { FILES } from "./fileOps";

/** What a progression shows and a shot gathers. */
export const PICTURES = ["photo", "sketch"];

/** Files with each collection replaced by its photos, in its order; every file once. A collection is never added itself (docs/features/shots.md). */
export function withPhotos(list: readonly FileRec[], photosIn: (c: FileRec) => readonly FileRec[]): FileRec[] {
  return [...new Map(list.flatMap((f) => (f.type === "collection" ? [...photosIn(f)] : [f])).map((f) => [f.id, f])).values()];
}

/** The files a drag brings to a place that takes files of these types, by id: from the Files panel, a Files window or the desktop. */
export function picksIn(d: Dragged, files: ReadonlyMap<string, FileRec>, takes: readonly string[]): string[] {
  const list = (FILES.in(d) ?? []).map((id) => files.get(id)).filter((f): f is FileRec => !!f && !f.deleted_at);
  if (!list.length) return [];
  let live: FileRec[] | undefined;
  return withPhotos(list, (c) => photosOf(c, live ??= [...files.values()].filter((f) => !f.deleted_at))).filter((f) => takes.includes(f.type)).map((f) => f.id);
}
