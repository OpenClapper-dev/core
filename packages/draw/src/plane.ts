// A surface without edges (a board, #610): it is seen through a window that moves over it. Its zero stands in the middle
// of the view at rest, and 1 px of it is 1 px on screen at 100 %. Pure.
import type { Box, P } from "./geom.ts";
import type { View } from "./useDrawView.ts";

/** What makes a surface endless. */
export interface Endless {
  /** The part of it that is seen, in px of the surface: only what lies there holds a moved thing, and nothing far outside is drawn. */
  near: Box;
  /** How far from its zero an object may lie, in the surface's fractions. */
  reach: number;
}

const middle = (from: number, size: number) => from + size / 2;
/** The view with a box in the middle of a room of this size (px on screen), as large as fits with `pad` around it, between two zooms. */
export function viewOn(b: Box, room: { w: number; h: number }, zoom: { min: number; max: number }, pad = 40): View {
  const fits = Math.min((room.w - 2 * pad) / Math.max(b.w, 1), (room.h - 2 * pad) / Math.max(b.h, 1)), z = Math.min(zoom.max, Math.max(zoom.min, fits));
  return { z, x: -middle(b.x, b.w) * z, y: -middle(b.y, b.h) * z };
}
/** What a room of this size shows, in px of the surface. */
export const seenIn = (v: View, room: { w: number; h: number }): Box => ({ x: (-room.w / 2 - v.x) / v.z, y: (-room.h / 2 - v.y) / v.z, w: room.w / v.z, h: room.h / v.z });
/** Whether two upright boxes touch, the second one grown by a share of its size on every side. */
export const touches = (a: Box, b: Box, more = 0): boolean => a.x <= b.x + b.w * (1 + more) && a.x + a.w >= b.x - b.w * more && a.y <= b.y + b.h * (1 + more) && a.y + a.h >= b.y - b.h * more;

/** Closer together than this on screen a grid's lines are a grey haze. */
const LEAST_CELL = 8;
/** The cells of a grid as they are drawn at a zoom: from far away only every fifth line, and so on. */
export function cellsAt(cell: number, z: number): number {
  let c = cell;
  while (c * z < LEAST_CELL) c *= 5;
  return c;
}
/** A grid's lines in a part of the surface: along one axis, from `from` over `size`. */
export function linesIn(cell: number, from: number, size: number): number[] {
  const out: number[] = [];
  for (let i = Math.ceil(from / cell); i * cell <= from + size && out.length < 1200; i++) out.push(i * cell);
  return out;
}

/** Boxes laid out in rows around a point, in their order, for files placed together: where the top left corner of each goes. */
export function inRows(sizes: readonly { w: number; h: number }[], at: P, gap: number): P[] {
  const across = Math.ceil(Math.sqrt(sizes.length)), rows: { w: number; h: number }[][] = [];
  sizes.forEach((s, i) => { if (i % across === 0) rows.push([]); rows[rows.length - 1].push(s); });
  const wide = Math.max(0, ...rows.map((r) => r.reduce((a, s) => a + s.w + gap, -gap))), high = rows.map((r) => Math.max(...r.map((s) => s.h)));
  let y = at[1] - (high.reduce((a, h) => a + h + gap, -gap)) / 2;
  return rows.flatMap((r, i) => { let x = at[0] - wide / 2; const row = r.map((s): P => { const p: P = [x, y]; x += s.w + gap; return p; }); y += high[i] + gap; return row; });
}
