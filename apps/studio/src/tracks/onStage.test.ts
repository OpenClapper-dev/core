import assert from "node:assert/strict";
import { test } from "node:test";
import { clipOf, compositionBox, drawnClip, emptyTracks, fileClip, setKey, trackOf, valueAt, type Clip, type DrawObject, type Rect, type TracksBody } from "@openclapper/model";
import { applyStage, objectsAt, under, type ClipObject } from "./onStage.ts";

const A = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b";
const body = (...tracks: Clip[][]): TracksBody => ({ ...emptyTracks(2), tracks: tracks.map((clips, i) => ({ id: `t${i}`, name: `T${i}`, clips })) });
const rect: DrawObject = { id: "r", kind: "rect", name: "Box", x: 0.2, y: 0.2, w: 0.2, h: 0.4, stroke: 1, width: 4, opacity: 1, visible: true, locked: false };
let n = 0;
const at = (t: number, more = {}) => ({ t, track: 0, ms: 2000, moving: [], together: true, newId: () => `n${++n}`, ...more });
const see = (b: TracksBody, t = 0) => objectsAt(b, t, () => ({ aspect: 1 }));
/** What the module would hand over after changing one object. */
const change = (b: TracksBody, id: string, c: Partial<ClipObject>, t = 0) => { const was = see(b, t); return applyStage(b, was, was.map((o) => (o.id === id ? { ...o, ...c } : o)), at(t)); };

test("a picture stands fitted on the stage; nothing done to it changes nothing", () => {
  const b = body([fileClip("a", A, 0, 2000)], [drawnClip(rect, 0, 2000)]), was = see(b);
  assert.deepEqual([was[0].x, was[0].y, was[0].w, was[0].h], [0.25, 0, 0.5, 1]);
  assert.equal(applyStage(b, was, was.map((o) => ({ ...o })), at(0)), b);
});

test("moved, sized and turned: values without keyframes, else a keyframe at the playhead", () => {
  const b = body([fileClip("a", A, 0, 4000)]);
  const a = clipOf(change(b, "a", { x: 0, y: -0.5, w: 1, h: 2, rot: 10 }), "a")!;
  assert.deepEqual([a.x, a.y, a.size, a.rot, a.keys], [0.5, 0.5, 2, 10, undefined]);
  const keyed = body([setKey(fileClip("a", A, 0, 4000), "size", 0, 1)]), k = clipOf(change(keyed, "a", { x: 0.125, y: -0.25, w: 0.75, h: 1.5 }, 2000), "a")!;
  assert.deepEqual(k.keys, { size: [{ at: 0, v: 1 }, { at: 2000, v: 1.5 }] });
});

test("turning past a full circle goes on", () => {
  const b = body([{ ...setKey(fileClip("a", A, 0, 4000), "rot", 0, 350) }]);
  assert.equal(valueAt(clipOf(change(b, "a", { rot: 10 }, 0), "a")!, "rot", 0), 370);
});

test("a drawn object: its own sides without a size over time, its size with one; its look at any time", () => {
  const b = body([drawnClip(rect, 0, 4000)]), wide = clipOf(change(b, "r", { w: 0.4 }), "r")!;
  assert.deepEqual([wide.drawn!.w, wide.drawn!.h, wide.size], [0.4, 0.4, 1]);
  assert.ok(Math.abs(wide.x - 0.4) < 1e-6);
  const keyed = body([setKey(drawnClip(rect, 0, 4000), "size", 0, 1)]);
  assert.equal(see(keyed)[0].keepRatio, true);
  const big = clipOf(change(keyed, "r", { x: 0.1, y: 0, w: 0.4, h: 0.8 }, 1000), "r")!;
  assert.deepEqual([big.drawn!.w, big.keys!.size![1]], [0.2, { at: 1000, v: 2 }]);
  const red = clipOf(change(keyed, "r", { fill: "#ff0000" }, 1000), "r")!;
  assert.deepEqual([red.drawn!.fill, red.keys, "keepRatio" in red.drawn!], ["#ff0000", { size: [{ at: 0, v: 1 }] }, false]);
});

