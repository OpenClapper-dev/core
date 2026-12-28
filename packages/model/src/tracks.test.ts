import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFile, fileType } from "./index.ts";
import { seat, type Rect } from "./composition.ts";
import type { DrawObject } from "./objects.ts";
import {
  compositionBox, compositionSize, curveOf, detachClip, edgeFrom, positionOf, stageTheme, tracksError,
  addOver, chaptersOf, clipOf, coverTime, drawnClip, emptyTracks, fileClip, forgetInTracks, freeFor, hasClips, holdKey, insertClips, inSequence, keyTimes, lengthOf, masterError, moveClips, moveKey, pictureBox, placementAt, placeholderClip,
  endingAt, remapTracks, removeClips, removeKey, restackClip, setKey, setValue, shapeAt, splitClips, stageAt, tracksRefs, trackOf, trimClip, valueAt, type Clip, type Track, type TracksBody,
} from "./tracks.ts";

const A = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", B = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c", P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6d";
const clip = (id: string, at: number, ms = 2000, more: Partial<Clip> = {}): Clip => ({ ...fileClip(id, A, at, ms), ...more });
const track = (id: string, clips: Clip[], more: Partial<Track> = {}): Track => ({ id, name: id, clips, ...more });
const body = (...tracks: Track[]): TracksBody => ({ ...emptyTracks(), tracks });
/** Three clips that touch, and one after a gap. */
const row = () => body(track("t1", [clip("a", 0), clip("b", 2000), clip("c", 4000), clip("d", 8000)]));
const times = (b: TracksBody, i = 0) => b.tracks[i].clips.map((c) => `${c.id}${c.at}+${c.ms}`).join(" ");
let n = 0;
const newId = () => `n${++n}`;
const check = (type: string, b: TracksBody, refs = tracksRefs(b)) => checkFile(fileType(type)!, b, 1, refs);
const rect: DrawObject = { id: "r", kind: "rect", name: "Dimmer", x: 0, y: 0, w: 1, h: 0.5, stroke: 0, fill: "#000000", width: 4, opacity: 0.5, visible: true, locked: false };

test("a body: clips of a track follow each other, files are referred to once, shots and placeholders are a timeline's", () => {
  const b = body(track("t1", [clip("a", 0), clip("b", 2000, 500, { file: B }), clip("c", 2500)]), track("t2", [drawnClip(rect, 0, 1000)]));
  assert.deepEqual(tracksRefs(b).map((r) => [r.kind, r.to]), [["clip", A], ["clip", B]]);
  for (const type of ["progression", "timeline"]) assert.equal(check(type, b).ok, true, type);
  assert.equal(check("timeline", emptyTracks()).ok, true);
  const no = (x: TracksBody, why: string, type = "timeline") => assert.equal(check(type, x).ok, false, why);
  no(body(track("t1", [clip("a", 0), clip("b", 1999)])), "they overlap");
  no(body(track("t1", [clip("a", 0)]), track("t2", [clip("a", 0)])), "an id twice");
  no(body(track("t1", [clip("a", 0, 50)])), "too short");
  no(body(), "no track");
  no(body(track("t1", [clip("a", 0, 2000, { opacity: 2 })])), "opacity");
  no(body(track("t1", [clip("a", 0, 2000, { drawn: rect })])), "a file's clip has nothing drawn");
  no(body(track("t1", [{ ...drawnClip(rect, 0, 1000), drawn: { ...drawnClip(rect, 0, 1000).drawn!, kind: "area" } }])), "an area is a board's");
  assert.equal(check("timeline", b, []).ok, false, "references must match");
  const shot = body(track("t1", [clip("a", 0, 2000, { progression: P, from: 500 }), placeholderClip("p", "Insert", 2000, 1000)]));
  assert.equal(check("timeline", shot).ok, true);
  assert.deepEqual(tracksRefs(shot).at(-1), { kind: "target", to: P });
  no(shot, "not in a progression", "progression");
});

