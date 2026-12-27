// Locked objects on a surface (#585): what lies under a point, whose lock holds an object, and which lock badge shows.
// Pure. A locked object lets presses through, so the browser never says that the pointer is on it: it is worked out here.
import { AREA, PENS, STROKE_UNIT } from "@openclapper/model";
import { cornersOf, inBox, turn, type Box, type P } from "./geom.ts";
import { segDist2 } from "./erase.ts";
import { boxAround, isPoints } from "./size.ts";
import { kidsOf } from "./stack.ts";
import { boxOf, type Obj, type Paper } from "./units.ts";

const parentOf = (objs: readonly Obj[], o: Obj) => (o.group ? objs.find((g) => g.id === o.group) : undefined);
/** Whose lock holds an object: its group's, its own, or none. */
export const lockOf = (objs: readonly Obj[], o: Obj): string | null => { const g = parentOf(objs, o); return g?.locked ? g.id : o.locked ? o.id : null; };
const shown = (objs: readonly Obj[], o: Obj) => o.kind !== "group" && o.visible && parentOf(objs, o)?.visible !== false;

/** Half the width a stroke is taken at, in thousandths of the surface's width (ObjectView, `dr-vec__hit`). */
const LINE_REACH = 9;
/** How wide the outline of a shape without a fill counts as the shape itself, on each side, in the same unit. */
const RIM = 5;

/** Whether a point (px of the paper) is on an object: "through" inside a shape without a fill, or an area below its title, where one sees what is behind. */
export function hitOf(o: Obj, p: P, paper: Paper, scale = 1): "on" | "through" | null {
  const b = boxOf(o, paper), unit = paper.w / (1000 * scale), c: P = [b.x + b.w / 2, b.y + b.h / 2];
  const l = turn([p[0] - c[0], p[1] - c[1]], -(b.rot ?? 0)), line = o.width * STROKE_UNIT * unit;
  if (isPoints(o)) {
    const qs = (o.pts ?? []).map((q): P => [(q[0] - 0.5) * b.w, (q[1] - 0.5) * b.h]), r = Math.max(LINE_REACH * unit, (line * (o.kind === "pen" ? PENS[o.pen ?? "pen"].scale : 1)) / 2);
    return qs.some((q, i) => segDist2(l, qs[Math.max(0, i - 1)], q) <= r * r) ? "on" : null;
  }
  const inside = (by: number) => {
    const w = b.w / 2 - by, h = b.h / 2 - by;
    if (w <= 0 || h <= 0) return false;
    return o.kind === "ellipse" ? (l[0] / w) ** 2 + (l[1] / h) ** 2 <= 1 : Math.abs(l[0]) <= w && Math.abs(l[1]) <= h;
  };
  if (!inside(0)) return null;
  if (o.kind === "area") return l[1] + b.h / 2 <= AREA.bar ? "on" : "through";
  return (o.kind === "rect" || o.kind === "ellipse") && o.fill == null && inside(line + RIM * unit) ? "through" : "on";
}

/** What lies under a point: an object that can be taken, or the locked object or group (`lock`) that is seen there. */
export type Under = { id: string; lock: false } | { id: string; lock: true } | null;
/**
 * The topmost shown object under a point. Through a locked shape without a fill (a frame drawn around things) an
 * object that can be taken comes first; with nothing behind it, the shape itself is there.
 */
export function underPoint(objs: readonly Obj[], p: P, paper: Paper, scale = 1): Under {
  let seen: Under = null;
  for (const o of [...objs].reverse()) {
    if (!shown(objs, o)) continue;
    const hit = hitOf(o, p, paper, scale);
    if (!hit) continue;
    const lock = lockOf(objs, o);
    if (!lock) return { id: o.id, lock: false };
    seen ??= { id: lock, lock: true };
    if (hit === "on") return seen;
  }
  return seen;
}

/**
 * Whose lock badge shows with the pointer at a point. `was`: the one that shows now. It stays over the empty rest of its
 * box and `pad` px around it, over whatever lies behind it there, or the way from a line, a small object or a member of a
 * group to the corner would lose it.
 */
export function badgeAt(objs: readonly Obj[], p: P, paper: Paper, scale: number, was: string | null, pad: number): string | null {
  const under = underPoint(objs, p, paper, scale), at = (id: string) => objs.findIndex((x) => x.id === id), o = was === null ? undefined : objs[at(was)];
  if (o?.locked && (!under || at(under.id) < at(o.id)) && inBox(lockBox(objs, o, paper), p, pad)) return o.id;
  return under?.lock ? under.id : null;
}

/** The box a locked object or group has its badge at, in px of the paper. */
export const lockBox = (objs: readonly Obj[], o: Obj, paper: Paper) => (o.kind === "group" ? boxAround(kidsOf(objs, o.id).filter((k) => shown(objs, k)), paper) : boxOf(o, paper));
/** The corner the badge stands at (top right, turned with the object), in shares of the surface and never off it, or off what is seen of one without edges (`near`). */
export function badgeCorner(objs: readonly Obj[], o: Obj, paper: Paper, near: Box = { x: 0, y: 0, ...paper }): P {
  const q = cornersOf(lockBox(objs, o, paper))[1], within = (v: number, from: number, size: number) => Math.min(from + size, Math.max(from, v));
  return [within(q[0], near.x, near.w) / paper.w, within(q[1], near.y, near.h) / paper.h];
}
