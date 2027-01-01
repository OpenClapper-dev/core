import { useEffect, useState } from "preact/hooks";

/**
 * The window manager (epic #72): a module store in the settings.ts idiom holding every open
 * window, the z-order, the snap preview, the desks (virtual desktops: each window belongs to one;
 * the desktop icons are shared by all) and their surfaces (#567: the Studio's own page and any number
 * of extra OS windows, each a piece of the desk with windows of its own). Pure logic — no DOM, no registry
 * import — so wm.test.ts can run it under node --test; sizes and singleton flags arrive with each
 * `open()` call (the registry's `launch()` fills them in).
 */

import type { Place } from "./screens.ts";

export interface Size { w: number; h: number }
export interface Rect { x: number; y: number; w: number; h: number }
/** The file/resource a window shows; part of the dedupe key, so one window per resource. */
export interface ResourceRef { type: string; id: string }
export type SnapHalf = "left" | "right";
export type WinMode = "normal" | "max" | "snapped" | "min";
export type SnapZone = SnapHalf | "max";
/** The surface of every desk that is the Studio's own page. */
export const MAIN = "main";

/** A virtual desktop: its own windows, focus and side-by-side split. */
export interface Desk {
  id: string;
  name: string;
  /** The left share while two windows are snapped side by side (0.2..0.8), on its main surface. */
  split?: number;
  /** The window that had focus when this desktop (its main surface) was left. */
  focusedId?: string | null;
}

/**
 * An extra OS window of a desk: a second piece of it, with windows that float, snap and overlap as on the main one. It
 * is there also while no OS window shows it (another desk, a reload): its windows wait on it.
 */
export interface Surface {
  id: string;
  desk: string;
  /** Its number in its name, from 2. */
  n: number;
  /** The room for windows, without the taskbar, as it was last. */
  size: Size;
  split?: number;
  focusedId?: string | null;
  /** Where its OS window stood last (screens.ts). */
  place?: Place;
}

export interface Win {
  id: string;
  app: string;
  /** The desktop it sits on. */
  desk: string;
  /** The surface of that desktop: MAIN, or an extra one's id. */
  surface: string;
  resource: ResourceRef | null;
  title: string;
  /** Normal-mode geometry. Snapping and maximizing never touch it, so restore is free. */
  bounds: Rect;
  min: Size;
  z: number;
  /** The z it was opened with: of two windows the later one has the larger. */
  opened?: number;
  mode: WinMode;
  /** Which half, while mode is "snapped". */
  snap?: SnapHalf;
  /** Where a minimized window returns to. */
  wasMode?: Exclude<WinMode, "min">;
  /** Launch-intent state for the app (e.g. the shot list behind ←/→). Not persisted. */
  state?: unknown;
  /** Bumped when an open() re-targets this window with new state, so the app can react. */
  stateSeq?: number;
  /** The hash this window shows in the URL while focused (set by the app via replaceRoute). */
  route?: string;
  /** A dock panel of another window, detached: that window's id and the panel's. It has no life of its own. */
  panel?: { of: string; id: string };
  /** A panel whose window does not draw it now (a start screen, another mode): not to be seen anywhere until it does. Not persisted. */
  off?: boolean;
  /** What goes on in it that the title bar and the taskbar show as a dot on its icon, in words ("Drives the lights"). Not persisted. */
  mark?: string;
}

export interface OpenIntent {
  app: string;
  resource?: ResourceRef | null;
  title: string;
  /** One window for the whole app (no resource in the dedupe key). */
  singleton?: boolean;
  /** Several windows without a resource may be open (Files): such an open always makes a new one. */
  multi?: boolean;
  size?: Size;
  minSize?: Size;
  bounds?: Rect;
  state?: unknown;
}

const MIN_DEFAULT: Size = { w: 360, h: 240 };
const SIZE_DEFAULT: Size = { w: 920, h: 640 };
/** At least this much of a window must stay on-screen (grabbable). */
const KEEP = 48;
/** Title-bar height; the bar may never leave the desktop vertically. */
const BAR = 36;

