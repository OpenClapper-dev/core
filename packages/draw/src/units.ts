// The border between what is stored and what the module calculates with (#558). A drawing is stored in fractions of its
// surface (packages/model, `DrawObject`; one without edges, a board, in units of 1000 px from its zero, which to the module
// is a paper of 1000 × 1000 px whose objects may lie far outside it); box maths, snapping and turning run in px of the paper, where both
// directions have the same unit. Everything that crosses goes through here. Pure.
import { GLYPHS, glyphPaths, type IconName } from "@openclapper/design/glyphs";
import { REACH, TEXT_SIZE_MAX, type DrawObject } from "@openclapper/model";
import { boundsOf, turn, type Box, type P } from "./geom.ts";

/** An object as the module holds it: as it is stored, but its points as pairs instead of the flat list. */
export type Obj = Omit<DrawObject, "pts"> & { pts?: P[] };
/** The surface's size in px: what a fraction is a fraction of. Only a photo's or a paper's proportions matter to the maths. */
export interface Paper { w: number; h: number }

export const toEdit = (o: DrawObject): Obj => {
  const { pts, ...rest } = o;
  // A stencil from before #553 has only a glyph's name: it gets that glyph's drawing, and keeps it with the next change.
  if (o.kind === "stencil" && !o.path && !o.solid) Object.assign(rest, glyphPaths((GLYPHS[o.icon as IconName] ?? GLYPHS.stencil)[1]));
  return pts ? { ...rest, pts: Array.from({ length: pts.length / 2 }, (_, i): P => [pts[2 * i], pts[2 * i + 1]]) } : rest;
};
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits;
const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/**
 * Back to the stored shape: points flat and rounded to 4 decimals, so a drawing with many strokes stays small; a box to
 * 6, so a pixel typed or nudged on the largest paper is kept (#575). Kept within what a body may hold
 * (`drawObjectError`; `reach`: how far the surface goes), or a scale far beyond the paper could not be saved.
 */
export const toStore = (o: Obj, reach = REACH): DrawObject => {
  const { pts, ...rest } = o;
  const out: DrawObject = { ...rest, x: within(round(o.x, 6), -reach, reach), y: within(round(o.y, 6), -reach, reach), w: within(round(o.w, 6), 0, 2 * reach), h: within(round(o.h, 6), 0, 2 * reach), width: within(round(o.width, 3), 0, 200) };
  if (rest.size !== undefined) out.size = within(round(rest.size, 4), 0.01, TEXT_SIZE_MAX);
  if (rest.view) out.view = rest.view.map((v) => round(v, 6)) as DrawObject["view"];
  if (pts) out.pts = pts.flatMap((q) => [round(q[0], 4), round(q[1], 4)]);
  for (const k of Object.keys(out) as (keyof DrawObject)[]) if (out[k] === undefined) delete out[k];
  return out;
};

export const toPx = (q: P, paper: Paper): P => [q[0] * paper.w, q[1] * paper.h];
export const toFraction = (q: P, paper: Paper): P => [q[0] / paper.w, q[1] / paper.h];
/** An object's box in px of the paper. */
export const boxOf = (o: Pick<Obj, "x" | "y" | "w" | "h" | "rot">, paper: Paper): Box => ({ x: o.x * paper.w, y: o.y * paper.h, w: o.w * paper.w, h: o.h * paper.h, rot: o.rot });
/** The object in another box. */
export const inBoxOf = (o: Obj, b: Box, paper: Paper): Obj => ({ ...o, x: b.x / paper.w, y: b.y / paper.h, w: b.w / paper.w, h: b.h / paper.h, ...(b.rot !== undefined ? { rot: b.rot } : {}) });
/** The upright box around objects, turned ones by their corners, in fractions of the surface. */
export function around(objs: readonly Obj[], paper: Paper): Box {
  const b = boundsOf(objs.map((o) => boxOf(o, paper)));
  return { x: b.x / paper.w, y: b.y / paper.h, w: b.w / paper.w, h: b.h / paper.h };
}
/** Points on the surface as a box and points inside it (a line's ends, a stroke); `least`: the box is never flatter, so it can be hit. */
export function boxed(pts: readonly P[], least: number): { x: number; y: number; w: number; h: number; pts: P[] } {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  return { x, y, w: Math.max(w, least), h: Math.max(h, least), pts: pts.map((q): P => [w ? (q[0] - x) / w : 0, h ? (q[1] - y) / h : 0]) };
}

/** The surface's own size on screen, from the upright box it takes up there and how far it is turned (degrees). */
export function sizeOnScreen(rect: { width: number; height: number }, paper: Paper, deg = 0): { w: number; h: number } {
  if (!deg) return { w: rect.width, h: rect.height };
  const r = (deg * Math.PI) / 180, w = rect.width / (Math.abs(Math.cos(r)) + (Math.abs(Math.sin(r)) * paper.h) / paper.w);
  return { w, h: (w * paper.h) / paper.w };
}
/** The point of the surface (in fractions) under a point of the screen, through its zoom and its turn: it turns about its centre, which stays the centre of its box. */
export function pointAt(rect: { left: number; top: number; width: number; height: number }, paper: Paper, x: number, y: number, deg = 0): P {
  const s = sizeOnScreen(rect, paper, deg), v = turn([x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2)], -deg);
  return [v[0] / s.w + 0.5, v[1] / s.h + 0.5];
}
