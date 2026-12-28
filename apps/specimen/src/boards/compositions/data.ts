// The fake project of the compositions board (#616): compositions, templates and the compositions made from them, the
// files they are placed in, and the same things as the flow-objects board wants them for a flow's stage. Typed against
// the drawing's objects (`@openclapper/model`). Neither a composition nor a template is in the model yet: their shape
// here is the board's proposal. Places and sizes are fractions of a surface 1000 px wide, as on a board.
import { toStore, type Obj } from "@openclapper/draw";
import { STAGE_COLS } from "@openclapper/ext-flows";
import type { Colour, DrawObject } from "@openclapper/model";
import { placed, tracksOf, type FlowDef, type FlowObject, type ObjLight } from "../flow-objects/data";

/** A light on a composition (with the Flows extension): where it stands, and the device it drives; in a template the device is always left to its compositions. */
export interface Light { id: string; name: string; model: string; device: string | null; color: number; x: number; y: number; rot: number; ceiling?: boolean }
export type ExposedKind = "device" | "text" | "colour" | "shown" | "nested";
/** What a template leaves to its compositions: one property of one of its objects or lights, with a name and a default. */
export interface Exposed { id: string; kind: ExposedKind; name: string; target: string; default: string | number | boolean | null }
export type Value = string | number | boolean | null;
/**
 * A composition or a template: a drawing (a placed composition is an object of the kind "file") and its lights. `from`:
 * the template it is made from; it then has no drawing of its own, only `set`, what it sets of the template's exposed.
 */
export interface Comp {
  id: string; name: string; type: "composition" | "template";
  objects: DrawObject[]; lights: Light[];
  exposed?: Exposed[];
  from?: string; set?: Record<string, Value>;
}
export type Comps = Record<string, Comp>;
/** Half a light's symbol, in the surface's fractions. */
export const LIGHT_R = 0.02;

export const KIND_NAMES: Record<ExposedKind, string> = { device: "Device", text: "Text", colour: "Colour", shown: "Shown", nested: "Composition" };
export const KIND_ICONS = { device: "light-fixture", text: "text", colour: "palette", shown: "eye", nested: "puzzle" } as const;
export const SLATE = { composition: { kind: "file", glyph: "puzzle", color: 7 }, template: { kind: "file", glyph: "copy", color: 7 }, app: { kind: "app", glyph: "puzzle", color: 7 } } as const;
export const PAINTS: { value: number; label: string }[] = [{ value: 8, label: "Rose" }, { value: 1, label: "Orange" }, { value: 2, label: "Ochre" }, { value: 3, label: "Green" }, { value: 5, label: "Blue" }];

const obj = (o: Pick<Obj, "id" | "kind" | "x" | "y" | "w" | "h"> & Partial<Obj>): DrawObject => toStore({ name: "", stroke: 0, width: 2, opacity: 1, visible: true, locked: false, ...o });
/** A composition placed in a drawing: one object that stands for the file. */
export const nest = (id: string, file: string, name: string, x: number, y: number, w: number, h: number, rot = 0): DrawObject => ({ ...obj({ id, kind: "file", name, x, y, w, h, width: 0 }), file, ...(rot ? { rot } : {}) });
const text = (id: string, t: string, x: number, y: number, size: number, more: Partial<Obj> = {}): DrawObject => obj({ id, kind: "text", text: t, x, y, w: 0.1, h: 0.04, size, ...more });

// ── The drawings ───────────────────────────────────────────────────────────────────────────────────────────────────
const BAR_SHORT: Comp = {
  id: "bar-short", name: "Light bar, short", type: "composition", lights: [],
  objects: [obj({ id: "bar", kind: "rect", name: "Bar", x: 0, y: 0, w: 0.022, h: 0.1, fill: "#2c2f36" }), obj({ id: "a", kind: "rect", name: "Lamp", x: 0.004, y: 0.008, w: 0.014, h: 0.036, fill: 5, width: 1 }), obj({ id: "b", kind: "rect", name: "Lamp", x: 0.004, y: 0.056, w: 0.014, h: 0.036, fill: 8, width: 1 })],
};
const BAR_LONG: Comp = {
  id: "bar-long", name: "Light bar, long", type: "composition", lights: [],
  objects: [obj({ id: "bar", kind: "rect", name: "Bar", x: 0, y: 0, w: 0.026, h: 0.15, fill: "#2c2f36" }), ...[0, 1, 2, 3].map((i) => obj({ id: `l${i}`, kind: "rect", name: "Lamp", x: 0.005, y: 0.008 + i * 0.0345, w: 0.016, h: 0.03, fill: i % 2 ? 8 : 5, width: 1 }))],
};

