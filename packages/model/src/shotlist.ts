// INTERIM (#617): the shot list, a stopgap until the timeline rethink (#611); built to be removed. The file type,
// its rules, and the pure reading of a day's light both clients share. The sun math (daylight.ts) and the forecast
// (weather.ts) are not interim.
import type { Ref } from "./files.ts";
import { localDay, sunTimes, type SunTimes } from "./daylight.ts";
import { isEmptyValue, shownOn, valueText, type PropertyDef } from "./properties.ts";

/**
 * A shot list's body: its shooting day and a note. Its shots are "item" references in shooting order (data
 * `{ done }`), its location one "target" reference: the sun times and the forecast are for that location's Position.
 */
export interface ShotListBody { date: string; notes?: string }
/** One shot of the list, in shooting order. */
export interface ShotListEntry { shot: string; done: boolean }
/** A list as the clients work with it: body and references read together. */
export interface ShotListDoc { date: string; notes: string; location: string | null; entries: ShotListEntry[] }

export const MAX_SHOTLIST_NOTES = 20_000;
/** More shots than anyone shoots in a day. */
export const MAX_SHOTLIST_SHOTS = 500;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day as YYYY-MM-DD. */
export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Today on this device, as YYYY-MM-DD (the local day, not UTC's). */
export const localDate = (at = new Date()): string =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;

/** A new list's body: today. */
export const emptyShotList = (): ShotListBody => ({ date: localDate() });

/** Null when the body and references are a valid shot list, else what is wrong. */
export function shotListError(body: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(body)) if (k !== "date" && k !== "notes") return `a shot list has no "${k}"`;
  if (!isDate(body.date)) return "date must be a day as YYYY-MM-DD";
  if (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > MAX_SHOTLIST_NOTES)) return `notes are a text of at most ${MAX_SHOTLIST_NOTES} characters`;
  const items = refs.filter((r) => r.kind === "item");
  if (items.length > MAX_SHOTLIST_SHOTS) return `at most ${MAX_SHOTLIST_SHOTS} shots in a shot list`;
  if (new Set(items.map((r) => r.to)).size !== items.length) return "a shot is in a shot list once";
  for (const r of items) {
    if (r.data == null) continue;
    for (const k of Object.keys(r.data)) if (k !== "done") return `a shot of a shot list has no "${k}"`;
    if (r.data.done !== undefined && typeof r.data.done !== "boolean") return "done is true or false";
  }
  if (refs.filter((r) => r.kind === "target").length > 1) return "a shot list has one location";
  return null;
}

type RefLike = { kind: string; to: string; data?: Record<string, unknown> | null };

/** A stored list as clients use it. A body that is not valid (an older client's) reads as today with nothing in it. */
export function readShotList(body: Record<string, unknown> | undefined, refs: readonly RefLike[] | undefined): ShotListDoc {
  const r = refs ?? [];
  return {
    date: isDate(body?.date) ? body.date : localDate(),
    notes: typeof body?.notes === "string" ? body.notes : "",
    location: r.find((x) => x.kind === "target")?.to ?? null,
    entries: r.filter((x) => x.kind === "item").map((x) => ({ shot: x.to, done: x.data?.done === true })),
  };
}

/** The references a list saves: its shots in order (done only where true), then its location. */
export function shotListRefs(doc: Pick<ShotListDoc, "location" | "entries">): { kind: "item" | "target"; to: string; data: Record<string, unknown> | null }[] {
  return [
    ...doc.entries.map((e) => ({ kind: "item" as const, to: e.shot, data: e.done ? { done: true } : null })),
    ...(doc.location ? [{ kind: "target" as const, to: doc.location, data: null }] : []),
  ];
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
