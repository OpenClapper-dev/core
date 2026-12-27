// What a sketch has that no other drawing has (docs/features/sketch.md): its base photo, and where a frame sits on it.
// Pure, no DOM.
import { aspectFrame, opticsFrame, opticsView, type FrameSize, type PhotoView } from "@openclapper/fov-math";
import type { SketchBody, SketchFrame, PresetBody } from "@openclapper/model";
import { frameOptics } from "../optics";

/** The base photo as the sketch needs it: its picture, width in pixels, aspect and angle of view (null: no optics frames). */
export interface BasePhoto { id: string; name: string; src: string; width: number; aspect: number; view: PhotoView | null }

/** The context a frame is measured in. */
export interface FrameCtx { base: BasePhoto | null; presets: ReadonlyMap<string, PresetBody> }

/** A frame's rectangle as fractions of the photo, its delivery's inner rectangle and what it sees; null when it cannot be drawn (no angle of view, preset gone). */
export function rectOf(f: SketchFrame, ctx: FrameCtx): (FrameSize & { hfov?: number; vfov?: number; ffeq?: number }) | null {
  if (!ctx.base) return null;
  if (f.kind === "aspect") return aspectFrame(f.aspect ?? 2.39, f.size ?? 0.8, ctx.base.aspect);
  const o = frameOptics(f, ctx.presets);
  if (!o || !ctx.base.view) return null;
  const v = opticsView(o);
  return { ...opticsFrame(o, ctx.base.view), hfov: v.horizontal, vfov: v.vertical, ffeq: v.fullFrame };
}

export const clampCentre = (c: number, size: number) => (size >= 1 ? 0.5 : Math.min(1 - size / 2, Math.max(size / 2, c)));

/** The frame the sketch stands for, when it can be drawn. */
export const pictureOf = (b: SketchBody, ctx: FrameCtx) => { const f = b.frames.find((x) => x.id === b.picture && x.visible); return f && rectOf(f, ctx) ? f : null; };

/**
 * A sketch made from a photo starts with the frame the photo was taken with, marked as its picture (docs/rewrite/
 * 05-composition.md), unless the account switched that off: from its preset while the preset is there, else from
 * the factors the photo copied.
 */
export function takenFrame(photo: { photo?: { frame?: (Partial<SketchFrame> & { kind: SketchFrame["kind"]; presetName?: string }) | null } }, presetIds: ReadonlySet<string>, on: boolean): Pick<SketchBody, "frames" | "picture"> | Record<string, never> {
  const f = photo.photo?.frame;
  if (!on || !f) return {};
  const base = { id: "taken", color: 1 as const, cx: 0.5, cy: 0.5, visible: true, portrait: !!f.portrait };
  let frame: SketchFrame;
  if (f.kind === "aspect") frame = { ...base, kind: "aspect", name: "As taken", aspect: f.aspect ?? 1.78, size: f.size ?? 1 };
  else if (f.kind === "preset" && f.preset && presetIds.has(f.preset)) frame = { ...base, kind: "preset", name: `${f.presetName ? `${f.presetName} · ` : ""}${f.focal} mm`, preset: f.preset, focal: f.focal };
  else frame = { ...base, kind: "free", name: `${f.presetName ? `${f.presetName} · ` : ""}${f.focal} mm`, format: f.format ?? [36, 24], multiplier: f.multiplier ?? 1, squeeze: f.squeeze ?? 1, delivery: f.delivery ?? null, focal: f.focal };
  return { frames: [frame], picture: "taken" };
}
