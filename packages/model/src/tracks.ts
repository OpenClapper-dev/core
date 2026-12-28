/**
 * Things over time on a stage (docs/features/timeline.md, #611): the one model of a shot's progression and a project's
 * timeline. A stage with an aspect ratio, tracks (the first is behind, the last in front), and on each track clips with a
 * start and a length that never overlap. A clip shows a file (a photo, a sketch, a composition, in a timeline also a whole shot), one
 * drawn object kept in the clip, or, in a timeline, a placeholder. Where it stands (position, size, rotation, opacity)
 * is one value each, or keyframes. Pure: the Worker checks with it, the Studio edits and plays, the phone plays.
 */
import type { Ref } from "./files.ts";
import { TEXT_SIZE } from "./drawing.ts";
import { BOARD_UNIT } from "./board.ts";
import { everything, MARK_ON_PAPER, roomOf, seat, type Drawing, type Marking, type Spot, type Rect } from "./composition.ts";
import { drawObjectError, keptColoursError, type DrawObject } from "./objects.ts";
import type { Colour } from "./properties.ts";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_ID = /^[a-z0-9_-]{1,40}$/i;
const colourOk = (c: unknown) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 8) || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const int = (v: unknown, min: number, max: number) => num(v, min, max) && Number.isInteger(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const MAX_TRACKS = 30;
/** On all tracks together. */
export const MAX_CLIPS = 500;
/** Of one property of one clip. */
export const MAX_KEYFRAMES = 200;
const MAX_POINTS = 100_000;
/** A clip lasts between a tenth of a second and an hour. */
export const CLIP_MS = { min: 100, max: 3_600_000 } as const;
/** The latest a clip may start, and how far from its clip's start a keyframe may lie. */
const LATEST = 36_000_000;
/** How long a new clip lasts when the account does not say otherwise. */
export const DEFAULT_CLIP_MS = 2000;
export const STAGE_ASPECT = 16 / 9;
/** How wide a stage is in px of what is drawn: a composition px for px (#616). */
export const STAGE_PX = 1920;
/** A clip's size: 1 is a picture that fits the stage whole, or an object or a composition as it was drawn. */
export const CLIP_SIZE = { min: 0.01, max: 50 } as const;
/** How far from the stage's corner a clip's middle may lie, in stages. */
const REACH = 10;

/** What can have keyframes: the middle's position, the size, the rotation, the opacity. */
export const KEY_PROPS = ["place", "size", "rot", "opacity"] as const;
export type KeyProp = (typeof KEY_PROPS)[number];
type KeyValue<P extends KeyProp> = P extends "place" ? [number, number] : number;
/** A value at a time (ms from the clip's start; outside the clip where an edge was pulled over it). `hold`: it stays until the next one and jumps; else it goes there smoothly. */
export interface Keyframe<P extends KeyProp = KeyProp> { at: number; v: KeyValue<P>; hold?: true }
export type Keyframes = { [P in KeyProp]?: Keyframe<P>[] };
/** Where a clip stands at one moment: its middle in fractions of the stage, its size, degrees, 0..1. */
export interface Placement { x: number; y: number; size: number; rot: number; opacity: number }

/** An object of the drawing module as a clip keeps it: what it looks like. Where it is and how see-through is the clip's. */
export type Drawn = Pick<DrawObject, "kind" | "w" | "h" | "pts" | "stroke" | "fill" | "width" | "text" | "icon" | "path" | "solid" | "size" | "lines" | "pen" | "keepRatio">;
const DRAWN_KEYS = ["kind", "w", "h", "pts", "stroke", "fill", "width", "text", "icon", "path", "solid", "size", "lines", "pen", "keepRatio"] as const;
const DRAWN_KINDS: readonly unknown[] = ["pen", "line", "arrow", "rect", "ellipse", "text", "stencil"];

export interface Chapter { title: string; color: Colour }
export interface Clip extends Placement {
  id: string;
  kind: "file" | "drawn" | "placeholder";
  /** Where it starts and how long it lasts, in ms. */
  at: number; ms: number;
  /** What a drawn object or a placeholder is called. */
  name?: string;
  /** The file it shows; null: that file is gone for good. */
  file?: string | null;
  /** A photo cut to one of its frames (framing.ts, `throughFrame`). */
  frame?: string;
  /** A composition: the point of its plane that stands at the clip's position and that it turns around, so it stays where it is when its original grows. */
  mid?: [number, number];
  /** A composition without what extensions put on it (its lights). Absent: they are shown. */
  bare?: true;
  /** The shot's progression it plays (absent: what the shot is shown by), and how far into it the clip starts, in ms. */
  progression?: string; from?: number;
  drawn?: Drawn;
  keys?: Keyframes;
  /** A chapter of the timeline starts with this clip. */
  chapter?: Chapter;
}
/** One layer of the stage: its clips by time, never overlapping. */
export interface Track { id: string; name: string; hidden?: true; locked?: true; clips: Clip[] }
export interface TracksBody {
  stage: { aspect: number; color: Colour };
  /** From the back to the front. */
  tracks: Track[];
  /** Colours of one's own used on it, newest first. */
  colours?: string[];
}
export type TracksKind = "progression" | "timeline";

export const emptyTracks = (aspect = STAGE_ASPECT): TracksBody => ({ stage: { aspect, color: "#000000" }, tracks: [{ id: "t1", name: "Track 1", clips: [] }] });
/** A stored body, whatever it lacks. */
export const tracksOf = (body: unknown): TracksBody => ({ ...emptyTracks(), ...(isObj(body) ? (body as Partial<TracksBody>) : {}) });
export const allClips = (b: Pick<TracksBody, "tracks">): Clip[] => b.tracks.flatMap((t) => t.clips);
/** Whether there is anything on it. */
export const hasClips = (body: unknown): boolean => isObj(body) && Array.isArray(body.tracks) && (body.tracks as Track[]).some((t) => t.clips.length > 0);

/** A clip that shows a file, whole and in the middle. */
export const fileClip = (id: string, file: string, at: number, ms: number): Clip => ({ id, kind: "file", file, at, ms, x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 1 });
export const placeholderClip = (id: string, name: string, at: number, ms: number): Clip => ({ id, kind: "placeholder", name, at, ms, x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 1 });
/** What an object looks like, without where it is. */
export const drawnOf = (o: DrawObject): Drawn => Object.fromEntries(DRAWN_KEYS.flatMap((k) => (o[k] === undefined ? [] : [[k, o[k]]]))) as unknown as Drawn;
/** An object of the drawing module as a clip. */
export const drawnClip = (o: DrawObject, at: number, ms: number): Clip => ({ id: o.id, kind: "drawn", ...(o.name ? { name: o.name } : {}), at, ms, x: o.x + o.w / 2, y: o.y + o.h / 2, size: 1, rot: o.rot ?? 0, opacity: o.opacity, drawn: drawnOf(o) });

// ---------- What a body may hold ----------

function keysError(keys: unknown): string | null {
  if (!isObj(keys)) return "keyframes are lists by property";
  for (const [prop, list] of Object.entries(keys)) {
    if (!(KEY_PROPS as readonly string[]).includes(prop)) return `"${prop}" has no keyframes`;
    if (!Array.isArray(list) || !list.length || list.length > MAX_KEYFRAMES) return `a property has 1 to ${MAX_KEYFRAMES} keyframes, or none at all`;
    let last = -Infinity;
    for (const k of list as unknown[]) {
      if (!isObj(k) || !int(k.at, -LATEST, LATEST) || (k.at as number) <= last || !(k.hold === undefined || k.hold === true) || Object.keys(k).some((x) => !["at", "v", "hold"].includes(x))) return "keyframes have a time each, one after the other, and may hold";
      last = k.at as number;
      const e = prop === "place" ? (Array.isArray(k.v) && k.v.length === 2 ? placeError({ place: k.v }) : "a position is two numbers") : placeError({ [prop]: k.v });
      if (e) return e;
    }
  }
  return null;
}
function placeError(p: { place?: unknown[]; size?: unknown; rot?: unknown; opacity?: unknown }): string | null {
  if ("place" in p && !p.place!.every((v) => num(v, -REACH, REACH))) return "a clip's position is its middle, in fractions of the stage";
  if ("size" in p && !num(p.size, CLIP_SIZE.min, CLIP_SIZE.max)) return `a clip's size is ${CLIP_SIZE.min} to ${CLIP_SIZE.max}`;
  if ("rot" in p && !num(p.rot, -36_000, 36_000)) return "a clip's rotation is degrees";
  return "opacity" in p && !num(p.opacity, 0, 1) ? "a clip's opacity is 0 to 1" : null;
}

const CLIP_KEYS: Record<Clip["kind"], readonly string[]> = { file: ["file", "frame", "mid", "bare", "progression", "from"], drawn: ["name", "drawn"], placeholder: ["name"] };
const ANY_KEYS = ["id", "kind", "at", "ms", "x", "y", "size", "rot", "opacity", "keys", "chapter"];
function clipError(what: TracksKind, c: unknown, ids: Set<string>): string | null {
  if (!isObj(c)) return "a clip is an object";
  if (typeof c.id !== "string" || !LOCAL_ID.test(c.id) || ids.has(c.id)) return "each clip has its own id";
  ids.add(c.id);
  if (typeof c.kind !== "string" || !Object.hasOwn(CLIP_KEYS, c.kind)) return "a clip shows a file, a drawn object or a placeholder";
  for (const k of Object.keys(c)) if (!ANY_KEYS.includes(k) && !CLIP_KEYS[c.kind as Clip["kind"]].includes(k)) return `a clip of a ${c.kind} has no "${k}"`;
  if (what === "progression" && (c.kind === "placeholder" || ["chapter", "progression", "from"].some((k) => c[k] !== undefined))) return "placeholders, chapters and shots are a timeline's";
  if (!int(c.at, 0, LATEST) || !int(c.ms, CLIP_MS.min, CLIP_MS.max)) return `a clip starts at 0 or later and lasts between ${CLIP_MS.min} ms and an hour`;
  if (c.name !== undefined && (typeof c.name !== "string" || c.name.length > 200)) return "a clip's name is at most 200 characters";
  const e = placeError({ place: [c.x, c.y], size: c.size, rot: c.rot, opacity: c.opacity }) ?? (c.keys === undefined ? null : keysError(c.keys));
  if (e) return e;
  if (c.chapter !== undefined) {
    const m = c.chapter;
    if (!isObj(m) || typeof m.title !== "string" || m.title.length > 120 || !colourOk(m.color) || Object.keys(m).length !== 2) return "a chapter has a title (at most 120 characters) and a colour";
  }
  if (c.kind === "file") {
    if (!(c.file === null || (typeof c.file === "string" && UUID.test(c.file)))) return "a clip shows a file, or none when it is gone";
    if (c.frame !== undefined && (typeof c.frame !== "string" || !LOCAL_ID.test(c.frame))) return "a photo is shown through one of its frames";
    if (c.mid !== undefined && !(Array.isArray(c.mid) && c.mid.length === 2 && c.mid.every((v) => num(v, -4000, 4000)))) return "a composition stands by a point of its plane";
    if (c.bare !== undefined && c.bare !== true) return "bare is yes or left out";
    if (c.progression !== undefined && (typeof c.progression !== "string" || !UUID.test(c.progression))) return "a shot's clip names a progression";
    if (c.from !== undefined && !int(c.from, 0, LATEST)) return "a shot's clip starts at 0 or later in its progression";
  }
  if (c.kind === "drawn") {
    const d = c.drawn;
    if (!isObj(d) || !DRAWN_KINDS.includes(d.kind)) return "a drawn clip has an object of the drawing tools";
    for (const k of Object.keys(d)) if (!(DRAWN_KEYS as readonly string[]).includes(k)) return `a clip's drawn object has no "${k}"`;
    return drawObjectError({ ...d, id: c.id, name: "", x: 0, y: 0, opacity: 1, visible: true, locked: false }, new Set(), new Set());
  }
  return null;
}

/** Null when the body and the references of a progression or a timeline are valid. */
export function tracksError(what: TracksKind, b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(b)) if (!["stage", "tracks", "colours"].includes(k)) return `a ${what} has no "${k}"`;
  const s = b.stage;
  if (!isObj(s) || Object.keys(s).length !== 2 || !num(s.aspect, 0.1, 10) || !colourOk(s.color)) return "a stage has an aspect ratio and a colour";
  if (!Array.isArray(b.tracks) || !b.tracks.length || b.tracks.length > MAX_TRACKS) return `a ${what} has 1 to ${MAX_TRACKS} tracks`;
  const tracks = new Set<string>(), clips = new Set<string>();
  let points = 0;
  for (const t of b.tracks as unknown[]) {
    if (!isObj(t) || typeof t.id !== "string" || !LOCAL_ID.test(t.id) || tracks.has(t.id)) return "each track has its own id";
    tracks.add(t.id);
    for (const k of Object.keys(t)) if (!["id", "name", "hidden", "locked", "clips"].includes(k)) return `a track has no "${k}"`;
    if (typeof t.name !== "string" || !t.name.trim() || t.name.length > 80) return "a track has a name of at most 80 characters";
    if (![t.hidden, t.locked].every((v) => v === undefined || v === true)) return "a track is hidden or locked, or says nothing";
    if (!Array.isArray(t.clips)) return "a track has clips";
    let end = 0;
    for (const c of t.clips as unknown[]) {
      const e = clipError(what, c, clips);
      if (e) return e;
      if ((c as Clip).at < end) return "the clips of a track follow each other and do not overlap";
      end = endOf(c as Clip);
      points += ((c as Clip).drawn?.pts?.length ?? 0) / 2;
    }
  }
  if (clips.size > MAX_CLIPS) return `at most ${MAX_CLIPS} clips`;
  if (points > MAX_POINTS) return `at most ${MAX_POINTS} points in all`;
  if (b.colours !== undefined) { const e = keptColoursError(b.colours); if (e) return e; }
  const want = tracksRefs(b as unknown as TracksBody);
  if (refs.length !== want.length || refs.some((r, i) => r.kind !== want[i].kind || r.to !== want[i].to || r.data != null)) return "the references are the files of the clips, each once, then the progressions they name";
  return null;
}

