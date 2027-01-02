// A shot's progressions and what stands for a shot, as the Studio reads them (docs/features/shots.md). Pure: the shot's
// window, every card and row, the board and the timeline read them the same way.
import { contentRefs, hasClips, shotCover, shotPlays, type Clip, type Cover } from "@openclapper/model";
import type { FileRec } from "../api";

type Files = ReadonlyMap<string, FileRec>;
const live = (files: Files, id: string) => { const x = files.get(id); return x && !x.deleted_at ? x : undefined; };
const typeIn = (files: Files) => (id: string) => live(files, id)?.type ?? null;
const filledIn = (files: Files) => (id: string) => hasClips(live(files, id)?.body);

/** The types that are shown by something of their content. */
const COVERED = ["shot", "set", "location", "person"];

/** The progressions of a shot: the live progression files its content lists, in that order. */
export function progressionsOf(shot: Pick<FileRec, "refs">, files: Files): FileRec[] {
  return (shot.refs ?? []).filter((r) => r.kind === "content").map((r) => live(files, r.to)).filter((x): x is FileRec => x?.type === "progression");
}

/** What a shot, a set or a location is shown by: its first progression with something on it (by its stage), else the first photo or sketch of its content; a person by the first photo, the portrait. What lies in the folders of a content counts with it. */
export const coverOf = (f: FileRec, files: Files): Cover | null =>
  COVERED.includes(f.type) ? shotCover(contentRefs(f, (id) => files.get(id)), typeIn(files), filledIn(files), f.type) : null;

/** What a clip of this shot plays in a timeline. */
export const playedBy = (clip: Pick<Clip, "progression">, shot: FileRec, files: Files): Cover | null => shotPlays(clip.progression, contentRefs(shot, (id) => files.get(id)), typeIn(files), filledIn(files));
