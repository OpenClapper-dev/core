// How wide letters are, by the browser's own measure, in the one font texts are drawn in (#571). Everything that draws
// text on a surface takes its font from here: the editor's boxes, its lines, a canvas's render.
import type { Colour } from "@openclapper/model";
import type { Measure } from "./text.ts";

const REF = 100;
/** The font of a drawing's texts at a size, as the 2D canvas takes it: the design system's sans, bold. */
export const textFont = (px: number) => `700 ${px}px ${getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim() || "sans-serif"}`;

let g: CanvasRenderingContext2D | null = null;
const widths = new Map<string, number>();
export const measure: Measure = (text, size) => {
  if (!g) { g = document.createElement("canvas").getContext("2d")!; g.font = textFont(REF); g.textRendering = "geometricPrecision"; }
  let w = widths.get(text);
  if (w == null) {
    if (widths.size > 20_000) widths.clear();
    w = g.measureText(text).width; widths.set(text, w);
  }
  return (w * size) / REF;
};

/** The font for these letters is there (true: it just arrived, so what was measured before is measured again). */
export async function textFontReady(text = "a"): Promise<boolean> {
  const font = textFont(REF);
  if (document.fonts.check(font, text)) return false;
  await document.fonts.load(font, text).catch(() => {});
  widths.clear(); g = null;
  return true;
}

/** A colour of the drawing in numbers, as the surface shows it (one of the eight depends on its theme). */
export function rgbOf(c: Colour, on: Element | null): [number, number, number] {
  const css = typeof c === "string" ? c : getComputedStyle(on ?? document.documentElement).getPropertyValue(c ? `--cat-${c}` : "--text-secondary").trim();
  const cx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  cx.fillStyle = css; cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
