// Lights on a composition (docs/features/compositions.md, "Lights"; #616): what the Flows extension keeps with one. A light
// is moved and turned on the drawing and names the device it drives; a template's lights are slots, and each instance
// sets the devices. Mesh lights can be in named groups (#709), which a flow sends as one message as it does its own
// (groups.ts). In a flow every light of a placed composition is a track (placed.ts); anywhere else it is a symbol.
import { BOARD_UNIT, MARK_LETTERS, registerCompositionPart, registersHere, TEXT_PAD, textHeight, type CompositionHost, type DrawObject, type Mark, type Marking, type PartMark, type RunModule } from "@openclapper/model";
import { modelOf } from "@openclapper/ext-hardware";
import { TRACK_COLORS } from "./flow.ts";
import { FLOW_GROUPS_MAX, GROUP_NAME_MAX, isMeshLight, nextGroupName, parseGroups } from "./groups.ts";
import { BEAM_MAX, BEAM_MIN, isCeiling, STAGE_INK, STAGE_MOUNTS, widgetShape, ceilingShape, type StageMount, type WidgetPart } from "./stage.ts";

/** The module itself, where Metro runs it (registry.ts of the model). */
declare const module: RunModule | undefined;
registersHere(typeof module === "undefined" ? undefined : module);

/** A light on a composition: where it stands on its plane (its units), how it is turned, hung and how wide its beam is drawn, as a stage's light. */
export interface CompLight { id: string; name: string; model: string; color?: number; x: number; y: number; rot: number; mount?: StageMount; angle?: number; /** What it drives; never in a template. */ device?: string | null }
/** A named group of a composition's mesh lights, by their ids; one that was removed keeps its place in it until it is deleted for good. */
export interface CompGroup { id: string; name: string; lights: string[] }
/** What a composition or a template keeps: its lights, those taken away that flows still have keyframes for, to be put back, and their groups. */
export interface CompLights { lights: CompLight[]; removed?: CompLight[]; groups?: CompGroup[] }
/** What an instance keeps: the device of each of its template's lights, by the light's id. */
export interface LightDevices { devices: Record<string, string> }
/** What a light says where it is read (a mark's `data`): the light with its device, and the group it is in. */
export type LightData = CompLight & { device: string | null; group?: { id: string; name: string } };
/** The nested composition a light is on, as its id says it: all but the light's own. */
export const holder = (light: string): string => light.slice(0, light.lastIndexOf(".") + 1);
/** The group a light is in, by a key that is the same for its lights only: each placed composition has its own. */
export const groupKey = (m: Pick<Mark, "id" | "data">): string | null => { const g = (m.data as LightData).group; return g ? `${holder(m.id)}${g.id}` : null; };

export const LIGHTS_PART = "flows";
export const COMP_LIGHTS_MAX = 64;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const ID = /^[a-z0-9_-]{1,40}$/i, isDevice = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const KEYS = ["id", "name", "model", "color", "x", "y", "rot", "mount", "angle", "device"];

export const lightsOf = (data: unknown): CompLights => (isObj(data) && Array.isArray(data.lights) ? (data as unknown as CompLights) : { lights: [] });
export const devicesOf = (data: unknown): Record<string, string> => (isObj(data) && isObj(data.devices) ? (data.devices as Record<string, string>) : {});
/** Kept as nothing once there is nothing in it; a group holds only lights that are kept, and goes with its last one. */
export const keptLights = (d: CompLights): CompLights | undefined => {
  const { removed, groups: was, ...rest } = d, ids = new Set([...rest.lights, ...(removed ?? [])].map((l) => l.id));
  const groups = was?.map((g) => (g.lights.every((id) => ids.has(id)) ? g : { ...g, lights: g.lights.filter((id) => ids.has(id)) })).filter((g) => g.lights.length);
  return rest.lights.length || removed?.length ? { ...rest, ...(removed?.length ? { removed } : {}), ...(groups?.length ? { groups } : {}) } : undefined;
};
const out = (groups: readonly CompGroup[] | undefined, light: string): CompGroup[] => (groups ?? []).map((g) => (g.lights.includes(light) ? { ...g, lights: g.lights.filter((x) => x !== light) } : g)).filter((g) => g.lights.length);
/** A light put into a group of its composition (null: into none); only a mesh light. */
export function setLightGroup(d: CompLights, light: string, group: string | null): CompLights {
  if (group !== null && (!isMeshLight(d.lights.find((l) => l.id === light)?.model ?? "") || !d.groups?.some((g) => g.id === group))) return d;
  // Its own group loses it only when it goes to another one, so one of a single light is not gone before it is back in.
  if (group !== null && d.groups!.find((g) => g.id === group)!.lights.includes(light)) return d;
  return { ...d, groups: out(d.groups, light).map((g) => (g.id === group ? { ...g, lights: [...g.lights, light] } : g)) };
}
/** A new group with a light in it, named "Group N". */
export const addLightGroup = (d: CompLights, id: string, light: string): CompLights =>
  (d.groups?.length ?? 0) >= FLOW_GROUPS_MAX || !isMeshLight(d.lights.find((l) => l.id === light)?.model ?? "") ? d : { ...d, groups: [...out(d.groups, light), { id, name: nextGroupName(d), lights: [light] }] };
