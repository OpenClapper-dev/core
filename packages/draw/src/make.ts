// What a finished stroke, box or click becomes (docs/features/sketch.md). Pure.
import type { Colour, ObjKind, PenType } from "@openclapper/model";
import type { P } from "./geom.ts";
import { drawnAs, stencilName, type Stencil } from "./stencils.ts";
import { textAt, textPx } from "./text.ts";
import { boxed, type Obj, type Paper } from "./units.ts";

/** A stroke or box being drawn, with what it is drawn with; `tool` may be a surface's own (a comment's region). */
export interface Draft { tool: string; pts: P[]; pen: PenType; stroke: Colour; width: number }
export type DrawnKind = "pen" | "line" | "arrow" | "rect" | "ellipse";
export const DRAWN: readonly DrawnKind[] = ["pen", "line", "arrow", "rect", "ellipse"];
/** Whether an object has a line whose width can be set. */
export const hasStroke = (kind: ObjKind) => (DRAWN as readonly ObjKind[]).includes(kind);

/** Whether an object can have a fill: a shape, and a text behind its letters (#591). */
export const hasFill = (kind: ObjKind) => kind === "rect" || kind === "ellipse" || kind === "text";

/** What only its surface can show (a board): a placed file, and an area around some. */
export const isOwn = (kind: ObjKind) => kind === "file" || kind === "area";

export const LABELS: Record<ObjKind, string> = { pen: "Pen", line: "Line", arrow: "Arrow", rect: "Rectangle", ellipse: "Ellipse", text: "Text", stencil: "Stencil", file: "File", area: "Area", group: "Group" };

/** What every new object has. */
const fresh = { opacity: 1, visible: true, locked: false } as const;

/**
 * The object a finished stroke or box becomes (null: a pen tap draws nothing). A click without a drag makes a shape
 * of a default size (`scale`: on a paper this many times as large, that much smaller a share of it); a pen stroke
 * keeps a point only every `minStep` (fractions of the surface), so a body stays small.
 */
export function objectFromDraft(tool: DrawnKind, pts: readonly P[], with_: { id: string; pen: PenType; stroke: Colour; width: number; minStep: number; scale?: number }): Obj | null {
  const flat = tool === "line" || tool === "arrow", k = with_.scale ?? 1;
  let ps = [...pts];
  const xs = ps.map((q) => q[0]), ys = ps.map((q) => q[1]);
  if (Math.max(...xs) - Math.min(...xs) < 0.006 && Math.max(...ys) - Math.min(...ys) < 0.006) {
    if (tool === "pen") return null;
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    ps = [[x, y], [x + 0.16 / k, y + (flat ? 0 : 0.12 / k)]];
  }
  if (tool === "pen" && ps.length > 2) { const all = ps; ps = all.filter((q, i) => i === 0 || i === all.length - 1 || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > with_.minStep); }
  const { pts: inside, ...box } = boxed(ps, 0.001);
  return { id: with_.id, kind: tool, name: LABELS[tool], ...box, ...(tool === "pen" || flat ? { pts: inside } : {}), ...(tool === "pen" ? { pen: with_.pen } : {}), stroke: with_.stroke, width: with_.width, ...fresh };
}

/** A stencil placed by a click, around that point; it keeps its drawing (#553). */
export function placedStencil(s: Stencil, at: P, paper: Paper, with_: { id: string; stroke: Colour; width: number; scale?: number }): Obj {
  const k = with_.scale ?? 1, w = 0.07 / k, h = (0.07 * paper.w) / paper.h / k;
  return { id: with_.id, kind: "stencil", name: stencilName(s.name), x: at[0] - w / 2, y: at[1] - h / 2, w, h, stroke: with_.stroke, width: with_.width, ...fresh, ...drawnAs(s) };
}
/** An empty text at a click, about to be typed (`size` as it is stored). It has no name: Layers shows its first line (#588). */
export function newText(at: P, paper: Paper, with_: { id: string; stroke: Colour; size: number; scale?: number }): Obj {
  const [x, y] = textAt(at, textPx(with_, paper, with_.scale), paper);
  return { id: with_.id, kind: "text", name: "", x, y, w: 0, h: 0, stroke: with_.stroke, width: 0, size: with_.size, text: "", ...fresh };
}

/** An empty group: it has no shape of its own, its members name it. */
export const emptyGroup = (id: string): Obj => ({ id, kind: "group", name: LABELS.group, x: 0, y: 0, w: 0, h: 0, stroke: 0, width: 0, ...fresh });

let serial = 0;
/** An id within one drawing (the model's rule: letters, digits, - and _, at most 40). */
export const newId = (prefix = "o") => `${prefix}${Date.now().toString(36)}${(++serial % 1296).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
