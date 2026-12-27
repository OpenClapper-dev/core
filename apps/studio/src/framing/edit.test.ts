import { test } from "node:test";
import assert from "node:assert/strict";
import type { PhotoFrame } from "@openclapper/model";
import { autoName, boxOf, centreAll, changed, copyOf, frameAt, holdInside, newFrame, putBox, type Photo } from "./edit.ts";

const photo: Photo = { width: 3000, height: 2000, angle_of_view: null };
const none = new Map();
const rect = (more: Partial<PhotoFrame> = {}): PhotoFrame => newFrame("r", 0, { kind: "rect", w: 0.5, h: 0.5, ...more });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test("a new frame is in the middle, in the next colour, with a name that follows what it is until it is named", () => {
  const f = newFrame("a", 8, { kind: "aspect", aspect: 2.39, size: 0.8 });
  assert.deepEqual([f.color, f.name, f.cx, f.visible], [1, "2.39:1", 0.5, true]);
  assert.equal(changed(photo, f, { aspect: 16 / 9 }, none).name, "16:9");
  assert.equal(changed(photo, { ...f, name: "Wide" }, { aspect: 2 }, none).name, "Wide");
  assert.equal(autoName({ kind: "preset", focal: 35 }), "35 mm");
});

test("a copy has a number of its own", () => {
  const f = { ...rect(), name: "Door" };
  assert.equal(copyOf(f, "b", [f]).name, "Door 2");
  assert.equal(copyOf({ ...f, name: "Door 2" }, "c", [f, { ...f, name: "Door 2" }]).name, "Door 3");
});

test("a box put on a rectangle is cut off at the photo's edges, on a ratio it keeps the ratio", () => {
  const r = putBox(photo, rect(), { x: -300, y: 500, w: 1800, h: 500 });
  near(r.w!, 0.5); near(r.cx, 0.25); near(r.h!, 0.25); near(r.cy, 0.375);
  const a = putBox(photo, newFrame("a", 0, { kind: "aspect", aspect: 2, size: 1 }), { x: 0, y: 0, w: 1500, h: 750 });
  near(a.size!, 0.5); near(a.cx, 0.25);
  assert.deepEqual(boxOf(photo, a, none), { x: 0, y: 0, w: 1500, h: 750 });
  // Never thinner than the least a frame may be.
  near(putBox(photo, rect(), { x: 10, y: 10, w: 1, h: 1000 }).w!, 0.01);
});

test("a resize stops at the photo's edges, with a ratio in both directions at once", () => {
  // Held at the top left corner (1000, 500), 1000 × 1000: it may grow to twice the width, one and a half the height.
  const at0 = { x: 1000, y: 500, w: 0, h: 0 }, at1 = { x: 1000, y: 500, w: 1000, h: 1000 };
  assert.deepEqual(holdInside([5, 5], at0, at1, photo, false), [2, 1.5]);
  assert.deepEqual(holdInside([5, 5], at0, at1, photo, true), [1.5, 1.5]);
  assert.deepEqual(holdInside([0.5, 0.5], at0, at1, photo, true), [0.5, 0.5]);
});

test("a frame is taken by its edge, the topmost first", () => {
  const a = rect(), b = { ...rect({ w: 0.2, h: 0.2 }), id: "b" };
  assert.equal(frameAt(photo, [a, b], [752, 1000], 10, none)?.id, "r");
  assert.equal(frameAt(photo, [a, b], [1205, 1000], 10, none)?.id, "b");
  assert.equal(frameAt(photo, [a, b], [1500, 1000], 10, none), null);
  assert.equal(frameAt(photo, [a, b], [740, 100], 10, none), null);
});

test("linked centres: all on one, as far as the largest can go", () => {
  const all = centreAll(photo, [rect(), { ...rect({ w: 0.2, h: 0.2 }), id: "b" }, { ...rect({ w: 1, h: 0.3 }), id: "c" }], 0.9, 0.1, none);
  assert.deepEqual(all.map((f) => [f.cx, f.cy]), [[0.75, 0.25], [0.75, 0.25], [0.5, 0.25]]);
});