test("keyframes: valid in order; a value goes smoothly, holds, and stays before the first and after the last", () => {
  const c = clip("a", 0, 4000, { keys: { size: [{ at: 1000, v: 1 }, { at: 3000, v: 2 }], opacity: [{ at: 0, v: 0, hold: true }, { at: 2000, v: 1 }], place: [{ at: 0, v: [0, 0] }, { at: 1000, v: [1, 0.5] }] } });
  assert.equal(check("progression", body(track("t1", [c]))).ok, true);
  assert.deepEqual([0, 1000, 2000, 3000, 3999].map((t) => valueAt(c, "size", t)), [1, 1, 1.5, 2, 2]);
  assert.ok(valueAt(c, "size", 1500) < 1.25, "slow at the start");
  assert.deepEqual([0, 1999, 2000].map((t) => valueAt(c, "opacity", t)), [0, 0, 1], "held, then it jumps");
  assert.deepEqual(valueAt(c, "place", 500), [0.5, 0.25]);
  assert.equal(placementAt(c, 500).rot, 0);
  for (const keys of [{ size: [] }, { size: [{ at: 5, v: 1 }, { at: 5, v: 2 }] }, { place: [{ at: 0, v: 1 }] }, { colour: [{ at: 0, v: 1 }] }, { opacity: [{ at: 0, v: 1, ease: "x" }] }]) assert.equal(check("progression", body(track("t1", [clip("a", 0, 4000, { keys: keys as never })]))).ok, false, JSON.stringify(keys));
});

test("setting a value writes a keyframe once there are any; the last one leaves its value", () => {
  let c = setValue(clip("a", 0), "size", 700, 1.5);
  assert.deepEqual([c.size, c.keys], [1.5, undefined]);
  c = setValue(setKey(c, "size", 0, 1.5), "size", 1000, 2);
  assert.deepEqual(c.keys, { size: [{ at: 0, v: 1.5 }, { at: 1000, v: 2 }] });
  c = setValue(holdKey(c, "size", 0, true), "size", 0, 1);
  assert.deepEqual(c.keys!.size![0], { at: 0, v: 1, hold: true }, "it keeps how it goes on");
  c = moveKey(c, "size", 0, 1000);
  assert.deepEqual(c.keys!.size, [{ at: 1000, v: 1, hold: true }], "the one that was there gives way");
  c = removeKey(c, "size", 1000);
  assert.deepEqual([c.size, "keys" in c], [1, false]);
  assert.deepEqual(keyTimes(setKey(setKey(setKey(clip("a", 0), "rot", 500, 3), "opacity", 500, 1), "opacity", -100, 1)), [500], "each time once, none outside the clip");
});

test("the stage at a time: from the back to the front, no hidden tracks, the last picture at the end", () => {
  const b = body(track("t1", [clip("a", 0), clip("b", 2000)]), track("t2", [clip("over", 1000, 500)]), track("t3", [clip("x", 0)], { hidden: true }));
  const at = (t: number) => stageAt(b, t).map((s) => `${s.clip.id}${s.local}`).join();
  assert.deepEqual([0, 1200, 1500, 2000, 4000, 9000].map(at), ["a0", "a1200,over200", "a1500", "b0", "b1999", "b1999"]);
  assert.equal(lengthOf(b), 4000);
  assert.deepEqual([stageAt(emptyTracks(), 0), lengthOf(emptyTracks()), hasClips(emptyTracks()), hasClips(b)], [[], 0, false, true]);
});

test("the moment that stands for it: the start, or the first that shows something", () => {
  assert.equal(coverTime(row()), 0);
  assert.equal(coverTime(body(track("t1", [clip("a", 500)]))), 500);
  assert.equal(coverTime(body(track("t1", [clip("a", 0, 2000, { keys: { opacity: [{ at: 0, v: 0 }, { at: 1000, v: 1 }] } })]))), 1000);
  assert.equal(coverTime(body(track("t1", [clip("a", 0, 2000, { opacity: 0 })]))), 0);
});

test("a picture fits the stage whole at size 1; a drawn object grows around its middle, lines and all", () => {
  assert.deepEqual(pictureBox({ x: 0.5, y: 0.5, size: 1 }, 1, 2), { x: 0.25, y: 0, w: 0.5, h: 1 });
  assert.deepEqual(pictureBox({ x: 0.5, y: 0.5, size: 2 }, 2, 2), { x: -0.5, y: -0.5, w: 2, h: 2 });
  const c = drawnClip(rect, 0, 1000), back = shapeAt(c, placementAt(c, 0));
  assert.deepEqual(back, { ...rect, rot: 0 });
  const big = shapeAt(c, { ...placementAt(c, 0), size: 2 });
  assert.deepEqual([big.x, big.y, big.w, big.h, big.width], [-0.5, -0.25, 2, 1, 8]);
});

