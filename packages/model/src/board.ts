/**
 * A board (docs/features/board.md, #610): an endless surface that organises files of all sorts, with everything the
 * drawing module draws. The shape of its body, the rules both sides run, and how a placed file is laid out (#576), so
 * the editor, the board's picture and any other client draw it alike.
 */
import { MAX_REFS, type Ref } from "./files.ts";
import type { Colour } from "./properties.ts";
import { BREAKDOWN_TYPES } from "./breakdown.ts";
import { drawObjectError, keptColoursError, type DrawObject } from "./objects.ts";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const colourOk = (c: unknown) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 8) || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));

/**
 * What 1 is in a board's places and sizes, in px at 100 %. A board has no width to take fractions of, so its objects are
 * stored in this unit from the board's zero: the same `DrawObject` as on a paper 1000 px wide, whose line widths and
 * text sizes (thousandths of the width) are then px of the board.
 */
export const BOARD_UNIT = 1000;
/** How far from its zero an object may lie, in units: a million px in every direction. */
export const BOARD_REACH = 1000;
/** How large a grid's cells may be, in px of the board. */
export const BOARD_GRID = { min: 4, max: 2000 } as const;
/** The types of file placed on a board: those with a picture of their own or a cover, and what a script's breakdown makes, which stands there by its icon. Collections are placed as their photos, and a board is not placed on a board. */
export const PLACEABLE: readonly string[] = ["photo", "sketch", "composition", "shot", "set", "location", "person", ...BREAKDOWN_TYPES];

export interface BoardBody {
  /** The colour behind everything (null: none, the board's picture is transparent there) and the grid, which is never in the picture. */
  surface: { color: Colour | null; grid?: number; gridColor?: Colour };
  /** One stack, last on top: drawn objects, placed files (kind "file") and areas (kind "area", areas.ts). */
  objects: DrawObject[];
  /** Colours of one's own used on this board, newest first. */
  colours?: string[];
}

export const emptyBoard = (): BoardBody => ({ surface: { color: null }, objects: [] });

const MAX_OBJECTS = 5000, MAX_POINTS = 200_000;

/** Null when a board's body and references are valid. */
export function boardError(b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(b)) if (!["surface", "objects", "colours"].includes(k)) return `a board has no "${k}"`;
  const s = b.surface;
  if (!isObj(s) || Object.keys(s).some((k) => !["color", "grid", "gridColor"].includes(k)) || !(s.color === null || colourOk(s.color))) return "a board's surface has a colour (or none) and a grid";
  if (s.grid !== undefined && !(Number.isInteger(s.grid) && (s.grid as number) >= BOARD_GRID.min && (s.grid as number) <= BOARD_GRID.max)) return `a board's grid has cells of ${BOARD_GRID.min} to ${BOARD_GRID.max} pixels`;
  if (s.gridColor !== undefined && !colourOk(s.gridColor)) return "a grid's colour is one of the eight or #rrggbb";
  if (!Array.isArray(b.objects) || b.objects.length > MAX_OBJECTS) return `at most ${MAX_OBJECTS} objects`;
  const ids = new Set<string>(), groups = new Set<string>();
  let points = 0;
  for (const o of b.objects) {
    const e = drawObjectError(o, ids, groups, { reach: BOARD_REACH, files: true, areas: true });
    if (e) return e;
    points += ((o as DrawObject).pts?.length ?? 0) / 2;
  }
  if (points > MAX_POINTS) return `at most ${MAX_POINTS} points in all`;
  for (const o of b.objects as DrawObject[]) if (o.group && !groups.has(o.group)) return "an object names a group that is not there";
  if (b.colours !== undefined) { const e = keptColoursError(b.colours); if (e) return e; }
  const want = boardRefs(b as unknown as BoardBody);
  if (want.length > MAX_REFS) return `at most ${MAX_REFS} different files on a board`;
  if (refs.length !== want.length || refs.some((r, i) => r.kind !== want[i].kind || r.to !== want[i].to || r.data != null)) return "the references are the board's files, each once: the placed ones in the order of the objects, then those its areas stand for";
  return null;
}