/** The references a body implies: a "clip" for each file shown, once, from the back track to the front one, then a "target" for each progression a clip names. */
export function tracksRefs(b: Pick<TracksBody, "tracks">): Ref[] {
  const clips = allClips(b), once = (list: (string | null | undefined)[]) => [...new Set(list.flatMap((x) => (x ? [x.toLowerCase()] : [])))];
  return [...once(clips.map((c) => c.file)).map((to): Ref => ({ kind: "clip", to })), ...once(clips.map((c) => c.progression)).map((to): Ref => ({ kind: "target", to }))];
}
const eachClip = (b: Record<string, unknown>, fn: (c: Clip) => Clip): Record<string, unknown> => ({ ...b, tracks: ((b.tracks as Track[] | undefined) ?? []).map((t) => ({ ...t, clips: t.clips.map(fn) })) });
/** A copy's body: files that were copied along are the copies. */
export const remapTracks = (b: Record<string, unknown>, ids: ReadonlyMap<string, string>) =>
  eachClip(b, (c) => ({ ...c, ...(c.file ? { file: ids.get(c.file.toLowerCase()) ?? c.file } : {}), ...(c.progression ? { progression: ids.get(c.progression.toLowerCase()) ?? c.progression } : {}) }));
/** The body with these files gone: a clip keeps its place and says so; one whose progression is gone plays what its shot is shown by. */
export const forgetInTracks = (b: Record<string, unknown>, gone: ReadonlySet<string>) =>
  eachClip(b, (c) => { const { progression, ...rest } = c; return { ...rest, ...(progression && !gone.has(progression.toLowerCase()) ? { progression } : {}), ...(c.file && gone.has(c.file.toLowerCase()) ? { file: null } : {}) }; });

