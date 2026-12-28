// The fake shooting day of the shot-list board (#633, #622, #632): one list with shots in every state, blocks with and
// without a time, and the project's other shots for the Files panel. Plain records of the board's own, nothing here
// is read by Studio code; the plan (when each row happens, the waits, what is out of its light) is the model's own
// `planDay`, over fixed sun times so every frame looks the same on every machine.
import { clockOf, crossed, fmtLeft, LIGHT_LABELS, planDay, type DayMinutes, type Light, type Plan, type Slot } from "@openclapper/model";

/** A shot's state in a list, as decided: left, done or skipped. A block is left or done. */
export type State = "left" | "done" | "skipped";
export const STATES: readonly State[] = ["left", "done", "skipped"];
export const STATE_LABEL: Record<State, string> = { left: "Left", done: "Done", skipped: "Skipped" };
export const STATE_ICON = { left: "circle", done: "check", skipped: "skip-forward" } as const;

export interface ShotRow {
  kind: "shot"; id: string;
  /** The shot's label: what "Shown as" composes (set, counter). */
  code: string;
  name: string; set: string; light: Light | null; minutes: number | null; state: State;
  /** Which drawn picture it has. */
  scene: number;
  intext: "INT" | "EXT"; lens: string;
}
export interface BlockRow { kind: "block"; id: string; name: string; minutes: number | null; state: "left" | "done" }
export type Row = ShotRow | BlockRow;

const m = (h: number, min: number) => h * 60 + min;
/** A short winter day at the harbour (Hamburg, 22 December), as minutes of the day. */
export const SUN: DayMinutes = { dawn: m(7, 52), blueEnd: m(8, 6), sunrise: m(8, 34), goldenEnd: m(9, 52), goldenStart: m(14, 49), sunset: m(16, 2), blueStart: m(16, 30), dusk: m(16, 44) };
export const DAY = { name: "Harbour day 1", date: "2026-12-22", dateText: "Tue 22 Dec 2026", short: "Tue 22 Dec", call: m(7, 45), place: "Old harbour, pier 4", now: m(11, 5), forecast: "Rain likely 14–17 · 3–6 °C · gusts to 48 km/h" };

const SETS = { NP: "Night pier", WH: "Warehouse", QU: "Quay", OF: "Harbour office" } as const;
let n = 0;
const shot = (code: string, name: string, light: Light | null, minutes: number | null, state: State = "left", lens = "35 mm"): ShotRow => {
  const set = SETS[code.slice(0, 2) as keyof typeof SETS];
  return { kind: "shot", id: `s-${code.toLowerCase()}`, code, name, set, light, minutes, state, scene: n++, intext: set === "Warehouse" || set === "Harbour office" ? "INT" : "EXT", lens };
};
const block = (id: string, name: string, minutes: number | null, state: "left" | "done" = "left"): BlockRow => ({ kind: "block", id: `b-${id}`, name, minutes, state });

/** The day in shooting order: 16 shots (4 done, 2 skipped, 10 left) and 3 blocks, one of them without a time. */
export const ROWS: Row[] = [
  shot("QU-01", "Dawn, empty quay", "dawn", 20, "done", "24 mm"),
  shot("QU-02", "Fog bank", "dawn", 15, "done", "85 mm"),
  shot("NP-01", "Arrival, wide", "golden", 30, "done", "24 mm"),
  shot("NP-02", "Rope, close", "golden", 20, "skipped", "100 mm"),
  block("move", "Company move", 30, "done"),
  shot("WH-01", "Gate opens", "day", 25, "done"),
  shot("WH-02", "Hall, tracking", "day", 40),
  shot("WH-03", "Truck backs in", "day", 30, "left", "50 mm"),
  block("meal", "Meal", 45),
  shot("OF-01", "Office door", null, 20),
  shot("OF-02", "Keys on the desk", null, null, "left", "100 mm"),
  block("lens", "Lens switch", null),
  shot("QU-03", "Crane, low angle", "day", 35, "left", "24 mm"),
  shot("NP-03", "Gulls lift off", "golden", 25, "left", "85 mm"),
  shot("NP-04", "She waits", "golden", 40),
  shot("NP-05", "Last ferry", "golden", 30, "left", "50 mm"),
  shot("NP-06", "Lamp flickers", "dusk", 20, "left", "85 mm"),
  shot("NP-07", "Rain on the ramp", "night", 30, "skipped"),
  shot("QU-04", "Ladder, from above", "day", 15, "left", "24 mm"),
];

