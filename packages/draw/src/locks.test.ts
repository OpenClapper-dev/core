import { test } from "node:test";
import assert from "node:assert/strict";
import { badgeAt, badgeCorner, hitOf, lockOf, underPoint } from "./locks.ts";
import type { Obj } from "./units.ts";

const paper = { w: 1000, h: 500 };
const o = (id: string, x: number, y: number, w: number, h: number, more: Partial<Obj> = {}): Obj => ({ id, kind: "rect", name: id, x: x / 1000, y: y / 500, w: w / 1000, h: h / 500, stroke: 1, fill: 2, width: 2, opacity: 1, visible: true, locked: false, ...more });
const back = o("back", 100, 100, 600, 300, { locked: true });

test("a locked object is under the pointer where nothing lies on it", () => {
  const objs = [back, o("photo", 200, 150, 100, 100, { kind: "file" })];
  assert.deepEqual(underPoint(objs, [150, 120], paper), { id: "back", lock: true });
  assert.deepEqual(underPoint(objs, [250, 200], paper), { id: "photo", lock: false });
  assert.equal(underPoint(objs, [50, 50], paper), null);
  assert.equal(underPoint([{ ...back, visible: false }], [150, 120], paper), null);
});

test("the topmost locked one, also over an object that can be taken", () => {
  assert.deepEqual(underPoint([back, o("top", 200, 150, 100, 100, { locked: true })], [250, 200], paper), { id: "top", lock: true });
  assert.deepEqual(underPoint([{ ...back, locked: false }, o("top", 200, 150, 100, 100, { locked: true })], [250, 200], paper), { id: "top", lock: true });
});

test("a locked frame without a fill shows what is behind it, its outline is itself", () => {
  const objs = [o("photo", 200, 150, 100, 100), { ...back, fill: undefined }];
  assert.deepEqual(underPoint(objs, [250, 200], paper), { id: "photo", lock: false });
  assert.deepEqual(underPoint(objs, [400, 300], paper), { id: "back", lock: true });
  assert.deepEqual(underPoint([o("all", 0, 0, 1000, 500), { ...back, fill: undefined }], [103, 200], paper), { id: "back", lock: true });
});

test("a turned object, an ellipse and a line are hit where they are drawn", () => {
  const bar = o("bar", 400, 240, 200, 20, { rot: 90 });
  assert.equal(hitOf(bar, [500, 170], paper), "on");
  assert.equal(hitOf(bar, [420, 250], paper), null);
  assert.equal(hitOf(o("e", 100, 100, 200, 200, { kind: "ellipse" }), [108, 108], paper), null);
  const line = o("l", 100, 100, 200, 200, { kind: "line", pts: [[0, 0], [1, 1]] });
  assert.equal(hitOf(line, [200, 205], paper), "on");
  assert.equal(hitOf(line, [280, 120], paper), null);
});

test("a locked group holds its members and has the lock", () => {
  const objs = [o("a", 100, 100, 50, 50, { group: "g" }), o("b", 300, 100, 50, 50, { group: "g", locked: true }), o("g", 0, 0, 0, 0, { kind: "group", locked: true })];
  assert.equal(lockOf(objs, objs[1]), "g");
  assert.deepEqual(underPoint(objs, [120, 120], paper), { id: "g", lock: true });
  assert.equal(badgeAt(objs, [200, 120], paper, 1, null, 10), null, "the gap does not call the badge");
  assert.equal(badgeAt(objs, [200, 120], paper, 1, "g", 10), "g", "but it keeps it on the way to the corner");
  assert.deepEqual(badgeCorner(objs, objs[2], paper), [0.35, 0.2]);
  // Locked by itself in a group that is not.
  assert.equal(lockOf([objs[1], { ...objs[2], locked: false }], objs[1]), "b");
});

test("the badge goes over an object that can be taken, and with the lock", () => {
  const objs = [back, o("photo", 200, 150, 100, 100)];
  assert.equal(badgeAt(objs, [250, 200], paper, 1, "back", 10), null);
  assert.equal(badgeAt([{ ...back, locked: false }], [705, 90], paper, 1, "back", 10), null);
  assert.equal(badgeAt(objs, [705, 95], paper, 1, "back", 10), "back");
});

test("a small locked object keeps its badge on the way to it, over what lies behind", () => {
  const small = o("small", 300, 300, 20, 20, { locked: true });
  for (const behind of [back, { ...back, locked: false }]) {
    assert.equal(badgeAt([behind, small], [326, 294], paper, 1, "small", 10), "small");
    assert.equal(badgeAt([behind, small], [340, 280], paper, 1, "small", 10), behind.locked ? "back" : null);
    assert.equal(badgeAt([behind, small], [326, 294], paper, 1, null, 10), behind.locked ? "back" : null);
  }
});

test("the badge's corner turns with the object and stays on the surface", () => {
  const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} is not ${b}`));
  near(badgeCorner([], o("q", 400, 200, 100, 100, { rot: 90 }), paper), [0.5, 0.6]);
  near(badgeCorner([], o("big", -100, -100, 1200, 700), paper), [1, 0]);
});

test("an area is pressed through below its title, and there itself where nothing else lies", () => {
  const area = o("area", 100, 100, 600, 300, { kind: "area", fill: null }), photo = o("photo", 200, 200, 100, 100, { kind: "file" });
  assert.equal(hitOf(area, [300, 110], paper), "on");
  assert.equal(hitOf(area, [300, 160], paper), "through");
  assert.equal(underPoint([area, photo], [250, 250], paper)?.id, "photo");
  assert.equal(underPoint([photo, { ...area, locked: true }], [250, 250], paper)?.id, "photo");
  assert.deepEqual(underPoint([area, photo], [600, 300], paper), { id: "area", lock: false });
});
