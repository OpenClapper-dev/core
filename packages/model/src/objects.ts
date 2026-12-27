/**
 * The objects of a drawing (docs/features/sketch.md): what the drawing module (packages/draw) makes on any surface that
 * has it, a sketch, a board and a flow's stage, and the rules they are checked by. Places are fractions of the surface
 * (a board has no edges: its places count from its zero, in `BOARD_UNIT`s); how an object is drawn is drawing.ts.
 */
import type { Colour } from "./properties.ts";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_ID = /^[a-z0-9_-]{1,40}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const colourOk = (c: unknown) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 8) || (typeof c === "string" && HEX.test(c));
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

export type PenType = "pen" | "marker" | "highlighter" | "brush" | "dashed";
export const PEN_TYPES: readonly PenType[] = ["pen", "marker", "highlighter", "brush", "dashed"];
export type ObjKind = "pen" | "line" | "arrow" | "rect" | "ellipse" | "text" | "stencil" | "file" | "group";
export const OBJ_KINDS: readonly ObjKind[] = ["pen", "line", "arrow", "rect", "ellipse", "text", "stencil", "file", "group"];
/** Exposure (stops), contrast and saturation (−1..1): a look belongs to the photo a sketch is drawn on. */
export interface Look { exposure: number; contrast: number; saturation: number }

/** A placed photo through one of its frames (framing.ts, `throughFrame`): cut to it, or whole with the frame's outline over it. */
export interface Through { frame: string; as: "crop" | "outline" }

/**
 * Anything in a drawing. Its place in the list is its place in the stack (last = on top). x, y, w, h
 * are fractions of the surface; a group has no shape of its own, its members name it in `group`.
 */
export interface DrawObject {
  id: string; kind: ObjKind; name: string;
  x: number; y: number; w: number; h: number;
  /** Pen, line and arrow: points inside the box, 0..1, flat (x0, y0, x1, y1, …) to keep a body small. */
  pts?: number[];
  stroke: Colour; fill?: Colour | null; width: number; opacity: number;
  text?: string;
  /** A stencil (#553): what its drawing is called in the set it was picked from, and the drawing itself as path data (`STENCIL_GRID`), `path` stroked and `solid` filled, so nobody needs the set to draw it. */
  icon?: string; path?: string; solid?: string;
  /** A text's letters (#571), in thousandths of the surface's width as line widths are, so they keep their proportion on any surface; absent: `TEXT_SIZE`. The editor shows and takes px of the paper. */
  size?: number;
  /**
   * A text that wraps at its box's width: the lines it was laid out in, so whoever draws it need not measure letters.
   * Absent: it was never given a width; it is as wide as its longest line and breaks only where `text` does.
   */
  lines?: string[];
  /** A placed file (#576, on a board only): the file of the project it stands for. Null: that file is gone for good. */
  file?: string | null;
  through?: Through;
  rot?: number; pen?: PenType;
  /**
   * The chain between width and height (#575): on, its handles scale it in proportion. Absent: off. A stencil and a placed
   * file always keep their ratio, whatever this says.
   */
  keepRatio?: boolean;
  visible: boolean; locked: boolean; group?: string | null;
}

/** How many colours of one's own a drawing keeps for its colour choosers (#551). */
export const KEPT_COLOURS = 12;
/** A text's largest letters, in thousandths of the surface's width. */
export const TEXT_SIZE_MAX = 5000;
/** A stencil's path data, at most: the longest drawing of the set has about 1,150 characters. */
export const STENCIL_PATH_MAX = 4000;
const PATH = /^M[MLHVCSQTAZ\d\s.,+-]*$/i;
const bare = (s: string) => s.replace(/\s+/g, "");

export function lookError(l: unknown): string | null {
  if (!isObj(l) || !num(l.exposure, -5, 5) || !num(l.contrast, -1, 1) || !num(l.saturation, -1, 1)) return "a look is exposure, contrast and saturation";
  return Object.keys(l).length === 3 ? null : "a look is exposure, contrast and saturation";
}

/** How far from the surface an object may lie, in fractions of it. */
export const REACH = 10;
/** What a surface allows its objects: how far they may lie (absent: `REACH`), and whether files are placed on it (a board). */
export interface Plane { reach?: number; files?: boolean }

