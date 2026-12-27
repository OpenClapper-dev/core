/**
 * Framing (docs/features/media.md, "Framing"): the frames of a photo, and the one answer every client gives to "this
 * photo through that frame". A frame is what a camera with a lens would see of the picture, an aspect ratio cut out
 * of it, or a rectangle drawn on it. Pure: the Studio, the phone and the server share it.
 */
import { aspectFrame, opticsFrame, opticsView, type PhotoView } from "@openclapper/fov-math";
import { frameOptics, frameValuesError, type CanvasFrame, type CaptureFrame, type FrameValues, type PresetBody } from "./canvas.ts";
import type { Colour } from "./properties.ts";

/** From an optics preset, from optics of its own, an aspect ratio, or a free rectangle. */
export type PhotoFrameKind = "preset" | "free" | "aspect" | "rect";

/**
 * A frame stored on a photo. Its centre is in fractions of the photo. An optics frame's size follows from the optics and
 * the photo's angle of view; an aspect frame has a `size` (fraction of the photo's width), a rectangle its `w` and `h`
 * (fractions of the photo's width and height).
 */
export interface PhotoFrame extends Omit<FrameValues, "kind"> {
  id: string; name: string; color: Colour; kind: PhotoFrameKind;
  w?: number; h?: number;
  cx: number; cy: number; visible: boolean;
}

/** What framing needs to know of a photo; the `photo` of a file, as the server answers it, is one. */
export interface FramedPhoto {
  width: number; height: number;
  /** Null: the EXIF does not say. Then frames with optics cannot be measured on it. */
  angle_of_view: PhotoView | null;
  /** The frame the viewfinder showed when it was taken: a fact, never changed. */
  frame?: CaptureFrame | null;
  frames?: readonly PhotoFrame[];
  /** The frame it was taken with is not drawn with the others. */
  taken_hidden?: boolean;
}

/** The id of the frame a photo was taken with, among its frames; no stored frame has it. */
export const TAKEN = "taken";
export const MAX_PHOTO_FRAMES = 60;
/** The smallest side of an aspect frame or a rectangle, as a fraction of the photo. */
export const MIN_FRAME = 0.01;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const colourOk = (c: unknown) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 8) || (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c));
const OWN = ["id", "name", "color", "cx", "cy", "visible"];

function photoFrameError(f: unknown, ids: Set<string>): string | null {
  if (!isObj(f)) return "a frame is an object";
  if (typeof f.id !== "string" || !/^[a-z0-9_-]{1,40}$/i.test(f.id) || f.id === TAKEN || ids.has(f.id)) return "each frame has its own id";
  ids.add(f.id);
  if (typeof f.name !== "string" || !f.name.trim() || f.name.length > 80 || !colourOk(f.color)) return "a frame has a name and a colour";
  if (typeof f.visible !== "boolean" || !num(f.cx, 0, 1) || !num(f.cy, 0, 1)) return "a frame has its centre on the photo, and is shown or hidden";
  const values = Object.fromEntries(Object.entries(f).filter(([k]) => !OWN.includes(k)));
  if (f.kind !== "rect") return frameValuesError(values);
  for (const k of Object.keys(values)) if (!["kind", "w", "h", "portrait"].includes(k)) return `a rectangle has no "${k}"`;
  return num(f.w, MIN_FRAME, 1) && num(f.h, MIN_FRAME, 1) && typeof f.portrait === "boolean" ? null : "a rectangle has a width and a height, as fractions of the photo";
}

/** Null when a photo's own frames are valid. */
export function photoFramesError(v: unknown): string | null {
  if (!Array.isArray(v) || v.length > MAX_PHOTO_FRAMES) return `a photo has at most ${MAX_PHOTO_FRAMES} frames`;
  const ids = new Set<string>();
  for (const f of v) { const e = photoFrameError(f, ids); if (e) return e; }
  return null;
}

const ratioText = (n: number) => `${Number(n.toFixed(2))}:1`;

/** What a frame stands for, in a few words: "Alexa 35 · 35 mm", "35 mm, upright", "2.39:1", "1200 × 800 px". */
export function describePhotoFrame(f: Omit<PhotoFrame, "id" | "name" | "color" | "cx" | "cy" | "visible"> & { presetName?: string }, photo: Pick<FramedPhoto, "width" | "height">, presetName?: (id: string) => string | undefined): string {
  if (f.kind === "aspect") return ratioText(f.aspect ?? 1);
  if (f.kind === "rect") return `${Math.round((f.w ?? 0) * photo.width)} × ${Math.round((f.h ?? 0) * photo.height)} px`;
  const name = f.presetName ?? (f.kind === "preset" && f.preset ? presetName?.(f.preset) ?? "A preset that is gone" : undefined);
  return `${name ? `${name} · ` : ""}${f.focal} mm${f.portrait ? ", upright" : ""}`;
}

