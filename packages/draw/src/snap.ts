// Snapping in the drawing module (#575), in px of the paper: a moved box is held by the lines of the surface (other
// objects' edges and middles, the paper, the grid, what a surface adds: its lights), a resized one also by
// the sizes of other objects ("same width as …"). Pure. A turned box is not held while it is resized.
import { boxAt, type Box, type Handle, type P, type ResizeMode } from "./geom.ts";
import { linesIn, touches } from "./plane.ts";

/** What a box can be held by. */
export interface Targets {
  /** Upright lines (their x) and level lines (their y). */
  xs: number[]; ys: number[];
  /** Other objects by name, for "same width as". */
  sizes: { id: string; name: string; w: number; h: number }[];
}

/** What held the box: a line across the surface, or another object's width or height. */
export type Guide = { line: "v" | "h"; at: number } | { same: "w" | "h"; id: string; as: string; size: number };

const EPS = 1e-6;
const keyOf = (g: Guide) => ("line" in g ? `${g.line}${g.at.toFixed(2)}` : `${g.same}${g.size.toFixed(2)}`);

/**
 * The lines and sizes of everything that stands still: the other objects, the paper's edges and middle, the grid. On a
 * surface without edges (`near`: the part that is seen) there is no paper, and only what is seen counts.
 */
export function targetsOf(all: readonly { id: string; name: string; box: Box; bounds: Box }[], paper: { w: number; h: number }, grid?: number | null, near?: Box): Targets {
  const xs = near ? [] : [0, paper.w / 2, paper.w], ys = near ? [] : [0, paper.h / 2, paper.h], others = near ? all.filter((o) => touches(o.bounds, near)) : all;
  for (const o of others) { const b = o.bounds; xs.push(b.x, b.x + b.w / 2, b.x + b.w); ys.push(b.y, b.y + b.h / 2, b.y + b.h); }
  if (grid && grid > 0) {
    const on = near ?? { x: 0, y: 0, ...paper }, inside = (size: number) => (at: number) => !!near || (at > 0 && at < size);
    xs.push(...linesIn(grid, on.x, on.w).filter(inside(paper.w))); ys.push(...linesIn(grid, on.y, on.h).filter(inside(paper.h)));
  }
  return { xs, ys, sizes: others.map((o) => ({ id: o.id, name: o.name, w: o.box.w, h: o.box.h })) };
}

/** A factor something asks for: how far (in the surface's unit) the box is from it, and how far one whole factor moves it. */
interface Candidate { s: number; d: number; per: number; guide: Guide }

/**
 * The factors of a resize (geom.ts, `resizeFactors`) held by what is near. Every edge that moves is a straight
 * function of its factor, so each line and each size asks for one factor; the nearest within `tol` wins. Free: width
 * and height snap each on their own. With `ratio` there is one factor for both, so one thing holds the whole box.
 * The guides name everything the box then agrees with, not only what won.
 */
export function snapResize(b: Box, h: Handle, f: P, m: ResizeMode, t: Targets, tol: number): { f: P; guides: Guide[] } {
  if (b.rot) return { f, guides: [] };
  const b0 = boxAt(b, h, [0, 0], m.centre), b1 = boxAt(b, h, [1, 1], m.centre);
  const along = (axis: 0 | 1): Candidate[] => {
    const s0 = f[axis], out: Candidate[] = [];
    const [lo0, lo1, len0, len1, lines, side] = axis === 0 ? [b0.x, b1.x, b0.w, b1.w, t.xs, b.w] as const : [b0.y, b1.y, b0.h, b1.h, t.ys, b.h] as const;
    // The near and the far edge of this direction: where each is at factor 0, and how far it goes per factor.
    for (const [base, coef] of [[lo0, lo1 - lo0], [lo0 + len0, lo1 + len1 - lo0 - len0]]) {
      if (Math.abs(coef) < EPS) continue;
      for (const at of lines) { const s = (at - base) / coef; out.push({ s, d: Math.abs(s - s0) * Math.abs(coef), per: Math.abs(coef), guide: { line: axis === 0 ? "v" : "h", at } }); }
    }
    if (side > EPS) for (const o of t.sizes) {
      const size = axis === 0 ? o.w : o.h;
      if (size > EPS) { const s = size / side; out.push({ s, d: Math.abs(s - s0) * side, per: side, guide: { same: axis === 0 ? "w" : "h", id: o.id, as: o.name, size } }); }
    }
    return out.filter((c) => c.s > EPS);
  };
  const settle = (cs: Candidate[], s0: number): { s: number; guides: Guide[] } => {
    const best = cs.reduce<Candidate | null>((a, c) => (c.d < tol && (!a || c.d < a.d) ? c : a), null);
    if (!best) return { s: s0, guides: [] };
    const seen = new Set<string>(), guides: Guide[] = [];
    for (const c of cs) { if (Math.abs(c.s - best.s) * c.per > 0.5) continue; const k = keyOf(c.guide); if (!seen.has(k)) { seen.add(k); guides.push(c.guide); } }
    return { s: best.s, guides };
  };
  if (m.ratio) {
    const r = settle([...along(0), ...along(1)], f[0]);
    return { f: [r.s, r.s], guides: r.guides };
  }
  const x = h[0] ? settle(along(0), f[0]) : { s: f[0], guides: [] }, y = h[1] ? settle(along(1), f[1]) : { s: f[1], guides: [] };
  return { f: [x.s, y.s], guides: [...x.guides, ...y.guides] };
}

/** What a resized box agrees with, in words: "same width as Blue"; both sides of one object are its size. Each side names one object. */
export function sameAs(guides: readonly Guide[]): string[] {
  const of = (side: "w" | "h") => guides.flatMap((g) => ("same" in g && g.same === side ? [g] : [])), w = of("w"), h = of("h");
  const both = w.find((a) => h.some((b) => b.id === a.id));
  if (both) return [`same size as ${both.as}`];
  return [...(w[0] ? [`same width as ${w[0].as}`] : []), ...(h[0] ? [`same height as ${h[0].as}`] : [])];
}

/** A move by `d` held by what is near: the moved box's edges and middle against the lines, each direction on its own. */
export function snapMove(b: Box, d: P, t: Targets, tol: number): { d: P; guides: Guide[] } {
  const guides: Guide[] = [], out: P = [d[0], d[1]];
  for (const axis of [0, 1] as const) {
    const lo = axis === 0 ? b.x : b.y, len = axis === 0 ? b.w : b.h, lines = axis === 0 ? t.xs : t.ys;
    let best = tol, at: number | null = null;
    for (const mine of [lo, lo + len / 2, lo + len]) for (const line of lines) { const gap = line - (mine + d[axis]); if (Math.abs(gap) < Math.abs(best)) { best = gap; at = line; } }
    if (at != null) { out[axis] += best; guides.push({ line: axis === 0 ? "v" : "h", at }); }
  }
  return { d: out, guides };
}