/** Null when a master timeline (a project's order of timelines) is valid. */
export function masterError(v: unknown): string | null {
  if (!Array.isArray(v) || v.length > MAX_CLIPS) return `the master timeline is a list of at most ${MAX_CLIPS} timelines`;
  if (!v.every((x) => typeof x === "string" && UUID.test(x))) return "the master timeline lists timelines by id";
  return new Set(v.map((x: string) => x.toLowerCase())).size !== v.length ? "a timeline is in the master timeline once" : null;
}

// ---------- The stage at a time ----------

export const endOf = (c: Pick<Clip, "at" | "ms">) => c.at + c.ms;
/** How long it all lasts: to the end of the last clip. */
export const lengthOf = (b: Pick<TracksBody, "tracks">): number => Math.max(0, ...b.tracks.map((t) => (t.clips.length ? endOf(t.clips[t.clips.length - 1]) : 0)));

/** From 0 to 1, slow at both ends: the one way a value goes smoothly. */
const ease = (k: number) => k * k * (3 - 2 * k);
function between<P extends KeyProp>(list: readonly Keyframe<P>[], at: number): KeyValue<P> {
  const next = list.findIndex((k) => k.at > at);
  if (next === 0) return list[0].v;
  const a = list[(next < 0 ? list.length : next) - 1];
  if (next < 0 || a.hold) return a.v;
  const b = list[next], k = ease((at - a.at) / (b.at - a.at)), mix = (x: number, y: number) => x + (y - x) * k;
  return (Array.isArray(a.v) ? a.v.map((x, i) => mix(x, (b.v as number[])[i])) : mix(a.v as number, b.v as number)) as KeyValue<P>;
}
/** One property of a clip, `at` ms after its start. */
export function valueAt<P extends KeyProp>(c: Clip, prop: P, at: number): KeyValue<P> {
  const list = c.keys?.[prop] as Keyframe<P>[] | undefined;
  return list?.length ? between(list, at) : ((prop === "place" ? [c.x, c.y] : c[prop as "size"]) as KeyValue<P>);
}
/** Where a clip stands, `at` ms after its start. */
export function placementAt(c: Clip, at: number): Placement {
  const [x, y] = valueAt(c, "place", at);
  return { x, y, size: valueAt(c, "size", at), rot: valueAt(c, "rot", at), opacity: valueAt(c, "opacity", at) };
}

