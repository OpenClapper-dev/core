// The fake project of the flow-objects board (#616, #631, #615): three cars and a room as flow objects, the devices
// they drive, and three flows that use them. Typed against the flow model (`@openclapper/ext-flows`) and the drawing's
// objects (`@openclapper/model`), so a change there breaks the typecheck here. A flow object does not exist in the
// model yet: its shape here is the board's proposal.
import { toStore, type Obj } from "@openclapper/draw";
import { STAGE_ASPECT, STAGE_COLS, STAGE_DRAW_COLOUR, type FlowTrack, type Keyframe, type StageLight, type StageMount } from "@openclapper/ext-flows";
import type { DrawObject } from "@openclapper/model";

/** A light on a flow object: where it stands on the object's paper (fractions of it), and the device it drives. */
export interface ObjLight { id: string; name: string; model: string; device: string | null; color: number; x: number; y: number; rot: number; mount?: StageMount; angle?: number }
/** A flow object: a drawing on a paper of its own, in the stage's squares, and the lights on it. */
export interface FlowObject { id: string; name: string; aspect: number; cols: number; objects: DrawObject[]; lights: ObjLight[] }
export interface Device { id: string; name: string; model: string }
/** A track as the board keeps it: a flow's own, or the track of one light of a placed object (`obj`, `light`). */
export type PTrack = FlowTrack & { obj?: string; light?: string };
/** What a flow still has of a light its object no longer has. */
export interface Kept { obj: string; light: string; name: string; model: string; color: number; keyframes: Keyframe[] }
/** A flow as the board keeps it: one stage, its drawing (a placed object is an object of the kind "file"), its own lights. */
export interface Doc { tracks: PTrack[]; drawn: DrawObject[]; lights: StageLight[]; solo: string[]; kept: Kept[] }
export interface FlowDef { id: string; name: string; durationMs: number; doc: Doc }

export const MODEL_NAMES: Record<string, string> = { "aputure-mc": "Aputure MC", "neewer-fs230b": "NEEWER FS230B", "neewer-fs300b": "NEEWER FS300B" };
export const LIGHT_MODELS = Object.keys(MODEL_NAMES);
export const PROJECT_NAME = "Harbour film";

export const DEVICES: Device[] = [
  ...Array.from({ length: 12 }, (_, i) => ({ id: `mc-${i + 1}`, name: `MC ${i + 1}`, model: "aputure-mc" })),
  { id: "fs300-a", name: "FS300B A", model: "neewer-fs300b" },
  { id: "fs230-a", name: "FS230B A", model: "neewer-fs230b" }, { id: "fs230-b", name: "FS230B B", model: "neewer-fs230b" }, { id: "fs230-c", name: "FS230B C", model: "neewer-fs230b" },
];
export const deviceName = (id: string | null | undefined) => DEVICES.find((d) => d.id === id)?.name;

const obj = (o: Pick<Obj, "id" | "kind" | "x" | "y" | "w" | "h"> & Partial<Obj>): DrawObject => toStore({ name: "", stroke: STAGE_DRAW_COLOUR, width: 2, opacity: 1, visible: true, locked: false, ...o });

/** A car from above, its front to the right. */
const carDrawing = (): DrawObject[] => [
  obj({ id: "body", kind: "rect", name: "Body", x: 0.1, y: 0.16, w: 0.8, h: 0.68, fill: "#2b3340" }),
  obj({ id: "screen", kind: "rect", name: "Windscreen", x: 0.62, y: 0.24, w: 0.1, h: 0.52, fill: "#5b7896", width: 1.5 }),
  obj({ id: "roof", kind: "rect", name: "Roof", x: 0.34, y: 0.24, w: 0.28, h: 0.52, width: 1.5 }),
  obj({ id: "rear", kind: "rect", name: "Rear window", x: 0.25, y: 0.26, w: 0.08, h: 0.48, fill: "#5b7896", width: 1.5 }),
  obj({ id: "mirror-l", kind: "line", name: "Mirror", x: 0.66, y: 0.08, w: 0.05, h: 0.08, pts: [[0, 1], [1, 0]], width: 3 }),
  obj({ id: "mirror-r", kind: "line", name: "Mirror", x: 0.66, y: 0.84, w: 0.05, h: 0.08, pts: [[0, 0], [1, 1]], width: 3 }),
];
const carLights = (first: number): ObjLight[] => [
  { id: "hl", name: "Headlight left", model: "aputure-mc", device: `mc-${first}`, color: 1, x: 0.9, y: 0.28, rot: 0 },
  { id: "hr", name: "Headlight right", model: "aputure-mc", device: `mc-${first + 1}`, color: 1, x: 0.9, y: 0.72, rot: 0 },
  { id: "dash", name: "Dashboard", model: "aputure-mc", device: `mc-${first + 2}`, color: 3, x: 0.56, y: 0.5, rot: 0, mount: "ceiling" },
  { id: "tail", name: "Tail", model: "aputure-mc", device: `mc-${first + 3}`, color: 7, x: 0.1, y: 0.5, rot: 180 },
];
const car = (id: string, name: string, first: number): FlowObject => ({ id, name, aspect: 2, cols: 9, objects: carDrawing(), lights: carLights(first) });