test("moving: a sequence closes up and makes room; without that a clip goes where there is room", () => {
  assert.equal(times(moveClips(row(), ["a"], 2500)), "b0+2000 a2000+2000 c4000+2000 d8000+2000");
  assert.equal(times(moveClips(row(), ["c"], -3900)), "c0+2000 a2000+2000 b4000+2000 d8000+2000");
  assert.equal(times(moveClips(row(), ["a", "c"], 1000)), "b0+2000 a2000+2000 c4000+2000 d8000+2000", "several stay in their order and come together");
  assert.equal(times(moveClips(row(), ["d"], -1000)), "a0+2000 b2000+2000 c4000+2000 d7000+2000");
  assert.equal(times(moveClips(row(), ["a"], -500)), times(row()));
  assert.equal(times(moveClips(row(), ["a"], 5900, 0, false)), "b2000+2000 c4000+2000 a6000+2000 d8000+2000");
  assert.equal(times(moveClips(row(), ["a"], 700, 0, false)), times(row()), "no room: it stays");
  const two = body(row().tracks[0], track("t2", [clip("x", 500, 1000)]), track("t3", [], { locked: true }));
  const up = moveClips(two, ["a"], 0, 1);
  assert.deepEqual([times(up), times(up, 1)], ["b0+2000 c2000+2000 d8000+2000", "a0+2000 x2000+1000"]);
  assert.equal(trackOf(moveClips(two, ["x"], 0, 1), "x"), 1, "not onto a locked track");
});

test("pulling an edge: what follows comes along; a border between two moves", () => {
  assert.equal(times(trimClip(row(), "b", "end", 5000)), "a0+2000 b2000+3000 c5000+2000 d8000+2000", "the gap is used first");
  assert.equal(times(trimClip(row(), "b", "end", 7000)), "a0+2000 b2000+5000 c7000+2000 d9000+2000");
  assert.equal(times(trimClip(row(), "b", "end", 2000)), "a0+2000 b2000+100 c2100+2000 d8000+2000");
  assert.equal(times(trimClip(row(), "b", "end", 5000, false)), times(row()), "stops at the next clip");
  assert.equal(times(trimClip(row(), "b", "start", 1000)), "a0+1000 b1000+3000 c4000+2000 d8000+2000");
  assert.equal(times(trimClip(row(), "d", "start", 1000)), "a0+2000 b2000+2000 c4000+2000 d6000+4000");
  assert.equal(times(trimClip(row(), "b", "start", 3000, false)), "a0+2000 b3000+1000 c4000+2000 d8000+2000");
  const keyed = body(track("t1", [clip("a", 1000, 2000, { keys: { size: [{ at: 500, v: 1 }] }, from: 300 })]));
  assert.equal(clipOf(trimClip(keyed, "a", "start", 1200), "a")!.keys!.size![0].at, 300, "a keyframe stays where it was in time");
  const shot = clipOf(trimClip(keyed, "a", "start", 0, true, true), "a")!;
  assert.deepEqual([shot.at, shot.from], [700, 0], "a shot has nothing before its beginning");
});