let windows: Win[] = [];
let zTop = 0;
let focused: string | null = null;
let preview: { zone: SnapZone; surface: string } | null = null;
const firstDesk = (): Desk => ({ id: crypto.randomUUID(), name: "Desktop 1" });
let desks: Desk[] = [firstDesk()];
let active = desks[0].id;
let surfaces: Surface[] = [];
/** The extra surfaces that stand in an OS window now. */
let shown: ReadonlySet<string> = new Set();
/** The surface in use: what is opened goes there, and `focused` is a window of it. */
let front = MAIN;
/** The windows of each surface of the active desktop, cached until the windows or the desktop change. */
let here = new Map<string, Win[]>();
let hereOf: { windows: Win[]; active: string } | null = null;
const onHere = (surface = front): Win[] => {
  if (!hereOf || hereOf.windows !== windows || hereOf.active !== active) { here = new Map(); hereOf = { windows, active }; }
  let list = here.get(surface);
  if (!list) here.set(surface, list = windows.filter((w) => w.desk === active && w.surface === surface && !w.off));
  return list;
};
/** The main surface's area (without the taskbar); Shell keeps it current via a ResizeObserver. An extra one keeps its own. */
let viewport: Size = { w: 1280, h: 768 };
const sizeOf = (surface: string): Size => (surface === MAIN ? viewport : surfaces.find((s) => s.id === surface)?.size ?? viewport);
/** What a surface remembers: the active desktop's own record for the main one. */
const recordOf = (surface: string): { split?: number; focusedId?: string | null } | undefined => (surface === MAIN ? desks.find((d) => d.id === active) : surfaces.find((s) => s.id === surface));
function remember(surface: string, p: { split?: number; focusedId?: string | null; size?: Size }) {
  if (surface === MAIN) desks = desks.map((d) => (d.id === active ? { ...d, ...p } : d));
  else surfaces = surfaces.map((s) => (s.id === surface ? { ...s, ...p } : s));
}

const listeners = new Set<() => void>();
function notify() { for (const cb of listeners) cb(); }
export function subscribe(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }
const closeListeners = new Set<(w: Win) => void>();
/** Called with a window as it is closed (not when a project switch replaces them all): the shell draws its fade-out. */
export function onClose(cb: (w: Win) => void): () => void { closeListeners.add(cb); return () => { closeListeners.delete(cb); }; }

const deskListeners = new Set<() => void>();
/** Called as soon as another desktop is the active one, before anybody else hears of it: its extra OS windows are opened there, while Chrome still counts it as the click that did it. */
export function onDesk(cb: () => void): () => void { deskListeners.add(cb); return () => { deskListeners.delete(cb); }; }

/** The active desktop's windows on a surface, the one in use by default (what the taskbar, cycling and Show desktop work on). */
export const getWindows = (surface = front) => onHere(surface);
/** Every window of every desktop (the shell keeps them all mounted; the task view shows them). */
export const getAllWindows = () => windows;
export const getDesks = () => desks;
export const getActiveDesk = () => active;
export const getFocusedId = () => focused;
/** The surface in use. */
export const getFront = () => front;
export const getSnapPreview = (surface = front) => (preview?.surface === surface ? preview.zone : null);
export const getViewport = (surface = front) => sizeOf(surface);
/** The focused window of the main surface: what the address bar shows, also while an extra OS window is in use. */
export const getMainFocused = (): string | null => (front === MAIN ? focused : recordOf(MAIN)?.focusedId ?? null);

export function setViewport(s: Size, surface = MAIN) {
  const was = sizeOf(surface);
  if ((s.w === was.w && s.h === was.h) || (surface !== MAIN && !surfaces.some((x) => x.id === surface))) return;
  if (surface === MAIN) viewport = s; else remember(surface, { size: s });
  windows = windows.map((w) => (w.surface === surface ? { ...w, bounds: clampBounds(w.bounds, w.min, surface) } : w));
  notify();
}

