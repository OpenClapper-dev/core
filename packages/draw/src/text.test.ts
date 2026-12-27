import { test } from "node:test";
import assert from "node:assert/strict";
import { canvasObjectError, TEXT_LINE as LINE, TEXT_PAD as PAD } from "@openclapper/model";
import { fillBehind, firstLine, fitText, heightOf, layoutText, needsFit, textPx, toTextSize, wrapLines, wrapping } from "./text.ts";
import { boxOf, toStore, type Obj } from "./units.ts";

/** Every letter half as wide as the text is large. */
const measure = (t: string, size: number) => t.length * size * 0.5;
const wide = (t: string) => t.length;
const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} is not ${b}`));

test("lines break at spaces, typed breaks stay, a long word breaks inside", () => {
  assert.deepEqual(wrapLines("one two three", 7, wide), ["one two", "three"]);
  assert.deepEqual(wrapLines("a\n\nb", 9, wide), ["a", "", "b"]);
  assert.deepEqual(wrapLines("abcdefgh", 3, wide), ["abc", "def", "gh"]);
  assert.deepEqual(wrapLines("ab 👍👍👍", 4, wide), ["ab", "👍👍", "👍"]);
  assert.deepEqual(wrapLines("", 4, wide), [""]);
});

test("a line may break after a dash inside a word, not after a sign or a slash", () => {
  assert.deepEqual(wrapLines("well-known", 6, wide), ["well-", "known"]);
  assert.deepEqual(wrapLines("a day/night", 9, wide), ["a", "day/night"]);
  assert.deepEqual(wrapLines("a at -5", 4, wide), ["a at", "-5"]);
});

test("without a width the box follows the longest line, with one the lines follow the box", () => {
  const grows = layoutText("abcd\nab", 10, null, measure);
  assert.deepEqual(grows.lines, ["abcd", "ab"]);
  near([grows.w, grows.h], [20.4 + 2 * PAD * 10, 2 * LINE * 10 + 2 * PAD * 10]);
  const wraps = layoutText("abcd ab", 10, 26, measure);
  assert.deepEqual(wraps.lines, ["abcd", "ab"]);
  assert.equal(wraps.w, 26);
  // Never narrower than one letter's size.
  assert.equal(layoutText("a", 10, 1, measure).w, 10);
  // Given the width it had anyway, it breaks nowhere new, at any size.
  for (const k of [0.1, 1, 7.3]) assert.deepEqual(layoutText("abcd ab", 10 * k, layoutText("abcd ab", 10 * k, null, measure).w, measure).lines, ["abcd ab"]);
});

const paper = { w: 2000, h: 1000 };
const t = (more: Partial<Obj> = {}): Obj => ({ id: "t", kind: "text", name: "", text: "abcd ab", x: 0.1, y: 0.2, w: 0.1, h: 0.1, size: 5, stroke: 1, width: 0, opacity: 1, visible: true, locked: false, ...more });

test("a text's box is what it needs: its left side and top stay, its lines come with it when it wraps", () => {
  assert.equal(textPx(t(), paper), 10);
  assert.equal(textPx(t(), paper, 2), 5);
  assert.equal(toTextSize(10, paper), 5);
  const grows = fitText(t(), measure, paper), b = boxOf(grows, paper);
  near([b.x, b.y, b.w, b.h], [200, 200, 40.4, 17.5]);
  assert.equal(grows.lines, undefined);
  const wraps = fitText(wrapping(t({ w: 26 / 2000 })), measure, paper);
  assert.deepEqual(wraps.lines, ["abcd", "ab"]);
  near([boxOf(wraps, paper).h], [30]);
  for (const o of [grows, wraps]) assert.equal(canvasObjectError(toStore(o), new Set(), new Set()), null);
  // A turned one keeps its top where it is on the surface, not its number.
  assert.ok(Math.abs(fitText(t({ rot: 90 }), measure, paper).x - 0.1) > 1e-3);
});

test("it is laid out again when its words, size or width changed, not when it moved", () => {
  const was = t({ lines: ["abcd ab"] });
  assert.ok(!needsFit({ ...was, x: 0.5, rot: 5, fill: 1 }, was));
  assert.ok(needsFit({ ...was, w: 0.2 }, was) && needsFit({ ...was, size: 6 }, was) && needsFit({ ...was, text: "x" }, was) && needsFit(was, undefined));
  near([heightOf(was, paper).h * 1000], [17.5]);
});

test("the first line names it, shortened", () => {
  assert.equal(firstLine("\n  Door \nx"), "Door");
  assert.equal(firstLine("abcdef", 4), "abc…");
  assert.equal(firstLine("  \n"), "");
});

test("a fill the letters can be read on", () => {
  assert.equal(fillBehind([255, 220, 60]), "#000000");
  assert.equal(fillBehind([20, 30, 90]), "#ffffff");
});
