import { curveOf, endOf, lengthOf, type Clip, type TracksBody } from "@openclapper/model";

/**
 * A clip's way over a stage as the native driver plays it (progression.tsx): for each property the points in the whole's
 * time and the values there, with straight lines between them. Pure.
 */
export interface Line { at: number[]; v: number[] }
export interface Motion {
  /** 0 while the clip is not on the stage. */
  opacity: Line;
  /** The middle, in dp from the stage's corner. */
  x: Line; y: Line;
  /** Against the size it is laid out in (`laid`, a clip's size: the largest it gets, so nothing is blown up from fewer pixels). */
  scale: Line; laid: number;
  /** Degrees. */
  rot: Line;
}

/** At least two points, as an interpolation needs; what never changes stays two. */
const line = (points: { at: number; v: number }[]): Line => ({ at: points.map((p) => p.at), v: points.map((p) => p.v) });

/** The motion of a clip on a stage of `w` × `h` dp. `most`: the largest size it may be laid out in (a view's bitmap has limits); past it the picture is enlarged. */
export function motionOf(c: Clip, w: number, h: number, most: number): Motion {
  const curve = <P extends "size" | "rot" | "opacity">(p: P) => curveOf(c, p).map((k) => ({ at: c.at + k.at, v: k.v as number }));
  const place = curveOf(c, "place").map((k) => ({ at: c.at + k.at, v: k.v })), size = curve("size"), laid = Math.min(most, Math.max(...size.map((k) => k.v)));
  const seen = curve("opacity"), on = c.at - 0.5, off = endOf(c) - 0.5;
  // It comes and goes from one moment to the next: two points at one time, half a millisecond before the whole one it holds from.
  const opacity = [{ at: on, v: 0 }, { at: on, v: seen[0].v }, ...seen.slice(1, -1).filter((k) => k.at < off), { at: off, v: seen[seen.length - 1].v }, { at: off, v: 0 }];
  return { opacity: line(opacity), x: line(place.map((k) => ({ at: k.at, v: k.v[0] * w }))), y: line(place.map((k) => ({ at: k.at, v: k.v[1] * h }))), scale: line(size.map((k) => ({ at: k.at, v: k.v / laid }))), laid, rot: line(curve("rot")) };
}

/** How long before a clip appears it is put on the stage unseen, so its picture is read by then. */
export const AHEAD_MS = 3000;
/** The clips to have on the stage at `t`, from the back to the front: those seen and those that come soon; at the end those seen last. */
export function clipsNear(b: Pick<TracksBody, "tracks">, t: number): Clip[] {
  const at = Math.min(t, lengthOf(b) - 1);
  return b.tracks.flatMap((tr) => (tr.hidden ? [] : tr.clips.filter((c) => c.at < at + AHEAD_MS && endOf(c) > at)));
}

/** The clips to step to by their picture: the files on the track at the back that shows any. */
export const stepsOf = (b: Pick<TracksBody, "tracks">): Clip[] => (b.tracks.find((t) => !t.hidden && t.clips.some((c) => c.kind === "file"))?.clips ?? []).filter((c) => c.kind === "file");