export function clampBounds(r: Rect, min: Size, surface = MAIN): Rect {
  const viewport = sizeOf(surface), w = Math.min(Math.max(r.w, min.w), viewport.w);
  const h = Math.min(Math.max(r.h, min.h), viewport.h);
  const x = Math.round(Math.min(Math.max(r.x, KEEP - w), viewport.w - KEEP));
  const y = Math.round(Math.min(Math.max(r.y, 0), Math.max(0, viewport.h - BAR)));
  return { x, y, w: Math.round(w), h: Math.round(h) };
}

/**
 * Singleton apps: one window, whatever it shows. Per-resource apps: one window per resource, plus
 * one resource-less window (the app's list/picker), unless the app is `multi`.
 */
const dedupeKey = (app: string, resource: ResourceRef | null | undefined, singleton: boolean | undefined) =>
  !singleton && resource ? `${app}:${resource.type}:${resource.id}` : app;

/** Cascade placement so new windows don't stack exactly. */
function place(size: Size, surface = front): Rect {
  const step = 32, viewport = sizeOf(surface);
  const n = onHere(surface).length % 10;
  const w = Math.min(size.w, viewport.w - 16);
  const h = Math.min(size.h, viewport.h - 16);
  return { x: Math.min(40 + n * step, Math.max(8, viewport.w - w - 8)), y: Math.min(32 + n * step, Math.max(8, viewport.h - h - 8)), w, h };
}

/**
 * Open a window, or focus the existing one for the same app+resource (one window per resource —
 * do not relax this before per-resource stores exist, see docs/known-issues.md). A `multi` app opened
 * without a resource gets a new window each time: it keeps no copy of what it lists (#594). Returns the id.
 */
export function open(intent: OpenIntent): string {
  const key = dedupeKey(intent.app, intent.resource, intent.singleton);
  // One window per resource across every desktop: a hit elsewhere switches there (focus does).
  const existing = intent.multi && !intent.resource ? undefined : windows.find((w) => !w.panel && dedupeKey(w.app, w.resource, intent.singleton) === key);
  if (existing) {
    if (intent.state !== undefined) patch(existing.id, { state: intent.state, stateSeq: (existing.stateSeq ?? 0) + 1 });
    focus(existing.id);
    return existing.id;
  }
  const min = intent.minSize ?? MIN_DEFAULT;
  const bounds = clampBounds(intent.bounds ?? place(intent.size ?? SIZE_DEFAULT), min, front);
  const win: Win = { id: crypto.randomUUID(), app: intent.app, desk: active, surface: front, resource: intent.resource ?? null, title: intent.title, bounds, min, z: ++zTop, opened: zTop, mode: "normal", state: intent.state };
  windows = [...windows, win];
  focused = win.id;
  notify();
  return win.id;
}

function patch(id: string, p: Partial<Win>) {
  windows = windows.map((w) => (w.id === id ? { ...w, ...p } : w));
}

/** A window over all others of its surface, and its detached panels there over it: it never covers them. */
function lift(id: string) {
  const w = windows.find((x) => x.id === id);
  patch(id, { z: ++zTop });
  for (const p of windows.filter((x) => x.panel?.of === id && x.surface === w?.surface).sort((a, b) => a.z - b.z)) patch(p.id, { z: ++zTop });
}

export function focus(id: string) {
  const w = windows.find((x) => x.id === id);
  if (!w) return;
  if (w.desk !== active) leaveFor(w.desk);
  // Asked for, and no OS window shows its surface: it comes to where it was asked.
  if (!isShown(w.surface)) patch(id, { surface: front, bounds: clampBounds(w.bounds, w.min, front) });
  else turnTo(w.surface);
  lift(id);
  if (w.mode === "min") patch(id, { mode: w.wasMode ?? "normal", wasMode: undefined });
  focused = id;
  notify();
}

