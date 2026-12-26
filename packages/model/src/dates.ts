/**
 * Dates and times as every client reads and shows them (#620): a day is YYYY-MM-DD, a time of day HH:MM, neither
 * has a time zone. Fixed film conventions, no setting: weeks start on Monday, 24 hours, "Tue 22 Dec 2026". The
 * pickers of the Studio and of the phone (docs/design.md, "Dates and times") are drawn from these functions.
 */

/** Monday first. */
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

const pad = (n: number, to = 2) => String(n).padStart(to, "0");
const parts = (date: string) => date.split("-").map(Number) as [number, number, number];
/** The day `d` of a month, both counted on over the year's and the month's end (32 December is 1 January). */
const day = (y: number, m: number, d: number): string => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);

// ---------- Days ----------

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day as YYYY-MM-DD. */
export function isDate(v: unknown): v is string {
  if (typeof v !== "string" || !DATE.test(v)) return false;
  const [y, m, d] = parts(v);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Today on this device, as YYYY-MM-DD (the local day, not UTC's). */
export const localDate = (at = new Date()): string => `${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

/** Adds days to a YYYY-MM-DD date. */
export const addDays = (date: string, n: number): string => { const [y, m, d] = parts(date); return day(y, m, d + n); };

/** Adds months; a day the other month does not have becomes its last one (31 January and a month: 28 February). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = parts(date);
  const last = parts(day(y, m + n + 1, 0))[2];
  return day(y, m + n, Math.min(d, last));
}

/** Monday 0 to Sunday 6. */
export const weekdayOf = (date: string): number => { const [y, m, d] = parts(date); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; };

/** A day as it is shown, always with its year: "Tue 22 Dec 2026"; long, for a screen reader: "Tuesday 22 December 2026". */
export function showDate(date: string, long = false): string {
  const [y, m, d] = parts(date), wd = WEEKDAYS[weekdayOf(date)], mo = MONTHS[m - 1];
  return long ? `${wd} ${d} ${mo} ${y}` : `${wd.slice(0, 3)} ${d} ${mo.slice(0, 3)} ${y}`;
}

/** The six weeks a calendar shows for a date's month, Monday first: always six, so it never changes its height. */
export function calendarWeeks(date: string): string[][] {
  const first = `${date.slice(0, 8)}01`, start = addDays(first, -weekdayOf(first));
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
}

/** Whether a day or a time lies within its limits (both inclusive; either may be missing). */
export const inRange = (v: string, min?: string, max?: string): boolean => !(min && v < min) && !(max && v > max);

/** A name typed short or whole, from three letters on: "dec", "sept", "december". */
const named = (names: readonly string[], t: string) => (t.length < 3 ? -1 : names.findIndex((n) => n.toLowerCase().startsWith(t)));

/**
 * A day as a person types it: 2026-12-22, 22.12.2026, 22.12., 22/12, 22 dec, today, tomorrow, yesterday, +3, and
 * what `showDate` shows (the weekday is passed over: changing the 22 to a 23 must not need another weekday too).
 * Without a year it is the next such day from today on: a shoot is planned ahead, so "5 jan" at Christmas is next
 * January. Null when it is no day.
 */
export function readDate(text: string, today: string): string | null {
  const t = text.trim().toLowerCase();
  if (t === "today") return today;
  if (t === "tomorrow") return addDays(today, 1);
  if (t === "yesterday") return addDays(today, -1);
  let m = /^([+-])\s?(\d{1,4})$/.exec(t);
  if (m) return addDays(today, Number(m[1] + m[2]));
  const real = (y: number, mo: number, d: number) => { const s = `${pad(y, 4)}-${pad(mo)}-${pad(d)}`; return isDate(s) ? s : null; };
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return real(+m[1], +m[2], +m[3]);

  let d: number, mo: number, year: string | undefined;
  if ((m = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}|\d{2})?)?$/.exec(t))) { d = +m[1]; mo = +m[2]; year = m[3]; }
  else if ((m = /^(?:([a-z]+)\.?,?\s+)?(\d{1,2})\.?\s*([a-z]+)\.?(?:\s+(\d{4}|\d{2}))?$/.exec(t))) {
    if (m[1] && named(WEEKDAYS, m[1]) < 0) return null;
    d = +m[2]; mo = named(MONTHS, m[3]) + 1; year = m[4];
  } else return null;
  if (year) return real(year.length === 2 ? 2000 + +year : +year, mo, d);
  // 29 February may be up to eight years away.
  for (let y = parts(today)[0], end = y + 8; y <= end; y++) { const s = real(y, mo, d); if (s && s >= today) return s; }
  return null;
}

// ---------- Times of day ----------

/** A time of day as HH:MM, 00:00 to 23:59. */
export const isClock = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Now on this device, as HH:MM. */
export const localTime = (at = new Date()): string => `${pad(at.getHours())}:${pad(at.getMinutes())}`;

/** A moment (an ISO timestamp) as it is shown, in the device's time zone: "Tue 22 Dec 2026, 13:40". What is no moment is shown as it is. */
export function showMoment(iso: string): string {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? iso : `${showDate(localDate(at))}, ${localTime(at)}`;
}

/** A time as a person types it, as HH:MM: 10, 1000, 10:30, 7.15, 730. Null when it is no time. */
export function readTime(text: string): string | null {
  const m = /^(\d{1,2})(?:[:.h]|[:.h]?(\d{2}))?$/.exec(text.trim().toLowerCase());
  if (!m) return null;
  const s = `${pad(+m[1])}:${m[2] ?? "00"}`;
  return isClock(s) ? s : null;
}

/** HH:MM (or as it is typed) as minutes of the day; null when it is not a time. */
export function parseClock(v: string): number | null {
  const t = readTime(v);
  return t === null ? null : Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
}

/** Minutes of the day as HH:MM. */
export const fmtMin = (min: number): string => { const m = Math.floor(min); return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };

/** Minutes as a time of day, over midnight. */
export const clockOf = (min: number): string => fmtMin(((min % 1440) + 1440) % 1440);

/** A time some minutes later or earlier, over midnight. */
export const addMinutes = (time: string, n: number): string => clockOf(parseClock(time)! + n);

/**
 * What the hour and the minute column of a time picker offer: every hour, and the minutes in steps. `can` says
 * whether any minute offered in that hour, or that minute in the hour chosen, lies within the limits.
 */
export function timeColumns(hour: number, step: number, min?: string, max?: string): { hours: { n: number; can: boolean }[]; minutes: { n: number; can: boolean }[] } {
  const by = Math.min(60, Math.max(1, Math.round(step)));
  const minutes = Array.from({ length: Math.ceil(60 / by) }, (_, i) => i * by);
  const ok = (h: number, m: number) => inRange(clockOf(h * 60 + m), min, max);
  return {
    hours: Array.from({ length: 24 }, (_, n) => ({ n, can: minutes.some((m) => ok(n, m)) })),
    minutes: minutes.map((n) => ({ n, can: ok(hour, n) })),
  };
}

/** The time after an hour is picked: its minutes stay, unless they fall outside the limits; then the nearest one offered that does not. */
export function withHour(time: string, hour: number, step: number, min?: string, max?: string): string {
  const at = `${pad(hour)}:${time.slice(3)}`;
  if (inRange(at, min, max)) return at;
  const near = timeColumns(hour, step, min, max).minutes.filter((m) => m.can).sort((a, b) => Math.abs(a.n - +time.slice(3)) - Math.abs(b.n - +time.slice(3)))[0];
  return near ? `${pad(hour)}:${pad(near.n)}` : at;
}
