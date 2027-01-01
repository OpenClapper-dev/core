import assert from "node:assert/strict";
import { test } from "node:test";
import { TYPE_GLYPHS } from "./glyphs.ts";

test("the clapperboard is the product's: no file type or app has it (#735)", () => {
  assert.ok(!(Object.values(TYPE_GLYPHS) as string[]).includes("slate"));
  assert.equal(TYPE_GLYPHS.shot, "film-frame");
});
