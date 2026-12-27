import { test } from "node:test";
import assert from "node:assert/strict";
import { sameAs, snapMove, snapResize, targetsOf, type Targets } from "./snap.ts";
import { resizeFactors, type Box, type Handle, type P } from "./geom.ts";

const paper = { w: 1000, h: 500 };
const other = { id: "a", name: "Blue", box: { x: 300, y: 100, w: 120, h: 80 }, bounds: { x: 300, y: 100, w: 120, h: 80 } };
const b: Box = { x: 100, y: 300, w: 100, h: 50 };
const free = { ratio: false, centre: false };

test("lines: the paper's edges and middle, the others', the grid's inner ones", () => {
  const t = targetsOf([other], paper, 250);
  assert.deepEqual(t.xs, [0, 500, 1000, 300, 360, 420, 250, 500, 750]);
  assert.deepEqual(t.ys, [0, 250, 500, 100, 140, 180, 250]);
  assert.deepEqual(targetsOf([], paper).xs, [0, 500, 1000]);
  assert.deepEqual(t.sizes, [{ id: "a", name: "Blue", w: 120, h: 80 }]);
});

test("a move is held per direction by the nearest line within reach", () => {
  const t = targetsOf([other], paper);
  // The right edge comes to 297: the other's left edge at 300 holds it; nothing holds it upright.
  assert.deepEqual(snapMove(b, [97, 20], t, 6), { d: [100, 20], guides: [{ line: "v", at: 300 }] });
  assert.deepEqual(snapMove(b, [80, 20], t, 6), { d: [80, 20], guides: [] });
  // A point (a line's end, a light) is a box without a size.
  assert.deepEqual(snapMove({ x: 10, y: 10, w: 0, h: 0 }, [287, 0], t, 6).d, [290, 0]);
});

const resize = (box: Box, h: Handle, p: P, t: Targets, m = free) => snapResize(box, h, resizeFactors(box, h, p, m), m, t, 6);

test("a resize is held by a line, or by another's width", () => {
  const t = targetsOf([other], paper);
  const line = resize(b, [1, 0], [303, 0], t);
  assert.equal(line.f[0], 2);
  assert.deepEqual(line.guides, [{ line: "v", at: 300 }]);
  const same = resize(b, [1, 0], [217, 0], t);
  assert.equal(same.f[0], 1.2);
  assert.deepEqual(same.guides, [{ same: "w", id: "a", as: "Blue", size: 120 }]);
  assert.deepEqual(resize(b, [1, 0], [250, 0], t).guides, []);
});

test("what it agrees with, in words", () => {
  const g = (same: "w" | "h", id: string) => ({ same, id, as: id, size: 1 });
  assert.deepEqual(sameAs([{ line: "v", at: 1 }, g("w", "Blue"), g("h", "Red")]), ["same width as Blue", "same height as Red"]);
  assert.deepEqual(sameAs([g("w", "Red"), g("w", "Blue"), g("h", "Blue")]), ["same size as Blue"]);
  assert.deepEqual(sameAs([]), []);
});

test("in proportion one thing holds the whole box; a turned box is not held", () => {
  const t = targetsOf([other], paper), r = resize(b, [1, 1], [221, 361], t, { ratio: true, centre: false });
  assert.equal(r.f[0], r.f[1]);
  assert.equal(r.f[0], 1.2);
  assert.deepEqual(resize({ ...b, rot: 10 }, [1, 0], [303, 0], t).guides, []);
});
