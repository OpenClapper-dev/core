// What a clip shows (docs/features/timeline.md): the picture of its file as it is now, a photo cut to a frame, a shot as
// the progression it plays. Pure: the stage, the player, the bars on the tracks and the picture (render.ts) read it alike.
import { compositionBox, EMPTY_VIEW, lengthOf, pictureBox, roomOf, throughFrame, tracksOf, type Clip, type Drawing, type FrameRect, type Placement, type PresetBody, type Rect, type Spot, type TracksBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { readerIn } from "../composition/read";
import { presetsIn } from "../optics";
import { labelOf } from "../props";
import { see, small as thumb, type Seen } from "../shots/picture";
import { playedBy } from "../shots/progression";

/** What the clips are read from. */
export interface World { files: ReadonlyMap<string, FileRec>; presets: ReadonlyMap<string, PresetBody>; /** For a small stage: thumbnails, but for what is shown much larger than it is or by a part of it. */ small?: boolean }
/** `map` holds the files in the recycle bin too, so a clip can say where its file went. */
export const worldOf = (files: readonly FileRec[], map: ReadonlyMap<string, FileRec>): World => ({ files: map, presets: new Map(presetsIn(files).map((p) => [p.id, p.body])) });

export interface Shown {
  /** The file while it is there. */
  file?: FileRec;
  label: string;
  /** Its shape, width over height; a placeholder and a missing file take the stage's. */
  aspect: number;
  src?: string;
  /** A drawing on nothing. */
  clear?: boolean;
  /** A composition: drawn as it is, at its own size. */
  drawing?: Drawing;
  /** The part of a photo that is shown, where it is cut to a frame; `lost`: that frame cannot be shown. */
  crop?: FrameRect; lost?: boolean;
  /** A shot that plays a progression: what is on it, and how long it is. */
  plays?: { file: FileRec; body: TracksBody; ms: number };
  /** There is no picture to show, and why. */
  none?: "placeholder" | "missing" | "empty";
}

/** A picture this many times larger than fits the stage is not sharp from its thumbnail even on a card. */
const LARGE = 2;
export function shownBy(c: Clip, { files, presets, small }: World, stage: number): Shown {
  if (c.kind === "placeholder") return { label: c.name || "Placeholder", aspect: stage, none: "placeholder" };
  if (c.kind === "drawn") return { label: c.name || "", aspect: 1 };
  const f = c.file ? files.get(c.file) : undefined;
  if (!f || f.deleted_at) return { label: f ? `${labelOf(f)} · in the recycle bin` : "Missing file", aspect: stage, none: "missing" };
  const label = labelOf(f), near = !!c.frame || Math.max(c.size, ...(c.keys?.size ?? []).map((k) => k.v)) > LARGE;
  const pic = (seen: Seen) => { const { src, aspect, clear } = small && !near ? thumb(seen) : seen; return { src, aspect, clear }; };
  if (f.type === "shot") {
    const cover = playedBy(c, f, files), of = cover && files.get(cover.to);
    if (!of) return { file: f, label, aspect: stage, none: "empty" };
    if (cover.type !== "progression") return { file: f, label, ...pic(see(of.id, files)) };
    const body = tracksOf(of.body), ms = lengthOf(body);
    return { file: f, label, aspect: body.stage.aspect, plays: { file: of, body, ms }, ...(ms ? {} : { none: "empty" as const }) };
  }
  if (f.type === "composition") { const drawing = readerIn(files).of(f.id); return drawing ? { file: f, label, aspect: see(f.id, files).aspect, clear: true, drawing } : { file: f, label, aspect: stage, none: "missing" }; }
  const seen = see(f.id, files), cut = c.frame && f.photo ? throughFrame(f.photo, c.frame, presets) : null;
  return { file: f, label, ...pic(seen), ...(cut ? { crop: cut.crop, aspect: cut.aspect } : {}), ...(c.frame && !cut ? { lost: true } : {}) };
}
/** The part of its composition a clip shows; one that is missing or empty keeps a place around its middle. Undefined: it shows something else. */
export function viewOf(c: Clip, s: Pick<Shown, "drawing">): Rect | undefined {
  const box = s.drawing && roomOf(s.drawing);
  if (box) return box;
  return s.drawing || c.mid ? [(c.mid?.[0] ?? 0) - EMPTY_VIEW[2] / 2, (c.mid?.[1] ?? 0) - EMPTY_VIEW[3] / 2, EMPTY_VIEW[2], EMPTY_VIEW[3]] : undefined;
}
/** Where a clip's picture stands on the stage, in fractions of it, turned around its middle. */
export function spotOf(c: Clip, s: Pick<Shown, "aspect" | "drawing">, at: Placement, stage: number): Spot & { rot: number } {
  const view = viewOf(c, s);
  return view ? compositionBox(at, view, c.mid, stage) : { ...pictureBox(at, s.aspect, stage), rot: at.rot };
}
/** How far into its progression a shot's clip is; past its end the last picture stays. */
export const playedAt = (c: Clip, plays: NonNullable<Shown["plays"]>, local: number) => Math.min((c.from ?? 0) + local, Math.max(0, plays.ms - 1));

/** The image a clip has on its bar, small. */
export function barPicture(c: Clip, s: Shown, { files }: World): string | undefined {
  if (s.plays) return thumb(see(s.plays.file.id, files)).src;
  if (s.drawing && s.file) return thumb(see(s.file.id, files)).src;
  return c.kind === "file" && s.file ? thumb({ file: s.file.type === "shot" ? undefined : s.file, src: s.src, aspect: 1 }).src : undefined;
}
/** Every image that is needed to play it, so none is fetched on the way. */
export function imagesOf(b: TracksBody, w: World): string[] {
  return [...new Set(b.tracks.flatMap((t) => (t.hidden ? [] : t.clips.flatMap((c) => { const s = shownBy(c, w, 1); return s.plays ? imagesOf(s.plays.body, w) : s.src ? [s.src] : []; }))))];
}
/** What the files on it look like now: another text once one of them changed. */
export const looksOf = (b: TracksBody, w: World): string => b.tracks.flatMap((t) => t.clips.map((c) => { if (c.kind !== "file") return ""; const s = shownBy(c, w, 1); return `${s.src ?? s.none ?? ""}${s.drawing ? JSON.stringify(s.drawing) : ""}${s.aspect}${JSON.stringify(s.crop ?? "")}${s.plays ? `${s.plays.file.id}${s.plays.file.updated_at}(${looksOf(s.plays.body, w)})` : ""}`; })).join("|");
/** Every file that is seen on it, also in what its shots play: when one of them changed, its picture is another. */
export const seenOn = (b: TracksBody, w: World): FileRec[] => b.tracks.flatMap((t) => t.clips.flatMap((c) => { const { file, plays } = shownBy(c, w, 1); return [...(file ? [file] : []), ...(plays ? [plays.file, ...seenOn(plays.body, w)] : [])]; }));
