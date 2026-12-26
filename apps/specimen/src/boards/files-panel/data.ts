// The fake project of the files-panel board (#574): more files than the shared fixture holds, each with a drawn
// picture, so a list, a card and a preview have something to show. Plain records of the board's own, not `FileRec`:
// nothing here is read by Studio code. The project itself is the shared fixture's.
import type { IconName, Slate } from "@openclapper/design";

export type Kind = "folder" | "photo" | "canvas" | "collection" | "shot" | "set" | "location" | "timeline";

export interface F {
  id: string;
  type: Kind;
  name: string;
  /** What "Shown as" makes of it, where that is not the name. */
  label?: string;
  /** The collection a photo is in. */
  in?: string;
  /** The folder it lies in; none: the project's top level. */
  folder?: string;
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
  folder: { label: "Folder", plural: "Folders", glyph: "folder", color: 5 },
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

const folder = (id: string, name: string, parent?: string): F => ({ id, type: "folder", name, folder: parent, scene: 0, changed: "9 Nov", age: 80 });

/** The project's folders. "Shots" holds only shots: a window that takes none of them does not show it. */
export const FOLDERS: F[] = [
  folder("d-scout", "Scouting"), folder("d-pier", "Night pier", "d-scout"), folder("d-ware", "Warehouse", "d-scout"),
  folder("d-boards", "Storyboards"), folder("d-shots", "Shots"),
];

/** What a shot, a set or a location can gather, and a timeline can show. */
export const FILES: F[] = [
  { id: "c-pier", type: "collection", name: "Pier at night", folder: "d-pier", scene: 0, tint: "var(--cat-3)", set: SET, place: PLACE, changed: "10 Nov", age: 30 },
  photo("p-wide", "Pier, wide", 0, "10 Nov, 21:04", 30, { in: "c-pier", set: SET, place: PLACE }),
  photo("p-lamp", "Pier, lamp", 8, "10 Nov, 21:06", 30, { in: "c-pier", set: SET, place: PLACE }),
  photo("p-rail", "Pier, railing", 16, "10 Nov, 21:09", 30, { in: "c-pier", place: PLACE }),
  photo("p-ferry", "Ferry ramp", 1, "10 Nov, 21:15", 30, { in: "c-pier", set: SET, place: PLACE }),
  { id: "c-ware", type: "collection", name: "Warehouse, day", folder: "d-ware", scene: 3, tint: "var(--cat-6)", place: PLACE, changed: "11 Nov", age: 20 },
  photo("p-gate", "Warehouse gate", 3, "11 Nov, 10:12", 20, { in: "c-ware", place: PLACE }),
  photo("p-hall", "Warehouse hall", 4, "11 Nov, 10:20", 20, { in: "c-ware", place: PLACE }),
  photo("p-roof", "Warehouse roof", 7, "11 Nov, 10:31", 20, { in: "c-ware", place: PLACE }),
  photo("p-crane", "Crane from below", 2, "11 Nov, 17:40", 6, { place: PLACE, folder: "d-scout" }),
  photo("p-office", "Harbour office, door", 5, "11 Nov, 17:52", 5),
  photo("p-quay", "Quay at dawn", 13, "12 Nov, 06:48", 2, { set: SET, place: PLACE, folder: "d-pier" }),
  photo("p-buoy", "Buoy, fog", 12, "12 Nov, 07:02", 1),
  { id: "v-board", type: "canvas", name: "Arrival, storyboard", folder: "d-boards", scene: 9, set: SET, place: PLACE, size: "2 frames", changed: "12 Nov", age: 3 },
  { id: "v-plan", type: "canvas", name: "Pier plan", folder: "d-boards", scene: 6, place: PLACE, size: "1 frame", changed: "11 Nov", age: 22 },
];

const SHOT_SETS: Record<string, [string, string | undefined]> = { NP: [SET, PLACE], WH: ["Warehouse", PLACE], QU: ["Quay", PLACE], OF: ["Harbour office", undefined] };
/** The set each of the names below plays at. */
const SHOT_AT = "NP NP NP WH WH QU OF QU NP NP OF NP OF WH NP OF NP WH QU WH WH QU NP".split(" ");
const SHOT_NAMES = ["Arrival, wide", "Lamp flickers", "Ferry leaves", "Gate opens", "Hall, tracking", "Crane, low angle", "Office door", "Dawn, empty quay", "Rope, close", "Footsteps", "Window, from outside", "Gulls lift off", "Keys on the desk", "Truck backs in", "Rain on the ramp", "Phone rings", "She waits", "Headlights", "Ladder", "The crate", "Stairs, handheld", "Fog bank", "Last ferry"];
/** The project's shots opened or changed last, newest first, for the start screens and the timeline; the label is what "Shown as" composes (set, counter). The last one has no set, so it is called by its name. */
export const SHOTS: F[] = [
  ...SHOT_NAMES.map((name, i): F => {
    const short = SHOT_AT[i], [set, place] = SHOT_SETS[short];
    const n = SHOT_AT.slice(0, i).filter((x) => x === short).length + 1;
    return { id: `s-${String(i + 1).padStart(2, "0")}`, type: "shot", name, label: `${short}-${String(n).padStart(2, "0")}`, folder: "d-shots", scene: [0, 8, 1, 3, 4, 2, 5, 13][i % 8] + (i >= 8 ? 8 : 0), set, place, changed: `${12 - Math.floor(i / 6)} Nov`, age: 1 + i * 3 };
  }),
  { id: "s-24", type: "shot", name: "Buoy in fog", folder: "d-shots", scene: 12, changed: "8 Nov", age: 90 },
];
/** How many shots the pretended project holds: more than a start screen lists. */
export const ALL_SHOTS = 42;

export const labelOf = (f: F) => f.label ?? f.name;
/** The name, where the label is something else. */
export const ownOf = (f: F) => (f.label ? f.name : null);
export const namesOf = (f: F) => (f.label ? [f.label, f.name] : [f.name]);
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