/** A car from above, its front to the right, 360 × 170 px. */
const carDrawing = (paint: Colour, number: string): DrawObject[] => [
  obj({ id: "body", kind: "rect", name: "Body", x: 0, y: 0.01, w: 0.36, h: 0.15, fill: paint, width: 3 }),
  obj({ id: "screen", kind: "rect", name: "Windscreen", x: 0.235, y: 0.028, w: 0.04, h: 0.114, fill: "#9fc4e8", width: 1.5 }),
  obj({ id: "rear", kind: "rect", name: "Rear window", x: 0.062, y: 0.034, w: 0.03, h: 0.102, fill: "#9fc4e8", width: 1.5 }),
  obj({ id: "mirror-l", kind: "line", name: "Mirror", x: 0.25, y: -0.008, w: 0.02, h: 0.018, pts: [[0, 1], [1, 0]], width: 3 }),
  obj({ id: "mirror-r", kind: "line", name: "Mirror", x: 0.25, y: 0.16, w: 0.02, h: 0.018, pts: [[0, 0], [1, 1]], width: 3 }),
  obj({ id: "sign", kind: "rect", name: "Taxi sign", x: 0.196, y: 0.052, w: 0.022, h: 0.066, fill: 2, width: 1.5 }),
  text("number", number, 0.094, 0.05, 48, { stroke: "#ffffff", w: 0.054, h: 0.084 }),
];
const carLights = (devices: (string | null)[]): Light[] => [
  { id: "hl", name: "Headlight left", model: "aputure-mc", device: devices[0] ?? null, color: 1, x: 0.36, y: 0.04, rot: 0 },
  { id: "hr", name: "Headlight right", model: "aputure-mc", device: devices[1] ?? null, color: 1, x: 0.36, y: 0.13, rot: 0 },
  { id: "tail", name: "Tail", model: "aputure-mc", device: devices[2] ?? null, color: 7, x: 0, y: 0.085, rot: 180 },
];
const BAR_AT = { x: 0.15, y: 0.035, w: 0.022, h: 0.1 };

/** The template: nothing exposed but the devices, which are always the composition's. */
const CAR_BARE: Comp = {
  id: "car", name: "Car", type: "template", lights: carLights([]),
  objects: [...carDrawing(5, "0"), nest("bar", "bar-short", "Light bar", BAR_AT.x, BAR_AT.y, BAR_AT.w, BAR_AT.h)],
  exposed: carLights([]).map((l) => ({ id: `d-${l.id}`, kind: "device" as const, name: l.name, target: l.id, default: null })),
};
export const CAR_EXPOSED: Exposed[] = [
  { id: "number", kind: "text", name: "Number", target: "number", default: "0" },
  { id: "paint", kind: "colour", name: "Paint", target: "body", default: 5 },
  { id: "sign", kind: "shown", name: "Taxi sign", target: "sign", default: true },
  { id: "bar", kind: "nested", name: "Light bar", target: "bar", default: "bar-short" },
];
const CAR: Comp = { ...CAR_BARE, exposed: [...CAR_BARE.exposed!, ...CAR_EXPOSED] };
/** A part the template gets later: every composition from it shows it. */
export const ROOF_RACK: DrawObject[] = [
  obj({ id: "rack-a", kind: "line", name: "Roof rack", x: 0.1, y: 0.03, w: 0.09, h: 0.001, pts: [[0, 0], [1, 0]], width: 4, stroke: "#1b1d21" }),
  obj({ id: "rack-b", kind: "line", name: "Roof rack", x: 0.1, y: 0.14, w: 0.09, h: 0.001, pts: [[0, 0], [1, 0]], width: 4, stroke: "#1b1d21" }),
];

