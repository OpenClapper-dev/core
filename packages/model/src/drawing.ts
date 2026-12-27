/**
 * How an object of a drawing is drawn (docs/features/sketch.md), for every renderer: the Studio's editor and render, and
 * a flow's stage on the phone (react-native-svg; docs/features/flows.md, "The stage"). Pure: points in, path data out.
 */
import type { DrawObject, PenType } from "./objects.ts";

export type DrawPoint = [number, number];

/** The kinds of pen: how wide a stroke is against the chosen width, how it ends, how see-through it is. */
export const PENS: Record<PenType, { label: string; scale: number; opacity: number; cap: "round" | "butt"; dash?: number[]; taper?: boolean; blend?: string }> = {
  pen: { label: "Pen", scale: 1, opacity: 1, cap: "round" },
  marker: { label: "Marker", scale: 3, opacity: 0.9, cap: "butt" },
  // Plain see-through, no blend: it marks white paper and dark photos alike (#551; "screen" vanished on white).
  highlighter: { label: "Highlighter", scale: 7, opacity: 0.4, cap: "butt" },
  brush: { label: "Brush", scale: 4, opacity: 1, cap: "round", taper: true },
  dashed: { label: "Dashed", scale: 1, opacity: 1, cap: "round", dash: [2, 14] },
};

/** Stroke widths are thousandths of the surface's width, times this, so a drawing looks the same at any size. */
export const STROKE_UNIT = 1.3;

/** A stencil's drawing (#553) is path data on a square grid of this many units, stroked this wide in them, with round ends and joins; it is fitted into its box and centred there. */
export const STENCIL_GRID = 24, STENCIL_STROKE = 1.6;

/** The size a text has that names none, in thousandths of the surface's width (48 px on a paper of 1920). */
export const TEXT_SIZE = 25;
/** A text's line height and the room between its letters and its box, as shares of its size. */
export const TEXT_LINE = 1.25, TEXT_PAD = 0.25;
/** From the top of a line down to where its letters stand, as a share of the size: what a browser makes of the font (Atkinson Hyperlegible Next: 0.984 above, 0.316 below) in a line this high. */
const TEXT_BASE = (TEXT_LINE + 0.984 - 0.316) / 2;

/** The lines a text is drawn in: those it was wrapped into, else as it was typed. */
export const textLines = (o: Pick<DrawObject, "text" | "lines">): string[] => o.lines ?? (o.text ?? "").split("\n");
/** How high a text's box is: always what its lines need. */
export const textHeight = (lines: number, size: number) => (lines * TEXT_LINE + 2 * TEXT_PAD) * size;

/**
 * A text (#571) as every renderer draws it, on a surface of `w` × `h` of its units, one of which is `unit` thousandths of the width widths
 * are measured on: its box (the fill's), its letters' size, and each line with the point its letters start at (on
 * their baseline). It turns around the box's middle. The lines come with the object, so nobody but the editor
 * measures letters and they break at the same places everywhere.
 */
export function textDrawing(o: Pick<DrawObject, "x" | "y" | "w" | "text" | "lines" | "size">, w: number, h: number, unit = 1): { x: number; y: number; w: number; h: number; size: number; lines: { text: string; x: number; y: number }[] } {
  const size = (o.size ?? TEXT_SIZE) * unit, x = o.x * w, y = o.y * h, lines = textLines(o);
  return { x, y, w: o.w * w, h: textHeight(lines.length, size), size, lines: lines.map((text, i) => ({ text, x: x + TEXT_PAD * size, y: y + (TEXT_PAD + i * TEXT_LINE + TEXT_BASE) * size })) };
}

/** A stroke through its points with rounded corners: straight to the middle of each segment, curved around each point. */
export const smooth = (q: DrawPoint[]) => (q.length < 3 ? `M${q.map((x) => x.join(" ")).join(" L")}` : `M${q[0].join(" ")}` + q.slice(1, -1).map((x, i) => ` Q${x.join(" ")} ${((x[0] + q[i + 2][0]) / 2).toFixed(1)} ${((x[1] + q[i + 2][1]) / 2).toFixed(1)}`).join("") + ` L${q[q.length - 1].join(" ")}`);

/** A brush stroke as a filled shape: thin at both ends, full width in the middle. */
export function taper(q: DrawPoint[], width: number): string {
  if (q.length < 2) return "";
  const left: DrawPoint[] = [], right: DrawPoint[] = [];
  q.forEach((x, i) => {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: DrawPoint = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], w = (width / 2) * (0.15 + 0.85 * Math.sin((Math.PI * i) / (q.length - 1)));
    left.push([x[0] + n[0] * w, x[1] + n[1] * w]); right.push([x[0] - n[0] * w, x[1] - n[1] * w]);
  });
  return `M${[...left, ...right.reverse()].map((x) => `${x[0].toFixed(1)} ${x[1].toFixed(1)}`).join(" L")}Z`;
}

/** An arrow's head at the end of a line from a to b, as a closed path, for a stroke of width `sw` (the render's shape). */
export function arrowHead(a: DrawPoint, b: DrawPoint, sw: number): string {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), len = 5 * sw, c = Math.cos(ang), s = Math.sin(ang);
  const tip: DrawPoint = [b[0] + c * 0.75 * sw, b[1] + s * 0.75 * sw];
  const l: DrawPoint = [tip[0] - c * len + (s * len) / 2, tip[1] - s * len - (c * len) / 2];
  const r: DrawPoint = [tip[0] - c * len - (s * len) / 2, tip[1] - s * len + (c * len) / 2];
  const f = (q: DrawPoint) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
  return `M${f(tip)} L${f(l)} L${f(r)}Z`;
}
