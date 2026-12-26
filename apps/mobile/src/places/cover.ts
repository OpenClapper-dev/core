import { itemAt, shotCover, type FrameValues, type Ref } from "@openclapper/model";
import type { FileRec } from "../api";
import type { PicRef } from "./picture";
import { progressionOf } from "./progression";

export const live = (files: ReadonlyMap<string, FileRec>, id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };

/**
 * The picture a shot, set or location is shown by (#426 feedback 4): the first photo, canvas or progression of its
 * content; a progression through its first item and its default frame. `progression` is that progression's id.
 */
export function coverRef(f: FileRec, files: ReadonlyMap<string, FileRec>, frameIds: (id: string) => string[]): { ref: PicRef; def: FrameValues | null; progression: string | null } | null {
  const c = shotCover((f.refs ?? []) as Ref[], (id) => live(files, id)?.type ?? null, (id) => (live(files, id)?.refs ?? []) as Ref[]);
  if (!c) return null;
  if (!c.progression) return { ref: { to: c.to }, def: null, progression: null };
  const a = itemAt(c.data ?? { ms: 1000 }, frameIds(c.to), 0);
  return { ref: { to: c.to, frame: a.frame, move: a.move }, def: progressionOf(live(files, c.progression)).frame, progression: c.progression };
}
