// INTERIM (#617): the shot list, a stopgap until the timeline rethink (#611); built to be removed. The file type,
// its rules, and the pure reading of a day's light both clients share. The sun math (daylight.ts) and the forecast
// (weather.ts) are not interim.
import type { Ref } from "./files.ts";
import { localDay, sunTimes, type SunTimes } from "./daylight.ts";
import { isEmptyValue, isLight, LIGHT_LABELS, LIGHTS, shownOn, valueText, type Light, type PropertyDef } from "./properties.ts";
import { idOf } from "./idfield.ts";

/**
 * A shot list's body: its shooting day, a note, the crew call (HH:MM) and the blocks between its shots. Its shots
 * are "item" references in shooting order (data `{ done, minutes }`), its location one "target" reference: the sun
 * times and the forecast are for that location's Position.
 */
export interface ShotListBody { date: string; notes?: string; call?: string; blocks?: ShotListBlockBody[] }
/**
 * A block as stored: a stretch of the day that is no shot (a meal, a lens switch). `at` is how many shots come
 * before it, so the shots' order stays in the references; blocks at the same place keep their order here.
 */
export interface ShotListBlockBody { id: string; name: string; minutes: number; at: number; done?: boolean }
/** One row of a list in shooting order: a shot (with how long it takes) or a block. */
export type ShotListRow =
  | { kind: "shot"; shot: string; done: boolean; minutes: number | null }
  | { kind: "block"; id: string; name: string; done: boolean; minutes: number };
/** A list as the clients work with it: body and references read together, shots and blocks in one row list. */
export interface ShotListDoc { date: string; notes: string; call: string | null; location: string | null; rows: ShotListRow[] }

export const MAX_SHOTLIST_NOTES = 20_000;
/** More shots than anyone shoots in a day. */
export const MAX_SHOTLIST_SHOTS = 500;
export const MAX_SHOTLIST_BLOCKS = 200;
export const MAX_BLOCK_NAME = 80;
/** The longest duration of a shot or a block: 12 hours. */
export const MAX_MINUTES = 720;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day as YYYY-MM-DD. */
export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** A time of day as HH:MM, 00:00 to 23:59. */
export const isClock = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
/** HH:MM as minutes of the day; null when it is not a time. Lenient for typing: "9:00" and "0900" are read too. */
export function parseClock(v: string): number | null {
  const m = /^\s*(\d{1,2})[:.]?(\d{2})\s*$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Today on this device, as YYYY-MM-DD (the local day, not UTC's). */
export const localDate = (at = new Date()): string =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

/** A new list's body: today. */
export const emptyShotList = (): ShotListBody => ({ date: localDate() });

const isMinutes = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_MINUTES;
const BLOCK_ID = /^[a-z0-9-]{1,40}$/i;

/** Null when the body and references are a valid shot list, else what is wrong. */
export function shotListError(body: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(body)) if (!["date", "notes", "call", "blocks"].includes(k)) return `a shot list has no "${k}"`;
  if (!isDate(body.date)) return "date must be a day as YYYY-MM-DD";
  if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > MAX_SHOTLIST_NOTES)) return `notes are a text of at most ${MAX_SHOTLIST_NOTES} characters`;
  if (body.call !== undefined && !isClock(body.call)) return "call is a time of day as HH:MM";
  const items = refs.filter((r) => r.kind === "item");
  if (items.length > MAX_SHOTLIST_SHOTS) return `at most ${MAX_SHOTLIST_SHOTS} shots in a shot list`;
  if (new Set(items.map((r) => r.to)).size !== items.length) return "a shot is in a shot list once";
  for (const r of items) {
    if (r.data == null) continue;
    for (const k of Object.keys(r.data)) if (k !== "done" && k !== "minutes") return `a shot of a shot list has no "${k}"`;
    if (r.data.done !== undefined && typeof r.data.done !== "boolean") return "done is true or false";
    if (r.data.minutes !== undefined && !isMinutes(r.data.minutes)) return `minutes are a whole number from 0 to ${MAX_MINUTES}`;
  }
  if (refs.filter((r) => r.kind === "target").length > 1) return "a shot list has one location";
  if (body.blocks !== undefined) {
    if (!Array.isArray(body.blocks) || body.blocks.length > MAX_SHOTLIST_BLOCKS) return `blocks are a list of at most ${MAX_SHOTLIST_BLOCKS}`;
    const ids = new Set<string>();
    let last = 0;
    for (const b of body.blocks as unknown[]) {
      if (typeof b !== "object" || b === null || Array.isArray(b)) return "each block has an id, a name, minutes and its place";
      const x = b as Record<string, unknown>;
      for (const k of Object.keys(x)) if (!["id", "name", "minutes", "at", "done"].includes(k)) return `a block has no "${k}"`;
      if (typeof x.id !== "string" || !BLOCK_ID.test(x.id) || ids.has(x.id)) return "each block has its own id";
      ids.add(x.id);
      if (typeof x.name !== "string" || x.name.length > MAX_BLOCK_NAME || x.name.includes("\n")) return `a block's name is one line of at most ${MAX_BLOCK_NAME} characters`;
      if (!isMinutes(x.minutes)) return `a block's minutes are a whole number from 0 to ${MAX_MINUTES}`;
      if (typeof x.at !== "number" || !Number.isInteger(x.at) || x.at < 0 || x.at > items.length) return `a block's place is a number of shots from 0 to ${items.length}`;
      if (x.at < last) return "blocks are in the order of their places";
      last = x.at;
      if (x.done !== undefined && typeof x.done !== "boolean") return "done is true or false";
    }
  }
  return null;
}

