// The objects of a drawing on a 2D canvas, with the editor's geometry (packages/draw, `ObjectView`): what the picture of a
// sketch (sketch/render.ts) and of a board (board/render.ts) have in common.
import { viewOf } from "@openclapper/design";
import { arrowHead, PENS, smooth, STENCIL_GRID, STENCIL_STROKE, taper, textDrawing, type Colour } from "@openclapper/model";
import { evenTone } from "./tone";
import { isOwn, textFont, textFontReady, type Obj, type P } from "@openclapper/draw";

const token = (el: Element, c: Colour | null | undefined) => viewOf(el).getComputedStyle(el).getPropertyValue(c ? `--cat-${c}` : "--text-secondary").trim();
/** The colour of a number in one theme, whichever the page has. */
function inTheme(page: Document, theme: "light" | "dark", c: Colour | null | undefined): string {
  const el = page.createElement("i");
  el.dataset.theme = theme; el.hidden = true;
  page.body.append(el);
  const v = token(el, c);
  el.remove();
  return v;
}
/** A colour as it looks on a photo, which is dark as the framing's ground is. */
export const paintOnPhoto = (page: Document, c: Colour) => (typeof c === "string" ? c : inTheme(page, "dark", c) || "#ffffff");
/** The drawing colours in the tone that reads on both themes, by their number. */
const even = new Map<number, string>();
/**
 * A colour as the 2D canvas takes it: the design system's categorical colours are read from the page's tokens. `clear`:
 * for a picture without a ground, which is seen in both themes whichever it is made in (tone.ts); a colour of one's own
 * stays as it is.
 */
export function paint(page: Document, c: Colour | null | undefined, clear = false): string {
  if (typeof c === "string") return c;
  if (!clear) return token(page.documentElement, c) || "#ffffff";
  const known = even.get(c ?? 0);
  if (known) return known;
  // Always from Sun's, so the picture is the same whoever saves it.
  const v = inTheme(page, "light", c), tone = /^#[0-9a-f]{6}$/i.test(v) ? evenTone(v) : v || "#808080";
  even.set(c ?? 0, tone);
  return tone;
}