/** A room from above: walls with a door, a window wall at the left, a desk. */
const OFFICE: FlowObject = {
  id: "office", name: "Harbour office", aspect: 4 / 3, cols: 12,
  objects: [
    obj({ id: "walls", kind: "rect", name: "Walls", x: 0.12, y: 0.08, w: 0.8, h: 0.84, width: 4 }),
    obj({ id: "window", kind: "line", name: "Window", x: 0.12, y: 0.2, w: 0.001, h: 0.6, pts: [[0, 0], [0, 1]], stroke: "#5bb8f0", width: 5 }),
    obj({ id: "door", kind: "line", name: "Door", x: 0.72, y: 0.78, w: 0.12, h: 0.14, pts: [[0, 1], [1, 0]], width: 3 }),
    obj({ id: "desk", kind: "rect", name: "Desk", x: 0.5, y: 0.42, w: 0.26, h: 0.16, fill: "#4a3a2a" }),
    obj({ id: "chair", kind: "ellipse", name: "Chair", x: 0.8, y: 0.44, w: 0.07, h: 0.12 }),
  ],
  lights: [
    { id: "win-a", name: "Window top", model: "neewer-fs230b", device: "fs230-b", color: 4, x: 0.05, y: 0.32, rot: 0 },
    { id: "win-b", name: "Window bottom", model: "neewer-fs230b", device: "fs230-c", color: 4, x: 0.05, y: 0.68, rot: 0 },
    { id: "ceil-a", name: "Ceiling front", model: "aputure-mc", device: "mc-9", color: 2, x: 0.36, y: 0.3, rot: 0, mount: "ceiling" },
    { id: "ceil-b", name: "Ceiling back", model: "aputure-mc", device: "mc-10", color: 2, x: 0.36, y: 0.7, rot: 0, mount: "ceiling" },
    { id: "lamp", name: "Desk lamp", model: "aputure-mc", device: "mc-11", color: 0, x: 0.7, y: 0.5, rot: 0, mount: "ceiling" },
    { id: "door", name: "Door", model: "aputure-mc", device: "mc-12", color: 6, x: 0.86, y: 0.86, rot: 215 },
  ],
};
/** A drawing without a light yet. */
const TRUCK: FlowObject = { id: "truck", name: "Truck", aspect: 2.4, cols: 11, objects: [obj({ id: "cab", kind: "rect", name: "Cab", x: 0.74, y: 0.2, w: 0.2, h: 0.6, fill: "#3a2f2a" }), obj({ id: "bed", kind: "rect", name: "Bed", x: 0.06, y: 0.14, w: 0.66, h: 0.72 })], lights: [] };

export const OBJECTS: FlowObject[] = [car("car-a", "Car A", 1), car("car-b", "Car B", 5), { ...car("car-c", "Car C", 1), lights: carLights(1).map((l) => ({ ...l, device: null })) }, OFFICE, TRUCK];
export const NEW_OBJECT: FlowObject = { id: "new", name: "Flow object", aspect: STAGE_ASPECT, cols: 12, objects: [], lights: [] };

