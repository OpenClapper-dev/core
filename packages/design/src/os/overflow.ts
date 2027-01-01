// The taskbar with more windows than room (#735): names shrink, then icons, then as many as fit beside "»" and the rest
// in its list. Pure, from sizes alone, so no step depends on what the one before drew and nothing flickers between two.

/** How a taskbar deals with more windows than room; every one is a setting of the Studio (docs/features/desktop.md). */
export interface TaskbarRule {
  /** Names on the windows' buttons: until the bar is full (they shrink, then icons), always (they shrink, then the list), never. */
  names: "room" | "always" | "never";
  /** The narrowest a button with a name gets, in px. */
  nameMin: number;
  /** One button for all windows of an app: never, once the bar is full, always. */
  combine: "never" | "full" | "always";
  /** Which windows go into the list first: the least recently used, those opened first, those at the bar's end. */
  first: "used" | "opened" | "end";
  /** The active window always has a button in the bar. */
  keepActive: boolean;
  /** Among icons the active window keeps its name. */
  activeName: boolean;
  /** Pinned apps and files go into the list when not even the active window has room, or only when "»" itself has none. */
  pins: "last" | "never";
  /** Where "»" stands among the windows' buttons, and how it says how many are behind it. */
  more: "end" | "start";
  count: "corner" | "text" | "none";
  /** The list's rows under their apps' names, in place of the bar's order. */
  headings: boolean;
}
export const TASKBAR_RULE: TaskbarRule = { names: "room", nameMin: 88, combine: "never", first: "used", keepActive: true, activeName: false, pins: "last", more: "end", count: "corner", headings: false };

/** What the rule needs to know of a window. */
export interface TaskLike { id: string; /** Windows of one app share it. */ app?: string; active?: boolean; /** Larger: used later. */ used?: number; /** Larger: opened later. */ opened?: number }

/** An icon button, what a separator takes, the gap between two things, "»" with its count beside it, an active window's name among icons (os.css: `.oc-task`, `.oc-taskbar__sep`, `.oc-task--one`). */
export const ICON = 32, GAP = 2, MORE_TEXT = 56, ONE_NAMED = 140;
const SEP = 9;
/** How wide `k` buttons of `w` stand in a row. */
const row = (k: number, w: number) => k * w + Math.max(0, k - 1) * GAP;
const moreOf = (rule: TaskbarRule, upright: boolean) => (rule.count === "text" && !upright ? MORE_TEXT : ICON);

/** The windows by button: each for itself, or those of one app together, where the first of them stands. */
export function unitsOf<T extends TaskLike>(tasks: readonly T[], combined: boolean): T[][] {
  if (!combined) return tasks.map((t) => [t]);
  const apps = new Map<string, T[]>();
  for (const t of tasks) { const k = t.app ?? t.id, u = apps.get(k); if (u) u.push(t); else apps.set(k, [t]); }
  return [...apps.values()];
}

export interface Fit { named: boolean; shown: number; activeNamed: boolean }
/** How `n` buttons stand in `avail` px along the bar. `more`: "»" is there whatever happens, since pins are behind it. A bar at the side has no names. */
export function fit(avail: number, n: number, rule: TaskbarRule, upright: boolean, more = false): Fit {
  const list = moreOf(rule, upright), all = avail - (more ? list + GAP : 0), named = !upright && rule.names !== "never";
  const beside = (w: number, extra = 0) => Math.max(0, Math.min(n, Math.floor((avail - extra - list) / (w + GAP))));
  if (named && row(n, rule.nameMin) <= all) return { named: true, shown: n, activeNamed: false };
  if (named && rule.names === "always" && beside(rule.nameMin)) return { named: true, shown: beside(rule.nameMin), activeNamed: false };
  for (const extra of !upright && rule.activeName ? [ONE_NAMED - ICON, 0] : [0]) {
    if (row(n, ICON) + extra <= all) return { named: false, shown: n, activeNamed: extra > 0 };
    if (beside(ICON, extra) || !extra) return { named: false, shown: beside(ICON, extra), activeNamed: extra > 0 };
  }
  return { named: false, shown: 0, activeNamed: false };
}