/** The pictures loaded last: a render draws the same ones with every save. */
const images = new Map<string, Promise<HTMLImageElement | null>>(), KEPT = 600;
export function load(src: string): Promise<HTMLImageElement | null> {
  let p = images.get(src);
  if (!p) {
    p = new Promise((resolve) => { const img = new Image(); img.decoding = "async"; img.onload = () => resolve(img); img.onerror = () => { images.delete(src); resolve(null); }; img.src = src; });
    images.set(src, p);
    for (const old of images.keys()) { if (images.size <= KEPT) break; images.delete(old); }
  }
  return p;
}
/** Outlines on the glyphs' grid as an image: a stencil's drawing (#553), as the editor shows it (`StencilArt`), or an icon. */
export const lineImage = (o: Pick<Obj, "path" | "solid">, colour: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${STENCIL_GRID} ${STENCIL_GRID}" width="240" height="240" fill="none" stroke="${colour}" stroke-width="${STENCIL_STROKE}" stroke-linecap="round" stroke-linejoin="round">${o.solid ? `<path d="${o.solid}" fill="${colour}" stroke="none"/>` : ""}<path d="${o.path ?? ""}"/></svg>`)}`;

/** The objects that are seen, bottom to top. */
export function shownOf(objs: readonly Obj[]): Obj[] {
  const byId = new Map(objs.map((o) => [o.id, o]));
  return objs.filter((o) => o.kind !== "group" && o.visible && (!o.group || byId.get(o.group)?.visible !== false));
}
/** The letters of the font a drawing uses may not have been needed on the page yet. */
export async function wordsReady(page: Document, objs: readonly Pick<Obj, "text">[]) {
  const words = objs.map((o) => o.text ?? "").join("");
  if (words) await textFontReady(page, words);
}

/**
 * One object on a surface of `W` × `H` px, `unit` px to a thousandth of its width (what stroke widths are in). `own` draws
 * what only the surface knows (a placed file, an area) into its box, already turned and as see-through as the object is.
 * `clear`: the picture has no ground (`paint`); `dark`: it has a dark one, in both themes (a stage).
 */
export async function drawObject(g: CanvasRenderingContext2D, page: Document, o: Obj, { W, H, unit, clear, dark, own }: { W: number; H: number; unit: number; clear?: boolean; dark?: boolean; own?: (o: Obj) => Promise<void> }): Promise<void> {
  g.save();
  const t = o.kind === "text" ? textDrawing(o, W, H, unit) : null;
  const cx = (o.x + o.w / 2) * W, cy = t ? t.y + t.h / 2 : (o.y + o.h / 2) * H;
  if (o.rot) { g.translate(cx, cy); g.rotate((o.rot * Math.PI) / 180); g.translate(-cx, -cy); }
  g.globalAlpha = o.opacity;
  const tint = (c: Colour) => (dark ? paintOnPhoto(page, c) : paint(page, c, clear)), colour = tint(o.stroke);
  if (o.kind === "pen" || o.kind === "line" || o.kind === "arrow") {
    const q = (o.pts ?? []).map((p): P => [(o.x + p[0] * o.w) * W, (o.y + p[1] * o.h) * H]);
    const pen = PENS[o.pen ?? "pen"];
    const sw = o.width * 1.3 * (o.kind === "pen" ? pen.scale : 1) * unit;
    if (o.kind === "pen") { g.globalAlpha = o.opacity * pen.opacity; if (pen.blend) g.globalCompositeOperation = pen.blend as GlobalCompositeOperation; }
    if (o.kind === "pen" && pen.taper) { g.fillStyle = colour; g.fill(new Path2D(taper(q, sw))); }
    else if (q.length > 1) {
      g.strokeStyle = colour; g.lineWidth = sw; g.lineJoin = "round"; g.lineCap = o.kind === "pen" ? pen.cap : "round";
      if (o.kind === "pen" && pen.dash) g.setLineDash(pen.dash.map((d) => d * unit));
      g.stroke(new Path2D(o.kind === "pen" ? smooth(q) : `M${q.map((x) => x.join(" ")).join(" L")}`));
      if (o.kind === "arrow") { g.setLineDash([]); g.fillStyle = colour; g.fill(new Path2D(arrowHead(q[q.length - 2], q[q.length - 1], sw))); }
    }
  } else if (o.kind === "rect" || o.kind === "ellipse") {
    const x = o.x * W, y = o.y * H, w = o.w * W, h = o.h * H, bw = o.width * 1.3 * unit;
    g.beginPath();
    if (o.kind === "rect") g.rect(x + bw / 2, y + bw / 2, Math.max(0, w - bw), Math.max(0, h - bw));
    else g.ellipse(x + w / 2, y + h / 2, Math.max(0, w / 2 - bw / 2), Math.max(0, h / 2 - bw / 2), 0, 0, Math.PI * 2);
    if (o.fill != null) { g.fillStyle = tint(o.fill); g.fill(); }
    g.strokeStyle = colour; g.lineWidth = bw; g.stroke();
  } else if (t) {
    if (o.fill != null) { g.fillStyle = tint(o.fill); g.fillRect(t.x, t.y, t.w, t.h); }
    g.font = textFont(page, t.size); g.textRendering = "geometricPrecision"; g.textBaseline = "alphabetic"; g.fillStyle = colour;
    for (const l of t.lines) g.fillText(l.text, l.x, l.y);
  } else if (isOwn(o.kind)) await own?.(o);
  else if (o.kind === "stencil") {
    // Fitted into its box and centred, never stretched.
    const img = await load(lineImage(o, colour)), side = Math.min(o.w * W, o.h * H);
    if (img) g.drawImage(img, cx - side / 2, cy - side / 2, side, side);
  }
  g.restore();
}
