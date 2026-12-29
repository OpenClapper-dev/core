import assert from "node:assert/strict";
import test from "node:test";
import { floatBeside, floatLeft, nextEntry } from "./place.ts";

test("a submenu goes to the right of its item, to the left where the screen ends, and never leaves it", () => {
  const screen = { w: 1000, h: 600 }, size = { w: 200, h: 300 };
  assert.deepEqual(floatBeside({ left: 100, right: 300, top: 50 }, size, screen), { left: 304, top: 46, side: "right" });
  assert.deepEqual(floatBeside({ left: 700, right: 900, top: 50 }, size, screen), { left: 496, top: 46, side: "left" });
  assert.deepEqual(floatBeside({ left: 500, right: 700, top: 50 }, size, screen, "left"), { left: 296, top: 46, side: "left" }, "its menu went left: so does it");
  assert.deepEqual(floatBeside({ left: 100, right: 300, top: 50 }, size, screen, "left"), { left: 304, top: 46, side: "right" });
  assert.deepEqual(floatBeside({ left: 100, right: 300, top: 500 }, size, screen), { left: 304, top: 296, side: "right" }, "higher near the bottom");
  assert.deepEqual(floatBeside({ left: 10, right: 210, top: 50 }, size, { w: 360, h: 600 }), { left: 156, top: 46, side: "right" }, "a narrow page: over its menu");
  assert.deepEqual(floatBeside({ left: 10, right: 210, top: 50 }, { w: 200, h: 900 }, screen), { left: 214, top: 4, side: "right" }, "taller than the screen: from its top");
});
test("the keys of a menu go round, and a letter to the next entry that starts with it", () => {
  const labels = ["Folder", "Shot", "Set", "Sketch"];
  assert.deepEqual([nextEntry("ArrowDown", -1, labels, false), nextEntry("ArrowDown", 3, labels, false), nextEntry("ArrowUp", -1, labels, false), nextEntry("ArrowUp", 0, labels, false)], [0, 0, 3, 3]);
  assert.deepEqual([nextEntry("Home", 2, labels, false), nextEntry("End", 0, labels, false)], [0, 3]);
  assert.deepEqual([nextEntry("s", -1, labels, true), nextEntry("s", 1, labels, true), nextEntry("S", 3, labels, true), nextEntry("x", 0, labels, true), nextEntry("s", 0, labels, false)], [1, 2, 1, -1, -1]);
  assert.equal(nextEntry("ArrowDown", -1, [], true), -1);
});

test("lines up with the wanted edge when it fits", () => {
  assert.equal(floatLeft({ left: 100, right: 180 }, 200, 1000, "start"), 100);
  assert.equal(floatLeft({ left: 700, right: 780 }, 200, 1000, "end"), 580);
});
test("takes the other edge when the wanted one would leave the screen", () => {
  // A select at the right edge, asked to grow to the right.
  assert.equal(floatLeft({ left: 900, right: 980 }, 200, 1000, "start"), 780);
  // A menu at the left edge, asked to grow to the left.
  assert.equal(floatLeft({ left: 10, right: 60 }, 200, 1000, "end"), 10);
});
test("stays on the screen when neither edge fits", () => {
  assert.equal(floatLeft({ left: 150, right: 250 }, 380, 400, "start"), 16);
  assert.equal(floatLeft({ left: 150, right: 250 }, 380, 400, "end"), 4);
});