const from = (id: string, name: string, set: Record<string, Value>): Comp => ({ id, name, type: "composition", from: "car", objects: [], lights: [], set });
const CAR_1 = from("car-1", "Car 1", { number: "1", paint: 8, "d-hl": "mc-1", "d-hr": "mc-2", "d-tail": "mc-3" });
const CAR_2 = from("car-2", "Car 2", { number: "2", paint: 2, sign: false, "d-hl": "mc-5", "d-hr": "mc-6", "d-tail": "mc-7" });
const CAR_3 = from("car-3", "Car 3", { number: "3", paint: 3, bar: "bar-long", "d-hl": "mc-9", "d-hr": "mc-10" });

/** Drawn directly, with lights of its own: a van. */
const VAN: Comp = {
  id: "van", name: "Van", type: "composition",
  objects: [
    obj({ id: "box", kind: "rect", name: "Box", x: 0, y: 0, w: 0.3, h: 0.17, fill: "#e9e6dc", width: 3 }),
    obj({ id: "cab", kind: "rect", name: "Cab", x: 0.3, y: 0.015, w: 0.1, h: 0.14, fill: 2, width: 3 }),
    obj({ id: "glass", kind: "rect", name: "Windscreen", x: 0.36, y: 0.03, w: 0.025, h: 0.11, fill: "#9fc4e8", width: 1.5 }),
    obj({ id: "door", kind: "line", name: "Rear door", x: 0, y: 0, w: 0.001, h: 0.17, pts: [[0, 0], [0, 1]], width: 6 }),
    text("label", "VAN", 0.09, 0.05, 56, { stroke: "#3b3f46", w: 0.13, h: 0.075 }),
  ],
  lights: [
    { id: "in", name: "Van inside", model: "aputure-mc", device: "mc-11", color: 2, x: 0.15, y: 0.085, rot: 0, ceiling: true },
    { id: "rear", name: "Van rear", model: "aputure-mc", device: "mc-12", color: 7, x: 0, y: 0.085, rot: 180 },
  ],
};

/** A floor plan: no lights, of use to every department. */
const PLAN: Comp = {
  id: "plan", name: "Harbour office, floor plan", type: "composition", lights: [],
  objects: [
    obj({ id: "walls", kind: "rect", name: "Walls", x: 0, y: 0, w: 0.52, h: 0.36, width: 5 }),
    obj({ id: "window", kind: "line", name: "Window", x: 0, y: 0.08, w: 0.001, h: 0.2, pts: [[0, 0], [0, 1]], stroke: 5, width: 7 }),
    obj({ id: "door", kind: "line", name: "Door", x: 0.4, y: 0.29, w: 0.07, h: 0.07, pts: [[0, 1], [1, 0]], width: 3 }),
    obj({ id: "wall-b", kind: "line", name: "Partition", x: 0.33, y: 0, w: 0.001, h: 0.2, pts: [[0, 0], [0, 1]], width: 4 }),
    obj({ id: "desk", kind: "rect", name: "Desk", x: 0.12, y: 0.13, w: 0.14, h: 0.08, fill: "#b98d5c" }),
    obj({ id: "chair", kind: "ellipse", name: "Chair", x: 0.17, y: 0.225, w: 0.04, h: 0.04, fill: "#6d7078" }),
    obj({ id: "shelf", kind: "rect", name: "Shelf", x: 0.36, y: 0.02, w: 0.14, h: 0.035, fill: "#b98d5c" }),
    text("t-office", "Office", 0.03, 0.02, 30),
    text("t-store", "Store", 0.36, 0.09, 30),
  ],
};