/** The visible window with the highest z of the surface in use, if any. */
const topmost = () => onHere().filter((w) => w.mode !== "min").sort((a, b) => b.z - a.z)[0] ?? null;

export function close(id: string) {
  const gone = windows.find((w) => w.id === id);
  if (!gone) return;
  // Its detached panels go with it.
  const all = windows.filter((w) => w.id === id || w.panel?.of === id), had = all.some((w) => w.id === focused);
  windows = windows.filter((w) => !all.includes(w));
  for (const cb of closeListeners) for (const w of all) cb(w);
  if (had) focused = topmost()?.id ?? null;
  notify();
}

/** The window a window belongs to: a detached panel's own, else itself. */
export const ownerOf = (id: string | null): string | null => (id && windows.find((w) => w.id === id)?.panel?.of) || id;
const PANEL_MIN: Size = { w: 200, h: 96 };
/** Detach a dock panel of a window: a floating window of its own, on a surface of that window's desktop, at a place there or beside its window. */
export function openPanel(of: string, panel: { id: string; title: string }, size: Size, at?: { surface: string; x: number; y: number }): string | null {
  const owner = windows.find((w) => w.id === of), there = windows.find((w) => w.panel?.of === of && w.panel.id === panel.id);
  if (!owner) return null;
  if (there) { focus(there.id); return there.id; }
  const surface = at?.surface ?? owner.surface;
  const spot = at ?? { x: owner.bounds.x + 48, y: owner.bounds.y + 64 };
  const win: Win = { id: crypto.randomUUID(), app: owner.app, desk: owner.desk, surface, resource: null, title: `${panel.title} – ${owner.title}`, panel: { of, id: panel.id }, min: PANEL_MIN, mode: "normal", z: ++zTop, opened: zTop, bounds: clampBounds({ x: spot.x, y: spot.y, ...size }, PANEL_MIN, surface) };
  windows = [...windows, win];
  if (surface === front || !isShown(surface)) focused = win.id; else { turnTo(surface); focused = win.id; }
  notify();
  return win.id;
}
/** Whether a detached panel is drawn by its window now. */
export function setOff(id: string, off: boolean) {
  const w = windows.find((x) => x.id === id);
  if (!w || !!w.off === off) return;
  patch(id, { off });
  if (off && focused === id) focused = topmost()?.id ?? null;
  notify();
}

export function minimize(id: string) {
  const w = windows.find((x) => x.id === id);
  if (!w || w.mode === "min") return;
  patch(id, { mode: "min", wasMode: w.mode });
  if (focused === id) focused = topmost()?.id ?? null;
  notify();
}

/** A minimised window as it was, without the focus: from the task manager, on any desktop. */
export function restore(id: string) {
  const w = windows.find((x) => x.id === id);
  if (w?.mode !== "min") return;
  patch(id, { mode: w.wasMode ?? "normal", wasMode: undefined });
  notify();
}

export function toggleMax(id: string) {
  const w = windows.find((x) => x.id === id);
  if (!w) return;
  patch(id, w.mode === "max" ? { mode: "normal", snap: undefined } : { mode: "max", snap: undefined });
  if (w.mode !== "max") lift(id);
  focused = id;
  notify();
}

/** Snap to a half, or back to normal with `null`; bounds stay untouched either way. */
export function setSnap(id: string, half: SnapHalf | null) {
  const w = windows.find((x) => x.id === id);
  if (!w) return;
  patch(id, half ? { mode: "snapped", snap: half } : { mode: "normal", snap: undefined });
  if (half) { lift(id); focused = id; }
  notify();
}

/** Commit geometry (drag/resize end, or a mid-drag restore from max/snapped). */
export function setBounds(id: string, r: Rect, mode: "normal" | "keep" = "keep") {
  const w = windows.find((x) => x.id === id);
  if (!w) return;
  patch(id, { bounds: clampBounds(r, w.min, w.surface), ...(mode === "normal" ? { mode: "normal" as const, snap: undefined } : null) });
  notify();
}