/** The files placed on a board, each once, from the bottom of the stack to the top. */
export const placedFiles = (objects: readonly Pick<DrawObject, "kind" | "file">[]): string[] => [...new Set(objects.flatMap((o) => (o.kind === "file" && o.file ? [o.file.toLowerCase()] : [])))];
/** The file an area stands for, if it stands for one. */
export const areaFile = (o: Pick<DrawObject, "link">): string | null => (o.link && "file" in o.link ? o.link.file?.toLowerCase() ?? null : null);
/** The references a board's body implies: one "placed" reference per file, however often it is placed, and a "target" for each file only an area stands for. */
export function boardRefs(b: Pick<BoardBody, "objects">): Ref[] {
  const placed = placedFiles(b.objects), there = new Set(placed);
  const areas = [...new Set(b.objects.flatMap((o) => areaFile(o) ?? []))].filter((f) => !there.has(f));
  return [...placed.map((to): Ref => ({ kind: "placed", to })), ...areas.map((to): Ref => ({ kind: "target", to }))];
}

const eachFile = (b: Record<string, unknown>, to: (file: string) => string | null): Record<string, unknown> => ({
  ...b, objects: (b.objects as DrawObject[] | undefined ?? []).map((o) => {
    const has = o.kind === "file" ? o.file : o.link && "file" in o.link ? o.link.file : null;
    if (!has) return o;
    const n = to(has.toLowerCase());
    if (n === has) return o;
    return o.kind === "file" ? { ...o, file: n } : { ...o, link: { ...o.link, file: n } as DrawObject["link"] };
  }),
});
/** A copy's body: files that were copied along are the copies. */
export const remapBoard = (b: Record<string, unknown>, ids: ReadonlyMap<string, string>) => eachFile(b, (f) => ids.get(f) ?? f);
/** The body with these files gone: what stood for one stays in its place and says so. */
export const forgetFiles = (b: Record<string, unknown>, gone: ReadonlySet<string>) => eachFile(b, (f) => (gone.has(f) ? null : f));

// ---------- How a placed file is laid out ----------

/** The longer side a file is placed with, in px: every picture gets the same, so rows of them line up and their labels are as large. */
export const FILE_SIDE = 320;
/** Shares of the picture's longer side, so everything grows with the object: the bar with the icon and the label over the picture, the frame around it, the letters. */
const BAR = 0.08, EDGE = 0.009, LETTERS = 0.042;

/** A placed file's parts, in the unit of the width that was asked for. */
export interface FileLayout { h: number; bar: number; edge: number; letters: number; picture: { x: number; y: number; w: number; h: number } }
/** The parts of a placed file `w` wide whose picture is `aspect` as wide as it is high. */
export function fileLayout(w: number, aspect: number): FileLayout {
  const long = Math.max(w, w / aspect), edge = long * EDGE, bar = long * BAR, pw = w - 2 * edge, ph = pw / aspect;
  return { h: bar + ph + edge, bar, edge, letters: long * LETTERS, picture: { x: edge, y: bar, w: pw, h: ph } };
}
/** How large a file with this picture is placed, in units of the board. */
export function placedSize(aspect: number): { w: number; h: number } {
  const w = (FILE_SIDE * Math.min(1, aspect)) / BOARD_UNIT;
  return { w, h: fileLayout(w, aspect).h };
}
/**
 * A placed file with the height its picture needs now: the picture may have another shape since (a sketch's paper, a
 * shot's thumbnail, a frame it is shown through), and it is never stretched. Its width and its top left corner stay.
 */
export function fitFile<T extends { w: number; h: number }>(o: T, aspect: number): T {
  const { h } = fileLayout(o.w, aspect);
  return Math.abs(h - o.h) < 2e-6 ? o : { ...o, h };
}