/** The project's shots that are not in this list, some with a state in another one: what the Files panel offers. */
export interface PoolShot extends Omit<ShotRow, "state" | "minutes"> { in?: { list: string; state: State } }
const pool = (code: string, name: string, light: Light | null, where?: [string, State]): PoolShot => {
  const { state: _s, minutes: _m, ...s } = shot(code, name, light, null);
  return { ...s, in: where && { list: where[0], state: where[1] } };
};
export const POOL: PoolShot[] = [
  pool("NP-08", "Footsteps", "night", ["Night pier, first night", "skipped"]),
  pool("NP-09", "Headlights", "night", ["Night pier, first night", "skipped"]),
  pool("WH-04", "The crate", "day", ["Warehouse pickups", "skipped"]),
  pool("WH-05", "Stairs, handheld", "day", ["Warehouse pickups", "done"]),
  pool("OF-03", "Phone rings", null, ["Warehouse pickups", "done"]),
  pool("OF-04", "Window, from outside", "dusk", ["Night pier, first night", "left"]),
  pool("QU-05", "Buoy in fog", "dawn"),
  pool("QU-06", "Gulls on the rail", "day"),
];

/** The project's shot lists for the start screen. */
export interface ListRec { id: string; name: string; date: string; dateText: string; ahead: string; place: string; shots: number; done: number; skipped: number; past: boolean; scene: number }
export const LISTS: ListRec[] = [
  { id: "l-1", name: DAY.name, date: DAY.date, dateText: DAY.dateText, ahead: "today", place: DAY.place, shots: 16, done: 4, skipped: 2, past: false, scene: 2 },
  { id: "l-2", name: "Harbour day 2", date: "2026-12-23", dateText: "Wed 23 Dec 2026", ahead: "tomorrow", place: DAY.place, shots: 12, done: 0, skipped: 0, past: false, scene: 5 },
  { id: "l-3", name: "Pickups, office", date: "2027-01-08", dateText: "Fri 8 Jan 2027", ahead: "in 17 days", place: "Harbour office", shots: 5, done: 0, skipped: 0, past: false, scene: 12 },
  { id: "l-4", name: "Night pier, first night", date: "2026-12-18", dateText: "Fri 18 Dec 2026", ahead: "4 days ago", place: DAY.place, shots: 9, done: 6, skipped: 3, past: true, scene: 0 },
  { id: "l-5", name: "Warehouse pickups", date: "2026-12-15", dateText: "Tue 15 Dec 2026", ahead: "7 days ago", place: "Warehouse, gate 2", shots: 7, done: 6, skipped: 1, past: true, scene: 4 },
  { id: "l-6", name: "Tech scout", date: "2026-12-09", dateText: "Wed 9 Dec 2026", ahead: "13 days ago", place: DAY.place, shots: 14, done: 14, skipped: 0, past: true, scene: 7 },
];

