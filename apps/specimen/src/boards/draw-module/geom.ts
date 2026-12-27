// The drawing module's box maths (#558, #575, #589), written to be lifted into `packages/draw`: resizing by a corner
// or an edge, scaling, turning, and the same for a whole selection. Pure, no DOM. Everything is in one unit that is the
// same in both directions (the board uses px of the paper); a surface that stores fractions converts at its border,
// as the canvas editor does today with its aspect.

export type P = [number, number];
/** A box by its top left corner as if it were not turned, turned by `rot` degrees around its centre. */
export interface Box { x: number; y: number; w: number; h: number; rot?: number }
/** Which handle: −1, 0 or 1 along each axis of the box. [1, 1] is the bottom right corner, [1, 0] the right edge. */
export type Handle = [-1 | 0 | 1, -1 | 0 | 1];
/** How a resize runs: `ratio` keeps the aspect ratio, `centre` leaves the centre where it is (Alt). */
export interface ResizeMode { ratio: boolean; centre: boolean }

const EPS = 1e-6;

export const turn = (v: P, deg: number): P => { const r = (deg * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r); return [v[0] * c - v[1] * n, v[0] * n + v[1] * c]; };
export const centreOf = (b: Box): P => [b.x + b.w / 2, b.y + b.h / 2];
export const isEdge = (h: Handle) => h[0] === 0 || h[1] === 0;

/** A point of the box given in its own directions (−1…1 from the centre), where it is on the surface. */
export function pointOf(b: Box, at: P): P {
  const c = centreOf(b), d = turn([(at[0] * b.w) / 2, (at[1] * b.h) / 2], b.rot ?? 0);
  return [c[0] + d[0], c[1] + d[1]];
}

/** The four corners on the surface: top left, top right, bottom right, bottom left. */
export const cornersOf = (b: Box): P[] => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as P[]).map((q) => pointOf(b, q));

/** The upright box around turned boxes: what a group or a selection of several takes up. */
export function boundsOf(boxes: readonly Box[]): Box {
  const ps = boxes.flatMap(cornersOf);
  if (!ps.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...ps.map((q) => q[0])), y = Math.min(...ps.map((q) => q[1]));
  return { x, y, w: Math.max(...ps.map((q) => q[0])) - x, h: Math.max(...ps.map((q) => q[1])) - y };
}

/** Whether a point is inside a turned box, with `pad` around it. */
export function inBox(b: Box, p: P, pad = 0): boolean {
  const c = centreOf(b), l = turn([p[0] - c[0], p[1] - c[1]], -(b.rot ?? 0));
  return Math.abs(l[0]) <= b.w / 2 + pad && Math.abs(l[1]) <= b.h / 2 + pad;
}

/**
 * Whether this drag keeps the aspect ratio (#575, decided 2026-12-27). The scale tool and an object with a fixed ratio
 * (a stencil) always do. A corner follows the lock and Shift flips it for the drag. An edge changes one side only,
 * unless the lock is on or Shift is held: then it scales the whole box.
 */
export function keepsRatio(h: Handle, with_: { lock: boolean; shift: boolean; fixed?: boolean; scaling?: boolean }): boolean {
  if (with_.scaling || with_.fixed) return true;
  return isEdge(h) ? with_.lock || with_.shift : with_.lock !== with_.shift;
}

/** Where the box is held while a handle is dragged, in its own directions: the opposite corner or edge, or the centre. */
const held = (h: Handle, centre: boolean): P => (centre ? [0, 0] : [-h[0], -h[1]]);

/** The same point on the surface: what stays where it is during the drag. */
export const anchorOf = (b: Box, h: Handle, centre: boolean): P => pointOf(b, held(h, centre));

/**
 * How much the box grows along its own width and height when handle `h` is dragged to `p`: [1, 1] is as it was.
 * With `ratio` both are the same number, measured along the line from the held point to the handle, so a box
 * without a height (a level line) scales too. A negative factor means the pointer went past the held point.
 */
export function resizeFactors(b: Box, h: Handle, p: P, m: ResizeMode): P {
  const c = centreOf(b), l = turn([p[0] - c[0], p[1] - c[1]], -(b.rot ?? 0));
  const a = held(h, m.centre), ax = (a[0] * b.w) / 2, ay = (a[1] * b.h) / 2;
  const dx = (h[0] * b.w) / 2 - ax, dy = (h[1] * b.h) / 2 - ay;
  if (m.ratio) {
    const d2 = dx * dx + dy * dy;
    if (d2 < EPS) return [1, 1];
    const s = ((l[0] - ax) * dx + (l[1] - ay) * dy) / d2;
    return [s, s];
  }
  return [h[0] && Math.abs(dx) > EPS ? (l[0] - ax) / dx : 1, h[1] && Math.abs(dy) > EPS ? (l[1] - ay) / dy : 1];
}