/** The frame a photo was taken with as one of its frames, centred; null when none was recorded. */
export function takenFrameOf(photo: FramedPhoto): PhotoFrame | null {
  const f = photo.frame;
  if (!f) return null;
  const { presetName, ...values } = f;
  // The factors of its preset were copied with it: it reads the same after the preset changed or went.
  const kind = f.kind === "preset" && f.format ? "free" : f.kind;
  return { ...values, kind, id: TAKEN, name: describePhotoFrame({ ...f, presetName }, photo), color: 1, portrait: !!f.portrait, cx: 0.5, cy: 0.5, visible: !photo.taken_hidden };
}

/** Every frame of a photo: the one it was taken with first, then its own in their order. Hidden ones too. */
export function framesOf(photo: FramedPhoto): PhotoFrame[] {
  const taken = takenFrameOf(photo);
  return [...(taken ? [taken] : []), ...(photo.frames ?? [])];
}
export const frameOf = (photo: FramedPhoto, id: string): PhotoFrame | null => framesOf(photo).find((f) => f.id === id) ?? null;

/** A rectangle by its top left corner, in fractions of the photo's width and height; below 0 or above 1 it is beyond the picture. */
export interface FrameRect { x: number; y: number; w: number; h: number }
export interface PhotoThrough {
  frame: PhotoFrame;
  /** What the picture is cropped to: the delivery aspect's rectangle when the optics have one, else the whole frame. */
  crop: FrameRect;
  /** The whole frame: what the camera sees. The same as `crop` without a delivery aspect. */
  outer: FrameRect;
  /** The crop's width over its height, as it is seen. */
  aspect: number;
  /** What the optics see, in degrees, and the full-frame focal length that sees as much; null for a frame without optics. */
  view: { horizontal: number; vertical: number; fullFrame: number } | null;
}

export const photoAspect = (p: Pick<FramedPhoto, "width" | "height">) => (p.width > 0 && p.height > 0 ? p.width / p.height : 4 / 3);

/**
 * A photo through one of its frames: where the frame is on it and what is left of the picture inside. `which` names a
 * frame of the photo by its id (`TAKEN` for the one it was taken with), or is a frame that is not stored yet. Null when
 * there is nothing to show it through: no such frame, its preset is gone, or the photo's angle of view is unknown.
 */
export function throughFrame(photo: FramedPhoto, which: string | PhotoFrame, presets: ReadonlyMap<string, PresetBody>): PhotoThrough | null {
  const frame = typeof which === "string" ? frameOf(photo, which) : which;
  if (!frame) return null;
  const aspect = photoAspect(photo);
  let size: { w: number; h: number; inner: { w: number; h: number } | null }, view: PhotoThrough["view"] = null;
  if (frame.kind === "rect") size = { w: frame.w ?? 1, h: frame.h ?? 1, inner: null };
  else if (frame.kind === "aspect") size = aspectFrame(frame.aspect ?? 1, frame.size ?? 1, aspect);
  else {
    const optics = frameOptics(frame as CanvasFrame, presets);
    if (!optics || !photo.angle_of_view) return null;
    size = opticsFrame(optics, photo.angle_of_view);
    const v = opticsView(optics);
    view = { horizontal: v.horizontal, vertical: v.vertical, fullFrame: v.fullFrame };
  }
  const at = (s: { w: number; h: number }): FrameRect => ({ x: frame.cx - s.w / 2, y: frame.cy - s.h / 2, w: s.w, h: s.h });
  const crop = at(size.inner ?? size);
  return { frame, crop, outer: at(size), aspect: (crop.w * aspect) / crop.h, view };
}

/** A rectangle reaches beyond the picture: the frame sees more than the photo shows. */
export const beyondPhoto = (r: FrameRect) => r.x < -1e-3 || r.y < -1e-3 || r.x + r.w > 1 + 1e-3 || r.y + r.h > 1 + 1e-3;

/** Where the whole picture lies in a box that shows only `crop`, in fractions of the box: `left`, `top`, `width`, `height` of the image. */
export const pictureIn = (crop: FrameRect): FrameRect => ({ x: -crop.x / crop.w, y: -crop.y / crop.h, w: 1 / crop.w, h: 1 / crop.h });

/** A frame kept on the photo: it stops at the picture's edges, and one that sees more than the photo in a direction is centred there. */
export function keepOnPhoto(photo: FramedPhoto, f: PhotoFrame, presets: ReadonlyMap<string, PresetBody>): PhotoFrame {
  const t = throughFrame(photo, f, presets);
  if (!t) return f;
  const within = (c: number, size: number) => (size >= 1 ? 0.5 : Math.min(1 - size / 2, Math.max(size / 2, c)));
  return { ...f, cx: within(f.cx, t.outer.w), cy: within(f.cy, t.outer.h) };
}