/** The app's current URL hash (written to the address bar while the window is focused). */
export function setRoute(id: string, route: string) {
  const w = windows.find((x) => x.id === id);
  if (!w || w.route === route) return;
  patch(id, { route });
  notify();
}

/**
 * In-window navigation to another resource (a timeline picked from the list). When another window
 * already shows it, that one is focused instead (one window per resource) and false is returned.
 */
export function setResource(id: string, resource: ResourceRef | null): boolean {
  const w = windows.find((x) => x.id === id);
  if (!w) return false;
  const other = resource && windows.find((x) => x.id !== id && !x.panel && x.app === w.app && x.resource?.type === resource.type && x.resource.id === resource.id);
  if (other) { focus(other.id); return false; }
  patch(id, { resource });
  notify();
  return true;
}

/** The taskbar's buttons in another order: the windows of `ids` stand in it so, among themselves; the others keep their places. */
export function reorder(ids: readonly string[]) {
  const named = new Set(ids), mine = new Map(windows.map((w) => [w.id, w])), next = ids.flatMap((id) => mine.get(id) ?? []);
  if (next.length !== named.size) return;
  let i = 0;
  windows = windows.map((w) => (named.has(w.id) ? next[i++] : w));
  notify();
}

/** Nothing focused: the desktop itself has focus (the URL shows #/). */
export function focusDesktop() {
  if (focused === null) return;
  focused = null;
  notify();
}

/** Show desktop: minimize every window of the surface in use (again: bring them back). */
export function toggleDesktop() {
  const mine = new Set(onHere()), visible = onHere().filter((w) => w.mode !== "min");
  if (visible.length) {
    windows = windows.map((w) => (!mine.has(w) || w.mode === "min" ? w : { ...w, mode: "min" as const, wasMode: w.mode as Exclude<WinMode, "min"> }));
    focused = null;
  } else {
    windows = windows.map((w) => (!mine.has(w) ? w : { ...w, mode: w.wasMode ?? "normal", wasMode: undefined }));
    focused = topmost()?.id ?? null;
  }
  notify();
}

export function setTitle(id: string, title: string) {
  const w = windows.find((x) => x.id === id);
  if (!w || w.title === title) return;
  patch(id, { title });
  notify();
}

/** Marks a window, or takes the mark away (null). */
export function setMark(id: string, mark: string | null) {
  const w = windows.find((x) => x.id === id);
  if (!w || (w.mark ?? null) === mark) return;
  patch(id, { mark: mark ?? undefined });
  notify();
}

/** Move focus through the windows in z-order (Ctrl+` later); restores a minimized stop. */
export function cycle(dir: 1 | -1 = 1) {
  if (onHere().length === 0) return;
  const order = [...onHere()].sort((a, b) => a.z - b.z);
  const i = order.findIndex((w) => w.id === focused);
  const next = order[(i + dir + order.length) % order.length];
  if (next) focus(next.id);
}

export function setSnapPreview(zone: SnapZone | null, surface = front) {
  if (zone === (preview?.zone ?? null) && (!zone || preview?.surface === surface)) return;
  preview = zone && { zone, surface };
  notify();
}

// ---------- Surfaces (extra OS windows, #567) ----------

/** The active desktop's extra surfaces, shown or not. */
let extras: Surface[] = [], extrasOf: { surfaces: Surface[]; active: string } | null = null;
export const getSurfaces = (): Surface[] => {
  if (extrasOf?.surfaces !== surfaces || extrasOf.active !== active) { extras = surfaces.filter((s) => s.desk === active); extrasOf = { surfaces, active }; }
  return extras;
};
/** The extra surfaces of every desktop. */
export const getAllSurfaces = (): readonly Surface[] => surfaces;
/** Any surface, whichever desktop it is of. */
export const getSurface = (id: string) => surfaces.find((s) => s.id === id);
export const getShown = () => shown;
/** Whether a surface of the active desktop can be seen. */
export const isShown = (surface: string) => surface === MAIN || (shown.has(surface) && surfaces.some((s) => s.id === surface && s.desk === active));
export const surfaceName = (surface: string) => (surface === MAIN ? "Main window" : `OS window ${surfaces.find((s) => s.id === surface)?.n ?? ""}`);

