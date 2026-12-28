import { drawings, isCompositionType, markingOf, partsShown, pictureView, STAGE_PX, symbolsOf, BOARD_UNIT, EMPTY_VIEW, type Clip, type Drawing, type DrawObject, type Drawings, type Rect } from "@openclapper/model";
import type { Box } from "./box";

/** What reading a composition needs of a file of the library. */
interface Kept { id: string; type: string; body?: Record<string, unknown>; deleted_at?: string | null; updated_at?: string | null }

let last: { key: string; read: Drawings } | null = null;
/**
 * The reader of the compositions among these files (packages/model, composition.ts): kept until one of them changed, however
 * often the library is read again, so a stage that plays is not built anew.
 */
export function compositionsIn(files: ReadonlyMap<string, Kept>): Drawings {
  const own = new Map([...files].filter(([, f]) => isCompositionType(f.type))), key = partsShown() + [...own.values()].map((f) => `${f.id}${f.updated_at ?? ""}${f.deleted_at ?? ""}`).join();
  if (last?.key !== key) last = { key, read: drawings(own) };
  return last.read;
}

/**
 * The part of a composition's plane a clip is laid out in: around the point it stands by and turns around (`mid`), so far
 * that all of it fits, its lights too. An empty or missing one keeps a place.
 */
export function clipRoom(c: Pick<Clip, "mid" | "bare" | "size" | "rot">, d: Drawing | null): Box {
  const [mx, my] = c.mid ?? (d?.box ? [d.box[0] + d.box[2] / 2, d.box[1] + d.box[3] / 2] : [0, 0]);
  const [x, y, w, h]: Rect = (d && pictureView(d, markingOf(c))) ?? [mx - EMPTY_VIEW[2] / 2, my - EMPTY_VIEW[3] / 2, EMPTY_VIEW[2], EMPTY_VIEW[3]];
  const hx = Math.max(mx - x, x + w - mx), hy = Math.max(my - y, y + h - my);
  return { x: mx - hx, y: my - hy, w: 2 * hx, h: 2 * hy };
}
/** The name of a mark as it is hung under it: the mark's point, how far below it the mark itself reaches, and from there on to the middle of the name. In the units of the plane. */
export interface NameTag { text: DrawObject; x: number; y: number; reach: number; down: number }
/** The marks of a composition whose place turns or grows while it is shown: what is drawn with it, and the names, which stay upright and as large as they are. */
export function marksOn(d: Drawing, letters: number | undefined): { bodies: DrawObject[]; names: NameTag[] } {
  const bodies: DrawObject[] = [], names: NameTag[] = [];
  for (const m of d.marks) {
    const all = symbolsOf({ marks: [m] }, { letters }), own = all.filter((o) => o.kind !== "text"), reach = Math.max(0, ...own.map((o) => o.h / 2));
    bodies.push(...own);
    for (const o of all) if (o.kind === "text") names.push({ text: o, x: m.x, y: m.y, reach, down: o.y + o.h / 2 - m.y - reach });
  }
  return { bodies, names };
}
/** How large a part of a composition is at size 1 on a stage `width` dp wide, per unit of its plane. */
export const unitOn = (width: number) => (BOARD_UNIT * width) / STAGE_PX;

/** A drawing's objects from the back to the front, in runs that are one picture each, and the stencils between them, which are not. */
export function runsOf(objects: readonly DrawObject[]): (DrawObject[] | DrawObject)[] {
  const out: (DrawObject[] | DrawObject)[] = [];
  for (const o of objects) {
    const run = out[out.length - 1];
    if (o.kind === "stencil") out.push(o); else if (Array.isArray(run)) run.push(o); else out.push([o]);
  }
  return out;
}
