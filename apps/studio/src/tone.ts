// The drawing colours of a picture without a ground of its own (a sketch on transparent paper, a board without a
// colour): it is shown on the surface of whichever theme is on, so its colours must read on both. Pure.

type Rgb = [number, number, number];
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** The relative luminance of a colour, 0 to 1. */
export const luminance = ([r, g, b]: Rgb): number => 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255);
export const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
export const rgbOf = (hex: string): Rgb => { const n = Number.parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** As far from white as from the dark theme's surface (#1B1B1C): about 4:1 against either. */
const EVEN = 0.2;
/** A colour lightened or darkened, its hue kept, until it reads as well on a light surface as on a dark one. */
export function evenTone(hex: string): string {
  const from = rgbOf(hex), end = luminance(from) < EVEN ? 255 : 0, mixed = (k: number) => from.map((v) => Math.round(v + (end - v) * k)) as Rgb;
  let low = 0, high = 1;
  for (let i = 0; i < 12; i++) { const k = (low + high) / 2; if (luminance(mixed(k)) < EVEN === (end === 255)) low = k; else high = k; }
  return `#${mixed(low).map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
