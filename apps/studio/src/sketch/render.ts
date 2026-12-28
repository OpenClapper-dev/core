// The render of a sketch (docs/features/sketch.md): the whole surface flattened (the base photo with its look,
// every visible object), drawn on a 2D canvas with the editor's geometry and uploaded with each save, with
// a thumbnail. Comments are never part of it, nor is a transparent paper: its PNG keeps its alpha.
import { MARK_ON_PAPER, type SketchBody } from "@openclapper/model";
import { lookFilter, toEdit } from "@openclapper/draw";
import { fitted, readerIn, type Files } from "../composition/read";
import { drawPlaced } from "../composition/render";
import { drawObject, load, paint, shownOf, wordsReady } from "../drawn";
import type { BasePhoto } from "./base";

/** `page`: the document the sketch is edited in; its theme and fonts are what the render is drawn with. */
export interface RenderInput { page: Document; body: SketchBody; base: BasePhoto | null; /** The project's files, for the compositions placed in it. */ files: Files }

/** Draws the sketch at `longEdge` pixels on its long side, as a JPEG (on a photo) or PNG (on paper). */
export async function renderSketch(inp: RenderInput, longEdge: number): Promise<Blob> {
  const { body, base, page, files } = inp;
  const aspect = body.surface.kind === "photo" ? base?.aspect ?? 4 / 3 : body.surface.aspect;
  const W = Math.round(aspect >= 1 ? longEdge : longEdge * aspect), H = Math.round(aspect >= 1 ? longEdge / aspect : longEdge);
  const cv = page.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  // The surface.
  if (body.surface.kind === "blank") { if (body.surface.color !== null) { g.fillStyle = paint(page, body.surface.color); g.fillRect(0, 0, W, H); } }
  else {
    g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
    const img = base ? await load(base.src) : null;
    if (img) { g.filter = lookFilter(body.surface.look) ?? "none"; g.drawImage(img, 0, 0, W, H); g.filter = "none"; }
  }
  const objs = fitted(body.objects, files, aspect).map(toEdit), clear = body.surface.kind === "blank" && body.surface.color === null;
  await wordsReady(page, objs);
  // Stroke widths are in thousandths of the surface's width, as in the editor.
  for (const o of shownOf(objs)) await drawObject(g, page, o, { W, H, unit: W / 1000, clear, own: (x) => drawPlaced(g, page, x, readerIn(files).of(x.file), { w: W, h: H }, MARK_ON_PAPER, { clear }) });
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("the render could not be made"))), body.surface.kind === "photo" ? "image/jpeg" : "image/png", 0.9));
}
