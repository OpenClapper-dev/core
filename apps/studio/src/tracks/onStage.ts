// Between the clips and the drawing module (packages/draw): the clips at the playhead as objects it can move, size and
// turn, and what it did to them as changes of the clips. A property with keyframes gets one at the playhead. Pure.
import { toEdit, toStore } from "@openclapper/draw/units";
import {
  addOver, clipOf, CLIP_SIZE, compositionBox, drawnClip, drawnOf, endOf, keysOf, patchClip, pictureBox, placementAt, positionOf, removeClips, restackClip, setValue, shapeAt, stageAt, trackOf, valueAt, type Clip, type DrawObject, type Rect, type TracksBody,
} from "@openclapper/model";

/** An object that stands for a clip. `clip` also stays with a copy the module makes, and says what it is a copy of. */
export type ClipObject = DrawObject & { clip?: string };

/** How far into a clip the playhead is, kept inside it. */
export const localOf = (c: Clip, t: number) => Math.min(c.ms, Math.max(0, t - c.at));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** What a clip shows, as far as it decides its box: its shape, or for a composition the part of its plane. */
export interface Shape { aspect: number; view?: Rect }
/** The clips on the stage at `t`, back to front. `shapeOf`: what a clip shows; `ending`: as `stageAt` has it. */
export function objectsAt(b: TracksBody, t: number, shapeOf: (c: Clip) => Shape, ending = false): ClipObject[] {
  return stageAt(b, t, ending).map(({ clip: c, track }) => {
    const at = placementAt(c, localOf(c, t)), locked = !!b.tracks[track].locked;
    // What has a size over time is only scaled: its own width and height stay.
    if (c.kind === "drawn") return { ...toStore(toEdit({ ...shapeAt(c, at), locked, ...(keysOf(c, "size").length ? { keepRatio: true } : {}) })), clip: c.id };
    const s = shapeOf(c), box = s.view ? compositionBox(at, s.view, c.mid, b.stage.aspect) : { ...pictureBox(at, s.aspect, b.stage.aspect), rot: at.rot };
    return { ...toStore({ id: c.id, kind: "file", name: "", ...box, stroke: 0, width: 0, opacity: at.opacity, visible: true, locked }), clip: c.id };
  });
}

const middle = (o: DrawObject): [number, number] => [o.x + o.w / 2, o.y + o.h / 2];
const near = (a: number, b: number) => Math.abs(a - b) < 2e-6;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Everything a clip's position is, moved: its one value, or all its keyframes. */
const shifted = (c: Clip, dx: number, dy: number): Clip => ({ ...c, x: c.x + dx, y: c.y + dy, ...(c.keys?.place ? { keys: { ...c.keys, place: c.keys.place.map((k) => ({ ...k, v: [k.v[0] + dx, k.v[1] + dy] as [number, number] })) } } : {}) });
/** The angle nearest to `was` that looks like `to`: turning past a full circle goes on. */
const turnedTo = (was: number, to: number) => { const d = (((to - was) % 360) + 540) % 360 - 180; return Math.round((was + d) * 10) / 10; };

