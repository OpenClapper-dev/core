import { test } from "node:test";
import assert from "node:assert/strict";
import { beyondPhoto, describePhotoFrame, framesOf, keepOnPhoto, photoFramesError, pictureIn, takenFrameOf, throughFrame, TAKEN, type FramedPhoto, type PhotoFrame } from "./framing.ts";
import type { PresetBody } from "./canvas.ts";
import { fileType } from "./files.ts";
import "./types.ts";

const P = "11111111-1111-4111-8111-111111111111";
const deg = (t: number) => (2 * Math.atan(t) * 180) / Math.PI;
/** A 3:2 photo taken at 24 mm on full frame. */
const photo: FramedPhoto = { width: 6000, height: 4000, angle_of_view: { horizontal: deg(36 / 48), vertical: deg(24 / 48) } };
const preset = (more: Partial<PresetBody> = {}): PresetBody => ({ format: [36, 24], formatName: null, multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes: [24, 48] }, archived: false, ...more });
const presets = (b = preset()) => new Map([[P, b]]);
const frame = (more: Partial<PhotoFrame>): PhotoFrame => ({ id: "f1", name: "One", color: 1, kind: "aspect", portrait: false, cx: 0.5, cy: 0.5, visible: true, ...more });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const rect = (r: { x: number; y: number; w: number; h: number }, x: number, y: number, w: number, h: number) => { near(r.x, x); near(r.y, y); near(r.w, w); near(r.h, h); };

test("a photo through a preset's frame: twice the focal length shows half of it, around the frame's centre", () => {
  const t = throughFrame(photo, frame({ kind: "preset", preset: P, focal: 48, cx: 0.4 }), presets())!;
  rect(t.crop, 0.15, 0.25, 0.5, 0.5);
  near(t.aspect, 1.5);
  assert.equal(Math.round(t.view!.fullFrame), 48);
  assert.equal(beyondPhoto(t.outer), false);
});

test("a delivery aspect is what is left of the picture, the camera's frame lies around it", () => {
  const t = throughFrame(photo, frame({ kind: "preset", preset: P, focal: 48 }), presets(preset({ delivery: 2 })))!;
  rect(t.outer, 0.25, 0.25, 0.5, 0.5);
  rect(t.crop, 0.25, 0.3125, 0.5, 0.375);
  near(t.aspect, 2);
});

test("an aspect ratio and a rectangle need no angle of view, optics do; a missing preset or frame shows nothing", () => {
  const bare = { ...photo, angle_of_view: null };
  const a = throughFrame(bare, frame({ aspect: 3, size: 0.8 }), new Map())!;
  rect(a.crop, 0.1, 0.3, 0.8, 0.4);
  assert.equal(a.view, null);
  const r = throughFrame(bare, frame({ kind: "rect", w: 0.25, h: 0.5, cx: 0.25 }), new Map())!;
  rect(r.crop, 0.125, 0.25, 0.25, 0.5);
  near(r.aspect, 0.75);
  assert.equal(throughFrame(bare, frame({ kind: "preset", preset: P, focal: 48 }), presets()), null);
  assert.equal(throughFrame(photo, frame({ kind: "preset", preset: P, focal: 48 }), new Map()), null);
  assert.equal(throughFrame(photo, "nowhere", presets()), null);
});

test("the frame it was taken with is first among its frames, from the factors it copied, and can be hidden", () => {
  const taken: FramedPhoto = { ...photo, frame: { kind: "preset", preset: P, focal: 48, portrait: false, format: [36, 24], multiplier: 1, squeeze: 1, delivery: null, presetName: "Alexa 35" }, frames: [frame({ id: "own" })] };
  assert.deepEqual(framesOf(taken).map((f) => f.id), [TAKEN, "own"]);
  assert.equal(takenFrameOf(taken)!.name, "Alexa 35 · 48 mm");
  // Its preset is gone, the fact stays.
  near(throughFrame(taken, TAKEN, new Map())!.crop.w, 0.5);
  assert.equal(takenFrameOf({ ...taken, taken_hidden: true })!.visible, false);
  assert.deepEqual(framesOf(photo), []);
});

test("a frame stays on the photo; one that sees more is centred where it does", () => {
  const f = keepOnPhoto(photo, frame({ kind: "rect", w: 0.5, h: 0.2, cx: 0.9, cy: 0 }), new Map());
  near(f.cx, 0.75); near(f.cy, 0.1);
  const wide = keepOnPhoto(photo, frame({ kind: "free", format: [36, 24], multiplier: 1, squeeze: 1, delivery: null, focal: 12, cx: 0.2, cy: 0.9 }), new Map());
  near(wide.cx, 0.5); near(wide.cy, 0.5);
  assert.ok(beyondPhoto(throughFrame(photo, wide, new Map())!.outer));
});

test("where the whole picture lies in a box that shows the crop", () => rect(pictureIn({ x: 0.25, y: 0.5, w: 0.5, h: 0.25 }), -0.5, -2, 2, 4));

test("what a frame stands for", () => {
  assert.equal(describePhotoFrame(frame({ aspect: 2.39 }), photo), "2.39:1");
  assert.equal(describePhotoFrame(frame({ kind: "rect", w: 0.5, h: 0.5 }), photo), "3000 × 2000 px");
  assert.equal(describePhotoFrame(frame({ kind: "preset", preset: P, focal: 35, portrait: true }), photo, () => "Alexa 35"), "Alexa 35 · 35 mm, upright");
  assert.equal(describePhotoFrame(frame({ kind: "free", focal: 35 }), photo), "35 mm");
});

test("what a photo may keep as frames", () => {
  const ok = [frame({ aspect: 2.39, size: 0.8 }), frame({ id: "f2", kind: "rect", w: 0.5, h: 0.4 }), frame({ id: "f3", kind: "preset", preset: P, focal: 35 }), frame({ id: "f4", kind: "free", format: [36, 24], multiplier: 1, squeeze: 1, delivery: null, focal: 35, color: "#ff0000" })];
  assert.equal(photoFramesError(ok), null);
  assert.equal(photoFramesError([]), null);
  for (const bad of [
    "none", [ok[0], ok[0]], [{ ...ok[0], id: TAKEN }], [{ ...ok[0], name: " " }], [{ ...ok[0], color: 9 }], [{ ...ok[0], cx: 1.2 }], [{ ...ok[0], size: 0 }],
    [{ ...ok[1], w: 0 }], [{ ...ok[1], aspect: 2 }], [{ ...ok[2], preset: "x" }], [{ ...ok[3], focal: 35.5 }], [{ ...ok[0], extra: 1 }], [{ ...ok[0], kind: "circle" }], Array.from({ length: 61 }, (_, i) => frame({ id: `g${i}`, aspect: 2, size: 1 })),
  ]) assert.ok(photoFramesError(bad), JSON.stringify(bad).slice(0, 90));
  const check = (b: Record<string, unknown>) => fileType("photo")!.check(b, []);
  assert.equal(check({ exif: {}, readout: {}, frames: ok, takenHidden: true }), null);
  assert.ok(check({ exif: {}, readout: {}, frames: [{}] }));
});
