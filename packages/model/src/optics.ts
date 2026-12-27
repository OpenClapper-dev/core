/**
 * Optics (docs/rewrite/02-optics.md, docs/features/media.md "Optics presets"): a preset is a named camera with its
 * lenses, and a frame's values say what a camera or an aspect ratio cuts out of a picture. Pure: the Studio, the phone
 * and the server share it.
 */
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const text = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

// ---------- Optics presets ----------

export type Lenses = { kind: "primes"; primes: number[] } | { kind: "zoom"; from: number; to: number };
export interface PresetBody {
  format: [number, number];
  /** The name of the format from the generic list, or null for one typed in. */
  formatName: string | null;
  multiplier: number;
  squeeze: number;
  delivery: number | null;
  lenses: Lenses;
  /** Out of the pickers; its frames keep working. A preset in use is archived instead of deleted. */
  archived: boolean;
}

const focalOk = (f: unknown) => typeof f === "number" && Number.isInteger(f) && f >= 1 && f <= 2000;

export function presetError(b: Record<string, unknown>): string | null {
  for (const k of Object.keys(b)) if (!["format", "formatName", "multiplier", "squeeze", "delivery", "lenses", "archived"].includes(k)) return `an optics preset has no "${k}"`;
  if (!Array.isArray(b.format) || b.format.length !== 2 || !b.format.every((x) => num(x, 0.5, 200))) return "format is width and height in mm";
  if (!(b.formatName === null || text(b.formatName, 60))) return "formatName is a text or null";
  if (!num(b.multiplier, 0.2, 5)) return "multiplier is between 0.2 and 5";
  if (!num(b.squeeze, 1, 3)) return "squeeze is between 1 and 3";
  if (!(b.delivery === null || num(b.delivery, 0.2, 5))) return "delivery is an aspect ratio or null";
  if (typeof b.archived !== "boolean") return "archived is yes or no";
  const l = b.lenses;
  if (!isObj(l)) return "lenses are primes or a zoom";
  if (l.kind === "primes") {
    if (!Array.isArray(l.primes) || !l.primes.length || l.primes.length > 60 || !l.primes.every(focalOk)) return "primes are 1 to 60 focal lengths in whole mm";
    if (new Set(l.primes).size !== l.primes.length) return "a prime is listed twice";
  } else if (l.kind === "zoom") {
    if (!focalOk(l.from) || !focalOk(l.to) || (l.from as number) >= (l.to as number)) return "a zoom goes from a shorter to a longer whole mm";
  } else return "lenses are primes or a zoom";
  return null;
}

/** The focal lengths a preset offers: its primes, or every whole mm of its zoom. */
export const focalsOf = (l: Lenses): number[] => (l.kind === "primes" ? [...l.primes].sort((a, b) => a - b) : Array.from({ length: l.to - l.from + 1 }, (_, i) => l.from + i));
export const offers = (l: Lenses, focal: number) => (l.kind === "primes" ? l.primes.includes(focal) : focal >= l.from && focal <= l.to);

/**
 * What may change on a preset (02-optics.md, "additive only"): the name always; format, multiplier,
 * squeeze and delivery never; lenses may be added, and removed or narrowed only where no frame uses
 * them. `used` are the focal lengths frames of the project use with this preset.
 */
export function presetChangeError(before: PresetBody, after: PresetBody, used: readonly number[]): string | null {
  if (before.format[0] !== after.format[0] || before.format[1] !== after.format[1] || before.formatName !== after.formatName) return "a preset's format cannot change; duplicate it for another";
  if (before.multiplier !== after.multiplier || before.squeeze !== after.squeeze || before.delivery !== after.delivery) return "a preset's multiplier, squeeze and delivery cannot change; duplicate it for others";
  if (before.lenses.kind !== after.lenses.kind) return "primes cannot become a zoom or the other way round; duplicate the preset";
  const lost = used.filter((f) => !offers(after.lenses, f));
  if (lost.length) return `${[...new Set(lost)].sort((a, b) => a - b).join(", ")} mm ${lost.length === 1 ? "is" : "are"} used by frames and cannot be removed`;
  return null;
}

// ---------- A frame's values ----------

export type FrameKind = "preset" | "free" | "aspect";
/**
 * What a frame is, without its place on a picture: from an optics preset (the preset and one of its focal lengths),
 * free-form (it owns its values), or an aspect ratio with a size (fraction of the photo's width).
 */
export interface FrameValues {
  kind: FrameKind;
  preset?: string | null; focal?: number;
  format?: [number, number]; multiplier?: number; squeeze?: number; delivery?: number | null;
  aspect?: number; size?: number;
  portrait: boolean;
}

/** Null when frame values are valid. */
export function frameValuesError(f: unknown): string | null {
  if (!isObj(f)) return "a frame is an object";
  for (const k of Object.keys(f)) if (!["kind", "preset", "focal", "format", "multiplier", "squeeze", "delivery", "aspect", "size", "portrait"].includes(k)) return `a frame has no "${k}"`;
  if (typeof f.portrait !== "boolean") return "a frame has an orientation";
  if (f.kind === "preset") {
    if (!(typeof f.preset === "string" && UUID.test(f.preset)) || !focalOk(f.focal)) return "a preset frame names a preset and a focal length";
  } else if (f.kind === "free") {
    if (!Array.isArray(f.format) || f.format.length !== 2 || !f.format.every((x) => num(x, 0.5, 200))) return "a free-form frame has a format";
    if (!num(f.multiplier, 0.2, 5) || !num(f.squeeze, 1, 3) || !focalOk(f.focal) || !(f.delivery == null || num(f.delivery, 0.2, 5))) return "a free-form frame has multiplier, squeeze, focal length and delivery";
  } else if (f.kind === "aspect") {
    if (!num(f.aspect, 0.1, 10) || !num(f.size, 0.01, 1)) return "an aspect frame has an aspect and a size";
  } else return "a frame is from a preset, free-form or an aspect";
  return null;
}

/** The optics of a frame, as plain factors (fov-math's `Optics` shape): its preset's values with its focal length, or its own; null for an aspect frame or a preset that is gone. */
export function frameOptics(f: FrameValues, presets: ReadonlyMap<string, PresetBody>): { format: [number, number]; multiplier: number; squeeze: number; focal: number; delivery: number | null; portrait: boolean } | null {
  if (f.kind === "aspect") return null;
  if (f.kind === "preset") {
    const p = f.preset ? presets.get(f.preset) : undefined;
    if (!p || !f.focal) return null;
    return { format: p.format, multiplier: p.multiplier, squeeze: p.squeeze, focal: f.focal, delivery: p.delivery, portrait: f.portrait };
  }
  if (!f.format || !f.focal) return null;
  return { format: f.format, multiplier: f.multiplier ?? 1, squeeze: f.squeeze ?? 1, focal: f.focal, delivery: f.delivery ?? null, portrait: f.portrait };
}

/**
 * The frame a photo was taken with (docs/rewrite/03-capture.md, "Controls on top"): its frame values, for a
 * preset with the factors copied and the preset's name, so the photo reads the same after the preset changed.
 */
export type CaptureFrame = FrameValues & { presetName?: string };
/** Null when a photo's frame at capture is valid. */
export function captureFrameError(v: unknown): string | null {
  if (!isObj(v)) return "a frame is an object";
  const { presetName, ...rest } = v;
  if (presetName !== undefined && (typeof presetName !== "string" || presetName.length > 120)) return "the preset's name is at most 120 characters";
  return frameValuesError(rest);
}