/** Turn to a surface: the window that had the focus there has it again. */
function turnTo(surface: string) {
  if (surface === front || !isShown(surface)) return;
  remember(front, { focusedId: focused });
  front = surface;
  const back = recordOf(surface)?.focusedId;
  focused = onHere().find((w) => w.id === back && w.mode !== "min")?.id ?? topmost()?.id ?? null;
}
/** The person turned to that OS window. */
export function enterSurface(surface: string) {
  if (surface === front || !isShown(surface)) return;
  turnTo(surface);
  notify();
}
/** A new, empty surface of the active desktop; whoever makes it opens its OS window. Returns its id. */
export function addSurface(size: Size): string {
  const taken = new Set(getSurfaces().map((s) => s.n));
  let n = 2;
  while (taken.has(n)) n++;
  const s: Surface = { id: crypto.randomUUID(), desk: active, n, size };
  surfaces = [...surfaces, s];
  notify();
  return s.id;
}
/** Where the OS window of a surface stands. */
export function setPlace(surface: string, place: Place) {
  if (!surfaces.some((s) => s.id === surface)) return;
  surfaces = surfaces.map((s) => (s.id === surface ? { ...s, place } : s));
  notify();
}
/** Whether an OS window shows the surface now. */
export function setShown(surface: string, on: boolean) {
  if (shown.has(surface) === on) return;
  if (!on && front === surface) turnTo(MAIN);
  const next = new Set(shown);
  if (on) next.add(surface); else next.delete(surface);
  shown = next;
  notify();
}
/** Take a surface away; its windows go to the main one of its desktop. */
export function removeSurface(surface: string) {
  if (!surfaces.some((s) => s.id === surface)) return;
  if (front === surface) turnTo(MAIN);
  windows = windows.map((w) => (w.surface === surface ? { ...w, surface: MAIN, bounds: clampBounds(w.bounds, w.min) } : w));
  surfaces = surfaces.filter((s) => s.id !== surface);
  if (shown.has(surface)) { const next = new Set(shown); next.delete(surface); shown = next; }
  // What was worked on last lies in front, also when it came from there.
  if (front === MAIN) focused = topmost()?.id ?? null;
  notify();
}
/**
 * Move a window to another surface of its desktop, to a place there or like a new one; it has the focus then, if it can be
 * seen. `quiet`: moved from afar (the task manager): what has the focus keeps it, and a minimised window stays so.
 */
export function moveToSurface(id: string, surface: string, at?: { x: number; y: number }, quiet = false) {
  const w = windows.find((x) => x.id === id);
  if (!w || w.surface === surface || (surface !== MAIN && !surfaces.some((s) => s.id === surface && s.desk === w.desk))) return;
  const bounds = clampBounds(at ? { ...w.bounds, ...at } : place({ w: w.bounds.w, h: w.bounds.h }, surface), w.min, surface);
  patch(id, { surface, bounds, ...(w.mode === "min" && !quiet ? { mode: w.wasMode ?? "normal", wasMode: undefined } : null) });
  if (focused === id) focused = topmost()?.id ?? null;
  if (!quiet && w.desk === active && isShown(surface)) focus(id); else notify();
}
/** A window comes to the surface in use, from any desktop, with the focus: one asks for it where one is, not to be taken to it. */
export function bringTo(id: string) {
  const w = windows.find((x) => x.id === id);
  if (!w || w.panel) return;
  if (w.desk !== active) moveToDesk(id, active);
  moveToSurface(id, front);
  focus(id);
}

// ---------- Desktops (virtual desktops, epic #90) ----------