// ── Keyframes ──────────────────────────────────────────────────────────────────────────────────────────────────────
type Step = [atS: number, level: number, light?: number | [hue: number, sat: number], fade?: boolean];
/** A track's keyframes from steps: the first is the start keyframe; a level of 0 at the start is a light that is off. */
const keys = (...steps: Step[]): Keyframe[] => steps.map(([at, level, light, fade], i) => ({
  id: i === 0 ? "start" : `k${i}`, at: at * 1000, ...(i === 0 ? { power: level > 0 } : level > 0 ? { power: true } : {}), intensity: level,
  ...(typeof light === "number" ? { kelvin: light, gm: 0 } : light ? { hue: light[0], sat: light[1] } : {}), ...(fade ? { fadeIn: "linear" as const } : {}),
}));
/** A light that was never programmed: its start keyframe alone, off. */
export const EMPTY_KEYS: Keyframe[] = [{ id: "start", at: 0, power: false, intensity: 0 }];

const PROGRAMMES: Record<string, Keyframe[]> = {
  hl: keys([0, 0.8, 6500], [20, 0.8, 6500], [24, 0.25, 6500, true], [44, 0.9, 6500, true]),
  hr: keys([0, 0.8, 6500], [20, 0.8, 6500], [24, 0.25, 6500, true], [44, 0.9, 6500, true]),
  dash: keys([0, 0.3, [172, 0.7]], [16, 0.5, [172, 0.7], true], [40, 0.2, [205, 0.8], true]),
  tail: keys([0, 0.6, [2, 1]], [30, 1, [2, 1]], [33, 0.6, [2, 1]]),
  "win-a": keys([0, 0.5, 5600], [12, 0.9, 5600, true], [50, 0.4, 4300, true]),
  "win-b": keys([0, 0.4, 5600], [12, 0.8, 5600, true], [50, 0.3, 4300, true]),
  "ceil-a": keys([0, 0.35, 3200], [30, 0.5, 3200, true]),
  "ceil-b": keys([0, 0.35, 3200], [30, 0.5, 3200, true]),
  lamp: keys([0, 0.6, 2700], [26, 0, 2700], [28, 0.6, 2700]),
  door: keys([0, 0, 4000], [36, 0.7, 4000, true]),
};
const shifted = (ks: Keyframe[], s: number): Keyframe[] => ks.map((k) => (k.id === "start" ? k : { ...k, at: k.at + s * 1000 }));

/** The id of the track of one light of a placed object. */
export const trackOf = (obj: string, light: string) => `${obj}.${light}`;
/** The tracks a flow has for an object, each with the keyframes this flow gives it. */
export const tracksOf = (o: FlowObject, later = 0, muted: string[] = []): PTrack[] => o.lights.map((l) => ({
  id: trackOf(o.id, l.id), name: l.name, model: l.model, device: l.device, color: l.color, obj: o.id, light: l.id,
  keyframes: shifted(PROGRAMMES[l.id] ?? EMPTY_KEYS, later), ...(muted.includes(l.id) ? { muted: true } : {}),
}));
/** A placed object: an object of the stage's drawing that stands for the file, at its own size in squares. */
export const placedId = (obj: string) => `at-${obj}`;
export function placed(o: FlowObject, x: number, y: number, rot = 0, size = 1): DrawObject {
  const w = (o.cols / STAGE_COLS) * size;
  return { ...obj({ id: placedId(o.id), kind: "file", name: o.name, x, y, w, h: (w * STAGE_ASPECT) / o.aspect, width: 0 }), file: o.id, ...(rot ? { rot } : {}) };
}

const byId = (id: string) => OBJECTS.find((o) => o.id === id)!;
const KEY_LEFT: PTrack = { id: "key-l", name: "Key left", model: "neewer-fs300b", device: "fs300-a", color: 4, keyframes: keys([0, 0.4, 5600], [10, 0.7, 5600, true], [46, 0.7, 5600], [52, 0.2, 5600, true]) };
const KEY_RIGHT: PTrack = { id: "key-r", name: "Key right", model: "neewer-fs230b", device: "fs230-a", color: 5, keyframes: keys([0, 0.3, 5200], [10, 0.55, 5200, true], [46, 0.55, 5200], [52, 0.15, 5200, true]) };
const road = (): DrawObject[] => [
  obj({ id: "kerb-a", kind: "line", name: "Kerb", x: 0.03, y: 0.06, w: 0.94, h: 0.001, pts: [[0, 0], [1, 0]], width: 2, stroke: "#8a8d92" }),
  obj({ id: "kerb-b", kind: "line", name: "Kerb", x: 0.03, y: 0.94, w: 0.94, h: 0.001, pts: [[0, 0], [1, 0]], width: 2, stroke: "#8a8d92" }),
];