test("what lies over a clip goes with it, on the tracks in front of the changed one", () => {
  // A text over the second photo, one over the third, a dimmer from the first one on, and a photo behind them all.
  const b = body(track("bg", [clip("z", 0, 9000)]), track("t1", [clip("a", 0), clip("b", 2000), clip("c", 4000)]), track("t2", [clip("x", 2500, 1000), clip("y", 4000, 1000)]), track("t3", [clip("dim", 1000, 4000)]));
  const over = (x: TracksBody) => [1, 2, 3].map((i) => times(x, i)).join(" | ");
  assert.equal(over(trimClip(b, "a", "end", 3000)), "a0+3000 b3000+2000 c5000+2000 | x3500+1000 y5000+1000 | dim1000+4000");
  assert.equal(over(trimClip(b, "b", "start", 1500)), "a0+1500 b1500+2500 c4000+2000 | x2500+1000 y4000+1000 | dim1000+4000", "a start pulled moves nothing");
  assert.equal(over(insertClips(b, 1, [clip("n", 0, 500)], 2000)), "a0+2000 n2000+500 b2500+2000 c4500+2000 | x3000+1000 y4500+1000 | dim1000+4000");
  assert.equal(over(moveClips(b, ["c"], -4000)), "c0+2000 a2000+2000 b4000+2000 | y0+1000 x4500+1000 | dim3000+4000", "each with its own");
  assert.equal(over(removeClips(b, ["b"])), "a0+2000 c2000+2000 | y2000+1000 x3000+1000 | dim1000+4000", "where two would overlap the later one waits");
  assert.equal(over(moveClips(b, ["x"], -1000)), "a0+2000 b2000+2000 c4000+2000 | x1500+1000 y4000+1000 | dim1000+4000", "nothing behind it moves");
  assert.equal(times(trimClip(b, "a", "end", 3000), 0), "z0+9000");
  assert.equal(over(trimClip({ ...b, tracks: b.tracks.map((t) => (t.id === "t2" ? { ...t, locked: true as const } : t)) }, "a", "end", 3000)), "a0+3000 b3000+2000 c5000+2000 | x2500+1000 y4000+1000 | dim1000+4000", "a locked track stays");
  assert.equal(over(moveClips(b, ["c"], 1000, 0, false)), "a0+2000 b2000+2000 c5000+2000 | x2500+1000 y4000+1000 | dim1000+4000", "apart, nothing does");
});

test("clips pasted over others: the first track with room for all of them, else in front", () => {
  const b = body(track("t1", [clip("a", 0), clip("b", 2000)]), track("t2", [clip("x", 0, 1000)])), two = [{ track: 0, clip: clip("p", 5000, 1000) }, { track: 1, clip: clip("q", 5500, 1000) }];
  assert.equal(freeFor(b, 0, two, 1000), 1);
  assert.equal(freeFor(b, 0, two, 500), 2, "a new one");
  assert.equal(freeFor(b, 0, two, 4000), 0);
});

test("splitting changes nothing to look at", () => {
  const b = body(track("t1", [clip("a", 0, 4000, { keys: { size: [{ at: 0, v: 1 }, { at: 4000, v: 3 }] }, from: 100, chapter: { title: "One", color: 1 } })]));
  const s = splitClips(b, ["a"], 1500, () => "late", () => true), [x, y] = s.tracks[0].clips;
  assert.deepEqual([x.ms, y.at, y.ms, y.from, y.chapter], [1500, 1500, 2500, 1600, undefined]);
  for (const t of [0, 1499, 1500, 3000]) assert.equal(stageAt(s, t)[0].at.size, stageAt(b, t)[0].at.size);
  assert.equal(splitClips(b, ["a"], 50, () => "late"), b, "too near the edge");
});

test("removing closes the gap in a sequence, or leaves it", () => {
  assert.equal(times(removeClips(row(), ["b"])), "a0+2000 c2000+2000 d8000+2000");
  assert.equal(times(removeClips(row(), ["b"], false)), "a0+2000 c4000+2000 d8000+2000");
});

test("putting in: a sequence at a border; over what is there on a free track or a new one", () => {
  assert.equal(times(insertClips(row(), 0, inSequence([clip("x", 9, 500), clip("y", 9, 500)]), 2100)), "a0+2000 x2000+500 y2500+500 b3000+2000 c5000+2000 d8000+2000");
  const over = addOver(row(), 0, clip("x", 1000), newId);
  assert.deepEqual([over.tracks.length, over.tracks[1].name, times(over, 1)], [2, "Track 2", "x1000+2000"]);
  assert.equal(trackOf(addOver(over, 0, clip("y", 6000), newId), "y"), 0, "the first track is free there");
});

test("bringing forward goes to a track that is free, or to a new one", () => {
  const b = body(track("t1", [clip("a", 0)]), track("t2", [clip("b", 0)]), track("t3", [clip("c", 5000)]));
  const up = restackClip(b, "a", "b", null, newId);
  assert.deepEqual([up.tracks.map((t) => t.id), trackOf(up, "a")], [["t2", "t3"], 1], "the track it left empty goes");
  const x = restackClip(body(...b.tracks.slice(0, 2)), "a", "b", null, newId);
  assert.deepEqual([x.tracks.length, trackOf(x, "a"), trackOf(x, "b")], [2, 1, 0]);
  assert.equal(restackClip(b, "b", "a", null, newId), b);
  const back = restackClip(b, "b", null, "a", newId);
  assert.deepEqual([trackOf(back, "b"), trackOf(back, "a")], [0, 1]);
});