type RefLike = { kind: string; to: string; data?: Record<string, unknown> | null };

/** A block as read: a body that is not valid (an older client's) gives what can be read of it. */
function readBlocks(v: unknown): ShotListBlockBody[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((b): ShotListBlockBody[] => {
    if (typeof b !== "object" || b === null || typeof b.id !== "string") return [];
    return [{ id: b.id, name: typeof b.name === "string" ? b.name : "", minutes: isMinutes(b.minutes) ? b.minutes : 0, at: typeof b.at === "number" ? b.at : Infinity, done: b.done === true }];
  });
}

/**
 * A stored list as clients use it, shots and blocks merged into one row list: before the shot at place i come the
 * blocks whose `at` is i (a place past the last shot reads as the end). A body that is not valid reads as today.
 */
export function readShotList(body: Record<string, unknown> | undefined, refs: readonly RefLike[] | undefined): ShotListDoc {
  const r = refs ?? [];
  const shots: ShotListRow[] = r.filter((x) => x.kind === "item").map((x) => ({ kind: "shot", shot: x.to, done: x.data?.done === true, minutes: isMinutes(x.data?.minutes) ? x.data.minutes : null }));
  // A stable sort by place: blocks at the same place keep their order.
  const blocks = readBlocks(body?.blocks).map((b, i) => ({ b, i })).sort((a, z) => a.b.at - z.b.at || a.i - z.i).map((x) => x.b);
  const rows: ShotListRow[] = [];
  let k = 0;
  shots.forEach((s, i) => { for (; k < blocks.length && blocks[k].at <= i; k++) rows.push(blockRow(blocks[k])); rows.push(s); });
  for (; k < blocks.length; k++) rows.push(blockRow(blocks[k]));
  return {
    date: isDate(body?.date) ? body.date : localDate(),
    notes: typeof body?.notes === "string" ? body.notes : "",
    call: isClock(body?.call) ? body.call : null,
    location: r.find((x) => x.kind === "target")?.to ?? null,
    rows,
  };
}
const blockRow = (b: ShotListBlockBody): ShotListRow => ({ kind: "block", id: b.id, name: b.name, done: b.done === true, minutes: b.minutes });

/** A row's key in lists and among the offline ticks: the shot's id, or "block:" and the block's. */
export const rowKey = (r: ShotListRow): string => (r.kind === "shot" ? r.shot : `block:${r.id}`);
/** The shot rows of a list, in order. */
export const shotRows = (rows: readonly ShotListRow[]) => rows.filter((r): r is Extract<ShotListRow, { kind: "shot" }> => r.kind === "shot");
/** A new block's id: short, unique in its list. */
export const newBlockId = (): string => Math.random().toString(36).slice(2, 10);