/** One clip after the module changed its object, `at` ms into it. `view`: what it shows of a composition, which stands by a point of its own (`mid`), not by the middle of its box. */
function reshaped(c: Clip, was: ClipObject, now: ClipObject, at: number, stage: number, view?: Rect): Clip {
  let out = c;
  const point = (o: ClipObject) => (view ? positionOf(o, view, c.mid, stage) : middle(o)), [x0, y0] = point(was), [x1, y1] = point(now), moved = !near(x0, x1) || !near(y0, y1), size = valueAt(c, "size", at);
  const scaled = (f: number) => { out = setValue(out, "size", at, clamp(Math.round(size * f * 1e6) / 1e6, CLIP_SIZE.min, CLIP_SIZE.max)); };
  if (!near(was.rot ?? 0, now.rot ?? 0)) out = setValue(out, "rot", at, turnedTo(valueAt(c, "rot", at), now.rot ?? 0));
  if (!near(was.opacity, now.opacity)) out = setValue(out, "opacity", at, now.opacity);
  if (c.kind !== "drawn") { if (!near(was.w, now.w) && was.w > 0) scaled(now.w / was.w); }
  else {
    const text = c.drawn!.kind === "text", keyed = keysOf(c, "size").length > 0;
    // Another shape: typed, wrapped, a line's end somewhere else. It has that at all times, and stays where its other side is.
    const other = !same([was.text, was.lines, was.pts, was.path, was.solid], [now.text, now.lines, now.pts, now.path, now.solid]);
    const grown = keyed && !other && (text ? !near(was.size ?? 0, now.size ?? 0) : !near(was.w, now.w) || !near(was.h, now.h));
    if (grown) scaled(text ? now.size! / was.size! : was.w >= was.h ? now.w / was.w : now.h / was.h);
    const { keepRatio, ...look } = drawnOf(now), k = size, d = c.drawn!;
    const next = { ...look, w: now.w / k, h: now.h / k, width: now.width / k, ...(text ? { size: now.size! / k } : {}), ...(keyed ? (d.keepRatio ? { keepRatio: true } : {}) : keepRatio ? { keepRatio } : {}) };
    // The module rounds; what it left alone stays exactly as it was.
    for (const f of ["w", "h", "width", "size"] as const) if (d[f] !== undefined && (grown || near(was[f] as number, now[f] as number))) next[f] = d[f] as number;
    if (!same(drawnOf(next as DrawObject), drawnOf(d as DrawObject))) out = { ...out, drawn: next };
    if (now.name !== was.name) { const { name: _n, ...rest } = out; out = now.name ? { ...rest, name: now.name } : rest; }
    if (moved && other) return shifted(out, x1 - x0, y1 - y0);
  }
  return moved ? setValue(out, "place", at, valueAt(c, "place", at).map((v, i) => Math.round((v + (i ? y1 - y0 : x1 - x0)) * 1e6) / 1e6) as [number, number]) : out;
}

export interface StageContext {
  /** The playhead. */
  t: number;
  /** The track new objects go on (from the back), or the next free one in front of it, and how long they last. */
  track: number; ms: number;
  /** What was selected when the order changed: those moved, the others stayed. */
  moving: readonly string[];
  together: boolean;
  newId: () => string;
  /** What a clip shows of a composition. */
  viewOf?: (c: Clip) => Rect | undefined;
}
/** The body after the module turned the objects `was` into `now`: clips changed, gone, new, brought forward or sent back. */
export function applyStage(b: TracksBody, was: readonly ClipObject[], now: readonly ClipObject[], { t, track, ms, moving, together, newId, viewOf }: StageContext): TracksBody {
  const before = new Map(was.map((o) => [o.id, o])), after = new Set(now.map((o) => o.id)), gone = was.filter((o) => !after.has(o.id)).map((o) => o.id);
  let out = gone.length ? removeClips(b, gone, together) : b;
  for (const o of now) {
    const had = before.get(o.id);
    if (had) {
      if (had.locked !== o.locked) out = { ...out, tracks: out.tracks.map((x, i) => { if (i !== trackOf(out, o.id)) return x; const { locked: _l, ...rest } = x; return o.locked ? { ...rest, locked: true as const } : rest; }) };
      if (!same(had, o)) out = patchClip(out, o.id, (c) => reshaped(c, had, o, localOf(c, t), b.stage.aspect, viewOf?.(c)));
      continue;
    }
    const from = o.clip ? clipOf(b, o.clip) : undefined, first = from && was.find((x) => x.id === from.id);
    if (from && first) { const [x0, y0] = middle(first), [x1, y1] = middle(o); out = addOver(out, trackOf(out, from.id), { ...shifted(from, x1 - x0, y1 - y0), id: o.id, ...(o.name ? { name: o.name } : {}) }, newId); }
    else out = addOver(out, track, drawnClip(o, Math.round(t), ms), newId);
  }
  const order = now.filter((o) => before.has(o.id)).map((o) => o.id);
  if (!same(order, was.filter((o) => after.has(o.id)).map((o) => o.id))) {
    const go = new Set(moving);
    order.forEach((id, i) => { if (go.has(id)) out = restackClip(out, id, order[i - 1] ?? null, order.slice(i + 1).find((x) => !go.has(x)) ?? null, newId); });
  }
  return out;
}
/** The clips under the playhead, of these or of all, on tracks one may change. */
export const under = (b: TracksBody, t: number, ids?: readonly string[]): string[] => b.tracks.flatMap((tr) => (tr.locked || tr.hidden ? [] : tr.clips.filter((c) => c.at < t && endOf(c) > t && (!ids || ids.includes(c.id))).map((c) => c.id)));
