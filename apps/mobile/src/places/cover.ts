import { contentRefs, type ContentFile, hasClips, shotCover, type Cover } from "@openclapper/model";
import type { FileRec } from "../api";

export const live = (files: ReadonlyMap<string, FileRec>, id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };

/** What a shot, set or location is shown by (#611): its first progression with something on it (by its stage), else the first photo or sketch of its content; a person by the first photo, the portrait. What lies in the folders of a content counts with it. */
export const coverOf = (f: Pick<FileRec, "refs"> & { id?: string; type?: string }, files: ReadonlyMap<string, FileRec>): Cover | null =>
  shotCover(contentRefs<ContentFile>({ id: "", type: "", ...f }, (id) => files.get(id)), (id) => live(files, id)?.type ?? null, (id) => hasClips(live(files, id)?.body), f.type);
