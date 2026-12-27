// The picture of a board (docs/features/board.md, "Its picture"): everything on it, fitted, as the editor shows it, placed
// files with their frames and labels too. Uploaded after a save, with a thumbnail. The grid is never in it; a board
// without a colour is transparent.
import { boundsOf, boxOf, toEdit, type Obj } from "@openclapper/draw";
import { GLYPHS, glyphPaths } from "@openclapper/design/glyphs";
import { viewOf } from "@openclapper/design";
import { BOARD_UNIT, pictureIn, type BoardBody } from "@openclapper/model";
import { drawObject, lineImage, load, paint, shownOf, wordsReady } from "../drawn";
import { layoutOf, needsLarge, type Placed } from "./placed";

const PLANE = { w: BOARD_UNIT, h: BOARD_UNIT };
/** Room around what lies on the board, as a share of its longer side, and at least so many px. */
const MARGIN = 0.02, LEAST_MARGIN = 16;
/** No larger than this many px to one of the board: a board with one small thing on it has a small picture. */
const MOST = 2;

const token = (page: Document, name: string) => viewOf(page.documentElement).getComputedStyle(page.documentElement).getPropertyValue(name).trim();
/** The text as far as there is room, like the editor's ellipsis. */
function cut(g: CanvasRenderingContext2D, text: string, room: number): string {
  if (g.measureText(text).width <= room) return text;
  let n = text.length;
  while (n > 0 && g.measureText(`${text.slice(0, n)}…`).width > room) n--;
  return `${text.slice(0, n)}…`;
}

/** Which image of a placed file is drawn at this scale. */
const srcOf = (o: Obj, p: Placed, scale: number) => (p.large && needsLarge(layoutOf(o, p), p, scale) ? p.large : p.small);

/** A placed file, as `FileView` draws it. */
async function drawFile(g: CanvasRenderingContext2D, page: Document, o: Obj, p: Placed, scale: number) {
  const l = layoutOf(o, p), b = boxOf(o, PLANE), e = l.edge, colour = token(page, `--app-${p.color}`), ink = token(page, "--app-glyph");
  const pic = { x: b.x + l.picture.x, y: b.y + l.picture.y, w: l.picture.w, h: l.picture.h };
  g.fillStyle = colour; g.fillRect(b.x, b.y, b.w, l.h);
  g.fillStyle = token(page, "--app-body"); g.fillRect(b.x + e, b.y + e, b.w - 2 * e, l.bar - e);
  const mid = b.y + e + (l.bar - e) / 2, side = l.letters * 1.25, x0 = b.x + e + l.letters * 0.5, x1 = x0 + side + l.letters * 0.45;
  const icon = await load(lineImage(glyphPaths(GLYPHS[p.glyph][1]), colour));
  if (icon) g.drawImage(icon, x0, mid - side / 2, side, side);
  g.font = `500 ${l.letters}px ${token(page, "--font-sans") || "sans-serif"}`; g.textBaseline = "middle"; g.fillStyle = ink;
  g.fillText(cut(g, p.label, b.x + b.w - e - l.letters * 0.5 - x1), x1, mid);
  g.beginPath(); g.rect(pic.x, pic.y, pic.w, pic.h); g.clip();
  g.fillStyle = p.clear ? token(page, "--surface") : token(page, "--photo-bg") || "#111"; g.fillRect(pic.x, pic.y, pic.w, pic.h);
  const src = srcOf(o, p, scale), img = src ? await load(src) : null;
  if (img) { const at = p.crop ? pictureIn(p.crop) : { x: 0, y: 0, w: 1, h: 1 }; g.drawImage(img, pic.x + at.x * pic.w, pic.y + at.y * pic.h, at.w * pic.w, at.h * pic.h); }
  else {
    const s = Math.min(pic.w, pic.h) * 0.3, none = await load(lineImage(glyphPaths(GLYPHS[p.file ? p.glyph : "file"][1]), token(page, "--text-secondary")));
    if (none) g.drawImage(none, pic.x + (pic.w - s) / 2, pic.y + (pic.h - s) / 2, s, s);
  }
  if (p.outline) { const r = p.outline.rect; g.strokeStyle = paint(page, p.outline.frame.color); g.lineWidth = e; g.strokeRect(pic.x + r.x * pic.w + e / 2, pic.y + r.y * pic.h + e / 2, r.w * pic.w - e, r.h * pic.h - e); }
}

/** `page`: the document the board is edited in; its theme and fonts are what the picture is drawn with. */
export interface BoardInput { page: Document; body: BoardBody; placed: (o: Obj) => Placed }

/** Draws the board at `longEdge` pixels on its long side at most, as a WebP; null when there is nothing on it. */
export async function renderBoard({ page, body, placed }: BoardInput, longEdge: number): Promise<Blob | null> {
  const objs = shownOf(body.objects.map(toEdit));
  if (!objs.length) return null;
  const all = boundsOf(objs.map((o) => boxOf(o, PLANE))), pad = Math.max(LEAST_MARGIN, MARGIN * Math.max(all.w, all.h)), w = all.w + 2 * pad, h = all.h + 2 * pad;
  const scale = Math.min(MOST, longEdge / Math.max(w, h));
  const cv = page.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * scale)); cv.height = Math.max(1, Math.round(h * scale));
  const g = cv.getContext("2d")!;
  if (body.surface.color !== null) { g.fillStyle = paint(page, body.surface.color); g.fillRect(0, 0, cv.width, cv.height); }
  await wordsReady(page, objs);
  // Fetched together; drawn one after the other.
  await Promise.all(objs.map((o) => { const src = o.kind === "file" ? srcOf(o, placed(o), scale) : undefined; return src && load(src); }));
  g.imageSmoothingQuality = "high";
  g.setTransform(scale, 0, 0, scale, (pad - all.x) * scale, (pad - all.y) * scale);
  let since = performance.now();
  for (const o of objs) {
    await drawObject(g, page, o, { W: PLANE.w, H: PLANE.h, unit: 1, file: (x) => drawFile(g, page, x, placed(x), scale) });
    // Hundreds of files are drawn while the board is being worked on: the page gets its turn in between.
    if (performance.now() - since > 8) { await new Promise((go) => setTimeout(go)); since = performance.now(); }
  }
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error("the board's picture could not be made"))), "image/webp", 0.88));
}