/** The references a list saves: its shots in order (done only where true, minutes where set), then its location. */
export function shotListRefs(doc: Pick<ShotListDoc, "location" | "rows">): { kind: "item" | "target"; to: string; data: Record<string, unknown> | null }[] {
  return [
    ...shotRows(doc.rows).map((e) => ({ kind: "item" as const, to: e.shot, data: e.done || e.minutes != null ? { ...(e.done ? { done: true } : {}), ...(e.minutes != null ? { minutes: e.minutes } : {}) } : null })),
    ...(doc.location ? [{ kind: "target" as const, to: doc.location, data: null }] : []),
  ];
}

/** The body a list saves: date, note, crew call, and the blocks with their places counted from the rows. */
export function shotListBody(doc: Pick<ShotListDoc, "date" | "notes" | "call" | "rows">): ShotListBody {
  let at = 0;
  const blocks: ShotListBlockBody[] = [];
  for (const r of doc.rows) {
    if (r.kind === "shot") at++;
    else blocks.push({ id: r.id, name: r.name.slice(0, MAX_BLOCK_NAME), minutes: r.minutes, at, ...(r.done ? { done: true } : {}) });
  }
  return { date: doc.date, ...(doc.notes ? { notes: doc.notes } : {}), ...(doc.call ? { call: doc.call } : {}), ...(blocks.length ? { blocks } : {}) };
}

// ---------- The day, as minutes of the local day ----------

/** The six times a list's day shows, in order. */
export const DAY_TIMES = [
  { key: "dawn", label: "Dawn" },
  { key: "sunrise", label: "Sunrise" },
  { key: "goldenEnd", label: "Golden hour ends" },
  { key: "goldenStart", label: "Golden hour starts" },
  { key: "sunset", label: "Sunset" },
  { key: "dusk", label: "Dusk" },
] as const satisfies readonly { key: keyof SunTimes; label: string }[];
export type DayTime = (typeof DAY_TIMES)[number];

/** The sun times as minutes from the local midnight; null where the sun does not cross. */
export type DayMinutes = Record<keyof SunTimes, number | null>;

/**
 * A date's sun times at a place, as minutes of the day in this device's time zone (`localDay`): the interim
 * assumes the device is in the place's zone (docs/features/shot-list.md).
 */
export function dayMinutes(date: string, lat: number, lng: number): DayMinutes {
  const { start, hours } = localDay(date);
  const t = sunTimes(start, lat, lng, hours);
  const out = {} as DayMinutes;
  for (const k of Object.keys(t) as (keyof SunTimes)[]) out[k] = t[k] ? (t[k]!.getTime() - start.getTime()) / 60_000 : null;
  return out;
}

/** The time now as minutes of the local day. */
export const minutesNow = (at = new Date()): number => at.getHours() * 60 + at.getMinutes() + at.getSeconds() / 60;

/** The hours the band and the forecast show: an hour before dawn to an hour after dusk. */
export function hoursShown(sun: DayMinutes): { from: number; to: number } {
  return { from: Math.max(0, Math.floor((sun.dawn ?? 360) / 60) - 1), to: Math.min(24, Math.ceil((sun.dusk ?? 1080) / 60) + 1) };
}

export type Band = "night" | "blue" | "golden" | "day";
/** Where each part of the band starts, in order; the parts whose border the sun does not cross are left out. */
export function bandCuts(sun: DayMinutes, from: number): { band: Band; at: number }[] {
  const cuts: [Band, number | null][] = [["night", from * 60], ["blue", sun.dawn], ["golden", sun.blueEnd], ["day", sun.goldenEnd], ["golden", sun.goldenStart], ["blue", sun.blueStart], ["night", sun.dusk]];
  return cuts.filter((c): c is [Band, number] => c[1] != null).map(([band, at]) => ({ band, at }));
}

/** The light at `now`, by the same borders as the band. */
export function phaseAt(sun: DayMinutes, now: number): "Night" | "Blue hour" | "Golden hour" | "Day" {
  const before = (m: number | null) => m != null && now < m;
  return before(sun.dawn) ? "Night" : before(sun.blueEnd) ? "Blue hour" : before(sun.goldenEnd) ? "Golden hour" : before(sun.goldenStart) ? "Day"
    : before(sun.blueStart) ? "Golden hour" : before(sun.dusk) ? "Blue hour" : "Night";
}

