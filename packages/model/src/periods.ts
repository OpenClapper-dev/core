/**
 * The value of the field type "periods" (#743; docs/features/properties.md, "Periods"): stretches of days, each with a
 * time it starts at on its first day and one it ends at on its last, and a note. Somebody is not available then, a
 * location can be used, a car is rented: the property says what its periods mean. Kept, shown and found like any other
 * value; nothing plans with it.
 */
import { addDays, isClock, isDate, showDate, weekdayOf } from "./dates.ts";

/** One stretch: both days are in it. Without `start` it begins with its first day, without `end` it lasts to the end of its last. */
export interface Period { from: string; to: string; start?: string; end?: string; note?: string }

/** What a property's periods mean: that something cannot be had then ("out"), or only then ("in"). */
export const PERIODS_MEAN = { out: "Not available", in: "Available" } as const;
export type PeriodsMean = keyof typeof PERIODS_MEAN;

export const MAX_PERIODS = 200;
export const MAX_PERIOD_NOTE = 200;

/** Null when this is a list of periods, else what is wrong. `times`: whether the property lets them have times. */
export function periodsError(v: unknown, times = true): string | null {
  if (!Array.isArray(v)) return "a list of periods";
  if (v.length > MAX_PERIODS) return `at most ${MAX_PERIODS} periods`;
  for (const p of v as unknown[]) {
    if (typeof p !== "object" || p === null || Array.isArray(p)) return "each period has a first and a last day";
    const x = p as Record<string, unknown>, other = Object.keys(x).find((k) => !["from", "to", "start", "end", "note"].includes(k));
    if (other) return `a period has no "${other}"`;
    if (!isDate(x.from) || !isDate(x.to)) return "each period has a first and a last day as YYYY-MM-DD";
    if (x.to < x.from) return "a period ends on or after its first day";
    if ((x.start !== undefined && !isClock(x.start)) || (x.end !== undefined && !isClock(x.end))) return "a period's times are HH:MM";
    if (!times && (x.start !== undefined || x.end !== undefined)) return "periods of whole days";
    if (x.from === x.to && x.start !== undefined && x.end !== undefined && (x.end as string) <= (x.start as string)) return "a period ends after it starts";
    if (x.note !== undefined && (typeof x.note !== "string" || !x.note.trim() || x.note.length > MAX_PERIOD_NOTE || x.note.includes("\n"))) return `a period's note is one line of at most ${MAX_PERIOD_NOTE} characters`;
  }
  return null;
}

/** Periods as they are read: the earliest first. Entered they keep the order they were typed in, so no row jumps away. */
export const inOrder = (v: readonly Period[]): Period[] => [...v].sort((a, b) => (`${a.from}${a.start ?? ""}` < `${b.from}${b.start ?? ""}` ? -1 : 1));

/** A period as a line: "Wed 17 Mar 2027 – Fri 19 Mar 2027", "Sat 27 Mar 2027, from 14:00". Its note is shown beside it. */
export function showPeriod(p: Period): string {
  const clock = p.start && p.end ? (p.from === p.to ? `, ${p.start}–${p.end}` : `, from ${p.start} to ${p.end}`) : p.start ? `, from ${p.start}` : p.end ? `, until ${p.end}` : "";
  return (p.from === p.to ? showDate(p.from) : `${showDate(p.from)} – ${showDate(p.to)}`) + clock;
}
/** All of them in one line, notes included: what a search looks at, and the tooltip over a count. */
export const periodsText = (v: readonly Period[]): string => inOrder(v).map((p) => showPeriod(p) + (p.note ? ` (${p.note})` : "")).join("; ");
/** How many there are, where a list has no room for more. */
export const periodsCount = (v: readonly Period[]): string => (v.length === 1 ? "1 period" : `${v.length} periods`);

/** The same days without their times, for a property whose periods are whole days from now on. */
export const withoutTimes = (v: readonly Period[]): Period[] => v.map(({ start: _s, end: _e, ...p }) => p);
/** The period a new row starts with: the day after the last one entered, or today. */
export const nextPeriod = (v: readonly Period[], today: string): Period => { const day = v.length ? addDays(v[v.length - 1].to, 1) : today; return { from: day, to: day }; };
/** A period with one of its parts changed, and the others brought along where they no longer fit: the last day never before the first, on one day no end before its start. */
export function withPart(p: Period, part: Partial<Period>): Period {
  const n: Period = { ...p, ...part };
  if (n.to < n.from) { if ("to" in part) n.from = n.to; else n.to = n.from; }
  if (n.from === n.to && n.start && n.end && n.end <= n.start) { if ("end" in part) delete n.start; else delete n.end; }
  for (const k of ["start", "end", "note"] as const) if (!n[k]) delete n[k];
  return n;
}
/** The first day of a small calendar over the periods: the Monday of the first one that is not over, else of the last one. */
export function periodsFrom(v: readonly Period[], today: string): string {
  const all = inOrder(v), at = all.find((p) => p.to >= today) ?? all[all.length - 1], day = at ? (at.from < today && at.to >= today ? today : at.from) : today;
  return addDays(day, -weekdayOf(day));
}
/** The period a day lies in, if any. */
export const periodOn = (v: readonly Period[], day: string): Period | undefined => v.find((p) => p.from <= day && day <= p.to);
