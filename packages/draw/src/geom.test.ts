import { test } from "node:test";
import assert from "node:assert/strict";
import { anchorOf, angleTo, boundsOf, boxAt, clampFactors, cornersOf, inBox, inSteps, isEdge, keepsRatio, norm, pointOf, resizeFactors, scalePart, turnPart, withHeight, withWidth, type Box, type Handle, type P } from "./geom.ts";

const near = (a: readonly number[], b: readonly number[], what?: string) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${what ?? ""} ${a} is not ${b}`));
const box: Box = { x: 10, y: 20, w: 100, h: 50 };
/** A handle dragged to `p`, as the editor does it. */
const drag = (b: Box, h: Handle, p: P, ratio = false, centre = false) => boxAt(b, h, resizeFactors(b, h, p, { ratio, centre }), centre);

test("points of a box, upright and turned", () => {
  near(pointOf(box, [1, 1]), [110, 70]);
  near(pointOf({ ...box, rot: 90 }, [1, 0]), [60, 95]);
  assert.equal(cornersOf(box).length, 4);
  assert.ok(isEdge([1, 0]) && !isEdge([1, 1]));
});

test("the box around turned boxes holds their corners; around none it is empty", () => {
  const b = boundsOf([{ ...box, rot: 90 }]);
  near([b.x, b.y, b.w, b.h], [35, -5, 50, 100]);
  assert.deepEqual(boundsOf([]), { x: 0, y: 0, w: 0, h: 0 });
});

test("a point in a turned box", () => {
  assert.ok(inBox({ ...box, rot: 90 }, [60, 90]));
  assert.ok(!inBox(box, [60, 90]));
  assert.ok(inBox(box, [60, 72], 3));
});

test("a corner stretches both sides, an edge one; what is opposite stays", () => {
  const c = drag(box, [1, 1], [210, 120]);
  near([c.x, c.y, c.w, c.h], [10, 20, 200, 100]);
  const e = drag(box, [-1, 0], [0, 999]);
  near([e.x, e.y, e.w, e.h], [0, 20, 110, 50]);
});

test("in proportion an edge grows evenly to both sides, and Alt holds the centre", () => {
  const e = drag(box, [1, 0], [210, 45], true);
  near([e.x, e.y, e.w, e.h], [10, -5, 200, 100]);
  const c = drag(box, [1, 1], [160, 95], false, true);
  near([c.x, c.y, c.w, c.h], [-40, -5, 200, 100]);
});

test("the held corner of a turned box does not move", () => {
  const b = { ...box, rot: 33 }, h: Handle = [1, 1], was = anchorOf(b, h, false);
  near(anchorOf(drag(b, h, [170, 140]), h, false), was);
});

test("factors stay above the least side, both alike in proportion", () => {
  assert.deepEqual(clampFactors(box, [-1, 0.01], 10, false), [0.1, 0.2]);
  assert.deepEqual(clampFactors(box, [-1, -1], 10, true), [0.1, 0.1]);
  // A side already shorter than that is not made longer.
  assert.deepEqual(clampFactors({ ...box, h: 5 }, [1, 0], 10, false), [1, 1]);
});

test("what keeps the ratio: the scale tool, a chain, a stencil", () => {
  assert.equal(keepsRatio({ lock: false }), false);
  assert.ok(keepsRatio({ lock: true }) && keepsRatio({ lock: false, fixed: true }) && keepsRatio({ lock: false, scaling: true }));
});

test("a text's box changes its height from the top, its width from the left, also turned", () => {
  const b = { ...box, rot: 40 };
  near(pointOf(withHeight(b, 90), [0, -1]), pointOf(b, [0, -1]));
  near(pointOf(withWidth(b, 160), [-1, 0]), pointOf(b, [-1, 0]));
});

test("one of a selection scales around its anchor; content only with the scale tool", () => {
  const o = { ...box, width: 4, size: 20 };
  const s = scalePart(o, [0, 0], [2, 2], true);
  near([s.x, s.y, s.w, s.h, s.width, s.size!], [20, 40, 200, 100, 8, 40]);
  const m = scalePart(o, [0, 0], [2, 1], false);
  near([m.x, m.w, m.h, m.width, m.size!], [20, 200, 50, 4, 20]);
  // A stencil keeps its ratio when the selection is stretched.
  const f = scalePart({ ...o, fixed: true }, [0, 0], [3, 1], false);
  near([f.w, f.h], [100, 50]);
});

test("one of a selection turned around the middle turns with it", () => {
  const t = turnPart({ x: 100, y: 0, w: 20, h: 20, rot: 350 }, [0, 10], 90);
  near([t.x, t.y, t.rot!], [-10, 110, 80]);
});

test("angles", () => {
  assert.equal(norm(-90), 270);
  assert.equal(norm(720), 0);
  assert.equal(angleTo([0, 0], [0, 5]), 90);
  assert.equal(inSteps(52), 45);
});