test("chapters run from their clip to the next; copies and files that are gone; the master timeline", () => {
  const b = body(track("t1", [clip("a", 0, 2000, { chapter: { title: "One", color: 1 } }), clip("b", 2000, 2000, { file: B, progression: P, chapter: { title: "Two", color: 2 } }), clip("c", 4000)]));
  assert.deepEqual(chaptersOf(b).map((c) => [c.title, c.at, c.ms]), [["One", 0, 2000], ["Two", 2000, 4000]]);
  const raw = b as unknown as Record<string, unknown>, copy = remapTracks(raw, new Map([[A, B], [P, A]])) as unknown as TracksBody;
  assert.deepEqual(copy.tracks[0].clips.map((c) => [c.file, c.progression]), [[B, undefined], [B, A], [B, undefined]]);
  const left = forgetInTracks(raw, new Set([B, P])) as unknown as TracksBody;
  assert.deepEqual([left.tracks[0].clips[1].file, "progression" in left.tracks[0].clips[1]], [null, false]);
  assert.equal(check("timeline", left).ok, true);
  assert.equal(masterError([A, B]), null);
  assert.ok(masterError([A, A]) && masterError(["x"]));
});

test("edges: the next start or end of any clip, both ways, and the start of it all", () => {
  const b = body(track("t1", [clip("a", 500, 1500)]), track("t2", [clip("b", 1000, 3000)]));
  assert.deepEqual([edgeFrom(b, 0, 1), edgeFrom(b, 500, 1), edgeFrom(b, 1500, 1), edgeFrom(b, 4000, 1)], [500, 1000, 2000, undefined]);
  assert.deepEqual([edgeFrom(b, 4000, -1), edgeFrom(b, 600, -1), edgeFrom(b, 500, -1), edgeFrom(b, 0, -1)], [2000, 500, 0, undefined]);
});

test("a curve of straight pieces is what the keyframes say, at every moment", () => {
  /** The line between the points around a time, as the phone's animation reads them (of two at one time, the later). */
  const read = (list: { at: number; v: number }[], t: number) => {
    const found = list.findIndex((p, k) => k > 0 && p.at >= t), i = found < 0 ? list.length - 1 : found, a = list[i - 1], b = list[i];
    return a.at === b.at ? (t <= a.at ? a.v : b.v) : a.v + ((b.v - a.v) * (t - a.at)) / (b.at - a.at);
  };
  const keyed = (size: NonNullable<Clip["keys"]>["size"]) => clip("a", 0, 3000, { keys: { size } });
  for (const [why, c] of Object.entries({
    still: clip("a", 0, 3000, { size: 2 }),
    push: keyed([{ at: 0, v: 1 }, { at: 3000, v: 1.5 }]),
    "in the middle": keyed([{ at: 1000, v: 1 }, { at: 2000, v: 3 }]),
    held: keyed([{ at: 500, v: 1, hold: true }, { at: 1500, v: 2, hold: true }, { at: 2500, v: 4 }]),
    "held, then smooth": keyed([{ at: 0, v: 1, hold: true }, { at: 1000, v: 2 }, { at: 2000, v: 1 }]),
    "keyframes outside a trimmed clip": keyed([{ at: -1000, v: 1 }, { at: 1000, v: 2 }, { at: 9000, v: 5 }]),
    "held from before": keyed([{ at: -1000, v: 3, hold: true }, { at: 1000, v: 2 }]),
  })) {
    const list = curveOf(c, "size");
    assert.ok(list.length >= 2 && list.every((p, i) => !i || p.at >= list[i - 1].at), `${why}: in order`);
    for (let t = 0; t < 3000; t++) assert.ok(Math.abs(read(list, t) - placementAt(c, t).size) < 0.005, `${why} at ${t}: ${read(list, t)} for ${placementAt(c, t).size}`);
  }
  assert.deepEqual(curveOf(clip("a", 0, 1000, { x: 0.2 }), "place"), [{ at: 0, v: [0.2, 0.5] }, { at: 1000, v: [0.2, 0.5] }]);
});

