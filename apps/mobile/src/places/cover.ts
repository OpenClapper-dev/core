import { shotCover, type Cover, type Ref } from "@openclapper/model";
import type { FileRec } from "../api";

export const live = (files: ReadonlyMap<string, FileRec>, id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };

/** What a shot, set or location is shown by (#426 feedback 4): the first photo, sketch or progression of its content; a progression through its first item. */
export const coverOf = (f: Pick<FileRec, "refs">, files: ReadonlyMap<string, FileRec>): Cover | null =>
  shotCover((f.refs ?? []) as Ref[], (id) => live(files, id)?.type ?? null, (id) => (live(files, id)?.refs ?? []) as Ref[]);
