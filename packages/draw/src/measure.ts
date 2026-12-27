// How wide letters are, by the browser's own measure, in the one font texts are drawn in (#571). Everything that draws
// text on a surface takes its font from here: the editor's boxes, its lines, a sketch's render. Always for the document
// the text is drawn in (docs/design.md, "Several OS windows"): each has fonts and a measure of its own.
import { viewOf } from "@openclapper/design";
import type { Colour } from "@openclapper/model";
import type { Measure } from "./text.ts";

const REF = 100;
const styleOf = (el: Element, name: string) => viewOf(el).getComputedStyle(el).getPropertyValue(name).trim();
/** The font of a drawing's texts at a size, as the 2D canvas takes it: the design system's sans, bold. */
export const textFont = (doc: Document, px: number) => `700 ${px}px ${styleOf(doc.documentElement, "--font-sans") || "sans-serif"}`;

/** The measure of each document, with the widths it has measured. */
const measures = new WeakMap<Document, Measure>();
export function measureIn(doc: Document): Measure {
  let m = measures.get(doc);
  if (!m) {
    const g = doc.createElement("canvas").getContext("2d")!, widths = new Map<string, number>();
    g.font = textFont(doc, REF); g.textRendering = "geometricPrecision";
    m = (text, size) => {
      let w = widths.get(text);
      if (w == null) {
        if (widths.size > 20_000) widths.clear();
        w = g.measureText(text).width; widths.set(text, w);
      }
      return (w * size) / REF;
    };
    measures.set(doc, m);
  }
  return m;
}

/**
 * How much larger than asked for the page draws its letters: a phone's text size, which its web view puts on every
 * font size but on no other length and not on a 2D canvas. The panels may follow it; a drawing's texts would grow out of
 * their boxes, so they divide by it (`--dr-text-zoom`, ObjectView).
 */
export function textZoom(doc: Document): number {
  const g = doc.createElement("canvas").getContext("2d"), el = doc.createElement("span"), word = "HHHHHHHHHH";
  if (!g) return 1;
  el.textContent = word;
  el.style.cssText = "position:absolute;visibility:hidden;white-space:pre;letter-spacing:0;font:400 100px monospace";
  doc.body.append(el);
  g.font = "400 100px monospace";
  const drawn = el.getBoundingClientRect().width, asked = g.measureText(word).width;
  el.remove();
  return drawn > 0 && asked > 0 ? Math.round((drawn / asked) * 100) / 100 : 1;
}

/** The font for these letters is there (true: it just arrived, so what was measured before is measured again). */
export async function textFontReady(doc: Document, text = "a"): Promise<boolean> {
  const font = textFont(doc, REF);
  if (doc.fonts.check(font, text)) return false;
  await doc.fonts.load(font, text).catch(() => {});
  measures.delete(doc);
  return true;
}

/** A colour of the drawing in numbers, as the element shows it (one of the eight depends on its theme). */
export function rgbOf(c: Colour, on: Element): [number, number, number] {
  const cx = on.ownerDocument.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  cx.fillStyle = typeof c === "string" ? c : styleOf(on, c ? `--cat-${c}` : "--text-secondary"); cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2]];
}
