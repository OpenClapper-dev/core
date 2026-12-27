// The size of what is selected (#575, #589): whether it keeps its aspect ratio, how each object follows when the box around
// a selection grows, and a place or a size typed in. Pure; boxes are in px of the paper (units.ts).
import { boundsOf, inBox, scalePart, type Box, type P } from "./geom.ts";
import { TEXT_SIZE } from "@openclapper/model";
import { wrapping } from "./text.ts";
import { boxOf, inBoxOf, type Obj, type Paper } from "./units.ts";

/** What is never stretched: a stencil, and a placed file, which is a picture. */
export const neverStretched = (o: Pick<Obj, "kind">) => o.kind === "stencil" || o.kind === "file";
/** Whether an object's own chain is on. */
export const keepsRatio = (o: Pick<Obj, "kind" | "keepRatio">) => neverStretched(o) || !!o.keepRatio;
/** The chain switched: off, the default, is not stored. */
export const withChain = (o: Obj, on: boolean): Obj => ({ ...o, keepRatio: on || undefined });

/** Whether an object is only points in a box (a stroke, a line): its sides can be as good as nothing. */
export const isPoints = (o: Pick<Obj, "kind">) => o.kind === "pen" || o.kind === "line" || o.kind === "arrow";
export const isLine = (o: Pick<Obj, "kind">) => o.kind === "line" || o.kind === "arrow";

/** The chain of what is selected; `fixed`: it cannot be switched off. */
export interface Chain { on: boolean; fixed: boolean }
/**
 * One object: its own. A group or several objects: off until switched on (a group keeps it, `loose` is that of several),
 * but always on while one of the objects that follow (`parts`) keeps its ratio, so the whole scales in proportion and
 * the handle stays under the pointer.
 */
export function chainOf(marks: readonly Obj[], parts: readonly Obj[], loose: boolean): Chain {
  const one = marks.length === 1 ? marks[0] : null;
  if (one && one.kind !== "group") return { on: keepsRatio(one), fixed: neverStretched(one) };
  const fixed = parts.some(keepsRatio) || (!one && marks.some((m) => m.kind === "group" && !!m.keepRatio));
  return { on: fixed || (one ? !!one.keepRatio : loose), fixed };
}

/**
 * Whether a press beside every object is on the selection: inside the box that is shown around it, so the gaps of a group
 * and of several objects belong to them. A line by itself shows no box with Move, only its ends (`single`: the one object).
 */
export const holdsPress = (box: Box, single: Pick<Obj, "kind"> | null, scaling: boolean, p: P) => (scaling || !single || !isLine(single)) && inBox(box, p);

/** The upright box around objects, in px of the paper. */
export const boxAround = (objs: readonly Obj[], paper: Paper): Box => boundsOf(objs.map((o) => boxOf(o, paper)));

/**
 * One object of a selection whose box grew by `f` around `anchor`. `content`: with the scale tool, line widths and
 * letters grow too. Without it a text keeps its letters: one with a wrap width gets a wider or narrower box (its height
 * follows, `fitText`), one without only moves.
 */
export function grow(o: Obj, anchor: P, f: P, content: boolean, paper: Paper): Obj {
  const b = boxOf(o, paper), text = o.kind === "text", n = scalePart({ ...b, width: o.width, ...(text ? { size: o.size ?? TEXT_SIZE } : {}) }, anchor, f, content);
  const w = o.lines ? n.w : b.w, to = text && !content ? { ...n, x: n.x + (n.w - w) / 2, y: n.y + (n.h - b.h) / 2, w, h: b.h } : n;
  return { ...inBoxOf(o, to, paper), width: n.width, ...(n.size != null ? { size: n.size } : {}) };
}

/**
 * Objects with a place or a size typed in, in px: one of X, Y, W, H. One object by its own box, several by the box
 * around them, whose top left corner stays. A text's width is where it wraps. With the chain on, a width changes the height with it and the other way round.
 */
export function typed(parts: readonly Obj[], alone: boolean, change: Partial<Record<"x" | "y" | "w" | "h", number>>, chain: boolean, paper: Paper): Obj[] {
  const b = alone ? boxOf(parts[0], paper) : boxAround(parts, paper);
  const fx = change.w != null && b.w > 0 ? change.w / b.w : 1, fy = change.h != null && b.h > 0 ? change.h / b.h : 1;
  const f: P = chain ? [fx * fy, fx * fy] : [fx, fy], dx = (change.x ?? b.x) - b.x, dy = (change.y ?? b.y) - b.y;
  if (alone) return [inBoxOf(parts[0].kind === "text" && change.w != null ? wrapping(parts[0]) : parts[0], { ...b, x: b.x + dx, y: b.y + dy, w: b.w * f[0], h: b.h * f[1] }, paper)];
  return parts.map((o) => { const n = f[0] === 1 && f[1] === 1 ? o : grow(o, [b.x, b.y], f, false, paper); return { ...n, x: n.x + dx / paper.w, y: n.y + dy / paper.h }; });
}
