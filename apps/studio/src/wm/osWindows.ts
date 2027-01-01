import { toast } from "../hosts";
import { activePage, activeView, addPage, allPages, main, onActivePage, pageOf, raise, removePage, setActivePage, type PageView } from "../pages";
import { evacuate } from "./places";
import { kept, placeNow, samePlace, sameSpot, type Monitor, type Place } from "./screens";
import * as wm from "./wm";

/**
 * The extra OS windows of the desktop that is shown (#567). Each stands for a surface of the window manager's store and is
 * a page of its own (surface.html) that this page, the only one with a Studio in it, draws into: `window.open` of the same
 * origin, so its document can be reached. They follow the desktop: another one's are opened when it is switched to, and
 * those of the one left are closed. Closing one sends its windows to the main window; a page that goes away for a moment
 * (a reload of either) is taken back.
 */

/** Whether this browser has OS windows to open: not the phone app's web view, and not a phone's or a tablet's browser, where a new window is a tab over this one. */
export const canOpen = !!main && !main.ReactNativeWebView && !/Android|iPhone|iPad|iPod/i.test(main.navigator.userAgent);

/** The OS windows by surface; one that is still loading, or loading again, is here and not yet (not now) a page. */
const open = new Map<string, PageView>();
/** Closed by the Studio itself: its surface stays, with its windows. */
const closing = new WeakSet<PageView>();
const listeners = new Set<() => void>();
const tell = () => { for (const cb of listeners) cb(); };
/** Told when an OS window is there to be drawn into, or gone. */
export function onOsWindows(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

/** Which surface each window stood on when the store last changed. */
let stood: ReadonlyMap<string, string> = new Map();

const DEFAULT = { w: 1100, h: 760 };
/** How long a page may stay away before its window counts as gone: a reload is quicker. */
const AWAY_MS = 15_000;

// ---------- Monitors (the Window Management API) ----------

interface ScreenList extends EventTarget { screens: Monitor[]; currentScreen: Monitor }
type WithScreens = PageView & { getScreenDetails?: () => Promise<ScreenList> };
/** The monitors, once Chrome was allowed to tell them; it keeps the list current by itself. */
let screens: ScreenList | null = null;
/** Whether Chrome would ask for it: "prompt"; "granted" and "denied" are answered, null: this browser has no such thing. */
let allowed: PermissionState | null = null;
const monitors = () => screens?.screens ?? [];
/** Reads whether the permission is there; granted, the monitors come without a question. */
async function readScreens() {
  if (!main?.navigator.permissions || !("getScreenDetails" in main)) return;
  try {
    const p = await main.navigator.permissions.query({ name: "window-management" as PermissionName });
    const read = async () => { allowed = p.state; screens = p.state === "granted" ? await (main as WithScreens).getScreenDetails!() : null; tell(); };
    p.onchange = () => void read().catch(() => {});
    await read();
  } catch { /* a Chrome without it: windows open on the main window's monitor */ }
}
/** Whether it makes sense to ask: there are several monitors and nobody has answered yet. */
export const mayAskScreens = () => allowed === "prompt" && !!(main.screen as Screen & { isExtended?: boolean }).isExtended;
/** Asks Chrome to tell the monitors and to place windows on them. From a click: Chrome asks only then. */
export async function askScreens() {
  try {
    screens = await (activeView() as WithScreens).getScreenDetails!();
    allowed = "granted";
    toast("OS windows open on the monitor they were on");
    for (const [id, view] of open) { const s = wm.getSurfaces().find((x) => x.id === id); if (s && pageOf(id)) stand(view, s); }
  } catch { toast("Without the permission OS windows open on the main window’s monitor. It can be given in Chrome’s site settings", { tone: "warning" }); }
  tell();
}

/** Where a page's window stands now. */
const placeIn = (view: PageView): Place => kept({ x: view.screenX, y: view.screenY, w: view.innerWidth, h: view.innerHeight }, monitors());
/**
 * Where each window came to stand when it was put somewhere: "new" until that is known. Not where it was meant to when
 * Chrome keeps it on the main window's monitor: until the person moves it, its surface keeps the place it had.
 */
const put = new WeakMap<PageView, Place | "new">();
/** The place of a surface's window to keep, null when there is nothing new. */
function moved(id: string, view: PageView): Place | null {
  if (view.closed || !pageOf(id) || !view.innerWidth) return null;
  const now = placeIn(view), was = put.get(view), s = wm.getSurface(id);
  if (was === "new") put.set(view, now);
  if (s?.place && !sameSpot(s.place, now) && (was === "new" || (was && sameSpot(was, now)))) return null;
  put.delete(view);
  return samePlace(s?.place, now) ? null : now;
}
/** Keeps where the OS windows stand: no event tells that one was moved. */
function remember() { for (const [id, view] of open) { const at = moved(id, view); if (at) wm.setPlace(id, at); } }
/** Puts an open window where its surface was last. */
function stand(view: PageView, s: wm.Surface) {
  if (!s.place) return;
  put.set(view, "new");
  const at = placeNow(s.place, monitors(), screens?.currentScreen);
  if (at.x === view.screenX && at.y === view.screenY && at.w === view.innerWidth && at.h === view.innerHeight) return;
  view.moveTo(at.x, at.y);
  view.resizeTo(at.w + view.outerWidth - view.innerWidth, at.h + view.outerHeight - view.innerHeight);
}
const LOOK_MS = 1000;

/** Opens the OS window of a surface. False when Chrome did not: it opens one per click unless pop-ups are allowed for the site. */
function openFor(s: wm.Surface): boolean {
  const there = open.get(s.id);
  if (there && !there.closed) return true;
  const at = s.place && placeNow(s.place, monitors(), screens?.currentScreen), { w, h } = at ?? s.size;
  const view = main.open(`/surface.html#${s.id}`, "", `popup,width=${w},height=${h}${at ? `,left=${at.x},top=${at.y}` : ""}`) as PageView | null;
  if (!view) return false;
  put.set(view, "new");
  open.set(s.id, view);
  wm.setShown(s.id, true);
  awaitPage(s.id, view);
  return true;
}
/**
 * The desktop as it was before an OS window closed a moment ago. When Chrome is quit its windows close one after the
 * other: the extra ones may go first, and giving their windows to the main one is not what anybody asked for then.
 */
let before: { at: number; as: wm.WmSnapshot } | null = null;
const QUIT_MS = 3000;
export const beforeQuit = (): wm.WmSnapshot | null => (before && Date.now() - before.at < QUIT_MS ? before.as : null);
/** A page that does not come (back) in time leaves its surface without an OS window; one that was closed takes it away. */
function awaitPage(id: string, view: PageView) {
  const until = Date.now() + AWAY_MS;
  const look = () => {
    if (open.get(id) !== view || pageOf(id)) return;
    if (view.closed) { open.delete(id); wm.removeSurface(id); return; }
    if (Date.now() < until) { main.setTimeout(look, 100); return; }
    open.delete(id); view.close(); wm.setShown(id, false);
  };
  main.setTimeout(look, 100);
}
let told = false;
const blocked = (n: number) => toast(n === 1 ? "Chrome blocked an OS window. Allow pop-ups for this site to open several at once" : `Chrome blocked ${n} OS windows. Allow pop-ups for this site to open them at once`, { tone: "warning" });

/** A new OS window, with a window in it or empty. Returns its surface, null when Chrome did not open it. */
export function newOsWindow(winId?: string): string | null {
  const w = winId ? wm.getAllWindows().find((x) => x.id === winId) : undefined;
  const id = wm.addSurface(w ? { w: Math.max(DEFAULT.w, w.bounds.w + 80), h: Math.max(DEFAULT.h, w.bounds.h + 80) } : DEFAULT), s = wm.getSurfaces().find((x) => x.id === id)!;
  if (!openFor(s)) { wm.removeSurface(id); toast("Chrome blocked the OS window. Allow pop-ups for this site", { tone: "warning" }); return null; }
  if (w) wm.moveToSurface(w.id, id);
  return id;
}
/**
 * An OS window comes to the monitor of the main one: for one that got lost where no monitor is any more. One of another
 * desktop, or that is not open, stands here the next time it opens.
 */
export function bringOsWindow(id: string) {
  const s = wm.getSurface(id), view = open.get(id), { w, h } = s?.place ?? s?.size ?? DEFAULT, by = 48;
  if (!s) return;
  const place = kept({ x: main.screenX + by, y: main.screenY + by, w, h }, monitors());
  wm.setPlace(id, place);
  if (view && !view.closed && pageOf(id)) { stand(view, { ...s, place }); raise(id); } else if (s.desk === wm.getActiveDesk() && !openFor({ ...s, place })) blocked(1);
}
/** Opens the OS windows of the desktop that are not there; with a click Chrome opens at least one. */
export function reopen() {
  const missing = wm.getSurfaces().filter((s) => !wm.getShown().has(s.id));
  const left = missing.filter((s) => !openFor(s));
  if (left.length) blocked(left.length);
  // Without the permission Chrome keeps them on the main window's monitor: said once, where it matters.
  else if (mayAskScreens() && !told) { told = true; toast("Chrome opens OS windows on this monitor until it may place them on others", { action: { label: "Allow…", onClick: () => void askScreens() } }); }
}
/** Gives up the OS windows that are not there: their windows come to the main window. */
export function bringHere() { for (const s of wm.getSurfaces()) if (!wm.getShown().has(s.id)) wm.removeSurface(s.id); }
/** Closes an OS window for good: its windows go to the main window. */
export function closeOsWindow(id: string) { drop(id); wm.removeSurface(id); }

/** Closes the OS window of a surface that stays. */
function drop(id: string) {
  const view = open.get(id);
  if (!view) return;
  const at = moved(id, view);
  // First out of the list: the store tells of the place at once, and this is among those who hear it.
  open.delete(id);
  if (at) wm.setPlace(id, at);
  closing.add(view);
  away(id);
  view.close();
}
/** What was drawn in a page is taken out of it, before it goes. */
function away(id: string) {
  if (!pageOf(id)) return;
  evacuate(id);
  removePage(id);
  tell();
}
/** Closes them all: another project, nobody signed in. */
export function closeOsWindows() { for (const id of [...open.keys()]) { drop(id); wm.setShown(id, false); } }

/** The OS windows of the desktop that is shown now, and no others. */
function follow() {
  if (changing) return;
  const mine = new Set(wm.getSurfaces().map((s) => s.id));
  for (const id of [...open.keys()]) if (!mine.has(id)) { drop(id); wm.setShown(id, false); }
}
/**
 * Another desktop is shown. An OS window of the one before is taken over by a surface of the new one and goes to its
 * place: nothing flickers, the focus stays, and Chrome opens only one new window per click. What is left over is closed,
 * what is missing is opened.
 */
function change() {
  changing = true;
  try { takeOver(); } finally { changing = false; }
  follow();
  for (const s of wm.getSurfaces()) openFor(s);
}
let changing = false;
function takeOver() {
  const now = wm.getSurfaces(), missing = now.filter((s) => !open.has(s.id));
  for (const [id, view] of [...open]) {
    if (!missing.length) break;
    if (now.some((s) => s.id === id) || !pageOf(id) || view.closed) continue;
    const s = missing.shift()!;
    const at = moved(id, view);
    if (at) wm.setPlace(id, at);
    away(id);
    open.delete(id);
    wm.setShown(id, false);
    open.set(s.id, view);
    view.history.replaceState(null, "", `#${s.id}`);
    wm.setShown(s.id, true);
    addPage({ id: s.id, view });
    stand(view, s);
    tell();
  }
}

// ---------- A page that is taken ----------

/** The page's styles in another page, as they are and as they change (in development they come and go). */
function mirrorStyles(view: PageView): { ready: Promise<unknown>; end: () => void } {
  const from = main.document.head, to = view.document.head, copies = new Map<Element, Element>();
  const is = (n: Node): n is Element => n.nodeName === "STYLE" || (n.nodeName === "LINK" && (n as HTMLLinkElement).rel === "stylesheet");
  const copy = () => {
    const now = [...from.children].filter(is), loads: Promise<unknown>[] = [];
    for (const [a, b] of copies) if (!now.includes(a)) { b.remove(); copies.delete(a); }
    for (const a of now) {
      const was = copies.get(a);
      if (was) { if (a.nodeName === "STYLE" && was.textContent !== a.textContent) was.textContent = a.textContent; to.append(was); continue; }
      const b = view.document.importNode(a, true);
      copies.set(a, b);
      if (b.nodeName === "LINK") loads.push(new Promise((r) => { b.addEventListener("load", r, { once: true }); b.addEventListener("error", r, { once: true }); }));
      to.append(b);
    }
    return Promise.all(loads);
  };
  const ready = copy(), watch = new main.MutationObserver(() => void copy());
  watch.observe(from, { childList: true, subtree: true, characterData: true });
  return { ready, end: () => watch.disconnect() };
}

/** An extra OS window asks to be drawn into (surface.ts): after it was opened, or after either page was loaded afresh. */
function take(extra: Window): "taken" | "gone" {
  const view = extra as PageView, id = view.location.hash.slice(1);
  if (!wm.getSurfaces().some((s) => s.id === id)) return "gone";
  const other = open.get(id);
  if (other && other !== view && !other.closed) return "gone";
  open.set(id, view);
  const styles = mirrorStyles(view);
  wm.setShown(id, true);
  void styles.ready.then(() => {
    if (open.get(id) !== view || view.closed) return;
    addPage({ id, view });
    tell();
    // A window that opens has the focus, and Chrome does not let the main one take it back: the Studio goes along.
    if (view.document.hasFocus()) setActivePage(id);
  });
  view.addEventListener("pagehide", () => {
    styles.end();
    // By now another desktop's surface may have taken it over.
    const id = [...open].find(([, v]) => v === view)?.[0];
    if (closing.has(view) || !id) return;
    if (!beforeQuit()) before = { at: Date.now(), as: wm.snapshot() };
    // Its elements belong to a document that ends now: out of it at once, whether it comes back or not.
    away(id);
    awaitPage(id, view);
  }, { once: true });
  return "taken";
}

/** From when the desktop is there until it is not (another account, signed out). Returns the end. */
export function startOsWindows(): () => void {
  main.openclapperSurface = take;
  void readScreens();
  const look = main.setInterval(remember, LOOK_MS);
  const leave = () => { remember(); for (const [id, view] of open) { away(id); view.document.body.replaceChildren(); view.openclapperLeft?.(); } open.clear(); };
  main.addEventListener("pagehide", leave);
  const ends = [
    wm.onDesk(change),
    onActivePage(wm.enterSurface),
    // Two directions: the person turns to an OS window (above), or the Studio brings one of its windows to the front.
    wm.subscribe(() => {
      follow();
      const was = stood, from = activePage(), front = wm.getFront(), id = wm.getFocusedId();
      stood = new Map(wm.getAllWindows().map((w) => [w.id, w.surface]));
      if (front === from) return;
      // The main window cannot be brought to the front from another one: said there, or what was asked for seems not to come.
      const w = front === wm.MAIN && id && was.get(id) === wm.MAIN ? wm.getAllWindows().find((x) => x.id === id) : undefined;
      if (w) toast(`“${w.title}” is in the main window`);
      raise(front);
    }),
  ];
  return () => {
    for (const end of ends) end();
    main.clearInterval(look);
    main.removeEventListener("pagehide", leave);
    closeOsWindows();
    delete main.openclapperSurface;
  };
}
/** The pages that are drawn into besides the main one. */
export const osPages = () => allPages().filter((p) => p.id !== wm.MAIN);
