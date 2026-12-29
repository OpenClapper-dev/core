import assert from "node:assert/strict";
import test from "node:test";
import { hangAt, modeOf, underAt } from "./says.ts";

const keys = (k: Partial<Record<"ctrlKey" | "metaKey" | "altKey", boolean>> = {}) => ({ ctrlKey: false, metaKey: false, altKey: false, ...k });
const page = { w: 1000, h: 600 }, size = { w: 120, h: 50 };

test("plain moves, Ctrl copies, Alt links; Ctrl wins over Alt", () => {
  assert.equal(modeOf(keys()), "move");
  assert.equal(modeOf(keys({ ctrlKey: true })), "copy");
  assert.equal(modeOf(keys({ metaKey: true })), "copy");
  assert.equal(modeOf(keys({ altKey: true })), "link");
  assert.equal(modeOf(keys({ altKey: true, ctrlKey: true })), "copy");
});

test("the card hangs below the pointer, above it at the lower edge, and stays inside at the right", () => {
  assert.deepEqual(hangAt({ x: 100, y: 100 }, size, page), { x: 112, y: 110 });
  assert.deepEqual(hangAt({ x: 100, y: 580 }, size, page), { x: 112, y: 520 });
  assert.deepEqual(hangAt({ x: 990, y: 100 }, size, page), { x: 880, y: 110 });
});

test("a lifted item's label is under it near the pointer, above it where there is no room", () => {
  const row = { left: 100, top: 200, width: 800, height: 30 };
  assert.deepEqual(underAt({ x: 700 }, row, size, page), { x: 640, y: 236 });
  assert.deepEqual(underAt({ x: 110 }, row, size, page), { x: 100, y: 236 });
  assert.deepEqual(underAt({ x: 700 }, { ...row, top: 560 }, size, page), { x: 640, y: 504 });
});
