import { test } from "node:test";
import assert from "node:assert/strict";
import { cellsAt, inRows, linesIn, seenIn, touches, viewOn } from "./plane.ts";
import { targetsOf } from "./snap.ts";
import { toStore, type Obj } from "./units.ts";

const ROOM = { w: 1000, h: 600 }, ZOOM = { min: 0.02, max: 4 };

test("a box is shown whole in the middle, and what is seen then holds it", () => {
  const b = { x: -300, y: 5000, w: 4000, h: 1000 }, v = viewOn(b, ROOM, ZOOM), seen = seenIn(v, ROOM);
  assert.ok(Math.abs(v.z - 920 / 4000) < 1e-9);
  assert.ok(seen.x <= b.x && seen.y <= b.y && seen.x + seen.w >= b.x + b.w && seen.y + seen.h >= b.y + b.h);
  assert.ok(Math.abs(seen.x + seen.w / 2 - 1700) < 1e-6 && Math.abs(seen.y + seen.h / 2 - 5500) < 1e-6);
  assert.equal(viewOn({ x: 0, y: 0, w: 10, h: 10 }, ROOM, { ...ZOOM, max: 1 }).z, 1);
  assert.equal(viewOn({ x: 0, y: 0, w: 1e6, h: 10 }, ROOM, ZOOM).z, 0.02);
});

test("what lies outside the view is known, with room around it", () => {
  const near = { x: 0, y: 0, w: 100, h: 100 }, at = (x: number) => ({ x, y: 10, w: 20, h: 20 });
  assert.ok(touches(at(90), near) && !touches(at(140), near) && touches(at(140), near, 0.5) && !touches(at(-71), near, 0.5));
});

test("a grid seen from far away shows every fifth line", () => {
  assert.deepEqual([cellsAt(50, 1), cellsAt(50, 0.1), cellsAt(50, 0.02)], [50, 250, 1250]);
  assert.deepEqual(linesIn(50, -120, 200), [-100, -50, 0, 50].map((x) => x));
});

test("on a surface without edges only what is seen holds a moved thing, and no paper does", () => {
  const thing = (id: string, x: number) => ({ id, name: id, box: { x, y: 0, w: 10, h: 10 }, bounds: { x, y: 0, w: 10, h: 10 } });
  const t = targetsOf([thing("here", 100), thing("far", 9000)], { w: 1000, h: 1000 }, 100, { x: 50, y: -20, w: 200, h: 100 });
  assert.deepEqual(t.sizes.map((s) => s.id), ["here"]);
  assert.deepEqual(t.xs, [100, 105, 110, 100, 200]);
  assert.deepEqual(targetsOf([], { w: 1000, h: 500 }).xs, [0, 500, 1000]);
});

test("a place far out is kept where the surface reaches that far", () => {
  const o = { id: "a", kind: "rect", name: "", x: 321.1234567, y: -50, w: 1, h: 1, stroke: 0, width: 1, opacity: 1, visible: true, locked: false } as Obj;
  assert.equal(toStore(o).x, 10);
  assert.equal(toStore(o, 1000).x, 321.123457);
});

test("files placed together stand in rows around the point", () => {
  const at = inRows([{ w: 4, h: 3 }, { w: 3, h: 4 }, { w: 4, h: 3 }], [0, 0], 1);
  assert.deepEqual(at, [[-4, -4], [1, -4], [-4, 1]]);
  assert.deepEqual(inRows([{ w: 4, h: 2 }], [10, 10], 1), [[8, 9]]);
});