/** Make `id` the active desktop, on its main surface, remembering what had focus on the one left. */
function leaveFor(id: string) {
  remember(front, { focusedId: focused });
  active = id;
  front = MAIN;
  const back = recordOf(MAIN)?.focusedId;
  focused = onHere().find((x) => x.id === back && x.mode !== "min")?.id ?? topmost()?.id ?? null;
  for (const cb of deskListeners) cb();
}

/** The next free "Desktop n" name. */
function freshName(): string {
  const taken = new Set(desks.map((w) => w.name.toLowerCase()));
  for (let n = desks.length + 1; ; n++) if (!taken.has(`desktop ${n}`)) return `Desktop ${n}`;
}

/** A new, empty desktop at the end; `go` switches to it. Returns its id. */
export function addDesk(opts: { name?: string; go?: boolean } = {}): string {
  const desk: Desk = { id: crypto.randomUUID(), name: opts.name?.trim() || freshName() };
  desks = [...desks, desk];
  if (opts.go) leaveFor(desk.id);
  notify();
  return desk.id;
}

/** Switch to a desktop by id, or step through them (+1/-1, wrapping). */
export function switchDesk(to: string | 1 | -1) {
  const i = desks.findIndex((w) => w.id === active);
  const id = typeof to === "string" ? to : desks[(i + to + desks.length) % desks.length].id;
  if (id === active || !desks.some((w) => w.id === id)) return;
  leaveFor(id);
  notify();
}

/** Remove a desktop (never the last one); its windows go to the neighbour before it (or after). */
export function removeDesk(id: string) {
  const i = desks.findIndex((w) => w.id === id);
  if (i < 0 || desks.length === 1) return;
  const heir = desks[i > 0 ? i - 1 : 1];
  const wasActive = active === id;
  if (wasActive) leaveFor(heir.id);
  // Its extra surfaces go with it: their windows come to the main one.
  windows = windows.map((w) => (w.desk === id ? { ...w, desk: heir.id, surface: MAIN, bounds: w.surface === MAIN ? w.bounds : clampBounds(w.bounds, w.min) } : w));
  surfaces = surfaces.filter((s) => s.desk !== id);
  desks = desks.filter((w) => w.id !== id);
  if (wasActive) focused = topmost()?.id ?? null;
  notify();
}

export function renameDesk(id: string, name: string) {
  const n = name.trim();
  if (!n) return;
  desks = desks.map((w) => (w.id === id ? { ...w, name: n.slice(0, 40) } : w));
  notify();
}

/** Move a window to another desktop's main surface ("new": a fresh desktop); the active one keeps its focus. */
export function moveToDesk(winId: string, to: string | "new") {
  const w = windows.find((x) => x.id === winId);
  if (!w) return;
  // A detached panel stands on its window's desktop; that window takes its panels along.
  if (w.panel) return;
  const target = to === "new" ? addDesk() : to;
  if (target === w.desk || !desks.some((x) => x.id === target)) return;
  for (const x of windows.filter((x) => x.id === winId || x.panel?.of === winId)) patch(x.id, { desk: target, surface: MAIN, ...(x.surface === MAIN ? null : { bounds: clampBounds(x.bounds, x.min) }) });
  // It is that desktop's front window now.
  desks = desks.map((x) => (x.id === target ? { ...x, focusedId: winId } : x));
  if (ownerOf(focused) === winId) focused = topmost()?.id ?? null;
  notify();
}

// ---------- The side-by-side split (epic #90) ----------

export const SPLIT_DEFAULT = 0.5;
const SPLIT_MIN = 0.2, SPLIT_MAX = 0.8;
/** A surface's split: the left half's share of the width while windows are snapped. */
export const getSplit = (surface = front) => recordOf(surface)?.split ?? SPLIT_DEFAULT;

/**
 * How far the split may go: 20–80 %, and never so far that a snapped window gets narrower than
 * its app allows (the widest minimum on each side counts).
 */
