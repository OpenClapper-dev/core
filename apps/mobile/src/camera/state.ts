import { aspectFrame, opticsFrame, photoAov } from "@openclapper/fov-math";
import { localDate, type CaptureFrame, type PresetBody } from "@openclapper/model";
import { defaultPlaceOf, makeCollection, projectFiles, rename } from "../media/library";
import { make } from "../outbox/outbox";
import { rootAt } from "../place";
import { settings } from "../settings";
import { persisted } from "../store";

/**
 * What the camera keeps between photos (docs/features/camera-layouts.md): the frame chosen per place (an optics
 * preset of the project or of one's own with a focal length, free-form values, an aspect ratio, or none), the switches on the
 * frame (zoom to frame, blackout, upright, the reference frame), collection mode and the folder for new photos.
 */
export type FrameChoice =
  | { kind: "preset"; preset: string; focal: number }
  | { kind: "free"; format: [number, number]; multiplier: number; squeeze: number; delivery: number | null; focal: number }
  | { kind: "aspect"; aspect: number };

export const frames = persisted<Record<string, FrameChoice | null>>("cameraFrame.v1", {});
export const toggles = persisted<{ fit: boolean; blackout: boolean | null; upright: boolean; reference: number | null }>("cameraToggles.v1", { fit: false, blackout: null, upright: false, reference: null });
export const collecting = persisted<{ project: string; id: string; name: string; count: number } | null>("collectionMode.v1", null);
export const nextFolder = persisted<Record<string, string | null>>("nextFolder.v1", {});

/** The content, or folder of one, that photos taken now are linked into besides (#774); null: none. They lie where new photos do. */
export const shootInto = persisted<{ project: string; id: string; name: string } | null>("shootInto.v1", null);

/** The live picture's angle of view, from what the camera reports for the lens in use (its 35 mm equivalent); null without a report. */
export function liveView(focal35: number | null | undefined, upright: boolean): { horizontal: number; vertical: number } | null {
  if (!focal35) return null;
  const a = photoAov({ FocalLengthIn35mmFilm: focal35 }, upright ? 3 : 4, upright ? 4 : 3);
  return a ? { horizontal: a.horizontal, vertical: a.vertical } : null;
}

/** The optics of a frame choice, for the math (a preset's factors with the chosen focal length). */
export function opticsOf(f: FrameChoice, presets: ReadonlyMap<string, PresetBody>, portrait: boolean) {
  if (f.kind === "aspect") return null;
  if (f.kind === "free") return { format: f.format, multiplier: f.multiplier, squeeze: f.squeeze, delivery: f.delivery, focal: f.focal, portrait };
  const p = presets.get(f.preset);
  return p ? { format: p.format, multiplier: p.multiplier, squeeze: p.squeeze, delivery: p.delivery, focal: f.focal, portrait } : null;
}

/** The frame on the picture as fractions of it (w, h; the delivery's inner box), or null (no frame, or no angle of view for an optics frame). */
export function frameBox(f: FrameChoice | null, presets: ReadonlyMap<string, PresetBody>, view: { horizontal: number; vertical: number } | null, picAspect: number, upright: boolean) {
  if (!f) return null;
  if (f.kind === "aspect") return aspectFrame(f.aspect, Math.min(1, f.aspect / picAspect), picAspect);
  const o = opticsOf(f, presets, upright);
  return o && view ? opticsFrame(o, view) : null;
}

/** The frame as a fact of the photo: for a preset its factors copied and its name, so the photo reads the same later. */
export function captureFact(f: FrameChoice | null, presets: ReadonlyMap<string, PresetBody>, presetNames: ReadonlyMap<string, string>, upright: boolean, picAspect: number): CaptureFrame | null {
  if (!f) return null;
  if (f.kind === "aspect") return { kind: "aspect", aspect: f.aspect, size: Math.round(Math.min(1, f.aspect / picAspect) * 1000) / 1000, portrait: false };
  if (f.kind === "free") return { kind: "free", format: f.format, multiplier: f.multiplier, squeeze: f.squeeze, delivery: f.delivery, focal: f.focal, portrait: upright };
  const p = presets.get(f.preset);
  if (!p) return null;
  return { kind: "preset", preset: f.preset, focal: f.focal, portrait: upright, format: p.format, multiplier: p.multiplier, squeeze: p.squeeze, delivery: p.delivery, presetName: presetNames.get(f.preset) };
}

/**
 * Where a photo taken now goes: the folder chosen in the camera, else Photos, or with "A folder per day in Photos" the
 * day's folder in it, made with the first photo of the day (also offline). Undefined: the phone does not know Photos yet, the server does.
 */
export function placeForNew(project: string, chosen: string | null): string | undefined {
  const photos = defaultPlaceOf(project, "photo");
  if (chosen) return chosen;
  if (!settings.get().dayFolders || !photos) return photos;
  const name = localDate();
  return projectFiles().find((f) => f.type === "folder" && f.container === photos && f.name === name)?.id ?? make(rootAt(project), "folder", { name, container: photos }).id;
}

/** Collection mode on (`key`: what the camera keeps about the place goes by it, `keyAt`): a new collection (named by the project's pattern) where new photos go. */
export function startCollection(project: string, key: string, folder: string | null, name?: string) {
  const f = makeCollection(project, [], placeForNew(project, folder), name);
  collecting.set({ project: key, id: f.id, name: f.name, count: 0 });
}
/** Collection mode off: the collection stays as it is (renamed when the person was asked for a name at the end). */
export function endCollection(name?: string) {
  const c = collecting.get();
  collecting.set(null);
  if (c && name?.trim()) rename(c.id, name);
}
