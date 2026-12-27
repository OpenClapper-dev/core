// What the framing mode does to a frame (docs/features/media.md, "Framing"): new ones, moving, resizing, naming. Pure.
// Boxes are in px of the photo, as the drawing module calculates; frames are stored in fractions of it.
import { DELIVERIES, type PhotoView } from "@openclapper/fov-math";
import { keepOnPhoto, MIN_FRAME, photoAspect, throughFrame, type FramedPhoto, type PhotoFrame, type PresetBody } from "@openclapper/model";

export interface Box { x: number; y: number; w: number; h: number }
type P = [number, number];
type Handle = [-1 | 0 | 1, -1 | 0 | 1];
type Presets = ReadonlyMap<string, PresetBody>;
export type Photo = FramedPhoto & { angle_of_view: PhotoView | null };

/** Whether a frame's size is its own: one with optics is as large as they see, and only moves. */
export const resizable = (f: PhotoFrame) => f.kind === "aspect" || f.kind === "rect";

/** The name a frame gets by itself: it goes on following what the frame is until somebody names it. */
export const autoName = (f: Pick<PhotoFrame, "kind" | "focal" | "aspect">): string =>
  f.kind === "rect" ? "Rectangle" : f.kind === "aspect" ? DELIVERIES.find((d) => Math.abs(d.ratio - (f.aspect ?? 0)) < 0.001)?.label ?? `${Number((f.aspect ?? 1).toFixed(2))}:1` : `${f.focal} mm`;

/** A frame with some of its values changed; its name follows while it is the automatic one. */
export function changed(photo: Photo, f: PhotoFrame, c: Partial<PhotoFrame>, presets: Presets): PhotoFrame {
  const n = { ...f, ...c };
  if (c.name === undefined && f.name === autoName(f)) n.name = autoName(n);
  return keepOnPhoto(photo, n, presets);
}

type Values = Pick<PhotoFrame, "kind"> & Partial<PhotoFrame>;
/** A new frame, in the next of the eight colours, in the middle unless it says where. */
export const newFrame = (id: string, count: number, v: Values): PhotoFrame => ({ color: (count % 8) + 1, portrait: false, cx: 0.5, cy: 0.5, ...v, id, name: v.name ?? autoName(v as PhotoFrame), visible: true });

/** A frame as another one of the photo's own: the frame a photo was taken with becomes one that can be changed. */
export function copyOf(f: PhotoFrame, id: string, taken: readonly PhotoFrame[]): PhotoFrame {
  const base = f.name.replace(/ \d+$/, "").slice(0, 74), names = new Set(taken.map((x) => x.name));
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return { ...f, id, name: `${base} ${n}`, visible: true };
}

/** Where a frame lies, in px of the photo; null when it cannot be drawn. */
export function boxOf(photo: Photo, f: PhotoFrame, presets: Presets): Box | null {
  const r = throughFrame(photo, f, presets)?.outer;
  return r ? { x: r.x * photo.width, y: r.y * photo.height, w: r.w * photo.width, h: r.h * photo.height } : null;
}

/** An aspect frame or a rectangle put where a box is, cut off at the photo's edges. */
export function putBox(photo: Photo, f: PhotoFrame, b: Box): PhotoFrame {
  const fit = (at: number, len: number, side: number): [number, number] => { const lo = Math.min(1 - MIN_FRAME, Math.max(0, at / side)), hi = Math.min(1, Math.max(lo + MIN_FRAME, (at + len) / side)); return [lo, hi]; };
  const [x0, x1] = fit(b.x, b.w, photo.width), [y0, y1] = fit(b.y, b.h, photo.height);
  const at = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  if (f.kind === "rect") return { ...f, ...at, w: x1 - x0, h: y1 - y0 };
  // Its ratio stays: as wide as fits into the box in both directions.
  const wide = Math.min(x1 - x0, ((y1 - y0) * (f.aspect ?? 1)) / photoAspect(photo));
  return { ...f, ...at, size: Math.min(1, Math.max(MIN_FRAME, wide)) };
}

/**
 * How far a resize may go before the box leaves the photo: the factors (as the drawing module's `resizeFactors`)
 * held back at its edges. `at0` and `at1` are the box at the factors 0 and 1; every edge moves evenly between them.
 */
export function holdInside(f: P, at0: Box, at1: Box, photo: { width: number; height: number }, ratio: boolean): P {
  const most = (lo0: number, lo1: number, len0: number, len1: number, side: number) => {
    const low = lo0 - lo1, high = lo1 + len1 - lo0 - len0;
    return Math.min(low > 1e-6 ? lo0 / low : Infinity, high > 1e-6 ? (side - lo0 - len0) / high : Infinity);
  };
  const x = Math.max(0, most(at0.x, at1.x, at0.w, at1.w, photo.width)), y = Math.max(0, most(at0.y, at1.y, at0.h, at1.h, photo.height));
  if (ratio) { const s = Math.min(f[0], x, y); return [s, s]; }
  return [Math.min(f[0], x), Math.min(f[1], y)];
}

/** Handles a frame offers: every one for a rectangle, the corners for a ratio. */
export const HANDLES: Readonly<Record<"edges" | "corners", readonly (readonly [string, Handle])[]>> = {
  edges: [["n", [0, -1]], ["e", [1, 0]], ["s", [0, 1]], ["w", [-1, 0]]],
  corners: [["nw", [-1, -1]], ["ne", [1, -1]], ["sw", [-1, 1]], ["se", [1, 1]]],
};

/** A frame on whose edge a point lies, the topmost first; `reach` in px of the photo. */
export function frameAt(photo: Photo, frames: readonly PhotoFrame[], p: P, reach: number, presets: Presets): PhotoFrame | null {
  for (const f of [...frames].reverse()) {
    const b = boxOf(photo, f, presets);
    if (!b) continue;
    const l = p[0] - b.x, t = p[1] - b.y, r = b.x + b.w - p[0], u = b.y + b.h - p[1];
    if (Math.min(l, t, r, u) > -reach && Math.min(...[l, t, r, u].map(Math.abs)) < reach) return f;
  }
  return null;
}
export const inside = (b: Box, p: P) => p[0] >= b.x && p[0] <= b.x + b.w && p[1] >= b.y && p[1] <= b.y + b.h;

/** Every own frame moved to one centre (Link centres): as near to it as the largest that fits on the photo allows. */
export function centreAll(photo: Photo, frames: readonly PhotoFrame[], cx: number, cy: number, presets: Presets): PhotoFrame[] {
  const sizes = frames.map((f) => throughFrame(photo, f, presets)?.outer).filter((r) => !!r);
  const within = (c: number, all: number[]) => { const s = Math.max(0, ...all.filter((x) => x < 1)); return Math.min(1 - s / 2, Math.max(s / 2, c)); };
  const x = within(cx, sizes.map((r) => r.w)), y = within(cy, sizes.map((r) => r.h));
  return frames.map((f) => keepOnPhoto(photo, { ...f, cx: x, cy: y }, presets));
}
