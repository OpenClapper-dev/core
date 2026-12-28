/**
 * A sketch (docs/features/sketch.md): a drawing on a fixed paper, or on one photo. The shape of its body and the rules
 * both sides run. Everything on it is in fractions of its surface; nothing here depends on a renderer.
 */
import type { Ref } from "./files.ts";
import { placedFiles } from "./board.ts";
import type { Colour } from "./properties.ts";
import { TEXT_SIZE } from "./drawing.ts";
import { drawObjectError, keptColoursError, lookError, TEXT_SIZE_MAX, type DrawObject, type Look } from "./objects.ts";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const LOCAL_ID = /^[a-z0-9_-]{1,40}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const colourOk = (c: unknown) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 8) || (typeof c === "string" && HEX.test(c));
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

export interface CommentReply { author: string; at: string; text: string }
export interface SketchComment { id: string; n: number; x: number; y: number; w?: number; h?: number; author: string; at: string; text: string; replies: CommentReply[]; resolved: boolean }

/**
 * The paper, or the photo that is drawn on (the "base" reference). A paper's colour null is transparent, as a new one
 * is: then the sketch can lie over other pictures (on a track of a progression). `width`: the paper's width in pixels (its
 * height is width / aspect; absent: paperSize's default), what its size fields and edges change (#551). `grid` (#554):
 * square cells of this many pixels, in `gridColor` (absent: a neutral grey), shown in the editor (and snapped to) but
 * never in a render; absent: none.
 */
export type Surface = { kind: "blank"; aspect: number; color: Colour | null; width?: number; grid?: number; gridColor?: Colour } | { kind: "photo"; look?: Look };
/** How large a paper may be, in pixels on each side. */
export const PAPER_PX = { min: 16, max: 20000 } as const;
/** A blank paper's width and height in pixels: its own width, else 1080 high. */
export const paperSize = (s: { aspect: number; width?: number }): [number, number] => { const w = s.width ?? Math.round(1080 * s.aspect); return [w, w / s.aspect]; };
/** How large a grid's cells may be, in pixels of the paper. */
export const GRID_PX = { min: 4, max: 2000 } as const;

export interface SketchBody {
  surface: Surface;
  objects: DrawObject[];
  comments: SketchComment[];
  /** Colours of one's own used in this sketch, newest first, at most KEPT_COLOURS (#551); absent: none yet. */
  colours?: string[];
}

export const emptySketch = (aspect = 16 / 9): SketchBody => ({ surface: { kind: "blank", aspect, color: null }, objects: [], comments: [] });

const MAX_OBJECTS = 5000, MAX_POINTS = 200_000, MAX_COMMENTS = 500;

