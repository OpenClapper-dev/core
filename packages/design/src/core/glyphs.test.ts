import assert from "node:assert/strict";
import { test } from "node:test";
import { folderLook, TYPE_COLORS, TYPE_GLYPHS } from "./glyphs.ts";

test("every type with a glyph has a colour, and the other way round", () => {
  assert.deepEqual(Object.keys(TYPE_COLORS).sort(), Object.keys(TYPE_GLYPHS).sort());
});

test("a glyph on a folder means a fixed one (#746)", () => {
  assert.deepEqual(folderLook(null), { glyph: "folder", color: 5 });
  assert.deepEqual(folderLook("shot"), { glyph: "film-frame", color: TYPE_COLORS.shot });
  assert.deepEqual(folderLook("desktop"), { glyph: "desktop", color: 0 });
  for (const t of ["photo", "person", "breakdown", "character", "flow", "settings"]) assert.notEqual(folderLook(t).glyph, "folder");
});

test("the clapperboard is the product's: no file type or app has it (#735)", () => {
  assert.ok(!(Object.values(TYPE_GLYPHS) as string[]).includes("slate"));
  assert.equal(TYPE_GLYPHS.shot, "film-frame");
});
