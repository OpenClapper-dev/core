// The text box of the drawing module (#571, #591, #588): its width is where the text wraps, its height follows the
// lines, and the letters have a size of their own. Pure, to be lifted into `packages/draw`: the caller says how wide
// a piece of text is (a canvas's `measureText` in the Studio), so the editor, the render and the phone can lay a
// text out by the same lines.

/** How wide a piece of text is at the size asked for. */
export type Measure = (text: string, size: number) => number;

/** Line height and the space around the text inside its box, both as shares of the text size. */
export const LINE = 1.25, PAD = 0.25;
/** A box is never narrower than this many text sizes, so there is always something to grab. */
const LEAST = 1;

/** The text as the lines it is drawn in: the typed line breaks are kept, a line too long for `width` breaks at a space, a word too long for it inside the word. */
export function wrapLines(text: string, width: number, wide: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    // Words with the spaces before them, so the spaces typed stay in the line.
    for (const word of para.match(/\s*\S+|\s+$/g) ?? [""]) {
      if (!line || wide(line + word) <= width) { line += word; }
      else { out.push(line); line = word.trimStart(); }
      // A word wider than the box: as many letters as fit, the rest on the next line.
      while (line.length > 1 && wide(line) > width) {
        let n = line.length - 1;
        while (n > 1 && wide(line.slice(0, n)) > width) n--;
        out.push(line.slice(0, n)); line = line.slice(n);
      }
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
  const pad = PAD * size, wide = (s: string) => measure(s, size);
  const lines = width == null ? text.split("\n") : wrapLines(text, Math.max(width, LEAST * size) - 2 * pad, wide);
  const w = width == null ? Math.max(LEAST * size, Math.ceil(Math.max(...lines.map(wide))) + 1) + 2 * pad : Math.max(width, LEAST * size);
  return { lines, w, h: lines.length * LINE * size + 2 * pad };
}

/** What a text is called in Layers: its first line, shortened (#588). */
export function firstLine(text: string, max = 40): string {
  const line = text.split("\n").find((l) => l.trim())?.trim() ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
}
