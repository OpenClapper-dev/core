import { test } from "node:test";
import assert from "node:assert/strict";
import { contrast, evenTone, luminance, rgbOf } from "./tone.ts";

// The eight drawing colours and the neutral one as Sun has them, and the surfaces of both themes (packages/design, tokens.css).
const COLOURS = ["#C2410C", "#96690A", "#4D7C0F", "#0F766E", "#0369A1", "#4338CA", "#A21CAF", "#BE123C", "#52524F"];
const GROUNDS = ["#FFFFFF", "#1B1B1C"];

test("every drawing colour of a transparent picture reads on both themes' surfaces", () => {
  for (const c of COLOURS) for (const g of GROUNDS) {
    const k = contrast(luminance(rgbOf(evenTone(c))), luminance(rgbOf(g)));
    assert.ok(k >= 3.8, `${c} as ${evenTone(c)} on ${g}: ${k.toFixed(2)}`);
  }
});
test("a light colour is darkened, one in the middle stays about as it is", () => {
  assert.ok(luminance(rgbOf(evenTone("#E0B050"))) < luminance(rgbOf("#E0B050")));
  const mid = evenTone("#C2410C"), [a, b] = [rgbOf(mid), rgbOf(evenTone(mid))];
  assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 1));
});
