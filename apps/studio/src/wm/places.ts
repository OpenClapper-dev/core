import { viewOf } from "@openclapper/design";
import { main } from "../pages";
import * as wm from "./wm";
import type { Win } from "./wm";

/**
 * Where the windows' elements are (#567). Each window is drawn into a box of its own that stays the same for as long as
 * the window is open; the box is put into the area of the surface the window stands on, in whichever OS window that is.
 * So moving a window to another OS window moves its elements and nothing in it starts afresh: what is typed, its undo, the
 * playhead stay. A window nobody can see (another desktop, a surface without an OS window) waits in the main window, hidden.
 */
const boxes = new Map<string, HTMLElement>();
const areas = new Map<string, HTMLElement>();
const listeners = new Set<() => void>();
/** Told when a surface's area comes or goes, so the windows look again where they are. */
export function onAreas(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

/** How far things in a box were scrolled: an element that is moved starts at the top again. Kept until the window can be seen. */
const scrolls = new WeakMap<HTMLElement, [Element, number, number][]>();
const visible = (box: HTMLElement) => box.getClientRects().length > 0 || !!box.firstElementChild?.getClientRects().length;
function put(box: HTMLElement, area: HTMLElement) {
  if (box.parentNode === area) return;
  if (box.isConnected && visible(box)) scrolls.set(box, [...box.querySelectorAll("*")].filter((el) => el.scrollTop || el.scrollLeft).map((el) => [el, el.scrollTop, el.scrollLeft]));
  area.append(box);
}
/** What was scrolled is scrolled again, once the window shows. */
export function scrollBack(id: string) {
  const box = boxes.get(id), was = box && scrolls.get(box);
  if (!was || !visible(box)) return;
  scrolls.delete(box);
  for (const [el, top, left] of was) { el.scrollTop = top; el.scrollLeft = left; }
}

/** Where the windows of a surface are drawn, while its OS window is there. */
export const areaOf = (surface: string) => areas.get(surface);
const homeOf = (w: Win) => (wm.isShown(w.surface) && w.desk === wm.getActiveDesk() ? areas.get(w.surface) : undefined) ?? areas.get(wm.MAIN);
/** The box of a window, put where it belongs now. */
export function placed(w: Win): HTMLElement {
  let box = boxes.get(w.id);
  if (!box) { box = main.document.createElement("div"); box.className = "st-winbox"; boxes.set(w.id, box); }
  const area = homeOf(w);
  if (area) put(box, area);
  return box;
}
/** Whether a window's surface can be drawn on: its OS window may still be loading. */
export const drawn = (w: Win) => w.surface === wm.MAIN || areas.has(w.surface);
export function forget(id: string) { boxes.get(id)?.remove(); boxes.delete(id); }

/** The area of a surface is there, or gone (null). */
export function setArea(surface: string, area: HTMLElement | null) {
  if ((areas.get(surface) ?? null) === area) return;
  if (area) areas.set(surface, area); else { evacuate(surface); return; }
  for (const w of wm.getAllWindows()) if (boxes.has(w.id)) placed(w);
  for (const cb of listeners) cb();
}
/** An OS window goes: the boxes in it wait in the main window. */
export function evacuate(surface: string) {
  const area = areas.get(surface), home = areas.get(wm.MAIN);
  if (!areas.delete(surface)) return;
  if (area && home && home !== area) for (const box of boxes.values()) if (box.parentNode === area) put(box, home);
  for (const cb of listeners) cb();
}
/** The browser window a window's elements are in. */
export const viewIn = (box: HTMLElement) => viewOf(box);