export const renameLightGroup = (d: CompLights, id: string, name: string): CompLights => { const n = name.trim().slice(0, GROUP_NAME_MAX); return n ? { ...d, groups: d.groups?.map((g) => (g.id === id ? { ...g, name: n } : g)) } : d; };
/** A group deleted; its lights stay. */
export const removeLightGroup = (d: CompLights, id: string): CompLights => ({ ...d, groups: d.groups?.filter((g) => g.id !== id) });

function lightError(l: unknown, at: CompositionHost, ids: Set<string>): string | null {
  if (!isObj(l) || Object.keys(l).some((k) => !KEYS.includes(k))) return `a light is { ${KEYS.join(", ")} }`;
  if (typeof l.id !== "string" || !ID.test(l.id) || ids.has(l.id)) return "each light has its own id";
  ids.add(l.id);
  if (typeof l.name !== "string" || !l.name.trim() || l.name.length > 60) return "a light has a name of 1 to 60 characters";
  if (typeof l.model !== "string" || modelOf(l.model)?.type !== "light") return "a light is of a light model of the catalogue";
  if (l.color !== undefined && !(Number.isInteger(l.color) && num(l.color, 0, TRACK_COLORS - 1))) return "a light's colour is one of the track colours";
  if (!num(l.x, -4000, 4000) || !num(l.y, -4000, 4000) || !num(l.rot, 0, 360)) return "a light stands on the composition's plane, turned 0 to 360 degrees";
  if (l.mount !== undefined && !STAGE_MOUNTS.includes(l.mount as StageMount)) return `a light's mount is ${STAGE_MOUNTS.join(" or ")}`;
  if (l.angle !== undefined && !(num(l.angle, BEAM_MIN, BEAM_MAX) && Number.isInteger(l.angle))) return `a light's beam is whole degrees, ${BEAM_MIN} to ${BEAM_MAX}`;
  if (l.device != null && at === "template") return "a template's light is a slot: each instance sets its device";
  return l.device == null || isDevice(l.device) ? null : "a light's device is an id";
}
/** Null when what Flows keeps with a composition, a template or an instance is valid. */
export function compositionLightsError(data: unknown, at: CompositionHost): string | null {
  if (at === "instance") {
    if (!isObj(data) || Object.keys(data).some((k) => k !== "devices") || !isObj(data.devices) || Object.keys(data.devices).length > 2 * COMP_LIGHTS_MAX) return "an instance sets the devices of its template's lights, by their ids";
    return Object.entries(data.devices).every(([k, v]) => ID.test(k) && isDevice(v)) ? null : "an instance sets the devices of its template's lights, by their ids";
  }
  if (!isObj(data) || Object.keys(data).some((k) => k !== "lights" && k !== "removed" && k !== "groups")) return "Flows keeps a composition's lights, those it removed, and their groups";
  const ids = new Set<string>();
  for (const list of [data.lights, data.removed ?? []]) {
    if (!Array.isArray(list) || list.length > COMP_LIGHTS_MAX) return `at most ${COMP_LIGHTS_MAX} lights`;
    for (const l of list) { const e = lightError(l, at, ids); if (e) return e; }
  }
  const all = [...(data.lights as CompLight[]), ...((data.removed as CompLight[] | undefined) ?? [])];
  const g = parseGroups(data.groups, "lights", (id) => { const l = all.find((x) => x.id === id); return !l ? "a light that is not in the composition" : isMeshLight(l.model) ? null : "only lights in a mesh (Aputure MC) can be grouped"; });
  if ("error" in g) return g.error;
  return g.groups.every((x) => ID.test(x.id) && x.members.length) ? null : "a group has an id of letters, digits, - or _ and at least one light";
}

// ---------- The symbol ----------

