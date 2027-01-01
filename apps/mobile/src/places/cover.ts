import { hasClips, shotCover, type Cover, type Ref } from "@openclapper/model";
import type { FileRec } from "../api";

export const live = (files: ReadonlyMap<string, FileRec>, id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };

/** What a shot, set or location is shown by (#611): its first progression with something on it (by its stage), else the first photo or sketch of its content; a person by the first photo, the portrait. */
export const coverOf = (f: Pick<FileRec, "refs"> & { type?: string }, files: ReadonlyMap<string, FileRec>): Cover | null =>
  shotCover((f.refs ?? []) as Ref[], (id) => live(files, id)?.type ?? null, (id) => hasClips(live(files, id)?.body), f.type);