/** A set: the floor plan and two cars from the template, with a kerb of its own. */
const SET: Comp = {
  id: "set", name: "Pier 4 at night", type: "composition", lights: [],
  objects: [
    obj({ id: "kerb", kind: "line", name: "Kerb", x: -0.42, y: 0.1, w: 0.94, h: 0.001, pts: [[0, 0], [1, 0]], width: 3, pen: undefined }),
    obj({ id: "water", kind: "line", name: "Quay edge", x: -0.42, y: 0.37, w: 0.94, h: 0.001, pts: [[0, 0], [1, 0]], width: 6, stroke: 5 }),
    nest("at-plan", "plan", "Harbour office, floor plan", -0.42, -0.3, 0.52, 0.36),
    nest("at-car-1", "car-1", "Car 1", -0.3, 0.15, 0.36, 0.17),
    nest("at-car-2", "car-2", "Car 2", 0.14, 0.15, 0.36, 0.17, 0),
    text("t-pier", "Pier 4", 0.3, -0.28, 44),
  ],
};

const PARTS: Comps = Object.fromEntries([PLAN, VAN, CAR_1, CAR_2, CAR_3, CAR, BAR_SHORT, BAR_LONG].map((c) => [c.id, c]));
/** The fake project. What the set holds stands at its own size. */
export const COMPS: Comps = { plan: PLAN, set: { ...SET, objects: SET.objects.map((o) => { const f = o.kind === "file" ? flat(o.file, PARTS) : null; return f ? { ...o, w: f.box.w, h: f.box.h } : o; }) }, ...Object.fromEntries(Object.entries(PARTS).filter(([id]) => id !== "plan")) };
export const CAR_NOTHING: Comp = CAR_BARE;
export const NEW_COMP: Comp = { id: "new", name: "Composition", type: "composition", objects: [], lights: [] };

// ── Reading them ───────────────────────────────────────────────────────────────────────────────────────────────────
/** The drawing and the lights a composition shows: its own, or its template's with what it sets. */
export function resolve(c: Comp, all: Comps): { objects: DrawObject[]; lights: Light[] } {
  const t = c.from ? all[c.from] : undefined;
  if (!t) return { objects: c.objects, lights: c.lights };
  const set = c.set ?? {}, value = (e: Exposed) => (set[e.id] !== undefined ? set[e.id] : e.default), ex = t.exposed ?? [];
  return {
    objects: t.objects.map((o) => ex.filter((e) => e.target === o.id).reduce((x, e): DrawObject => {
      const v = value(e);
      return e.kind === "text" ? { ...x, text: String(v ?? "") } : e.kind === "colour" ? { ...x, fill: v as Colour } : e.kind === "shown" ? { ...x, visible: v !== false } : e.kind === "nested" ? { ...x, file: typeof v === "string" ? v : null } : x;
    }, o)),
    lights: t.lights.map((l) => { const e = ex.find((x) => x.kind === "device" && x.target === l.id); return { ...l, device: e ? ((value(e) as string | null) ?? null) : l.device }; }),
  };
}

