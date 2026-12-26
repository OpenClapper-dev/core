import { test } from "node:test";
import assert from "node:assert/strict";
import { inParts, targetsLine } from "./bulk.ts";

const line = (photos: number, collections: number, through: number, others = 0) =>
  targetsLine({ files: [...Array.from({ length: photos }, () => ({ type: "photo" })), ...Array.from({ length: others }, () => ({ type: "shot" }))], collections: Array.from({ length: collections }, () => ({ type: "collection" })), through });

test("the line says how many files get the changes, and how many through collections", () => {
  assert.equal(line(21, 3, 11), "21 photos get the changes (11 through 3 collections)");
  assert.equal(line(2, 1, 1), "2 photos get the changes (1 through 1 collection)");
  assert.equal(line(4, 1, 2, 1), "5 files get the changes (2 through 1 collection)");
  assert.equal(line(1, 1, 1), "1 photo in 1 collection gets the changes");
  assert.equal(line(9, 2, 9), "9 photos in 2 collections get the changes");
  assert.equal(line(3, 1, 0), "3 photos get the changes", "the collection's photos are all selected themselves");
  assert.equal(line(0, 1, 0), "No photos in the collection");
  assert.equal(line(0, 2, 0), "No photos in the collections");
});

test("a long list goes out in parts", () => {
  assert.deepEqual(inParts([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(inParts([1, 2], 2), [[1, 2]]);
});