/** Night drive: two cars and two keys of the flow's own. */
export const NIGHT: FlowDef = {
  id: "night", name: "Night drive", durationMs: 60_000,
  doc: {
    tracks: [KEY_LEFT, KEY_RIGHT, ...tracksOf(byId("car-a")), ...tracksOf(byId("car-b"), 4)],
    drawn: [...road(), placed(byId("car-a"), 0.08, 0.12), placed(byId("car-b"), 0.46, 0.56)],
    lights: [{ track: "key-l", x: 0.62, y: 0.2, rot: 150 }, { track: "key-r", x: 0.26, y: 0.84, rot: 330 }],
    solo: [], kept: [],
  },
};
/** Garage: one car, two of its lights muted. */
export const GARAGE: FlowDef = {
  id: "garage", name: "Garage", durationMs: 30_000,
  doc: { tracks: tracksOf(byId("car-a"), 0, ["dash", "tail"]).map((t) => ({ ...t, keyframes: t.keyframes.filter((k) => k.at < 30_000) })), drawn: [placed(byId("car-a"), 0.3, 0.3)], lights: [], solo: [], kept: [] },
};
/** Interview: the room. */
export const INTERVIEW: FlowDef = {
  id: "interview", name: "Interview", durationMs: 60_000,
  doc: { tracks: tracksOf(OFFICE), drawn: [placed(OFFICE, 0.26, 0.1)], lights: [], solo: [], kept: [] },
};
/** A flow with nothing in it but two lights and a drawing of its own: what "Make an object of it" starts from. */
export const VAN: FlowDef = {
  id: "van", name: "Loading bay", durationMs: 30_000,
  doc: {
    tracks: [
      { id: "van-key", name: "Van inside", model: "aputure-mc", device: "mc-9", color: 2, keyframes: keys([0, 0.5, 3200], [12, 0.8, 3200, true]) },
      { id: "van-rear", name: "Van rear", model: "aputure-mc", device: "mc-10", color: 7, keyframes: keys([0, 0.6, [2, 1]], [20, 1, [2, 1]]) },
      { ...KEY_LEFT, keyframes: KEY_LEFT.keyframes.filter((k) => k.at < 30_000) },
    ],
    drawn: [
      ...road(),
      obj({ id: "van-box", kind: "rect", name: "Box", x: 0.2, y: 0.34, w: 0.26, h: 0.32, fill: "#2f3a33" }),
      obj({ id: "van-cab", kind: "rect", name: "Cab", x: 0.46, y: 0.38, w: 0.1, h: 0.24, fill: "#3d4a42" }),
      obj({ id: "van-door", kind: "line", name: "Rear door", x: 0.2, y: 0.34, w: 0.001, h: 0.32, pts: [[0, 0], [0, 1]], width: 6 }),
    ],
    lights: [{ track: "van-key", x: 0.34, y: 0.5, rot: 0, mount: "ceiling" }, { track: "van-rear", x: 0.17, y: 0.5, rot: 180 }, { track: "key-l", x: 0.76, y: 0.22, rot: 150 }],
    solo: [], kept: [],
  },
};
export const FLOWS: FlowDef[] = [NIGHT, GARAGE, INTERVIEW];

/** The flows that use an object, with how many keyframes each has for a light of it. */
export function usesOf(obj: string, light?: string): { flow: FlowDef; tracks: number; driven: number; keyframes: number }[] {
  return FLOWS.flatMap((flow) => {
    const ts = flow.doc.tracks.filter((t) => t.obj === obj && (!light || t.light === light));
    return ts.length ? [{ flow, tracks: ts.length, driven: ts.filter((t) => !t.muted).length, keyframes: ts.reduce((n, t) => n + t.keyframes.length, 0) }] : [];
  });
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const fmtLength = (ms: number) => (ms >= 60_000 ? `${ms / 60_000} min` : `${ms / 1000} s`);
