import { test } from "node:test";
import assert from "node:assert/strict";
import type { CanvasObject } from "@openclapper/model";
import { around, boxed, boxOf, inBoxOf, pointAt, sizeOnScreen, toEdit, toStore } from "./units.ts";
import { turn, type P } from "./geom.ts";

const paper = { w: 1600, h: 800 };
const stored: CanvasObject = { id: "a", kind: "line", name: "Line", x: 0.25, y: 0.5, w: 0.1, h: 0.2, pts: [0, 0, 1, 1], stroke: 1, width: 3, opacity: 1, visible: true, locked: false };
const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`));

test("stored and back is the same; rounded, within what a body holds, nothing undefined", () => {
  assert.deepEqual(toEdit(stored).pts, [[0, 0], [1, 1]]);
  assert.deepEqual(toStore(toEdit(stored)), stored);
  const out = toStore({ ...toEdit(stored), x: 0.12345678, w: 25, width: 260.00004, pts: [[0.123456, 0]], rot: undefined });
  assert.deepEqual([out.x, out.w, out.width, out.pts], [0.123457, 20, 200, [0.1235, 0]]);
  assert.ok(!("rot" in out));
});

test("a box in px of the paper and back", () => {
  const o = toEdit(stored), b = boxOf(o, paper);
  assert.deepEqual([b.x, b.y, b.w, b.h], [400, 400, 160, 160]);
  near(Object.values(inBoxOf(o, { ...b, x: 0 }, paper)).filter((v) => typeof v === "number").slice(0, 4), [0, 0.5, 0.1, 0.2]);
});

test("the box around a turned object is measured where both directions are alike", () => {
  // 160 × 160 px turned by 90° is the same box, though not in fractions.
  const b = around([{ ...toEdit(stored), rot: 90 }], paper);
  near([b.x, b.y, b.w, b.h], [0.25, 0.5, 0.1, 0.2]);
});

test("points as a box: a level line keeps a height that can be hit", () => {
  assert.deepEqual(boxed([[0.2, 0.5], [0.6, 0.5]], 0.001), { x: 0.2, y: 0.5, w: 0.39999999999999997, h: 0.001, pts: [[0, 0], [1, 0]] });
});

test("a point on a surface that is zoomed and turned (#426)", () => {
  assert.deepEqual(pointAt({ left: 100, top: 50, width: 400, height: 200 }, paper, 200, 150), [0.25, 0.5]);
  // 400 × 200 on screen, turned by 30° about its middle at (0, 0).
  const c = Math.cos(Math.PI / 6), s = 0.5, w = 400 * c + 200 * s, h = 400 * s + 200 * c, rect = { left: -w / 2, top: -h / 2, width: w, height: h };
  const size = sizeOnScreen(rect, paper, 30);
  near([size.w, size.h], [400, 200]);
  const at: P = turn([100, -50], 30);
  near(pointAt(rect, paper, at[0], at[1], 30), [0.75, 0.25]);
});
