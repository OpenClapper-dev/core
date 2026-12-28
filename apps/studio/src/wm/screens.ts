/**
 * Where an extra OS window stood, and where it goes when it opens again (#567). Pure, tested in screens.test.ts. A place
 * is kept with the monitor it was on, so it is found again when the monitors are arranged differently; Chrome tells a
 * page about monitors, and lets it place a window on another one, only with its permission (osWindows.ts).
 */
export interface Box { x: number; y: number; w: number; h: number }
/** A monitor: what it is called, where it lies among the others, and the part of it a window may take. */
export interface Monitor { label: string; left: number; top: number; width: number; height: number; availLeft: number; availTop: number; availWidth: number; availHeight: number }
/** The window's corner on the screen and the size of its page, with the monitor it was on where that is known. */
export interface Place extends Box { on?: { label: string; left: number; top: number; width: number; height: number } }

const overlap = (b: Box, m: Monitor) => Math.max(0, Math.min(b.x + b.w, m.left + m.width) - Math.max(b.x, m.left)) * Math.max(0, Math.min(b.y + b.h, m.top + m.height) - Math.max(b.y, m.top));
/** The monitor most of a window is on, if any. */
export const monitorOf = (b: Box, all: readonly Monitor[]): Monitor | undefined => all.map((m) => ({ m, a: overlap(b, m) })).filter((x) => x.a > 0).sort((p, q) => q.a - p.a)[0]?.m;

/** A window's place as it is kept. */
export function kept(b: Box, all: readonly Monitor[]): Place {
  const m = monitorOf(b, all);
  return { x: b.x, y: b.y, w: b.w, h: b.h, ...(m ? { on: { label: m.label, left: m.left, top: m.top, width: m.width, height: m.height } } : {}) };
}
export const sameSpot = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
export const samePlace = (a: Place | undefined, b: Place) => !!a && sameSpot(a, b) && a.on?.label === b.on?.label;

const within = (v: number, from: number, to: number) => Math.max(from, Math.min(v, to));
/**
 * Where a kept place is now. The monitor it was on is known again by its name and size, wherever it stands; else the one
 * that lies there; a window whose monitor is not connected goes to the one of the main window. Without a list of
 * monitors the place counts as it is.
 */
export function placeNow(p: Place, all: readonly Monitor[], main: Monitor | undefined): Box {
  if (!all.length) return { x: p.x, y: p.y, w: p.w, h: p.h };
  const known = p.on && all.filter((m) => m.label === p.on!.label && m.width === p.on!.width && m.height === p.on!.height);
  const same = known?.find((m) => m.left === p.on!.left && m.top === p.on!.top) ?? (p.on?.label ? known?.[0] : undefined);
  const m = same ?? monitorOf(p, all) ?? main ?? all[0];
  // Its place on that monitor; one that was on a monitor that is gone keeps its place relative to the edge.
  const dx = p.x - (p.on?.left ?? m.left), dy = p.y - (p.on?.top ?? m.top);
  const x = same || !p.on ? m.left + dx : monitorOf(p, all) ? p.x : m.left + dx, y = same || !p.on ? m.top + dy : monitorOf(p, all) ? p.y : m.top + dy;
  const w = Math.min(p.w, m.availWidth), h = Math.min(p.h, m.availHeight);
  return { x: Math.round(within(x, m.availLeft, m.availLeft + m.availWidth - w)), y: Math.round(within(y, m.availTop, m.availTop + m.availHeight - h)), w, h };
}
