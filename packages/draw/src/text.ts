// The text box of the drawing module (#571, #591, #588): its width is where the text wraps, its height follows the
// lines, and the letters have a size of their own. Pure: the caller says how wide a piece of text is (measure.ts). The
// lines it comes to are kept with the object, so the render, the phone and another window draw them without measuring.
import { TEXT_LINE, TEXT_PAD, TEXT_SIZE, textHeight, textLines, type Colour } from "@openclapper/model";
import { withHeight, withWidth, type P } from "./geom.ts";
import { boxOf, inBoxOf, type Obj, type Paper } from "./units.ts";

/** How wide a piece of text is at the size asked for. */
export type Measure = (text: string, size: number) => number;

/** A box is never narrower than this many text sizes, so there is always something to grab. */
export const LEAST_WIDTH = 1;
/** The room after the longest line of a text that is as wide as its text, as a share of the size: the caret stands there. */
const SLACK = 0.04;
/** A line may be this much too long (a share of the size), so rounding never moves a word. */
const GIVE = 0.01;

/** Where a line may break: before a word with the spaces before it, and inside one after a dash (an em dash: before it too), a question mark or an ellipsis, where Chrome breaks it while it is typed. */
const pieces = (para: string): string[] => (para.match(/\s*\S+|\s+$/g) ?? [""]).flatMap((w) => w.split(/(?<=[^\s–—?…-][–—?…-]+)(?![–—?…\s-]|$)|(?<=[^\s—])(?=—)/));

/** The text as the lines it is drawn in: the typed line breaks are kept, a line too long for `width` breaks at a space (or after a dash), a word too long for it inside the word. */
export function wrapLines(text: string, width: number, wide: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    // Words with the spaces before them, so the spaces typed stay in the line.
    for (const word of pieces(para)) {
      if (!line || wide(line + word) <= width) line += word;
      else { out.push(line); line = word.trimStart(); }
      if (wide(line) <= width) continue;
      // A word wider than the box: as many letters as fit, the rest on the next line.
      let part = "";
      for (const c of line) { if (part && wide(part + c) > width) { out.push(part); part = c; } else part += c; }
      line = part;
    }
    out.push(line);
  }
  return out;
}

export interface TextLayout { lines: string[]; w: number; h: number }

/**
 * A text laid out. `width` null: the box is as wide as its longest line (a new text grows while it is typed); else
 * it wraps at that width. The height is what the lines need, never more.
 */
export function layoutText(text: string, size: number, width: number | null, measure: Measure): TextLayout {
  const pad = TEXT_PAD * size, wide = (s: string) => measure(s, size);
  const lines = width == null ? text.split("\n") : wrapLines(text, Math.max(width, LEAST_WIDTH * size) - 2 * pad + GIVE * size, wide);
  const w = width == null ? Math.max(LEAST_WIDTH * size, Math.max(...lines.map(wide)) + SLACK * size + 2 * pad) : Math.max(width, LEAST_WIDTH * size);
  return { lines, w, h: textHeight(lines.length, size) };
}

/** A text's size in px of the paper; `scale`: how many times as large the paper is as the one sizes are measured on. */
export const textPx = (o: Pick<Obj, "size">, paper: Paper, scale = 1) => ((o.size ?? TEXT_SIZE) * paper.w) / 1000 / scale;
/** A size in px of the paper as it is stored. */
export const toTextSize = (px: number, paper: Paper, scale = 1) => (px * 1000 * scale) / paper.w;

/** A text as wide as its box from now on: it wraps there (its lines come with the next `fitText`). */
export const wrapping = (o: Obj): Obj => ({ ...o, lines: o.lines ?? [] });

/** A text with its box as its text needs it: the lines anew, the height with them (its top stays), and one without a wrap width as wide as its longest line (its left side stays). */
export function fitText(o: Obj, measure: Measure, paper: Paper, scale = 1): Obj {
  const b = boxOf(o, paper), l = layoutText(o.text ?? "", textPx(o, paper, scale), o.lines ? b.w : null, measure);
  return { ...inBoxOf(o, withHeight(withWidth(b, l.w), l.h), paper), size: o.size ?? TEXT_SIZE, ...(o.lines ? { lines: l.lines } : {}) };
}
/** Whether a changed text must be laid out again: not when it only moved, turned or took a colour, so its lines stay as whoever wrote it saw them. */
export const needsFit = (o: Obj, was: Obj | undefined) => !was || o.size == null || o.text !== was.text || o.size !== was.size || o.lines !== was.lines || (!!o.lines && Math.abs(o.w - was.w) > 1e-6);
/** A stored text's box is as high as its lines, whatever it says: the surface may have another shape since (a photo put under a drawing). */
export const heightOf = (o: Obj, paper: Paper, scale = 1): Obj => { const h = textHeight(textLines(o).length, textPx(o, paper, scale)) / paper.h; return Math.abs(h - o.h) < 2e-6 ? o : { ...o, h }; };
/** Where a new text's box goes so that its first letter stands at the click. */
export const textAt = (at: P, px: number, paper: Paper): P => [at[0] - (TEXT_PAD * px) / paper.w, at[1] - ((TEXT_PAD + TEXT_LINE / 2) * px) / paper.h];

/** What a text is called in Layers: its first line, shortened (#588). */
export function firstLine(text: string, max = 40): string {
  const line = text.split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}

/** The fill a text starts with: black behind light letters, white behind any other (`rgb`: the letters' colour, 0 to 255). */
export const fillBehind = (rgb: readonly [number, number, number]): Colour => (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 150 ? "#000000" : "#ffffff");
