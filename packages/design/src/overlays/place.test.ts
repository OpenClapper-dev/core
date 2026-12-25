import assert from "node:assert/strict";
import test from "node:test";
import { floatLeft } from "./place.ts";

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