/** Null when one object is valid; `ids` and `groups` collect what the objects before it took (a flow's stage checks its drawing with it). */
export function drawObjectError(o: unknown, ids: Set<string>, groups: Set<string>, { reach = REACH, files = false }: Plane = {}): string | null {
  if (!isObj(o)) return "an object is an object";
  if (typeof o.id !== "string" || !LOCAL_ID.test(o.id) || ids.has(o.id)) return "each object has its own id";
  ids.add(o.id);
  if (!(OBJ_KINDS as readonly unknown[]).includes(o.kind)) return `an object's kind is one of: ${OBJ_KINDS.join(", ")}`;
  if (o.kind === "group") groups.add(o.id);
  if (!text(o.name, 120)) return "an object's name is a text";
  if (![o.x, o.y].every((v) => num(v, -reach, reach)) || ![o.w, o.h].every((v) => num(v, 0, 2 * reach))) return "an object's box is in fractions of the surface";
  if (o.pts !== undefined && !(Array.isArray(o.pts) && o.pts.length % 2 === 0 && o.pts.every((v) => num(v, -2, 3)))) return "points are pairs of fractions";
  if (!colourOk(o.stroke) || !(o.fill === undefined || o.fill === null || colourOk(o.fill))) return "a colour is 0 to 8 or #rrggbb";
  if (!num(o.width, 0, 200) || !num(o.opacity, 0, 1)) return "width and opacity are numbers";
  if (o.text !== undefined && !text(o.text, 5000)) return "a text has at most 5000 characters";
  if ((o.size !== undefined || o.lines !== undefined) && o.kind !== "text") return "only a text has a size and lines";
  if (o.size !== undefined && !num(o.size, 0.01, TEXT_SIZE_MAX)) return `a text's size is 0.01 to ${TEXT_SIZE_MAX} thousandths of the surface's width`;
  if (o.lines !== undefined && !(Array.isArray(o.lines) && o.lines.length > 0 && o.lines.every((l) => typeof l === "string") && o.lines.join("").length <= 5000 && bare(o.lines.join("")) === bare((o.text as string | undefined) ?? ""))) return "a text's lines are its text, wrapped";
  if (o.icon !== undefined && !text(o.icon, 40)) return "a stencil's name has at most 40 characters";
  if ((o.path !== undefined || o.solid !== undefined) && o.kind !== "stencil") return "only a stencil has a drawing";
  if (![o.path, o.solid].every((d) => d === undefined || (text(d, STENCIL_PATH_MAX) && PATH.test(d as string)))) return `a stencil's drawing is path data of at most ${STENCIL_PATH_MAX} characters`;
  if (o.kind === "file" && !files) return "files are placed on a board only";
  if (o.kind === "file" ? !(o.file === null || (typeof o.file === "string" && UUID.test(o.file))) : o.file !== undefined) return "a placed file names a file, or none when it is gone";
  if (o.through !== undefined && !(o.kind === "file" && isObj(o.through) && Object.keys(o.through).length === 2 && typeof o.through.frame === "string" && LOCAL_ID.test(o.through.frame) && (o.through.as === "crop" || o.through.as === "outline"))) return "a placed photo is shown through a frame, cut to it or outlined";
  if (o.rot !== undefined && !num(o.rot, -3600, 3600)) return "rotation is degrees";
  if (o.pen !== undefined && !(PEN_TYPES as readonly unknown[]).includes(o.pen)) return "a pen is one of the kinds of pen";
  if (o.keepRatio !== undefined && typeof o.keepRatio !== "boolean") return "keepRatio is yes or no";
  if (typeof o.visible !== "boolean" || typeof o.locked !== "boolean") return "visible and locked are yes or no";
  if (!(o.group === undefined || o.group === null || (typeof o.group === "string" && LOCAL_ID.test(o.group)))) return "group names a group";
  return null;
}

/** Null when a drawing's kept colours are valid (a sketch's, a flow stage's). */
export const keptColoursError = (v: unknown): string | null =>
  Array.isArray(v) && v.length <= KEPT_COLOURS && v.every((c) => typeof c === "string" && HEX.test(c)) ? null : `a drawing keeps at most ${KEPT_COLOURS} colours, each #rrggbb`;

/** A colour of one's own put first in a drawing's kept colours (the eight are not kept): newest first, at most KEPT_COLOURS. */
export const keepColour = (kept: readonly string[] | undefined, c: Colour | null | undefined): string[] | undefined =>
  typeof c !== "string" || !HEX.test(c) ? (kept ? [...kept] : undefined) : [c.toLowerCase(), ...(kept ?? []).filter((k) => k.toLowerCase() !== c.toLowerCase())].slice(0, KEPT_COLOURS);