/** The next of the six times after `now`, if the day still has one. */
export const nextTime = (sun: DayMinutes, now: number): DayTime | null => DAY_TIMES.find((t) => sun[t.key] != null && sun[t.key]! > now) ?? null;

/** Minutes of the day as HH:MM. */
export const fmtMin = (min: number): string => { const m = Math.floor(min); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

/** A span of minutes as it is said on set: "1 h 20 min", "45 min". */
export const fmtLeft = (min: number): string => { const m = Math.max(1, Math.round(min)); return m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`; };

/** The line on the list's own day: the light now, how long until the next time and until sunset; null after dusk. */
export function nowLine(sun: DayMinutes, now: number): { phase: ReturnType<typeof phaseAt>; next: { label: string; in: string } | null; sunset: string | null } {
  const next = nextTime(sun, now);
  const sunset = next && next.key !== "sunset" && sun.sunset != null && sun.sunset > now ? fmtLeft(sun.sunset - now) : null;
  return { phase: phaseAt(sun, now), next: next && { label: next.label, in: fmtLeft(sun[next.key]! - now) }, sunset };
}

/** The lists by date; the next one (today or later) is the one a client opens by itself. */
export function nextListDate<T extends { date: string }>(lists: readonly T[], today: string): T | null {
  return [...lists].sort((a, b) => a.date.localeCompare(b.date)).find((l) => l.date >= today) ?? null;
}

/** "today", "tomorrow", "in 3 days", "10 days ago". */
export function fmtAhead(date: string, today: string): string {
  const [a, b] = [today, date].map((s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); });
  const n = Math.round((b - a) / 86_400_000);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** A date as a person reads it: "Tue 22 Dec", the year when it is not this one; long: "Tuesday 22 December". */
export function fmtDate(date: string, today: string, long = false): string {
  const [y, m, d] = date.split("-").map(Number);
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const wd = days[new Date(Date.UTC(y, m - 1, d)).getUTCDay()], mo = months[m - 1];
  const s = long ? `${wd} ${d} ${mo}` : `${wd.slice(0, 3)} ${d} ${mo.slice(0, 3)}`;
  return date.slice(0, 4) === today.slice(0, 4) ? s : `${s} ${y}`;
}

/** Adds days to a YYYY-MM-DD date. */
export const addDays = (date: string, n: number): string => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

// ---------- What a shot shows in the list ----------

/** A short property as a row shows it: a choice or a number with its value, a yes/no as a tick or a cross. */
export type ShotChip = { name: string; value: string } | { name: string; yes: boolean };
/** What the list shows of a shot: its Set, its filled short properties, and everything it holds for the shot's sheet. */
export interface ShotFacts { set: string | null; chips: ShotChip[]; all: { name: string; text: string }[]; notes: { name: string; text: string }[] }

/**
 * A shot's facts from its property values. The Set is the first reference property on shots that points at sets;
 * the chips are the shown choices, yes/no and numbers that have a value; long texts are its notes.
 */
export function shotFacts(values: Record<string, unknown> | undefined, defs: readonly { id: string; name: string; def: PropertyDef }[], nameOf: (id: string) => string | undefined): ShotFacts {
  const v = values ?? {};
  const shown = defs.filter((d) => shownOn(d.def, "shot") && !isEmptyValue(v[d.id]));
  const setDef = shown.find((d) => d.def.field === "reference" && (d.def.targets ?? []).includes("set"));
  const chips: ShotChip[] = shown.filter((d) => d.def.field === "choice" || d.def.field === "yesno" || d.def.field === "number")
    .map((d) => (d.def.field === "yesno" ? { name: d.name, yes: v[d.id] === true } : { name: d.name, value: valueText(d.def, v[d.id]) }))
    .filter((c) => !("value" in c) || c.value !== "");
  const text = (d: (typeof shown)[number]) => ({ name: d.name, text: valueText(d.def, v[d.id], nameOf) });
  return {
    set: setDef ? valueText(setDef.def, v[setDef.id], nameOf) || null : null,
    chips,
    all: shown.filter((d) => d.def.field !== "long" && d !== setDef).map(text).filter((x) => x.text !== ""),
    notes: shown.filter((d) => d.def.field === "long").map(text),
  };
}

// ---------- Light, IDs and the plan of the day ----------

type DefLike = { id: string; name: string; def: PropertyDef };

/** The property the list reads a shot's light from: the first Light property shown on shots. */
export const lightProperty = <D extends DefLike>(defs: readonly D[]): D | undefined => defs.find((d) => d.def.field === "light" && shownOn(d.def, "shot"));
/** INTERIM (#617, idfield.ts): the property the list names shots by: the first ID property shown on shots. */
export const idProperty = <D extends DefLike>(defs: readonly D[]): D | undefined => defs.find((d) => d.def.field === "id" && shownOn(d.def, "shot"));

/** A shot's light by the list's Light property; null: any time (or no such property). */
export function shotLight(values: Record<string, unknown> | undefined, defs: readonly DefLike[]): Light | null {
  const d = lightProperty(defs);
  const v = d ? values?.[d.id] : undefined;
  return isLight(v) ? v : null;
}
/** A shot's ID by the list's ID property; null when it has none (the list then shows its running number). */
export function shotId(values: Record<string, unknown> | undefined, defs: readonly DefLike[]): string | null {
  const d = idProperty(defs);
  return d?.def.pattern ? idOf(d.def.pattern, values, defs) : null;
}

/** A stretch of minutes of the local day, [from, to); night runs past 1440, to the next dawn. */
export type Window = readonly [from: number, to: number];

/**
 * When a light is there on a day, by the sun times: Dawn = dawn to sunrise, Day = sunrise to sunset, Golden hour =
 * sunrise to golden hour ends and golden hour starts to sunset, Dusk = sunset to dusk, Night = before dawn and dusk to
 * the next dawn. Empty where the sun does not cross (polar days).
 */
export function windowsOf(sun: DayMinutes, light: Light): Window[] {
  const w = (a: number | null, b: number | null): Window[] => (a != null && b != null && b > a ? [[a, b]] : []);
  switch (light) {
    case "dawn": return w(sun.dawn, sun.sunrise);
    case "golden": return [...w(sun.sunrise, sun.goldenEnd), ...w(sun.goldenStart, sun.sunset)];
    case "day": return w(sun.sunrise, sun.sunset);
    case "dusk": return w(sun.sunset, sun.dusk);
    case "night": return [...w(0, sun.dawn), ...w(sun.dusk, (sun.dawn ?? 0) + 1440)];
  }
}
/** What a light's window ends at, in words: "runs 12 min past sunset". */
export const LIGHT_ENDS: Record<Light, string> = { dawn: "sunrise", golden: "the golden hour", day: "sunset", dusk: "dusk", night: "dawn" };

/** A row for the plan: a shot with its light (null: any time), or a block (no light: it happens where it stands). */
export interface PlanEntry { block?: boolean; light: Light | null; minutes: number | null; done: boolean }
/** A row's place in the day. `late`: it runs past its light by `by`; `missed`: its light was over before it starts. */
export interface Slot { start: number; end: number; wait: number; window: Window | null; state: "ok" | "late" | "missed"; by: number }
/**
 * What a light has to carry: its own shots (`planned`) and whatever stands between its first and its last shot
 * (`between`: blocks, shots of another light), since that time passes in its window too, against how long the light
 * lasts from the start (`capacity`; null: no light, any time).
 */
export interface Budget { light: Light | null; shots: number; planned: number; between: number; capacity: number | null; over: number; out: number; unset: number }
export interface Plan { slots: (Slot | null)[]; from: number; wrap: number; budgets: Budget[]; total: number; blocks: number; out: number; unset: number }

/**
 * The day laid out in the list's order, never reordered or cut: a row starts when the one before it ends, when its
 * light's window begins, or at the crew call, whichever is latest; the wait is kept, so a gap shows. A row past its
 * window is flagged. A row without a duration takes no time. With `now` (the list's own day) only the rows not ticked
 * are planned, from now. Without a crew call the day starts with the first row's light (else at sunrise).
 */
export function planDay(entries: readonly PlanEntry[], sun: DayMinutes, call: number | null, now: number | null): Plan {
  const gone = (e: PlanEntry) => now != null && e.done;
  const first = entries.find((e) => !gone(e));
  const firstWin = first?.light && !first.block ? windowsOf(sun, first.light)[0] : undefined;
  const from = Math.max(call ?? firstWin?.[0] ?? sun.sunrise ?? 480, now ?? -Infinity);
  let t = from;
  const slots = entries.map((e): Slot | null => {
    if (gone(e)) return null;
    const dur = e.minutes ?? 0;
    const wins = e.light && !e.block ? windowsOf(sun, e.light) : null;
    let s: Slot;
    if (!wins) s = { start: t, end: t + dur, wait: 0, window: null, state: "ok", by: 0 };
    else {
      const w = wins.find((x) => x[1] > t);
      if (!w) s = { start: t, end: t + dur, wait: 0, window: wins.at(-1) ?? null, state: "missed", by: 0 };
      else {
        const start = Math.max(t, w[0]), end = start + dur;
        s = { start, end, wait: start - t, window: w, state: end > w[1] ? "late" : "ok", by: Math.max(0, end - w[1]) };
      }
    }
    t = s.end;
    return s;
  });
  const rows = entries.map((e, i) => ({ e, i, s: slots[i] })).filter((x): x is { e: PlanEntry; i: number; s: Slot } => x.s != null);
  const sum = (xs: typeof rows) => xs.reduce((n, x) => n + (x.e.minutes ?? 0), 0);
  const budgets: Budget[] = [...LIGHTS, null].flatMap((light) => {
    const mine = rows.filter((x) => !x.e.block && x.e.light === light);
    if (!mine.length) return [];
    const planned = sum(mine);
    const between = light ? sum(rows.filter((x) => x.i > mine[0].i && x.i < mine.at(-1)!.i && !mine.includes(x))) : 0;
    const capacity = light ? windowsOf(sun, light).reduce((n, w) => n + Math.max(0, w[1] - Math.max(w[0], from)), 0) : null;
    return [{ light, shots: mine.length, planned, between, capacity, over: capacity == null ? 0 : Math.max(0, planned + between - capacity), out: mine.filter((x) => x.s.state !== "ok").length, unset: mine.filter((x) => x.e.minutes == null).length }];
  });
  return { slots, from, wrap: rows.at(-1)?.s.end ?? from, budgets, total: sum(rows), blocks: sum(rows.filter((x) => x.e.block)), out: rows.filter((x) => x.s.state !== "ok").length, unset: rows.filter((x) => !x.e.block && x.e.minutes == null).length };
}

/** Minutes as a clock time; past midnight it wraps ("01:10"). */
export const clockOf = (min: number): string => fmtMin(((min % 1440) + 1440) % 1440);

/** What is wrong with a shot's place, in words; null when it is in its light. */
export function slotProblem(light: Light | null, s: Slot): string | null {
  if (!light || s.state === "ok") return null;
  const end = s.window ? ` (${clockOf(s.window[1])})` : "";
  return s.state === "late" ? `Runs ${fmtLeft(s.by)} past ${LIGHT_ENDS[light]}${end}` : `Starts after ${LIGHT_ENDS[light]}${end}: no ${LIGHT_LABELS[light].toLowerCase()} light left`;
}

/** The sun times passed between two moments: the lines the agenda draws between its rows. */
export function crossed(sun: DayMinutes, after: number, upTo: number): { key: string; label: string; at: number }[] {
  return DAY_TIMES.flatMap((t) => { const at = sun[t.key]; return at != null && at > after && at <= upTo ? [{ key: t.key, label: t.label, at }] : []; });
}

/** The plan's rows from a list's rows: a shot's light read from its values. */
export function planEntries(rows: readonly ShotListRow[], lightOf: (shot: string) => Light | null): PlanEntry[] {
  return rows.map((r) => (r.kind === "block" ? { block: true, light: null, minutes: r.minutes, done: r.done } : { light: lightOf(r.shot), minutes: r.minutes, done: r.done }));
}
