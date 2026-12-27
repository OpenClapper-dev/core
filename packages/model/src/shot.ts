/**
 * Shots, sets and locations (docs/rewrite/04-shots.md, 09a-places.md, i1-interjection.md, ux-3-shot.md).
 * A content list is the file's "content" references in order; nothing is stored per entry. A shot keeps
 * its content only (#426 feedback 4): a progression is a file of its own, made inside the shot (an
 * internal file) and listed in its content. A progression's pictures are its "item" references in
 * order (each with its time) plus at most one "overlay" reference; its body keeps what belongs to it as a whole: its
 * timing and the overlay's switch.
 */
import type { Ref } from "./files.ts";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export const MAX_CONTENT = 1000;
export const MAX_ITEMS = 500;
/** An item holds between a tenth of a second and ten minutes; a total length at most an hour. */
export const ITEM_MS = { min: 100, max: 600_000 } as const;
export const TOTAL_MS = { min: 100, max: 3_600_000 } as const;
export const DEFAULT_ITEM_MS = 2000;

/**
 * How the items get their time: each its own (the item's `ms`), or one length split evenly across
 * them, or split with the first and the last held twice as long.
 */
export type Timing = { mode: "each" } | { mode: "even" | "ends"; total: number };
/** The body of a progression file. */
export interface Progression {
  timing: Timing;
  /** Whether the overlay (the "overlay" reference) is drawn over the items. */
  overlayShown: boolean;
}
/** A shot's body: nothing of its own since its progressions became files (#426 feedback 4). */
export type ShotBody = Record<string, never>;

/** What an "item" reference carries: how long it holds, where each item has its own time. */
export interface ItemData { ms: number }

export const emptyShot = (): ShotBody => ({});
export const newProgression = (): Progression => ({ timing: { mode: "each" }, overlayShown: true });

function timingError(t: unknown): string | null {
  if (!isObj(t)) return "timing is each item its own, or one length split evenly or to the ends";
  if (t.mode === "each") return Object.keys(t).length === 1 ? null : "timing \"each\" has no length";
  if ((t.mode === "even" || t.mode === "ends") && int(t.total, TOTAL_MS.min, TOTAL_MS.max) && Object.keys(t).length === 2) return null;
  return `one length is between ${TOTAL_MS.min} ms and ${TOTAL_MS.max / 60_000} minutes`;
}

/** Null when an item's data is valid. */
export function itemDataError(d: unknown): string | null {
  if (!isObj(d)) return "an item has its time";
  for (const k of Object.keys(d)) if (k !== "ms") return `an item has no "${k}"`;
  if (!int(d.ms, ITEM_MS.min, ITEM_MS.max)) return `an item holds between ${ITEM_MS.min} ms and ${ITEM_MS.max / 60_000} minutes`;
  return null;
}

/** Null when a shot's body and references are valid: a content list, nothing else. */
export function shotError(b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  const extra = Object.keys(b);
  if (extra.length) return `a shot has no "${extra[0]}"`;
  if (refs.length > MAX_CONTENT) return `at most ${MAX_CONTENT} files in the content`;
  if (refs.some((r) => r.data != null)) return "a content entry stores nothing";
  return null;
}

/** Null when a progression's body and references are valid: its settings, pictures in order, at most one overlay. */
export function progressionError(p: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(p)) if (!["timing", "overlayShown"].includes(k)) return `a progression has no "${k}"`;
  const t = timingError(p.timing);
  if (t) return t;
  if (typeof p.overlayShown !== "boolean") return "overlayShown is yes or no";
  if (refs.filter((r) => r.kind === "item").length > MAX_ITEMS) return `at most ${MAX_ITEMS} pictures in a progression`;
  if (refs.filter((r) => r.kind === "overlay").length > 1) return "a progression has one overlay";
  for (const r of refs) {
    if (r.kind === "item") { const e = itemDataError(r.data); if (e) return e; }
    else if (r.data != null) return `an ${r.kind} entry stores nothing`;
  }
  return null;
}

/** Null when a set's or a location's body and references are valid: a content list, nothing else yet. */
export function placeError(what: string, b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  const extra = Object.keys(b);
  if (extra.length) return `a ${what} has no "${extra[0]}"`;
  if (refs.length > MAX_CONTENT) return `at most ${MAX_CONTENT} files in the content`;
  if (refs.some((r) => r.data != null)) return "a content entry stores nothing";
  return null;
}

/** The time each item holds, in its order, as the progression's timing says. */
export function itemTimes(timing: Timing, items: readonly { ms: number }[]): number[] {
  if (timing.mode === "each" || !items.length) return items.map((i) => i.ms);
  const n = items.length, ends = timing.mode === "ends" && n > 2, sum = n + (ends ? 2 : 0);
  return items.map((_, i) => Math.round((timing.total * (ends && (i === 0 || i === n - 1) ? 2 : 1)) / sum));
}

/** What stands for a shot (`shotCover`): a file, and the progression when it is one's first picture. */
export interface Cover { to: string; progression: string | null }

const COVER_TYPES: readonly string[] = ["photo", "sketch", "progression"];

/**
 * The picture a shot, set or location is shown by (#426 feedback 4, "Thumbnail"): the first entry of its
 * content that is a photo, a sketch or a progression; a progression shows its first item (none when it is
 * empty). `typeOf` says what a referenced file is (null: missing); `itemsOf` gives a progression's references.
 */
export function shotCover(refs: readonly Ref[], typeOf: (id: string) => string | null, itemsOf: (id: string) => readonly Ref[] = () => []): Cover | null {
  const c = refs.find((r) => r.kind === "content" && COVER_TYPES.includes(typeOf(r.to) ?? ""));
  if (!c) return null;
  if (typeOf(c.to) !== "progression") return { to: c.to, progression: null };
  const first = itemsOf(c.to).find((r) => r.kind === "item");
  return first ? { to: first.to, progression: c.to } : null;
}

/** The types a progression item may show and an overlay may be (pictures only, 04-shots.md); the Worker checks them. */
export const PICTURE_TYPES = ["photo", "sketch"] as const;
