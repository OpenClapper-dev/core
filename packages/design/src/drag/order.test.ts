import assert from "node:assert/strict";
import test from "node:test";
import { dropIndex, gridGap, keyIndex, moved, rowStarts, shiftOf, unscrolled, type Box } from "./order.ts";

const column = (n: number, h = 30, gap = 2): Box[] => Array.from({ length: n }, (_, i) => ({ left: 0, top: i * (h + gap), width: 200, height: h }));
/** Cards of 100 × 80 with gaps of 10, `cols` to a row. */
const grid = (n: number, cols: number): Box[] => Array.from({ length: n }, (_, i) => ({ left: (i % cols) * 110, top: Math.floor(i / cols) * 90, width: 100, height: 80 }));

test("a column: the item goes after every other whose middle the pointer has passed", () => {
  const b = column(5);
  assert.equal(dropIndex(b, 0, { x: 10, y: 10 }, "y"), 0);
  assert.equal(dropIndex(b, 0, { x: 10, y: 46 }, "y"), 0);
  assert.equal(dropIndex(b, 0, { x: 10, y: 48 }, "y"), 1);
  assert.equal(dropIndex(b, 4, { x: 10, y: -50 }, "y"), 0);
  assert.equal(dropIndex(b, 1, { x: 10, y: 9999 }, "y"), 4);
});

test("a row of unequal items makes room for the dragged one's width", () => {
  const b: Box[] = [{ left: 0, top: 0, width: 50, height: 20 }, { left: 56, top: 0, width: 200, height: 20 }, { left: 262, top: 0, width: 30, height: 20 }];
  assert.equal(dropIndex(b, 0, { x: 160, y: 0 }, "x"), 1);
  assert.deepEqual(shiftOf(b, 0, 1, 1, "x"), { x: -56, y: 0 });
  assert.deepEqual(shiftOf(b, 0, 1, 2, "x"), { x: 0, y: 0 });
  assert.deepEqual(shiftOf(b, 2, 0, 1, "x"), { x: 36, y: 0 });
});

test("scrolled during the drag: the place is the row under the pointer, not the one that was there (#584)", () => {
  const b = column(40), then = { x: 0, y: 0, scrollLeft: 0, scrollTop: 0 }, pointer = { x: 10, y: 100 };
  assert.equal(dropIndex(b, 0, unscrolled(pointer, then, then), "y"), 2);
  // The list itself scrolled by ten rows: its box stays, its content moved.
  assert.equal(dropIndex(b, 0, unscrolled(pointer, then, { ...then, scrollTop: 320 }), "y"), 12);
  // Something around it scrolled: its box moved up by as much.
  assert.equal(dropIndex(b, 0, unscrolled(pointer, then, { ...then, y: -320 }), "y"), 12);
  // Both, and a drag that began in a list already scrolled.
  const mid = { x: 0, y: 40, scrollLeft: 0, scrollTop: 64 };
  assert.deepEqual(unscrolled(pointer, mid, { x: 0, y: 10, scrollLeft: 5, scrollTop: 96 }), { x: 15, y: 162 });
});

test("a grid: rows are found from the boxes", () => {
  assert.deepEqual(rowStarts(grid(8, 3)), [0, 3, 6]);
  assert.deepEqual(rowStarts(grid(3, 3)), [0]);
  // Items of unequal height in one row are one row.
  assert.deepEqual(rowStarts([{ left: 0, top: 0, width: 9, height: 40 }, { left: 10, top: 12, width: 9, height: 16 }, { left: 0, top: 50, width: 9, height: 40 }]), [0, 2]);
});

test("a grid: the item lands in the row the pointer is in", () => {
  const b = grid(8, 3);
  assert.equal(dropIndex(b, 0, { x: 10, y: 130 }, "grid"), 3, "the start of the next row, not the end of its own");
  assert.equal(dropIndex(b, 0, { x: 300, y: 130 }, "grid"), 5);
  assert.equal(dropIndex(b, 7, { x: 9999, y: 10 }, "grid"), 2, "the end of the first row, not the start of the second");
  assert.equal(dropIndex(b, 7, { x: 0, y: 10 }, "grid"), 0);
  assert.equal(dropIndex(b, 0, { x: 9999, y: 9999 }, "grid"), 7);
  assert.equal(dropIndex(b, 4, { x: 160, y: 130 }, "grid"), 4, "over its own place nothing changes");
  assert.equal(dropIndex(b, 4, { x: 280, y: 130 }, "grid"), 5);
});

test("a grid: what is passed moves to its neighbour's place, over the row's end too", () => {
  const b = grid(8, 3);
  assert.deepEqual(shiftOf(b, 0, 4, 1, "grid"), { x: -110, y: 0 });
  assert.deepEqual(shiftOf(b, 0, 4, 3, "grid"), { x: 220, y: -90 });
  assert.deepEqual(shiftOf(b, 0, 4, 5, "grid"), { x: 0, y: 0 });
  assert.deepEqual(shiftOf(b, 5, 1, 2, "grid"), { x: -220, y: 90 });
});

test("keys: along the line, and in a grid to the nearest item of the next row", () => {
  const b = grid(8, 3);
  assert.equal(keyIndex(b, 1, "ArrowDown", "grid"), 4);
  assert.equal(keyIndex(b, 5, "ArrowDown", "grid"), 7, "a shorter last row: its last item");
  assert.equal(keyIndex(b, 4, "ArrowUp", "grid"), 1);
  assert.equal(keyIndex(b, 1, "ArrowUp", "grid"), -1);
  assert.equal(keyIndex(b, 2, "ArrowRight", "grid"), 3);
  assert.equal(keyIndex(column(3), 0, "ArrowDown", "y"), 1);
  assert.equal(keyIndex(column(3), 0, "ArrowRight", "y"), -1);
  assert.equal(keyIndex(column(3), 2, "ArrowDown", "y"), -1);
  assert.equal(keyIndex(column(3), 1, "a", "y"), -1);
});

test("moved", () => assert.deepEqual(moved(["a", "b", "c", "d"], 0, 2), ["b", "c", "a", "d"]));

test("something new in items that wrap goes into the pointer's row", () => {
  const b = grid(8, 3);
  assert.deepEqual(gridGap(b, { x: 60, y: 100 }), { index: 4, beside: 4, after: false });
  assert.deepEqual(gridGap(b, { x: 9999, y: 10 }), { index: 3, beside: 2, after: true }, "past the row's end: behind its last item");
  assert.deepEqual(gridGap(b, { x: 9999, y: 9999 }), { index: 8, beside: 7, after: true });
  assert.deepEqual(gridGap(b, { x: 0, y: -5 }), { index: 0, beside: 0, after: false });
});