/** Factors that leave at least `min` of the longer side (with `ratio`) or of each side: a box is never turned inside out. */
export function clampFactors(b: Box, f: P, min: number, ratio: boolean): P {
  const least = (side: number) => (side > EPS ? Math.min(1, min / side) : 1);
  if (ratio) { const s = Math.max(f[0], least(Math.max(b.w, b.h))); return [s, s]; }
  return [Math.max(f[0], least(b.w)), Math.max(f[1], least(b.h))];
}

/**
 * The box grown by the factors, held at the handle's opposite side or at its centre. An edge dragged with equal
 * factors grows evenly to both sides of that edge, since the held point is the middle of the opposite edge.
 */
export function boxAt(b: Box, h: Handle, f: P, centre: boolean): Box {
  const a = held(h, centre), w = b.w * f[0], hh = b.h * f[1];
  const c = centreOf(b), d = turn([((a[0] * b.w) / 2) * (1 - f[0]), ((a[1] * b.h) / 2) * (1 - f[1])], b.rot ?? 0);
  return { ...b, x: c[0] + d[0] - w / 2, y: c[1] + d[1] - hh / 2, w, h: hh };
}

/** A box with another height whose top edge stays where it is: a text whose lines changed. */
export function withHeight<T extends Box>(b: T, h: number): T {
  const top = pointOf(b, [0, -1]), d = turn([0, h / 2], b.rot ?? 0);
  return { ...b, x: top[0] + d[0] - b.w / 2, y: top[1] + d[1] - h / 2, h };
}

/** A box with another width whose left edge stays where it is: a text that grows as it is typed. */
export function withWidth<T extends Box>(b: T, w: number): T {
  const left = pointOf(b, [-1, 0]), d = turn([w / 2, 0], b.rot ?? 0);
  return { ...b, x: left[0] + d[0] - w / 2, y: left[1] + d[1] - b.h / 2, w };
}

/** What scaling a selection needs to know of each object in it. */
export interface Part extends Box {
  /** Line width. */
  width: number;
  /** Text size. */
  size?: number;
  /** It never changes its aspect ratio (a stencil, a picture with the lock on). */
  fixed?: boolean;
}

/**
 * One object of a selection whose box grew by `f` around `anchor` (#589). Its centre moves with the box. An upright
 * object takes the factors as they are; a turned one grows along its own sides by what the factors come to in
 * those directions, which is exact when both are equal and close otherwise (as Figma). `content`: the scale tool,
 * which also grows the line width and the text size.
 */
export function scalePart<T extends Part>(o: T, anchor: P, f: P, content: boolean): T {
  const c = centreOf(o), nc: P = [anchor[0] + (c[0] - anchor[0]) * f[0], anchor[1] + (c[1] - anchor[1]) * f[1]];
  const r = ((o.rot ?? 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
  let fw = Math.hypot(f[0] * cos, f[1] * sin), fh = Math.hypot(f[0] * sin, f[1] * cos);
  if (o.fixed) fw = fh = Math.min(fw, fh);
  const w = o.w * fw, h = o.h * fh, k = Math.sqrt(Math.abs(f[0] * f[1]));
  return { ...o, x: nc[0] - w / 2, y: nc[1] - h / 2, w, h, width: content ? o.width * k : o.width, ...(content && o.size != null ? { size: o.size * k } : {}) };
}

/** One object of a selection turned by `deg` around `about`: its centre goes round, and it turns with it. */
export function turnPart<T extends Box>(o: T, about: P, deg: number): T {
  const c = centreOf(o), d = turn([c[0] - about[0], c[1] - about[1]], deg);
  return { ...o, x: about[0] + d[0] - o.w / 2, y: about[1] + d[1] - o.h / 2, rot: norm((o.rot ?? 0) + deg) };
}

/** An angle as 0 up to 360. */
export const norm = (deg: number) => ((deg % 360) + 360) % 360;
/** The direction from `c` to `p`, in degrees. */
export const angleTo = (c: P, p: P) => (Math.atan2(p[1] - c[1], p[0] - c[0]) * 180) / Math.PI;
/** A turn in steps (Shift while rotating). */
export const inSteps = (deg: number, step = 15) => Math.round(deg / step) * step;
