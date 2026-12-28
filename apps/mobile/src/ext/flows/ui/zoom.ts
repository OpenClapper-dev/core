/** How the stage lies on the screen (docs/features/flows.md, "On the device"; #616): pinched larger, and moved while it is. Pure. */
export interface Zoom { z: number; x: number; y: number }
export const NO_ZOOM: Zoom = { z: 1, x: 0, y: 0 };
export const ZOOM_MOST = 6;
/** The longest side of a drawing, in the screen's pixels: every layer of the stage is a bitmap of this size. */
const LONGEST_PX = 3072;
/** How many times as large the paper is laid out at a zoom, where its longer side has `px` screen pixels at 1: twice while it is larger than that, as far as its bitmaps allow. */
export const drawnAt = (z: number, px: number): number => (z <= 1 || px <= 0 ? 1 : Math.max(1, Math.min(2, LONGEST_PX / px)));
type P = readonly [number, number];
interface Size { w: number; h: number }

/** Not so far that the paper leaves the room: what is larger than it covers it, what is smaller stays in the middle. */
export function kept(v: Zoom, paper: Size, room: Size): Zoom {
  const z = Math.min(ZOOM_MOST, Math.max(1, v.z)), far = (p: number, r: number) => Math.max(0, (p * z - r) / 2), hold = (n: number, m: number) => (m === 0 ? 0 : Math.min(m, Math.max(-m, n)));
  return { z, x: hold(v.x, far(paper.w, room.w)), y: hold(v.y, far(paper.h, room.h)) };
}
/** Two fingers, from where they were (`a0`, `b0`) to where they are, in dp from the room's middle: what lay between them stays there. */
export function pinched(from: Zoom, a0: P, b0: P, a: P, b: P): Zoom {
  const d0 = Math.hypot(a0[0] - b0[0], a0[1] - b0[1]) || 1, z = Math.min(ZOOM_MOST, Math.max(1, (from.z * Math.hypot(a[0] - b[0], a[1] - b[1])) / d0));
  const m0 = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return { z, x: m[0] - ((m0[0] - from.x) / from.z) * z, y: m[1] - ((m0[1] - from.y) / from.z) * z };
}