const latest = (u: readonly TaskLike[], by: "used" | "opened") => Math.max(...u.map((t) => t[by] ?? 0));
/** The `k` buttons that stay in the bar, in the bar's order. */
export function pick<T extends TaskLike>(units: T[][], k: number, rule: TaskbarRule): T[][] {
  if (k >= units.length) return units;
  const by = rule.first;
  let keep = by === "end" ? units.slice(0, k) : [...units].sort((a, b) => latest(b, by) - latest(a, by)).slice(0, k);
  const active = units.find((u) => u.some((t) => t.active));
  if (rule.keepActive && k > 0 && active && !keep.includes(active)) keep = [...keep.slice(0, k - 1), active];
  return units.filter((u) => keep.includes(u));
}

/** What a row of pins takes, with the line between the apps and the files and the one after them. */
const pinsRoom = (apps: number, files: number, windows: boolean) => (apps + files ? (apps + files) * (ICON + GAP) + (apps && files ? SEP + GAP : 0) + (windows ? SEP + GAP : 0) : 0);

export interface Arranged<T> extends Fit {
  /** The buttons in the bar: a window each, or several windows of one app. */
  bar: T[][];
  /** The windows behind "»", in the bar's order. */
  rest: T[];
  /** How many pinned apps and files have a button; the others are behind "»", too. */
  apps: number; files: number;
  /** Not even the least has room: the system area must give up its words. */
  tight: boolean;
}
/** The whole bar: `room` is what is left along it for the pins and the windows. Pins give way from the end, the files before the apps. */
export function arrange<T extends TaskLike>(room: number, tasks: readonly T[], pins: { apps: number; files: number }, rule: TaskbarRule, upright: boolean): Arranged<T> {
  const n = tasks.length, all = pins.apps + pins.files, list = moreOf(rule, upright), some = n > 0;
  // The least the windows need: the active one and "»", or "»" alone where pins are not to give way for a window.
  const least = (folded: boolean) => (!some ? (folded ? list : 0) : rule.pins === "never" ? (n > 1 || folded ? list : ICON) : n > 1 || folded ? ICON + GAP + list : ICON);
  let p = all;
  const split = () => ({ files: Math.max(0, p - pins.apps), apps: Math.min(p, pins.apps) });
  const over = () => { const s = split(); return pinsRoom(s.apps, s.files, some || p < all) + least(p < all) > room; };
  while (p > 0 && over()) p--;
  const { apps, files } = split(), folded = p < all, left = room - pinsRoom(apps, files, some || folded), tight = over();
  const each = unitsOf(tasks, false), one = fit(left, each.length, rule, upright, folded);
  const full = one.shown < each.length || (!upright && rule.names === "room" && !one.named);
  const combined = rule.combine === "always" || (rule.combine === "full" && full);
  const units = combined ? unitsOf(tasks, true) : each, f = combined ? fit(left, units.length, rule, upright, folded) : one;
  const bar = pick(units, f.shown, rule), there = new Set(bar.flat().map((t) => t.id));
  return { ...f, bar, rest: tasks.filter((t) => !there.has(t.id)), apps, files, tight };
}

/**
 * The windows' order after the button `from` of the bar was put where `to` is: its windows stand right beside the first
 * window of that button, and what is behind "»" keeps its place.
 */
export function movedTasks<T extends TaskLike>(tasks: readonly T[], bar: readonly T[][], from: number, to: number): string[] {
  const own = bar[from].map((t) => t.id), rest = tasks.map((t) => t.id).filter((id) => !own.includes(id)), at = rest.indexOf(bar[to][0].id) + (to > from ? 1 : 0);
  return from === to ? tasks.map((t) => t.id) : [...rest.slice(0, at), ...own, ...rest.slice(at)];
}

/** The list's rows: in the bar's order, or those of one app together, the apps in the order they come. */
export const listed = <T extends TaskLike>(rest: readonly T[], headings: boolean): T[] => (headings ? unitsOf(rest, true).flat() : [...rest]);

/** The row a typed text goes to: the next one whose name starts with it, from the cursor on (one letter: after it); -1: none. */
export function typedTo(text: string, at: number, names: readonly string[]): number {
  const from = at + (text.length > 1 ? 0 : 1), n = names.length;
  for (let i = 0; i < n; i++) { const k = (from + i) % n; if (names[k].toLowerCase().startsWith(text)) return k; }
  return -1;
}