test("a text typed on grows from its left edge at all times", () => {
  const text = drawnClip({ ...rect, id: "w", kind: "text", name: "", text: "a", size: 25, w: 0.1, h: 0.1, width: 0 }, 0, 4000);
  const b = body([{ ...text, keys: { place: [{ at: 0, v: [0.2, 0.2] }, { at: 1000, v: [0.6, 0.2] }] } }]), w = clipOf(change(b, "w", { text: "abc", w: 0.3 }), "w")!;
  assert.deepEqual(w.keys!.place!.map((k) => Math.round(k.v[0] * 1000) / 1000), [0.3, 0.7]);
});

test("new, copied, gone and brought forward", () => {
  const b = body([fileClip("a", A, 0, 2000)]), was = see(b);
  const made = applyStage(b, was, [...was, rect], at(500));
  assert.deepEqual([made.tracks.length, trackOf(made, "r"), clipOf(made, "r")!.at], [2, 1, 500], "the picture's track is taken there");
  const copy = applyStage(b, was, [...was, { ...was[0], id: "b", x: was[0].x + 0.1 }], at(500)), c = clipOf(copy, "b")!;
  assert.deepEqual([c.file, c.at, c.ms, Math.round(c.x * 100)], [A, 0, 2000, 60]);
  assert.equal(clipOf(applyStage(made, see(made, 600), see(made, 600).slice(1), at(600)), "a"), undefined);
  const objs = see(made, 600), front = applyStage(made, objs, [objs[1], objs[0]], at(600, { moving: ["a"] }));
  assert.deepEqual([trackOf(front, "r"), trackOf(front, "a")], [0, 1]);
});

test("what is under the playhead leaves out locked and hidden tracks, and edges", () => {
  const b = body([fileClip("a", A, 0, 2000), fileClip("b", A, 2000, 2000)], [fileClip("c", A, 0, 4000)]);
  assert.deepEqual([under(b, 1000), under(b, 2000), under(b, 1000, ["a"])], [["a", "c"], ["c"], ["a"]]);
  assert.deepEqual(under({ ...b, tracks: [{ ...b.tracks[0], locked: true }, b.tracks[1]] }, 1000), ["c"]);
});

test("a composition stands by a point of its own: moved, sized and turned around a box that grew since", () => {
  // Placed when its box was 200 × 100 px around (0.1, 0.05); it has grown to the right since.
  const view: Rect = [0, 0, 0.4, 0.1], c: Clip = { ...fileClip("a", A, 0, 2000), mid: [0.1, 0.05] }, b = body([c]), stage = b.stage.aspect;
  const seen = (x: TracksBody) => objectsAt(x, 0, () => ({ aspect: 1, view })), was = seen(b), ctx = at(0, { viewOf: () => view });
  assert.ok(was[0].x + was[0].w / 2 > 0.5, "the box reaches further right than its point");
  assert.equal(applyStage(b, was, was.map((o) => ({ ...o })), ctx), b);
  const moved = clipOf(applyStage(b, was, was.map((o) => ({ ...o, x: o.x + 0.1 })), ctx), "a")!;
  assert.ok(Math.abs(moved.x - 0.6) < 1e-5 && moved.size === 1);
  const to = { ...compositionBox({ x: 0.3, y: 0.4, size: 2, rot: 90 }, view, c.mid, stage) }, turned = clipOf(applyStage(b, was, was.map((o) => ({ ...o, ...to })), ctx), "a")!;
  assert.ok(Math.abs(turned.x - 0.3) < 1e-4 && Math.abs(turned.y - 0.4) < 1e-4 && Math.abs(turned.size - 2) < 1e-3 && turned.rot === 90);
});
