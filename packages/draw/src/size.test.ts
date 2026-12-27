import { test } from "node:test";
import assert from "node:assert/strict";
import { boxAround, chainOf, grow, holdsPress, keepsRatio, typed, withChain } from "./size.ts";
import { boxOf, toStore, type Obj } from "./units.ts";

const paper = { w: 1000, h: 500 };
const o = (id: string, kind: Obj["kind"], more: Partial<Obj> = {}): Obj => ({ id, kind, name: id, x: 0.1, y: 0.2, w: 0.2, h: 0.2, stroke: 1, width: 4, opacity: 1, visible: true, locked: false, ...more });
const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));
const box = (x: Obj) => { const b = boxOf(x, paper); return [b.x, b.y, b.w, b.h]; };

test("the chain of one object: on for a picture, always for a stencil, off for the rest; only what differs is stored", () => {
  assert.ok(keepsRatio(o("p", "picture")) && keepsRatio(o("s", "stencil", { keepRatio: false })) && !keepsRatio(o("r", "rect")));
  assert.equal(toStore(withChain(o("p", "picture"), false)).keepRatio, false);
  assert.ok(!("keepRatio" in toStore(withChain(o("p", "picture", { keepRatio: false }), true))));
  assert.equal(withChain(o("r", "rect"), true).keepRatio, true);
  assert.deepEqual(chainOf([o("s", "stencil")], [], false), { on: true, fixed: true });
  assert.deepEqual(chainOf([o("p", "picture")], [], false), { on: true, fixed: false });
});

test("a group and several objects: off, but held by a member that keeps its ratio", () => {
  const g = o("g", "group"), r = o("r", "rect"), p = o("p", "picture");
  assert.deepEqual(chainOf([g], [r], true), { on: false, fixed: false });
  assert.deepEqual(chainOf([{ ...g, keepRatio: true }], [r], false), { on: true, fixed: false });
  assert.deepEqual(chainOf([g], [r, p], false), { on: true, fixed: true });
  assert.deepEqual(chainOf([g], [r, { ...p, keepRatio: false }], false), { on: false, fixed: false });
  assert.deepEqual(chainOf([r, r], [r, r], true), { on: true, fixed: false });
  assert.deepEqual(chainOf([r, { ...g, keepRatio: true }], [r], false), { on: true, fixed: true });
});

test("one of a selection: lines and letters only grow with the scale tool", () => {
  near(box(grow(o("r", "rect"), [0, 0], [2, 1.5], false, paper)), [200, 150, 400, 150]);
  assert.equal(grow(o("r", "rect"), [0, 0], [2, 2], false, paper).width, 4);
  assert.equal(grow(o("r", "rect"), [0, 0], [2, 2], true, paper).width, 8);
  // Stretched, a text with a wrap width gets wider around where its middle went, one without only moves; scaled, the letters grow.
  const t = o("t", "text", { size: 20 }), wraps = { ...t, lines: ["a"] };
  near(box(grow(wraps, [0, 0], [2, 2], false, paper)), [200, 250, 400, 100]);
  near(box(grow(t, [0, 0], [2, 2], false, paper)), [300, 250, 200, 100]);
  assert.equal(grow(t, [0, 0], [2, 2], false, paper).size, 20);
  near(box(grow(t, [0, 0], [2, 2], true, paper)), [200, 200, 400, 200]);
  assert.equal(grow(t, [0, 0], [2, 2], true, paper).size, 40);
});

test("a press in a gap of the selection's box is on the selection; a line shows a box only with the scale tool", () => {
  const two = boxAround([o("r", "rect"), o("q", "rect", { x: 0.5 })], paper);
  assert.ok(holdsPress(two, null, false, [400, 150]));
  assert.ok(!holdsPress(two, null, false, [400, 201]));
  const line = o("l", "arrow"), b = boxOf(line, paper);
  assert.ok(!holdsPress(b, line, false, [150, 150]) && holdsPress(b, line, true, [150, 150]));
  // A turned box as it is shown.
  const pen = { ...boxOf(o("p", "pen"), paper), rot: 90 };
  assert.ok(holdsPress(pen, o("p", "pen"), false, [200, 230]) && !holdsPress(pen, o("p", "pen"), false, [110, 150]));
});

test("typed: a side alone, or both with the chain; a place moves everything", () => {
  const r = o("r", "rect");
  near(box(typed([r], true, { w: 300 }, false, paper)[0]), [100, 100, 300, 100]);
  near(box(typed([r], true, { w: 300 }, true, paper)[0]), [100, 100, 300, 150]);
  near(box(typed([r], true, { h: 50 }, true, paper)[0]), [100, 100, 100, 50]);
  near(box(typed([r], true, { x: 7 }, true, paper)[0]), [7, 100, 200, 100]);
  // A text's typed width is where it wraps from then on.
  assert.deepEqual(typed([o("t", "text")], true, { w: 300 }, false, paper)[0].lines, []);
  assert.equal(typed([o("t", "text")], true, { x: 3 }, false, paper)[0].lines, undefined);
  const two = [r, o("q", "rect", { x: 0.5 })], b = boxAround(two, paper);
  near([b.x, b.y, b.w, b.h], [100, 100, 600, 100]);
  const wide = typed(two, false, { w: 1200 }, false, paper);
  near([...box(wide[0]), ...box(wide[1])], [100, 100, 400, 100, 900, 100, 400, 100]);
  const c = boxAround(typed(two, false, { h: 200 }, true, paper), paper);
  near([c.x, c.y, c.w, c.h], [100, 100, 1200, 200]);
  near(box(typed(two, false, { y: 0 }, false, paper)[1]), [500, 0, 200, 100]);
});
