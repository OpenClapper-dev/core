import { test } from "node:test";
import assert from "node:assert/strict";
import { firstLine, layoutText, LINE, PAD, wrapLines } from "./text.ts";

/** Every letter half as wide as the text is large. */
const measure = (t: string, size: number) => t.length * size * 0.5;
const wide = (t: string) => t.length;

test("lines break at spaces, typed breaks stay, a long word breaks inside", () => {
  assert.deepEqual(wrapLines("one two three", 7, wide), ["one two", "three"]);
  assert.deepEqual(wrapLines("a\n\nb", 9, wide), ["a", "", "b"]);
  assert.deepEqual(wrapLines("abcdefgh", 3, wide), ["abc", "def", "gh"]);
});

test("without a width the box follows the longest line, with one the lines follow the box", () => {
  const grows = layoutText("abcd\nab", 10, null, measure);
  assert.deepEqual(grows.lines, ["abcd", "ab"]);
  assert.equal(grows.w, 21 + 2 * PAD * 10);
  assert.equal(grows.h, 2 * LINE * 10 + 2 * PAD * 10);
  const wraps = layoutText("abcd ab", 10, 26, measure);
  assert.deepEqual(wraps.lines, ["abcd", "ab"]);
  assert.equal(wraps.w, 26);
  // Never narrower than one letter's size.
  assert.equal(layoutText("a", 10, 1, measure).w, 10);
});

test("the first line names it, shortened", () => {
  assert.equal(firstLine("\n  Door \nx"), "Door");
  assert.equal(firstLine("abcdef", 4), "abc…");
  assert.equal(firstLine("  \n"), "");
});
