// The fake project of the files-panel board (#574): more files than the shared fixture holds, each with a drawn
// picture, so a list, a card and a preview have something to show. Plain records of the board's own, not `FileRec`:
// nothing here is read by Studio code. The project itself is the shared fixture's.
import type { IconName, Slate } from "@openclapper/design";

export type Kind = "photo" | "canvas" | "collection" | "shot" | "set" | "location" | "timeline";

export interface F {
  id: string;
  type: Kind;
  name: string;
  /** What "Shown as" makes of it, where that is not the name. */
  label?: string;
  /** The collection a photo is in. */
  in?: string;
  /** Which drawn picture it has. */
  scene: number;
  /** A collection's colour. */
  tint?: string;
  /** The set and location it belongs to through the chain (a photo: through the shots that hold it). */
  set?: string;
  place?: string;
  taken?: string;
  size?: string;
  changed: string;
  /** How long ago it was opened or changed, in hours: the start screen's and "Recent"'s order. */
  age: number;
}

/** As `LOOK` in the Studio's fileKinds.ts. */
export const LOOK: Record<Kind, { label: string; plural: string; glyph: IconName; color: number }> = {
  photo: { label: "Photo", plural: "Photos", glyph: "image", color: 4 },
  collection: { label: "Collection", plural: "Collections", glyph: "layers", color: 4 },
  canvas: { label: "Canvas", plural: "Canvases", glyph: "brush", color: 7 },
  shot: { label: "Shot", plural: "Shots", glyph: "slate", color: 1 },
  set: { label: "Set", plural: "Sets", glyph: "home", color: 2 },
  location: { label: "Location", plural: "Locations", glyph: "location", color: 3 },
  timeline: { label: "Timeline", plural: "Timelines", glyph: "timeline", color: 6 },
};
export const slateOf = (f: F): Slate => ({ kind: "file", glyph: LOOK[f.type].glyph, color: LOOK[f.type].color, stick: f.tint });
export const appSlate = (type: Kind): Slate => ({ kind: "app", glyph: LOOK[type].glyph, color: LOOK[type].color });