export function splitRange(surface = front): { lo: number; hi: number } {
  const viewport = sizeOf(surface), snapped = onHere(surface).filter((w) => w.mode === "snapped");
  const minOf = (half: SnapHalf) => Math.max(0, ...snapped.filter((w) => w.snap === half).map((w) => w.min.w));
  const lo = Math.max(SPLIT_MIN, minOf("left") / viewport.w);
  const hi = Math.min(SPLIT_MAX, 1 - minOf("right") / viewport.w);
  return lo <= hi ? { lo, hi } : { lo: SPLIT_DEFAULT, hi: SPLIT_DEFAULT };
}
export const clampSplit = (r: number, surface = front) => { const { lo, hi } = splitRange(surface); return Math.min(hi, Math.max(lo, r)); };

/** Move the split of a surface of the active desktop (both snapped windows follow). */
export function setSplit(r: number, surface = front) {
  const v = Math.round(clampSplit(r, surface) * 1000) / 1000;
  if (v === getSplit(surface)) return;
  remember(surface, { split: v });
  notify();
}

// ---------- Persistence seam (wm/desktopState.ts stores this per project) ----------

export interface WmSnapshot { windows: Win[]; zTop: number; /** On the main surface: a restored desktop starts there. */ focusedId: string | null; desks?: Desk[]; active?: string; surfaces?: Surface[] }
export const snapshot = (): WmSnapshot => ({ windows, zTop, focusedId: getMainFocused(), desks, active, surfaces });
/** Restore a stored desktop, in the main surface; windows of a desktop or a surface that is gone land on the first and the main one. */
export function hydrate(s: WmSnapshot) {
  desks = s.desks?.length ? s.desks : [firstDesk()];
  const known = new Set(desks.map((w) => w.id));
  active = s.active && known.has(s.active) ? s.active : desks[0].id;
  front = MAIN;
  shown = new Set();
  preview = null;
  surfaces = (s.surfaces ?? []).filter((x) => known.has(x.desk));
  const at = new Map(surfaces.map((x) => [x.id, x.desk]));
  const ids = new Set(s.windows.filter((w) => !w.panel).map((w) => w.id));
  windows = s.windows.filter((w) => !w.panel || ids.has(w.panel.of)).map((w) => {
    const desk = w.desk && known.has(w.desk) ? w.desk : desks[0].id, surface = w.surface && at.get(w.surface) === desk ? w.surface : MAIN;
    // A panel is there once its window draws it.
    return { ...w, desk, surface, bounds: clampBounds(w.bounds, w.min, surface), ...(w.panel ? { off: true } : null) };
  });
  zTop = Math.max(s.zTop, ...windows.map((w) => w.z), 0);
  focused = s.focusedId && onHere().some((w) => w.id === s.focusedId) ? s.focusedId : topmost()?.id ?? null;
  notify();
}
export function reset() { hydrate({ windows: [], zTop: 0, focusedId: null }); }

// ---------- Hooks (settings.ts idiom) ----------

function useWm<T>(get: () => T, of?: string): T {
  const [v, setV] = useState(get);
  // Read again on subscribing: the store may have changed between the first render and this effect
  // (a desktop restored on load), and no later notify would tell.
  useEffect(() => { setV(get()); return subscribe(() => setV(get())); }, [of]);
  return v;
}
/** A surface's windows; a new array on every change, unsorted (render sorted by z). */
export const useWindows = (surface = MAIN) => useWm(() => getWindows(surface), surface);
export const useAllWindows = () => useWm(getAllWindows);
export const useDesks = () => useWm(getDesks);
export const useActiveDesk = () => useWm(getActiveDesk);
export const useSplit = (surface = MAIN) => useWm(() => getSplit(surface), surface);
export const useFocusedId = () => useWm(getFocusedId);
export const useSnapPreview = (surface = MAIN) => useWm(() => getSnapPreview(surface), surface);
/** The active desktop's extra surfaces, and which of them stand in an OS window. */
export const useSurfaces = () => useWm(getSurfaces);
export const useAllSurfaces = () => useWm(getAllSurfaces);
export const useShown = () => useWm(getShown);
export const useFront = () => useWm(getFront);