test("a stage is dark unless its own colour is light", () => {
  assert.deepEqual((["#000000", "#ffffff", "#808080", 3, 0] as const).map(stageTheme), ["dark", "light", "dark", "dark", "dark"]);
});

test("at the end of a selected clip its last moment is on the stage, and what was on with it", () => {
  const clip = (id: string, at: number, ms: number) => fileClip(id, "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", at, ms), b: TracksBody = { ...emptyTracks(), tracks: [{ id: "x", name: "X", clips: [setKey(setKey(clip("a", 0, 1000), "size", 0, 1), "size", 1000, 2), clip("b", 1000, 1000)] }, { id: "y", name: "Y", clips: [clip("over", 500, 500), clip("next", 1000, 300)] }] };
  const see = (t: number, ids: string[]) => { const end = endingAt(b, t, ids, 50); return stageAt(b, end ?? t, end !== null).map((s) => s.clip.id + s.local).join(); };
  assert.equal(see(1000, []), "b0,next0");
  assert.equal(see(1000, ["a"]), "a1000,over500");
  assert.equal(see(1040, ["a"]), "a1000,over500", "an end between two steps");
  assert.equal(see(1000, ["b"]), "b0,next0");
  assert.equal(see(1000, ["a", "b"]), "b0,next0", "one of them is on");
  assert.equal(see(2000, ["b"]), "b1000");
  assert.equal(see(999, ["a"]), "a999,over499");
  assert.equal(stageAt(b, 1000, true)[0].at.size, 2);
});

test("a composition stands by a point of its plane: it is as large as drawn, and stays when its original grows", () => {
  const box: Rect = [0, 0, 0.192, 0.108], stage = 16 / 9, at = { x: 0.5, y: 0.5, size: 1, rot: 0 };
  const b = compositionBox(at, box, undefined, stage);
  assert.ok(Math.abs(b.w - 0.1) < 1e-9 && Math.abs(b.h - 0.1) < 1e-9 && Math.abs(b.x - 0.45) < 1e-9);
  const grown = compositionBox({ ...at, rot: 40 }, [0, 0, 0.4, 0.3], [0.096, 0.054], stage), p = positionOf(grown, [0, 0, 0.4, 0.3], [0.096, 0.054], stage);
  assert.ok(Math.abs(p[0] - 0.5) < 1e-9 && Math.abs(p[1] - 0.5) < 1e-9);
  assert.ok(Math.abs(compositionSize(box, stage, "fit") - 10) < 1e-9);
});

test("a composition's clip taken apart: each part goes where the whole took it", () => {
  const box: Rect = [0, 0, 0.4, 0.2], stage = 16 / 9, part = (id: string, x: number): DrawObject => ({ id, kind: "rect", name: id, x, y: 0, w: 0.1, h: 0.2, stroke: 1, width: 2, opacity: 1, visible: true, locked: false });
  const c: Clip = { ...fileClip("c", "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a01", 500, 2000), keys: { place: [{ at: 0, v: [0.2, 0.5] }, { at: 1000, v: [0.8, 0.5] }], rot: [{ at: 0, v: 0 }, { at: 1000, v: 90 }], size: [{ at: 0, v: 1 }, { at: 1000, v: 2 }] } };
  let n = 0;
  const d = { objects: [part("l", 0), part("r", 0.3)], box, marks: [] }, out = detachClip(c, d, stage, () => `n${n++}`);
  assert.deepEqual(out.map((x) => [x.kind, x.at, x.ms, x.name]), [["drawn", 500, 2000, "l"], ["drawn", 500, 2000, "r"]]);
  for (const t of [0, 1000, 1500]) out.forEach((x, i) => {
    const whole = placementAt(c, t), o = seat(d.objects[i], box, compositionBox(whole, box, undefined, stage), stage), s = shapeAt(x, placementAt(x, t));
    for (const k of ["x", "y", "w", "h", "width"] as const) assert.ok(Math.abs(o[k] - s[k]) < 1e-6, `${k} at ${t}: ${s[k]} is not ${o[k]}`);
  });
  const body = { ...emptyTracks(stage), tracks: out.map((x, i) => ({ id: `t${i}`, name: `T${i}`, clips: [x] })) };
  assert.equal(tracksError("progression", body as never, []), null);
});
