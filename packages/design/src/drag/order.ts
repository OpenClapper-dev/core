// The position maths of reordering (`useSort`), apart from the DOM so it can be tested. Boxes and points are in the
// coordinates of the screen as it was when the drag began; `unscrolled` brings a later pointer back to those.

export interface Box { left: number; top: number; width: number; height: number }
export interface Point { x: number; y: number }
/** How the items lie: one column, one row, or rows that wrap. */
export type SortAxis = "x" | "y" | "grid";
/** Where a list stands: its box's corner on the screen and how far it is scrolled itself. */
export interface ListAt extends Point { scrollLeft: number; scrollTop: number }

const midX = (b: Box) => b.left + b.width / 2;
const midY = (b: Box) => b.top + b.height / 2;

/** The pointer as it would have been before the list, or anything around it, scrolled or moved since the drag began (#584). */
export const unscrolled = (p: Point, then: ListAt, now: ListAt): Point => ({ x: p.x + then.x - now.x + now.scrollLeft - then.scrollLeft, y: p.y + then.y - now.y + now.scrollTop - then.scrollTop });

/** The rows of a wrapping list, as the index of each row's first item: a new one starts where an item lies below the row's middle. */
export function rowStarts(boxes: readonly Box[]): number[] {
  const out: number[] = [];
  let mid = -Infinity;
  boxes.forEach((b, i) => { if (b.top > mid) { out.push(i); mid = midY(b); } });
  return out;
}

/** The first and the last item of the pointer's row: the row whose lower edge, with half the gap to the next one, is the first below it. */
function rowAt(boxes: readonly Box[], p: Point): { first: number; last: number } {
  const starts = rowStarts(boxes);
  let r = starts.length - 1;
  for (let k = 0; k < starts.length - 1; k++) {
    const row = boxes.slice(starts[k], starts[k + 1]), bottom = Math.max(...row.map((b) => b.top + b.height));
    if (p.y < (bottom + boxes[starts[k + 1]].top) / 2) { r = k; break; }
  }
  return { first: starts[r], last: (starts[r + 1] ?? boxes.length) - 1 };
}

/** Where something new goes into items that wrap (at least one): its index, and the item the gap is marked beside (`after`: behind it, where the row ends). */
export function gridGap(boxes: readonly Box[], p: Point): { index: number; beside: number; after: boolean } {
  const { first, last } = rowAt(boxes, p);
  let index = first;
  while (index <= last && midX(boxes[index]) < p.x) index++;
  return index > last ? { index, beside: last, after: true } : { index, beside: index, after: false };
}

/**
 * The index the item `from` takes when it is dropped at `p`: after every other item whose middle the pointer has
 * passed. In a grid the pointer's row is found first, and the item stays in that row (its first or last place) even
 * where the count alone would put it at the end of the row before.
 */
export function dropIndex(boxes: readonly Box[], from: number, p: Point, axis: SortAxis): number {
  if (axis !== "grid") return boxes.filter((b, i) => i !== from && (axis === "x" ? midX(b) < p.x : midY(b) < p.y)).length;
  const { first, last } = rowAt(boxes, p);
  let to = 0;
  boxes.forEach((b, i) => { if (i !== from && (i < first || (i <= last && midX(b) < p.x))) to++; });
  return Math.max(first, Math.min(last, to));
}

/** How far item `i` moves aside while `from` would go to `to`: by the dragged item's room in a line, to its neighbour's place in a grid. */
export function shiftOf(boxes: readonly Box[], from: number, to: number, i: number, axis: SortAxis): Point {
  const step = from < to && i > from && i <= to ? -1 : to < from && i >= to && i < from ? 1 : 0;
  if (!step || !boxes[i] || !boxes[from]) return { x: 0, y: 0 };
  if (axis === "grid") { const at = boxes[i + step]; return { x: at.left - boxes[i].left, y: at.top - boxes[i].top }; }
  const [a, b] = boxes, gap = !b ? 0 : axis === "x" ? b.left - a.left - a.width : b.top - a.top - a.height;
  return axis === "x" ? { x: step * (boxes[from].width + gap), y: 0 } : { x: 0, y: step * (boxes[from].height + gap) };
}

/** Where an arrow key moves item `i`: one place along the line, in a grid also to the nearest item of the row above or below. -1: nowhere. */
export function keyIndex(boxes: readonly Box[], i: number, key: string, axis: SortAxis): number {
  const step = key === "ArrowLeft" || key === "ArrowUp" ? -1 : key === "ArrowRight" || key === "ArrowDown" ? 1 : 0;
  const upright = key === "ArrowUp" || key === "ArrowDown";
  if (!step || (axis === "x" && upright) || (axis === "y" && !upright)) return -1;
  if (axis === "grid" && upright) {
    const starts = rowStarts(boxes), r = starts.filter((s) => s <= i).length - 1 + step;
    if (r < 0 || r >= starts.length) return -1;
    let best = -1;
    for (let k = starts[r]; k < (starts[r + 1] ?? boxes.length); k++) if (best < 0 || Math.abs(midX(boxes[k]) - midX(boxes[i])) < Math.abs(midX(boxes[best]) - midX(boxes[i]))) best = k;
    return best;
  }
  const to = i + step;
  return to < 0 || to >= boxes.length ? -1 : to;
}

/** `list` with the item at `from` moved to index `to`. */
export const moved = <T,>(list: readonly T[], from: number, to: number): T[] => { const out = [...list], [x] = out.splice(from, 1); out.splice(to, 0, x); return out; };