const n2 = (v: number) => String(Math.round(v * 100) / 100);
/** Half the side of the square a symbol is drawn in, in px as drawn. */
const symbolReach = (l: Pick<CompLight, "model" | "mount">) => { const boxes = isCeiling(l) ? ceilingShape(l.model).r * 1.1 : widgetShape(l.model).front + 4; return Math.ceil(Math.max(20, boxes)); };
/** A widget's parts as path data on a stencil's grid of 24, which spans `r` px to each side of the middle. */
function onGrid(ps: readonly WidgetPart[], r: number): string {
  const g = (v: number) => n2(((v + r) / (2 * r)) * 24), len = (v: number) => n2((v / (2 * r)) * 24);
  return ps.map((p) => {
    if (p.kind === "rect") return `M${g(p.x)} ${g(p.y)} L${g(p.x + p.w)} ${g(p.y)} L${g(p.x + p.w)} ${g(p.y + p.h)} L${g(p.x)} ${g(p.y + p.h)} Z`;
    const round = /A(-?[\d.]+)/.exec(p.d);
    if (round) { const q = Number(round[1]); return `M${g(-q)} ${g(0)} A${len(q)} ${len(q)} 0 1 0 ${g(q)} ${g(0)} A${len(q)} ${len(q)} 0 1 0 ${g(-q)} ${g(0)} Z`; }
    return p.d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_m, x: string, y: string) => `${g(Number(x))} ${g(Number(y))}`);
  }).join(" ");
}
const DARK = STAGE_INK.body, plain = { width: 2, opacity: 1, visible: true, locked: false } as const;
/**
 * A light as everything but a flow shows it: its fixture's outline in its colour on a dark body, and its name under it, always
 * upright and in letters of one size, however large the composition is placed.
 */
export function lightSymbol(m: Mark, { letters = MARK_LETTERS, turn = 0 }: Marking): DrawObject[] {
  const l = m.data as LightData, shape = isCeiling(l) ? ceilingShape(l.model) : widgetShape(l.model), r = symbolReach(l), side = (2 * r * m.k) / BOARD_UNIT;
  const colour = (l.color ?? -1) + 1, box = { x: m.x - side / 2, y: m.y - side / 2, w: side, h: side, ...(isCeiling(l) || !m.rot ? {} : { rot: m.rot }) };
  const body = onGrid(shape.parts.filter((p) => !p.face), r), face = onGrid(shape.parts.filter((p) => p.face), r);
  const h = textHeight(1, letters), w = letters * (l.name.length * 0.58 + 2 * TEXT_PAD), down = side / 2 + h * 0.6, a = (-turn * Math.PI) / 180;
  return [
    { id: `${m.id}.b`, kind: "stencil", name: l.name, ...plain, ...box, stroke: DARK, path: body, solid: body },
    { id: `${m.id}.f`, kind: "stencil", name: l.name, ...plain, ...box, stroke: colour, path: body, solid: face },
    { id: `${m.id}.t`, kind: "text", name: l.name, ...plain, text: l.name, size: letters * BOARD_UNIT, fill: STAGE_INK.paper, stroke: STAGE_INK.name, w, h, x: m.x - Math.sin(a) * down - w / 2, y: m.y + Math.cos(a) * down - h / 2, ...(turn ? { rot: ((-turn % 360) + 360) % 360 } : {}) },
  ];
}

// ---------- Moving between composition, template and instance ----------

const marksOf = (d: CompLights, deviceOf: (l: CompLight) => string | null | undefined): PartMark[] => d.lights.map((l) => {
  const g = d.groups?.find((x) => x.lights.includes(l.id));
  return { id: l.id, x: l.x, y: l.y, rot: l.rot, data: { ...l, device: deviceOf(l) ?? null, ...(g ? { group: { id: g.id, name: g.name } } : {}) } satisfies LightData };
});
const slot = ({ device: _d, ...l }: CompLight): CompLight => l;
registerCompositionPart({
  id: LIGHTS_PART, label: "Lights", check: compositionLightsError,
  marks: (own, base) => { const set = devicesOf(own); return base === undefined ? marksOf(lightsOf(own), (l) => l.device) : marksOf(lightsOf(base), (l) => set[l.id]); },
  symbol: lightSymbol,
  leave: (own, base) => { const set = devicesOf(own), t = lightsOf(base), full = (l: CompLight) => ({ ...l, device: set[l.id] ?? null }); return keptLights({ ...t, lights: t.lights.map(full), removed: t.removed?.map(full) }); },
  split: (data) => {
    const { lights, removed = [], groups } = lightsOf(data), set = Object.fromEntries([...lights, ...removed].flatMap((l) => (l.device ? [[l.id, l.device]] : [])));
    return [keptLights({ lights: lights.map(slot), removed: removed.map(slot), groups }), Object.keys(set).length ? { devices: set } : undefined];
  },
  take: (data, marks, newId) => {
    const was = lightsOf(data), room = marks.slice(0, Math.max(0, COMP_LIGHTS_MAX - was.lights.length)), groups = new Map<string, CompGroup>();
    const more = room.map((m): CompLight => {
      const { group, ...l } = m.data as LightData, id = newId("l"), key = groupKey(m as Mark);
      if (group && key) { const g = groups.get(key); if (g) g.lights.push(id); else groups.set(key, { id: newId("g"), name: group.name, lights: [id] }); }
      return { ...l, id, x: round(m.x), y: round(m.y), rot: Math.round(m.rot ?? 0) % 360 };
    });
    return keptLights({ ...was, lights: [...was.lights, ...more], groups: [...(was.groups ?? []), ...groups.values()].slice(0, FLOW_GROUPS_MAX) }) ?? { lights: [] };
  },
});
export const round = (v: number) => Math.round(v * 1e6) / 1e6;