/** Null when a sketch's body and references are valid. A photo it is drawn on is its one "base" reference; the only other files in it are compositions. */
export function sketchError(b: Record<string, unknown>, refs: readonly Ref[] | null): string | null {
  for (const k of Object.keys(b)) if (!["surface", "objects", "comments", "colours"].includes(k)) return `a sketch has no "${k}"`;
  const s = b.surface;
  if (!isObj(s)) return "surface is blank or a photo";
  if (s.kind === "blank") {
    if (!num(s.aspect, 0.1, 10) || !(s.color === null || colourOk(s.color)) || Object.keys(s).some((k) => !["kind", "aspect", "color", "width", "grid", "gridColor"].includes(k))) return "a blank surface has an aspect and a colour (or none)";
    if (s.width !== undefined && !num(s.width, PAPER_PX.min, PAPER_PX.max)) return `a paper is ${PAPER_PX.min} to ${PAPER_PX.max} pixels wide`;
    if (s.gridColor !== undefined && !colourOk(s.gridColor)) return "a grid's colour is one of the eight or #rrggbb";
    if (s.grid !== undefined && !(Number.isInteger(s.grid) && (s.grid as number) >= GRID_PX.min && (s.grid as number) <= GRID_PX.max)) return `a paper's grid has cells of ${GRID_PX.min} to ${GRID_PX.max} pixels`;
  } else if (s.kind === "photo") {
    if (s.look !== undefined && lookError(s.look)) return lookError(s.look);
  } else return "surface is blank or a photo";
  if (!Array.isArray(b.objects) || b.objects.length > MAX_OBJECTS) return `at most ${MAX_OBJECTS} objects`;
  const ids = new Set<string>(), groups = new Set<string>();
  let points = 0;
  for (const o of b.objects) { const e = drawObjectError(o, ids, groups, { files: true }); if (e) return e; points += ((o as DrawObject).pts?.length ?? 0) / 2; }
  if (points > MAX_POINTS) return `at most ${MAX_POINTS} points in all`;
  for (const o of b.objects as DrawObject[]) if (o.group && !groups.has(o.group)) return "an object names a group that is not there";
  if (b.colours !== undefined) { const e = keptColoursError(b.colours); if (e) return e; }
  if (!Array.isArray(b.comments) || b.comments.length > MAX_COMMENTS) return `at most ${MAX_COMMENTS} comments`;
  for (const c of b.comments) {
    if (!isObj(c) || typeof c.id !== "string" || !LOCAL_ID.test(c.id) || !Number.isInteger(c.n) || !num(c.x, -1, 2) || !num(c.y, -1, 2)) return "a comment has an id, a number and a place";
    if ((c.w !== undefined && !num(c.w, 0, 3)) || (c.h !== undefined && !num(c.h, 0, 3))) return "a comment's region is in fractions";
    if (!text(c.author, 60) || !text(c.at, 40) || !text(c.text, 5000) || typeof c.resolved !== "boolean") return "a comment has an author, a time, a text and whether it is resolved";
    if (!Array.isArray(c.replies) || c.replies.length > 200 || !c.replies.every((r) => isObj(r) && text(r.author, 60) && text(r.at, 40) && text(r.text, 5000))) return "replies have an author, a time and a text";
  }
  if (!refs) return null;
  if (refs.filter((r) => r.kind === "base").length !== (s.kind === "photo" ? 1 : 0)) return s.kind === "photo" ? "a sketch on a photo keeps one base reference" : "a sketch on paper has no base photo";
  const want = sketchRefs(refs.find((r) => r.kind === "base")?.to ?? null, b.objects as DrawObject[]);
  return refs.length !== want.length || refs.some((r, i) => r.kind !== want[i].kind || r.to !== want[i].to || r.data != null) ? "the references are the photo it is drawn on, then the compositions placed in it, each once" : null;
}

/** The references a sketch's body implies: the photo it is drawn on, if any, then the compositions placed in it (#616), each once. */
export const sketchRefs = (base: string | null, objects: readonly Pick<DrawObject, "kind" | "file">[]): Ref[] =>
  [...(base ? [{ kind: "base", to: base } as const] : []), ...placedFiles(objects).map((to): Ref => ({ kind: "placed", to }))];

/**
 * A blank sketch's paper at another size in pixels (#551), as in a drawing program: its top-left corner stays, and
 * objects and comments keep their size and place on it, so growing the paper adds room at the right and bottom and
 * nothing stretches; what no longer fits sticks out. Stroke widths and text sizes are shares of the paper's width, so they are kept
 * the same in pixels too. Kept within what a body may hold.
 */
export function resizePaper(b: SketchBody, width: number, height: number): SketchBody {
  if (b.surface.kind !== "blank") return b;
  const [w0, h0] = paperSize(b.surface);
  const w = Math.min(PAPER_PX.max, Math.max(PAPER_PX.min, width)), h = Math.min(PAPER_PX.max, Math.max(PAPER_PX.min, height));
  if (w === w0 && h === h0) return b;
  const kx = w0 / w, ky = h0 / h;
  const lim = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return {
    ...b,
    surface: { ...b.surface, aspect: lim(w / h, 0.1, 10), width: w },
    objects: b.objects.map((o) => (o.kind === "group" ? o : { ...o, x: lim(o.x * kx, -10, 10), y: lim(o.y * ky, -10, 10), w: lim(o.w * kx, 0, 20), h: lim(o.h * ky, 0, 20), width: lim(o.width * kx, 0, 200), ...(o.kind === "text" ? { size: lim((o.size ?? TEXT_SIZE) * kx, 0.01, TEXT_SIZE_MAX) } : {}) })),
    comments: b.comments.map((c) => ({ ...c, x: lim(c.x * kx, -1, 2), y: lim(c.y * ky, -1, 2), ...(c.w !== undefined ? { w: lim(c.w * kx, 0, 3) } : {}), ...(c.h !== undefined ? { h: lim(c.h * ky, 0, 3) } : {}) })),
  };
}