// Sky from, sky to, ground, light: the colours of a photograph, not of the interface.
const SCENES: [string, string, string, string][] = [
  ["#0b1730", "#2b4a7a", "#070b14", "#ffd27a"],
  ["#1a1033", "#5a3a6e", "#0d0a18", "#ffe9a8"],
  ["#f2b66b", "#f7e3b0", "#3a3340", "#fff6dc"],
  ["#86b7e0", "#dcecf7", "#4c5a52", "#ffffff"],
  ["#2e3b4a", "#7d8b96", "#1d242b", "#f4f4f0"],
  ["#d9654f", "#f3c08a", "#2a1f2b", "#ffe2a6"],
  ["#0e2a2f", "#2f6b6a", "#06161a", "#c9f2e2"],
  ["#c8d2da", "#eef2f4", "#6b767e", "#ffffff"],
];
/** A small drawn scene as an image source: sky, a light, ground and two shapes that differ by number. */
export function pic(n: number): string {
  const [a, b, g, l] = SCENES[n % SCENES.length], v = Math.floor(n / SCENES.length) % 4 + (n % 3);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 120' preserveAspectRatio='xMidYMid slice'><defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='160' height='120' fill='url(#s)'/><circle cx='${28 + v * 22}' cy='${22 + v * 4}' r='${6 + v}' fill='${l}'/><rect y='${72 + v * 3}' width='160' height='60' fill='${g}'/><rect x='${18 + v * 20}' y='${40 + v * 4}' width='${7 + v * 2}' height='44' fill='${g}'/><rect x='${96 - v * 12}' y='${54 + v * 2}' width='${40 + v * 4}' height='26' fill='${g}' opacity='.82'/><rect x='${104 - v * 12}' y='${60 + v * 2}' width='6' height='6' fill='${l}' opacity='.7'/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const photo = (id: string, name: string, scene: number, taken: string, age: number, more: Partial<F> = {}): F => ({ id, type: "photo", name, scene, taken, size: "4080 × 3072", changed: taken.slice(0, 6), age, ...more });

export const SET = "Night pier", PLACE = "Old harbour, pier 4";

/** What a shot, a set or a location can gather, and a timeline can show. */
export const FILES: F[] = [
  { id: "c-pier", type: "collection", name: "Pier at night", scene: 0, tint: "var(--cat-3)", set: SET, place: PLACE, changed: "10 Nov", age: 30 },
  photo("p-wide", "Pier, wide", 0, "10 Nov, 21:04", 30, { in: "c-pier", set: SET, place: PLACE }),
  photo("p-lamp", "Pier, lamp", 8, "10 Nov, 21:06", 30, { in: "c-pier", set: SET, place: PLACE }),
  photo("p-rail", "Pier, railing", 16, "10 Nov, 21:09", 30, { in: "c-pier", place: PLACE }),
  photo("p-ferry", "Ferry ramp", 1, "10 Nov, 21:15", 30, { in: "c-pier", set: SET, place: PLACE }),
  { id: "c-ware", type: "collection", name: "Warehouse, day", scene: 3, tint: "var(--cat-6)", place: PLACE, changed: "11 Nov", age: 20 },
  photo("p-gate", "Warehouse gate", 3, "11 Nov, 10:12", 20, { in: "c-ware", place: PLACE }),
  photo("p-hall", "Warehouse hall", 4, "11 Nov, 10:20", 20, { in: "c-ware", place: PLACE }),
  photo("p-roof", "Warehouse roof", 7, "11 Nov, 10:31", 20, { in: "c-ware", place: PLACE }),
  photo("p-crane", "Crane from below", 2, "11 Nov, 17:40", 6, { place: PLACE }),
  photo("p-office", "Harbour office, door", 5, "11 Nov, 17:52", 5),
  photo("p-quay", "Quay at dawn", 13, "12 Nov, 06:48", 2, { set: SET, place: PLACE }),
  photo("p-buoy", "Buoy, fog", 12, "12 Nov, 07:02", 1),
  { id: "v-board", type: "canvas", name: "Arrival, storyboard", scene: 9, set: SET, place: PLACE, size: "2 frames", changed: "12 Nov", age: 3 },
  { id: "v-plan", type: "canvas", name: "Pier plan", scene: 6, place: PLACE, size: "1 frame", changed: "11 Nov", age: 22 },
];

/** The project's shots, for the start screens and the timeline; the label is what "Shown as" composes (set, counter). */
export const SHOTS: F[] = [
  { id: "s-01", type: "shot", name: "Arrival, wide", label: "NP-01", scene: 0, set: SET, place: PLACE, changed: "12 Nov", age: 1 },
  { id: "s-02", type: "shot", name: "Lamp flickers", label: "NP-02", scene: 8, set: SET, place: PLACE, changed: "12 Nov", age: 2 },
  { id: "s-03", type: "shot", name: "Ferry leaves", label: "NP-03", scene: 1, set: SET, place: PLACE, changed: "12 Nov", age: 4 },
  { id: "s-04", type: "shot", name: "Gate opens", label: "WH-01", scene: 3, set: "Warehouse", place: PLACE, changed: "11 Nov", age: 19 },
  { id: "s-05", type: "shot", name: "Hall, tracking", label: "WH-02", scene: 4, set: "Warehouse", place: PLACE, changed: "11 Nov", age: 20 },
  { id: "s-06", type: "shot", name: "Crane, low angle", label: "QU-01", scene: 2, set: "Quay", place: PLACE, changed: "11 Nov", age: 26 },
  { id: "s-07", type: "shot", name: "Office door", label: "OF-01", scene: 5, set: "Harbour office", changed: "10 Nov", age: 40 },
  { id: "s-08", type: "shot", name: "Dawn, empty quay", label: "QU-02", scene: 13, set: "Quay", place: PLACE, changed: "10 Nov", age: 44 },
  { id: "s-09", type: "shot", name: "Buoy in fog", scene: 12, changed: "9 Nov", age: 70 },
];
/** How many shots the pretended project holds: more than a start screen lists. */
export const ALL_SHOTS = 42;

export const labelOf = (f: F) => f.label ?? f.name;
/** The name, where the label is something else. */
export const ownOf = (f: F) => (f.label ? f.name : null);
export const namesOf = (f: F) => (f.label ? [f.label, f.name] : [f.name]);
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
