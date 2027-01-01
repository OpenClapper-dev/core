// Compositions on a 2D canvas: as part of another drawing's picture, and a picture of their own (docs/features/compositions.md,
// "Pictures"). Drawn from the same objects as on screen (`drawings`), so nothing here knows of nesting or templates. What
// extensions put on a composition (its lights) is never in a stored picture: it is shown to people who do not have them (#748).
import { boxOf, toEdit, type Obj, type Paper } from "@openclapper/draw";
import { inView, pictureView, roomOf, type Drawing, type Rect } from "@openclapper/model";
import { drawObject, wordsReady } from "../drawn";

/** How the ground around it is, as `drawObject` takes it. */
export interface Ground { clear?: boolean; dark?: boolean }

/** The dashed box of a composition that is not there. */
function drawMissing(g: CanvasRenderingContext2D, b: { x: number; y: number; w: number; h: number }) {
  const line = Math.max(1, Math.min(b.w, b.h) * 0.01);
  g.strokeStyle = "#808080"; g.lineWidth = line; g.setLineDash([line * 6, line * 4]);
  g.strokeRect(b.x + line / 2, b.y + line / 2, b.w - line, b.h - line);
  const px = Math.min(b.h * 0.18, b.w * 0.11);
  g.setLineDash([]); g.fillStyle = "#808080"; g.font = `${px}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("Missing file", b.x + b.w / 2, b.y + b.h / 2);
}

async function drawParts(g: CanvasRenderingContext2D, page: Document, d: Drawing, view: Rect | null, w: number, h: number, ground: Ground) {
  if (!view) return;
  const objs = inView(d, view, null).map(toEdit);
  await wordsReady(page, objs);
  for (const o of objs) await drawObject(g, page, o, { W: w, H: h, unit: w / 1000, ...ground, own: (x) => { drawMissing(g, boxOf(x, { w, h })); return Promise.resolve(); } });
}

/** A composition into a box of the canvas, which is turned already; see-through as a whole, as one picture is. `d` null: it is missing. */
export async function drawComposition(g: CanvasRenderingContext2D, page: Document, d: Drawing | null, box: { x: number; y: number; w: number; h: number }, ground: Ground = {}): Promise<void> {
  const view = d && roomOf(d);
  if (!d) { drawMissing(g, box); return; }
  if (g.globalAlpha >= 1) { g.save(); g.translate(box.x, box.y); await drawParts(g, page, d, view, box.w, box.h, ground); g.restore(); return; }
  if (!view) return;
  const m = g.getTransform(), k = Math.hypot(m.a, m.b) || 1, cv = page.createElement("canvas");
  cv.width = Math.max(1, Math.ceil(box.w * k)); cv.height = Math.max(1, Math.ceil(box.h * k));
  await drawParts(cv.getContext("2d")!, page, d, view, cv.width, cv.height, ground);
  g.drawImage(cv, box.x, box.y, box.w, box.h);
}
/** A placed composition of a drawing whose surface is `paper` px large on the canvas, for `drawObject`'s `own`. */
export const drawPlaced = (g: CanvasRenderingContext2D, page: Document, o: Obj, d: Drawing | null, paper: Paper, ground: Ground = {}) => drawComposition(g, page, d, boxOf(o, paper), ground);

/** A composition's own picture, `longEdge` px on its long side, on nothing; null when nothing is drawn. */
export async function renderComposition(page: Document, d: Drawing | null, longEdge: number): Promise<Blob | null> {
  const view = d && pictureView(d, null);
  if (!view) return null;
  const a = view[2] / view[3], cv = page.createElement("canvas");
  cv.width = Math.max(1, Math.round(a >= 1 ? longEdge : longEdge * a)); cv.height = Math.max(1, Math.round(a >= 1 ? longEdge / a : longEdge));
  await drawParts(cv.getContext("2d")!, page, d, view, cv.width, cv.height, { clear: true });
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("the picture could not be made"))), "image/webp", 0.9));
}