/** A clip on the stage: `track` counts from the back, `local` is how far into the clip it is. */
export interface OnStage { clip: Clip; track: number; local: number; at: Placement }
/**
 * What is on the stage at `t`, from the back to the front. At the end (and after it) what is seen last. `ending`: where
 * clips meet, those that end there, at their very last moment, instead of those that begin.
 */
export function stageAt(b: Pick<TracksBody, "tracks">, t: number, ending = false): OnStage[] {
  const at = clamp(t, 0, ending ? lengthOf(b) : Math.max(0, lengthOf(b) - 1));
  return b.tracks.flatMap((tr, track) => {
    const clip = tr.hidden ? undefined : tr.clips.find((c) => (ending ? at > c.at && at <= endOf(c) : at >= c.at && at < endOf(c)));
    return clip ? [{ clip, track, local: at - clip.at, at: placementAt(clip, at - clip.at) }] : [];
  });
}
/**
 * Where one of these clips (the selected ones) ends, if the playhead stands there: its last moment is what is looked at,
 * so the end of a push-in is seen while it is set. Null when one of them is on at `t` anyway. `near`: how far past the end still counts,
 * for an end that lies between two steps of the playhead.
 */
export function endingAt(b: Pick<TracksBody, "tracks">, t: number, ids: readonly string[], near = 0): number | null {
  const list = allClips(b).filter((c) => ids.includes(c.id));
  return list.some((c) => t >= c.at && t < endOf(c)) ? null : list.map(endOf).find((end) => t >= end && t - end <= near) ?? null;
}
/** The moment that stands for it all: the start, or, where nothing is seen there yet (it fades in), the first one that shows something. */
export function coverTime(b: Pick<TracksBody, "tracks">): number {
  const seen = (t: number) => stageAt(b, t).some((s) => s.at.opacity > 0.02);
  if (seen(0)) return 0;
  const times = b.tracks.flatMap((t) => (t.hidden ? [] : t.clips.flatMap((c) => [c.at, ...(c.keys?.opacity ?? []).map((k) => clamp(c.at + k.at, c.at, endOf(c) - 1))])));
  return [...new Set(times)].sort((x, y) => x - y).find(seen) ?? 0;
}

/** The next start or end of a clip after `t`, or the one before it; undefined: there is none. */
export function edgeFrom(b: Pick<TracksBody, "tracks">, t: number, way: 1 | -1): number | undefined {
  const all = [0, ...allClips(b).flatMap((c) => [c.at, endOf(c)])].sort((x, y) => x - y);
  return way > 0 ? all.find((x) => x > t + 1) : all.filter((x) => x < t - 1).at(-1);
}

/** Between two keyframes that go smoothly: this many straight pieces, too short to be told from the curve. */
const PIECES = 24;
/**
 * How a property goes while its clip lasts, as points in time with straight lines between them: for an animation that
 * runs without asking `placementAt` for every picture (the phone's). A jump is two points at one time, half a millisecond
 * early: times are whole, and at that time the new value holds already.
 */
export function curveOf<P extends KeyProp>(c: Clip, prop: P): { at: number; v: KeyValue<P> }[] {
  const list = keysOf(c, prop), out: { at: number; v: KeyValue<P> }[] = [];
  const cuts = [...new Set([0, ...list.map((k) => k.at).filter((at) => at > 0 && at < c.ms), c.ms])];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1], from = list.filter((k) => k.at <= a).at(-1), moves = !!from && !from.hold && list.some((k) => k.at > a);
    const start = i && list.filter((k) => k.at < a).at(-1)?.hold ? a - 0.5 : a, n = moves ? PIECES : 1;
    for (let k = 0; k < n; k++) out.push({ at: k ? a + ((b - a) * k) / n : start, v: valueAt(c, prop, a + ((b - a) * k) / n) });
    out.push({ at: !moves && from?.hold && b < c.ms ? b - 0.5 : b, v: moves ? valueAt(c, prop, b) : valueAt(c, prop, a) });
  }
  return out;
}

/** The theme a stage has whatever the page's is: dark, unless its colour is a light one of one's own. */
export function stageTheme(c: Colour): "light" | "dark" {
  if (typeof c !== "string") return "dark";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "light" : "dark";
}