// Sky from, sky to, ground, light: the colours of a photograph, not of the interface.
const SCENES: [string, string, string, string][] = [
  ["#0b1730", "#2b4a7a", "#070b14", "#ffd27a"], ["#1a1033", "#5a3a6e", "#0d0a18", "#ffe9a8"], ["#f2b66b", "#f7e3b0", "#3a3340", "#fff6dc"], ["#86b7e0", "#dcecf7", "#4c5a52", "#ffffff"],
  ["#2e3b4a", "#7d8b96", "#1d242b", "#f4f4f0"], ["#d9654f", "#f3c08a", "#2a1f2b", "#ffe2a6"], ["#0e2a2f", "#2f6b6a", "#06161a", "#c9f2e2"], ["#c8d2da", "#eef2f4", "#6b767e", "#ffffff"],
];
/** A small drawn scene as an image source (16:9): sky, a light, ground and two shapes that differ by number. */
export function pic(k: number): string {
  const [a, b, g, l] = SCENES[k % SCENES.length], v = Math.floor(k / SCENES.length) % 4 + (k % 3);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 90' preserveAspectRatio='xMidYMid slice'><defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='160' height='90' fill='url(#s)'/><circle cx='${28 + v * 22}' cy='${16 + v * 3}' r='${5 + v}' fill='${l}'/><rect y='${54 + v * 2}' width='160' height='40' fill='${g}'/><rect x='${18 + v * 20}' y='${28 + v * 3}' width='${7 + v * 2}' height='36' fill='${g}'/><rect x='${96 - v * 12}' y='${40 + v * 2}' width='${40 + v * 4}' height='20' fill='${g}' opacity='.82'/><rect x='${104 - v * 12}' y='${45 + v * 2}' width='6' height='5' fill='${l}' opacity='.7'/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export const count = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
/** A duration as the list shows it; none: "– min". */
export const mins = (v: number | null) => (v == null ? "– min" : `${v} min`);
export const shotsOf = (rows: readonly Row[]) => rows.filter((r): r is ShotRow => r.kind === "shot");
/** How many shots are in each state: the numbers on the filter. Blocks are not counted. */
export function counts(rows: readonly Row[]): Record<State | "all", number> {
  const s = shotsOf(rows);
  return { left: s.filter((r) => r.state === "left").length, done: s.filter((r) => r.state === "done").length, skipped: s.filter((r) => r.state === "skipped").length, all: s.length };
}
export type Filter = State | "all";
export const FILTERS: readonly Filter[] = ["left", "done", "skipped", "all"];
export const FILTER_LABEL: Record<Filter, string> = { ...STATE_LABEL, all: "All" };
/** What a filter shows: the rows in that state; a block is listed with Left, Done and All. */
export const shows = (f: Filter, r: Row) => f === "all" || r.state === f;

/**
 * The day's plan over the rows in their order. A skipped shot takes no time: it is left out of what the model plans
 * and has no slot. With `now` (the list's own day) the model plans only what is not done, from now.
 */
export function planRows(rows: readonly Row[], now: number | null = DAY.now): { plan: Plan; slots: (Slot | null)[] } {
  const kept = rows.map((r, i) => ({ r, i })).filter((x) => x.r.state !== "skipped");
  const plan = planDay(kept.map(({ r }) => (r.kind === "block" ? { block: true, light: null, minutes: r.minutes, done: r.state === "done" } : { light: r.light, minutes: r.minutes, done: r.state === "done" })), SUN, DAY.call, now);
  const slots: (Slot | null)[] = rows.map(() => null);
  kept.forEach((x, k) => { slots[x.i] = plan.slots[k]; });
  return { plan, slots };
}

/** A line between two rows: the crew call, a sun time the day passes, or a wait for a light. */
export interface Mark { kind: "call" | "sun" | "wait"; text: string }
/** The lines above each row, as the interim list draws them: the sun's times passed since the row before, and its wait. */
export function marksOf(rows: readonly Row[], slots: readonly (Slot | null)[], from: number): Mark[][] {
  let before = from - 1;
  return rows.map((r, i) => {
    const s = slots[i];
    if (!s) return [];
    const out: Mark[] = crossed(SUN, before, s.start).map((c) => ({ kind: "sun", text: `${c.label} ${clockOf(c.at)}` }));
    if (r.kind === "shot" && r.light && s.wait > 0 && s.window) out.push({ kind: "wait", text: `Waits ${fmtLeft(s.wait)} for ${LIGHT_LABELS[r.light].toLowerCase()} (${clockOf(s.window[0])})` });
    before = s.start;
    return out;
  });
}
