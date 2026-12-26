import { test } from "node:test";
import assert from "node:assert/strict";
import { holdsText } from "./holds.ts";
import "./types.ts";

const f = (id: string, type: string, container: string | null = null) => ({ id, type, container });

test("a folder that holds only folders says what is in those too", () => {
  const files = [f("top", "folder"), f("a", "folder", "top"), f("b", "folder", "top"), f("c", "collection", "a"), f("p1", "photo", "c"), f("p2", "photo", "b"), f("else", "photo")];
  assert.equal(holdsText(files, "top"), "2 folders · 1 collection · 2 photos");
  assert.equal(holdsText(files, "c"), "1 photo");
});

test("one and several of a type, other types after the photos, nothing at all", () => {
  const files = [f("x", "canvas", "top"), f("p", "photo", "top"), f("s", "folder", "top"), f("y", "canvas", "s"), f("empty", "folder")];
  assert.equal(holdsText(files, "top"), "1 folder · 1 photo · 2 canvases");
  assert.equal(holdsText(files, "s"), "1 canvas");
  assert.equal(holdsText(files, "empty"), "Empty");
});

test("a circle of containers ends", () => {
  assert.equal(holdsText([f("a", "folder", "b"), f("b", "folder", "a")], "a"), "1 folder");
});