/** The box of a picture on a stage, in fractions of it: at size 1 as large as fits whole, whatever its shape. */
export function pictureBox(p: Pick<Placement, "x" | "y" | "size">, picture: number, stage: number): { x: number; y: number; w: number; h: number } {
  const w = Math.min(1, picture / stage) * p.size, h = Math.min(1, stage / picture) * p.size;
  return { x: p.x - w / 2, y: p.y - h / 2, w, h };
}
/** Where the box of a composition stands on a stage, in fractions of it: `mid`, the point of its plane at the clip's position (absent: its middle). */
export function compositionBox(p: Omit<Placement, "opacity">, box: Rect, mid: Clip["mid"], stage: number): Spot & { rot: number } {
  const k = (p.size * BOARD_UNIT) / STAGE_PX, [mx, my] = mid ?? middleOf(box), r = (p.rot * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  const dx = (box[0] + box[2] / 2 - mx) * k, dy = (box[1] + box[3] / 2 - my) * k, w = box[2] * k, h = box[3] * k * stage;
  return { x: p.x + dx * cos - dy * sin - w / 2, y: p.y + (dx * sin + dy * cos) * stage - h / 2, w, h, rot: p.rot };
}
/** The other way round: the position of a clip whose composition's box stands there. */
export function positionOf(at: Spot, box: Rect, mid: Clip["mid"], stage: number): [number, number] {
  const k = at.w / box[2], [mx, my] = mid ?? middleOf(box), r = ((at.rot ?? 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r), dx = (mx - box[0] - box[2] / 2) * k, dy = (my - box[1] - box[3] / 2) * k;
  return [at.x + at.w / 2 + dx * cos - dy * sin, at.y + at.h / 2 + (dx * sin + dy * cos) * stage];
}
export const middleOf = (box: Rect): [number, number] => [box[0] + box[2] / 2, box[1] + box[3] / 2];
/** The size at which a composition fits the stage whole, or covers it. */
export const compositionSize = (box: Rect, stage: number, how: "fit" | "fill"): number => { const w = (box[2] * BOARD_UNIT) / STAGE_PX, h = (box[3] * BOARD_UNIT * stage) / STAGE_PX; return clamp(1 / (how === "fit" ? Math.max(w, h) : Math.min(w, h)), CLIP_SIZE.min, CLIP_SIZE.max); };

/** How the marks on a composition's clip are drawn: names keep their size on the stage at the clip's own size; null: hidden. */
export const markingOf = (c: Pick<Clip, "bare" | "size" | "rot">): Marking | null => (c.bare ? null : { letters: (MARK_ON_PAPER * STAGE_PX) / BOARD_UNIT / c.size, turn: c.rot });

/** Between two keyframes of a turn, so many steps: the way of a part around the middle, in straight pieces. */
const TURN_STEPS = 6;
/**
 * A composition's clip taken apart (#616): a clip for each thing drawn in it, from the back to the front, at the same time and with the same keyframes, each
 * where it stood. What it moves, sizes and turns by the keyframes of the whole is worked out for each: a position at every keyframe, and between those of a turn.
 */
export function detachClip(c: Clip, d: Drawing, stage: number, newId: () => string): Clip[] {
  const box = roomOf(d);
  if (!box) return [];
  const [mx, my] = c.mid ?? middleOf(box), unit = BOARD_UNIT / STAGE_PX, whole: Spot = { x: 0, y: 0, w: box[2] * unit, h: box[3] * unit * stage };
  const place = c.keys?.place ?? [], size = c.keys?.size ?? [], rot = c.keys?.rot ?? [], own = [...place, ...size, ...rot].map((k) => k.at), times = new Set(own);
  rot.forEach((k, i) => { const n = rot[i + 1]; if (n && !k.hold && n.v !== k.v) for (let s = 1; s < TURN_STEPS; s++) times.add(Math.round(k.at + ((n.at - k.at) * s) / TURN_STEPS)); });
  // What jumps at the end of a hold does so within a millisecond, also while something else goes on smoothly.
  for (const l of [place, size, rot] as { at: number; hold?: true }[][]) l.forEach((k, i) => { if (k.hold && l[i + 1]) times.add(l[i + 1].at - 1); });
  const at = [...times].sort((x, y) => x - y).slice(0, MAX_KEYFRAMES);
  /** Whether everything stands still from here to the next keyframe. */
  const still = (t: number) => ([place, size, rot] as { at: number; hold?: true }[][]).every((l) => { const k = l.filter((x) => x.at <= t).at(-1); return !k || !!k.hold || !l.some((x) => x.at > t); });
  return everything(d, markingOf(c)).filter((o) => o.kind !== "file").map((o): Clip => {
    const s = seat(o, box, whole, stage), dx = (o.x + o.w / 2 - mx) * unit, dy = (o.y + o.h / 2 - my) * unit;
    const spot = (p: Placement): [number, number] => { const r = (p.rot * Math.PI) / 180, x = dx * p.size, y = dy * p.size; return [p.x + x * Math.cos(r) - y * Math.sin(r), p.y + (x * Math.sin(r) + y * Math.cos(r)) * stage]; };
    const [x, y] = spot(c), turn = o.rot ?? 0, keys: Keyframes = {
      ...(at.length ? { place: at.map((t) => ({ at: t, v: spot(placementAt(c, t)), ...(still(t) ? { hold: true as const } : {}) })) } : {}),
      ...(size.length ? { size } : {}), ...(rot.length ? { rot: rot.map((k) => ({ ...k, v: k.v + turn })) } : {}),
      ...(c.keys?.opacity ? { opacity: c.keys.opacity.map((k) => ({ ...k, v: k.v * o.opacity })) } : {}),
    };
    return { id: newId(), kind: "drawn", ...(o.name ? { name: o.name } : {}), at: c.at, ms: c.ms, x, y, size: c.size, rot: c.rot + turn, opacity: c.opacity * o.opacity, drawn: drawnOf(s), ...(Object.keys(keys).length ? { keys } : {}) };
  });
}
/** The size at which a picture covers the whole stage. */
export const coverSize = (picture: number, stage: number) => Math.max(picture / stage, stage / picture);
/** A drawn clip as an object of the drawing module, where it stands; its lines and letters grow with it. */
export function shapeAt(c: Clip, p: Placement): DrawObject {
  const d = c.drawn!, k = p.size, w = d.w * k, h = d.h * k;
  return { ...d, id: c.id, name: c.name ?? "", x: p.x - w / 2, y: p.y - h / 2, w, h, width: d.width * k, ...(d.kind === "text" ? { size: (d.size ?? TEXT_SIZE) * k } : {}), rot: p.rot, opacity: p.opacity, visible: true, locked: false };
}

/** The chapters: each from its clip to the next one's, or to the end. */
export function chaptersOf(b: Pick<TracksBody, "tracks">): (Chapter & { clip: string; at: number; ms: number })[] {
  const marks = allClips(b).filter((c) => c.chapter).sort((x, y) => x.at - y.at), end = lengthOf(b);
  return marks.map((c, i) => ({ ...c.chapter!, clip: c.id, at: c.at, ms: (marks[i + 1]?.at ?? end) - c.at }));
}

// ---------- Clips in time ----------
// `together`: clips that touch are a sequence. What leaves it closes the gap, what is put into it makes room, and a clip
// that gets longer or shorter takes along what follows it. What lies over a clip goes where that one goes (`carried`).
// Without it nothing moves but the clip itself.

/** The clips after one that ended at `was` and ends at `now`: those that touched it stay with it, the others only make room. */
function follow(list: readonly Clip[], was: number, now: number): Clip[] {
  return list.map((c) => { const at = c.at === was ? now : Math.max(c.at, now); was = endOf(c); now = at + c.ms; return at === c.at ? c : { ...c, at }; });
}
/** A track's clips without some of them, closed up. */
function without(list: readonly Clip[], ids: ReadonlySet<string>, together: boolean): Clip[] {
  if (!together) return list.filter((c) => !ids.has(c.id));
  let was = -1, now = -1;
  return list.flatMap((c) => { const at = c.at === was ? now : c.at; was = endOf(c); now = ids.has(c.id) ? at : at + c.ms; return ids.has(c.id) ? [] : [at === c.at ? c : { ...c, at }]; });
}
/** Clips put on a track as one block that starts as near to `want` as it can. */
function put(list: readonly Clip[], block: readonly Clip[], want: number, together: boolean): Clip[] {
  if (!block.length) return [...list];
  const from = block[0].at, span = endOf(block[block.length - 1]) - from;
  let s = Math.max(0, want);
  if (together) {
    const under = list.find((c) => c.at < s && s < endOf(c));
    if (under) s = s < under.at + under.ms / 2 ? under.at : endOf(under);
  } else {
    const spots = [...list.map((c, i) => ({ lo: i ? endOf(list[i - 1]) : 0, hi: c.at })), { lo: list.length ? endOf(list[list.length - 1]) : 0, hi: Infinity }].filter((g) => g.hi - g.lo >= span);
    s = spots.map((g) => clamp(s, g.lo, g.hi - span)).sort((a, b) => Math.abs(a - s) - Math.abs(b - s))[0];
  }
  const made = block.map((c) => ({ ...c, at: c.at - from + s }));
  return [...list.filter((c) => c.at < s), ...made, ...follow(list.filter((c) => c.at >= s), -1, s + span)];
}
/** The body with other clips on its tracks; the same body when none changed. */
function withTracks<B extends TracksBody>(b: B, fn: (t: Track, i: number) => Clip[]): B {
  const tracks = b.tracks.map((t, i) => { const clips = fn(t, i); return clips === t.clips ? t : { ...t, clips }; });
  return tracks.every((t, i) => t === b.tracks[i]) ? b : { ...b, tracks };
}
/**
 * With `together`, after a change of some tracks: the clips on the other tracks in front of them stay over what they lay
 * over, so a text is still on its photo when one before it got longer, left or came in. A clip lies over the one that is under
 * its start, on the nearest changed track behind. Where two would overlap then, the later one waits for the earlier.
 */
function carried<B extends TracksBody>(was: B, now: B): B {
  if (now === was) return was;
  const changed = was.tracks.flatMap((t, i) => (now.tracks[i].clips === t.clips ? [] : [i])), at = new Map(allClips(now).map((c) => [c.id, c.at]));
  return withTracks(now, (t, j) => {
    if (t.locked || changed.includes(j)) return t.clips;
    const by = (c: Clip) => { for (const i of changed.filter((k) => k < j).reverse()) { const under = was.tracks[i].clips.find((x) => x.at <= c.at && c.at < endOf(x)); if (under) return (at.get(under.id) ?? under.at) - under.at; } return 0; };
    const moved = t.clips.map((c) => { const d = by(c); return d ? { ...c, at: Math.max(0, c.at + d) } : c; });
    return moved.every((c, i) => c === t.clips[i]) ? t.clips : follow(moved.sort((a, b) => a.at - b.at), -1, 0);
  });
}
/** The track a clip is on, by its place from the back; -1: none. */
export const trackOf = (b: Pick<TracksBody, "tracks">, clip: string) => b.tracks.findIndex((t) => t.clips.some((c) => c.id === clip));
export const clipOf = (b: Pick<TracksBody, "tracks">, clip: string) => allClips(b).find((c) => c.id === clip);
export const patchClip = <B extends TracksBody>(b: B, id: string, fn: (c: Clip) => Clip): B => withTracks(b, (t) => (t.clips.some((c) => c.id === id) ? t.clips.map((c) => (c.id === id ? fn(c) : c)) : t.clips));

/** New clips on one track, in their order and with the gaps they have, from `at` on. */
export const insertClips = <B extends TracksBody>(b: B, track: number, clips: readonly Clip[], at: number, together = true): B => { const out = withTracks(b, (t, i) => (i === track ? put(t.clips, clips, at, together) : t.clips)); return together ? carried(b, out) : out; };
/** Clips of these lengths one after the other, for `insertClips`. */
export function inSequence(clips: readonly Clip[]): Clip[] { let at = 0; return clips.map((c) => { const n = { ...c, at }; at += c.ms; return n; }); }
export function removeClips<B extends TracksBody>(b: B, ids: readonly string[], together = true): B {
  const gone = new Set(ids);
  const out = withTracks(b, (t) => (t.clips.some((c) => gone.has(c.id)) ? without(t.clips, gone, together) : t.clips));
  return together ? carried(b, out) : out;
}
/** Clips moved in time and by whole tracks, with their distances kept; never before the start, nor onto a locked track. */
export function moveClips<B extends TracksBody>(b: B, ids: readonly string[], by: number, tracks = 0, together = true): B {
  const on = new Set(ids), moving = b.tracks.map((t) => t.clips.filter((c) => on.has(c.id))), used = moving.flatMap((m, i) => (m.length ? [i] : []));
  if (!used.length) return b;
  let up = clamp(tracks, -used[0], b.tracks.length - 1 - used[used.length - 1]);
  while (up && used.some((i) => b.tracks[i + up].locked)) up -= Math.sign(up);
  const dt = Math.max(by, -Math.min(...moving.flat().map((c) => c.at)));
  if (!dt && !up) return b;
  // What was apart only because of a clip that stays behind comes together.
  const blocks = b.tracks.map((t) => without(t.clips, new Set(t.clips.filter((c) => !on.has(c.id)).map((c) => c.id)), together));
  const rest = b.tracks.map((t, i) => (moving[i].length ? without(t.clips, on, together) : t.clips));
  const out = withTracks(b, (_t, i) => { const from = i - up; return moving[from]?.length ? put(rest[i], blocks[from], moving[from][0].at + dt, together) : rest[i]; });
  return together ? carried(b, out) : out;
}
/**
 * A clip's edge dragged or typed to `to`. Its end takes along what follows (`together`), or stops at the next clip. Its
 * start stops at the clip before; with `together` and one that touches it, the border between the two moves. `plays`: it
 * plays something of its own (a shot), so its start moves into that and not before its beginning.
 */
export function trimClip<B extends TracksBody>(b: B, id: string, edge: "start" | "end", to: number, together = true, plays = false): B {
  const out = withTracks(b, (t) => {
    const i = t.clips.findIndex((c) => c.id === id);
    if (i < 0) return t.clips;
    const c = t.clips[i], before = t.clips[i - 1], after = t.clips.slice(i + 1);
    if (edge === "end") {
      const ms = clamp(to - c.at, CLIP_MS.min, Math.min(CLIP_MS.max, !together && after[0] ? after[0].at - c.at : Infinity));
      return ms === c.ms ? t.clips : [...t.clips.slice(0, i), { ...c, ms }, ...(together ? follow(after, endOf(c), c.at + ms) : after)];
    }
    const roll = together && before && endOf(before) === c.at;
    const lo = Math.max(roll ? before.at + CLIP_MS.min : before ? endOf(before) : 0, endOf(c) - CLIP_MS.max, plays ? c.at - (c.from ?? 0) : 0), hi = Math.min(endOf(c) - CLIP_MS.min, roll ? before.at + CLIP_MS.max : Infinity);
    const at = clamp(to, lo, Math.max(lo, hi));
    if (at === c.at) return t.clips;
    const mine = { ...from(c, at - c.at, plays), at, ms: endOf(c) - at };
    return [...t.clips.slice(0, Math.max(0, i - 1)), ...(before ? [roll ? { ...before, ms: at - before.at } : before] : []), mine, ...after];
  });
  // A start that is pulled uncovers or hides the clip's own beginning: nothing went anywhere.
  return together && edge === "end" ? carried(b, out) : out;
}
/** A clip that starts `by` ms later into itself: its keyframes stay where they were in time. */
function from(c: Clip, by: number, plays: boolean): Clip {
  const keys = c.keys && (Object.fromEntries(Object.entries(c.keys).map(([p, l]) => [p, l.map((k) => ({ ...k, at: k.at - by }))])) as Keyframes);
  return { ...c, ...(keys ? { keys } : {}), ...(plays ? { from: Math.max(0, (c.from ?? 0) + by) } : {}) };
}
/** Clips cut in two at `t`; both halves keep all keyframes, so nothing changes to look at. What is cut too near an edge stays whole. */
export function splitClips<B extends TracksBody>(b: B, ids: readonly string[], t: number, newId: () => string, plays: (c: Clip) => boolean = () => false): B {
  return withTracks(b, (tr) => {
    const cut = (c: Clip) => ids.includes(c.id) && t - c.at >= CLIP_MS.min && endOf(c) - t >= CLIP_MS.min;
    return tr.clips.some(cut) ? tr.clips.flatMap((c) => { if (!cut(c)) return [c]; const { chapter: _c, ...late } = from(c, t - c.at, plays(c)); return [{ ...c, ms: t - c.at }, { ...late, id: newId(), at: t, ms: endOf(c) - t }]; }) : tr.clips;
  });
}

// ---------- Tracks ----------

const isFree = (t: Track, at: number, ms: number, but?: string) => !t.clips.some((c) => c.id !== but && c.at < at + ms && endOf(c) > at);
/** A name no track has yet. */
export function trackName(b: Pick<TracksBody, "tracks">): string { let n = b.tracks.length + 1; while (b.tracks.some((t) => t.name === `Track ${n}`)) n++; return `Track ${n}`; }
/** A new track at a place counted from the back. */
export const addTrack = <B extends TracksBody>(b: B, at: number, id: string): B => (b.tracks.length >= MAX_TRACKS ? b : { ...b, tracks: [...b.tracks.slice(0, at), { id, name: trackName(b), clips: [] }, ...b.tracks.slice(at)] });
/** A clip where it is in time, on the first track from `track` towards the front that is free there; else on a new one in front. */
export function addOver<B extends TracksBody>(b: B, track: number, clip: Clip, newId: () => string): B {
  const i = b.tracks.findIndex((t, k) => k >= track && !t.locked && !t.hidden && isFree(t, clip.at, clip.ms));
  if (i >= 0) return insertClips(b, i, [clip], clip.at, false);
  const more = addTrack(b, b.tracks.length, newId());
  return more === b ? b : insertClips(more, more.tracks.length - 1, [clip], clip.at, false);
}
/** Where clips copied together (each with its track, counted from the lowest) lie over what is there without moving it: the first track from `from` towards the front at which there is room for all of them; past the front one, tracks are new. */
export function freeFor(b: Pick<TracksBody, "tracks">, from: number, list: readonly { track: number; clip: Clip }[], at: number): number {
  const first = Math.min(...list.map((x) => x.clip.at)), fits = (n: number) => list.every((x) => { const t = b.tracks[n + x.track]; return !t || (!t.locked && !t.hidden && isFree(t, at + x.clip.at - first, x.clip.ms)); });
  let n = from;
  while (n < b.tracks.length && !fits(n)) n++;
  return n;
}
/** A clip to another depth at the same time: between two others (null: nothing on that side), on a track that is free there or a new one. A track it leaves empty goes. */
export function restackClip<B extends TracksBody>(b: B, id: string, behind: string | null, front: string | null, newId: () => string): B {
  const c = clipOf(b, id), now = trackOf(b, id), lo = behind ? trackOf(b, behind) : -1, hi = front ? trackOf(b, front) : b.tracks.length;
  if (!c || (now > lo && now < hi)) return b;
  const rest = withTracks(b, (t) => t.clips.filter((x) => x.id !== id)), between_ = rest.tracks.map((_t, i) => i).filter((i) => i > lo && i < hi && !rest.tracks[i].locked && !rest.tracks[i].hidden && isFree(rest.tracks[i], c.at, c.ms));
  const to = behind ? between_[0] : between_[between_.length - 1];
  const left = b.tracks[now].id, tidy = (x: B): B => ({ ...x, tracks: x.tracks.filter((t) => t.id !== left || t.clips.length) });
  if (to !== undefined) return tidy(insertClips(rest, to, [c], c.at, false));
  const at = behind ? lo + 1 : hi, more = addTrack(rest, at, newId());
  return more === rest ? b : tidy(insertClips(more, at, [c], c.at, false));
}

// ---------- Keyframes ----------

const setList = <P extends KeyProp>(c: Clip, prop: P, list: Keyframe<P>[]): Clip => {
  if (list.length) return { ...c, keys: { ...c.keys, [prop]: list } };
  const { [prop]: _gone, ...others } = c.keys ?? {}, { keys: _keys, ...rest } = c;
  return Object.keys(others).length ? { ...rest, keys: others as Keyframes } : rest;
};
const still = <P extends KeyProp>(c: Clip, prop: P, v: KeyValue<P>): Clip => ({ ...c, ...(prop === "place" ? { x: (v as number[])[0], y: (v as number[])[1] } : { [prop]: v }) });
export const keysOf = <P extends KeyProp>(c: Clip, prop: P): readonly Keyframe<P>[] => (c.keys?.[prop] as Keyframe<P>[] | undefined) ?? [];
export const keyAt = <P extends KeyProp>(c: Clip, prop: P, at: number): Keyframe<P> | undefined => keysOf(c, prop).find((k) => k.at === at);
/** A keyframe with this value; one that is there takes it and keeps how it goes on. */
export function setKey<P extends KeyProp>(c: Clip, prop: P, at: number, v: KeyValue<P>): Clip {
  const list = keysOf(c, prop), was = keyAt(c, prop, at);
  if (!was && list.length >= MAX_KEYFRAMES) return c;
  return setList(c, prop, [...list.filter((k) => k.at !== at), { ...was, at, v }].sort((a, b) => a.at - b.at));
}
/** A property changed at a moment: its one value, or, once it has keyframes, the keyframe there. */
export const setValue = <P extends KeyProp>(c: Clip, prop: P, at: number, v: KeyValue<P>): Clip => (keysOf(c, prop).length ? setKey(c, prop, at, v) : still(c, prop, v));
/** Without that keyframe; when it was the last one its value stays. */
export function removeKey<P extends KeyProp>(c: Clip, prop: P, at: number): Clip {
  const list = keysOf(c, prop), rest = list.filter((k) => k.at !== at), gone = keyAt(c, prop, at);
  return !gone ? c : rest.length ? setList(c, prop, rest) : still(setList(c, prop, []), prop, gone.v);
}
/** A keyframe moved to another time; one that is there gives way. */
export function moveKey<P extends KeyProp>(c: Clip, prop: P, at: number, to: number): Clip {
  const k = keyAt(c, prop, at);
  return !k || to === at ? c : setList(c, prop, [...keysOf(c, prop).filter((x) => x.at !== at && x.at !== to), { ...k, at: to }].sort((a, b) => a.at - b.at));
}
export function holdKey<P extends KeyProp>(c: Clip, prop: P, at: number, hold: boolean): Clip {
  return setList(c, prop, keysOf(c, prop).map((k) => { if (k.at !== at) return k; const { hold: _h, ...rest } = k; return hold ? { ...rest, hold: true as const } : rest; }));
}
/** The times of a clip's keyframes inside it, each once: of one property, or of all. */
export const keyTimes = (c: Clip, prop?: KeyProp): number[] =>
  [...new Set((prop ? [prop] : KEY_PROPS).flatMap((p) => keysOf(c, p).map((k) => k.at)))].filter((at) => at >= 0 && at <= c.ms).sort((a, b) => a - b);