export interface Box { x: number; y: number; w: number; h: number }
/** What is drawn takes this much room: a composition has no paper, this is its size. */
export function extent(objects: readonly DrawObject[], lights: readonly Light[] = []): Box {
  const shown = objects.filter((o) => o.kind !== "group" && o.visible);
  if (!shown.length && !lights.length) return { x: 0, y: 0, w: 0, h: 0 };
  const xs = [...shown.flatMap((o) => [o.x, o.x + o.w]), ...lights.flatMap((l) => [l.x - LIGHT_R, l.x + LIGHT_R])], ys = [...shown.flatMap((o) => [o.y, o.y + o.h]), ...lights.flatMap((l) => [l.y - LIGHT_R, l.y + LIGHT_R])];
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** A composition as one flat drawing in fractions of its own box, the compositions placed in it drawn out; `depth` keeps one that holds itself from running on. */
export function flat(id: string | null | undefined, all: Comps, depth = 0): { box: Box; objects: DrawObject[]; lights: Light[] } | null {
  const c = id ? all[id] : undefined;
  if (!c || depth > 6) return null;
  const r = resolve(c, all), parts: DrawObject[] = [], lights: Light[] = [...r.lights];
  for (const o of r.objects) {
    if (o.kind === "group" || !o.visible) continue;
    if (o.kind !== "file") { parts.push(o); continue; }
    const inner = flat(o.file, all, depth + 1);
    if (!inner) continue;
    // Placed straight in these drawings; a turned one would need its parts turned around its middle.
    parts.push(...inner.objects.map((p) => ({ ...p, id: `${o.id}/${p.id}`, x: o.x + p.x * o.w, y: o.y + p.y * o.h, w: p.w * o.w, h: p.h * o.h })));
    lights.push(...inner.lights.map((l) => ({ ...l, id: `${o.id}/${l.id}`, x: o.x + l.x * o.w, y: o.y + l.y * o.h })));
  }
  const box = extent(parts, lights);
  if (!box.w || !box.h) return { box, objects: [], lights: [] };
  return {
    box,
    objects: parts.map((p) => ({ ...p, x: (p.x - box.x) / box.w, y: (p.y - box.y) / box.h, w: p.w / box.w, h: p.h / box.h })),
    lights: lights.map((l) => ({ ...l, x: (l.x - box.x) / box.w, y: (l.y - box.y) / box.h })),
  };
}

/** Whether placing `what` into `into` would make a composition hold itself, and through which one. */
export function holds(what: string, into: string, all: Comps, seen: string[] = []): string | null {
  if (what === into) return seen.length ? all[seen[seen.length - 1]].name : all[what].name;
  if (seen.includes(what)) return null;
  const c = all[what];
  if (!c) return null;
  for (const o of resolve(c, all).objects) if (o.kind === "file" && o.file) { const by = holds(o.file, into, all, [...seen, what]); if (by) return by; }
  return null;
}

/** The compositions made from a template. */
export const madeFrom = (tpl: string, all: Comps) => Object.values(all).filter((c) => c.from === tpl);
/** The compositions that hold this one. */
/** One made from a template holds what its template does only where it swapped it in itself. */
export const heldBy = (id: string, all: Comps) => Object.values(all).filter((c) => (c.from ? Object.values(c.set ?? {}).includes(id) : c.objects.some((o) => o.kind === "file" && o.file === id)));
/** Where else the fake project has it placed. */
export const PLACES: Record<string, string[]> = { "car-1": ["Night drive", "Pier 4, references"], "car-2": ["Night drive"], plan: ["Pier 4, references", "Shot 012, blocking"], van: ["Loading bay"] };

// ── For a flow's stage: the flow-objects board's shapes ────────────────────────────────────────────────────────────
/** A composition as the flow-objects board's flow window takes it: its drawing flat, on a paper of its own in the stage's squares. */
export function forFlow(id: string, all: Comps): FlowObject {
  const f = flat(id, all)!, lights: ObjLight[] = f.lights.map((l) => ({ id: l.id, name: l.name, model: l.model, device: l.device, color: l.color, x: l.x, y: l.y, rot: l.rot, ...(l.ceiling ? { mount: "ceiling" as const } : {}) }));
  return { id, name: all[id].name, aspect: f.box.w / f.box.h, cols: f.box.w * STAGE_COLS, objects: f.objects, lights };
}
const road = (): DrawObject[] => [0.08, 0.92].map((y, i) => obj({ id: `kerb-${i}`, kind: "line", name: "Kerb", x: 0.03, y, w: 0.94, h: 0.001, pts: [[0, 0], [1, 0]], width: 2, stroke: "#8a8d92" }));
/** A flow with these compositions on its stage, one under the other. */
export function flowWith(ids: string[], all: Comps): { def: FlowDef; objects: FlowObject[] } {
  const objects = ids.map((id) => forFlow(id, all));
  return {
    objects,
    def: { id: "chase", name: "Chase", durationMs: 60_000, doc: { tracks: objects.flatMap((o, i) => tracksOf(o, i * 4)), drawn: [...road(), ...objects.map((o, i) => placed(o, 0.08 + i * 0.36, 0.07 + i * 0.46))], lights: [], solo: [], kept: [] } },
  };
}

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
