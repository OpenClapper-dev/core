import { dragPage, onArrival } from "@openclapper/design/across";
import { MAIN } from "./wm/wm.ts";

/**
 * The browser windows the Studio draws in (#567). One app, one store and one connection render into all of them: the
 * page it was started in (`main`) and the extra OS windows of the desk that is shown, each with a document of its own.
 * What belongs to an element goes through that element (`viewOf(el)`, `useView()`); this is for what has no element: the
 * keys, the theme, a toast, the clipboard, whether anybody can see the Studio at all.
 */
export type PageView = Window & typeof globalThis;
export interface Page { id: string; view: PageView }

/** The page the Studio runs in: its life is the app's (`pagehide`, the address bar). Undefined where a test imports this. */
export const main = globalThis.window as PageView;

let pages: readonly Page[] = main ? [{ id: MAIN, view: main }] : [];
let active = MAIN;
const listeners = new Set<() => void>(), actives = new Set<(id: string) => void>(), each = new Set<{ fn: (p: Page) => (() => void) | void; ends: Map<string, (() => void) | void> }>();

export const allPages = () => pages;
export const pageOf = (id: string): Page | undefined => pages.find((p) => p.id === id);
/** The window the person used last: what has no place of its own (a toast, a question) shows there. */
export const activePage = () => active;
export const activeView = (): PageView => (pageOf(active) ?? pages[0]).view;
/** Whether any of the windows can be seen. */
export const anyShown = () => pages.some((p) => !p.view.document.hidden);

/** Told when an OS window comes or goes. */
export function onPages(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }
/** Told which OS window the person turned to. */
export function onActivePage(cb: (id: string) => void): () => void { actives.add(cb); return () => { actives.delete(cb); }; }
/** Brings an OS window to the front, with the focus. Chrome lets a page do that with the windows it opened, not with itself: the main one stays where it is. */
export function raise(id: string) {
  const p = pageOf(id);
  if (!p) return;
  p.view.focus();
  setActivePage(id);
}
export function setActivePage(id: string) {
  if (id === active || !pageOf(id)) return;
  active = id;
  for (const cb of actives) cb(id);
}
/** Runs for every OS window there is and every one that comes; the answer of `fn` ends it for that window. Returns the end of all. */
export function eachPage(fn: (p: Page) => (() => void) | void): () => void {
  const x = { fn, ends: new Map(pages.map((p) => [p.id, fn(p)] as const)) };
  each.add(x);
  return () => { each.delete(x); for (const end of x.ends.values()) end?.(); };
}

/** An OS window to draw in, until `removePage`. */
export function addPage(p: Page) {
  pages = [...pages.filter((x) => x.id !== p.id), p];
  for (const x of each) x.ends.set(p.id, x.fn(p));
  for (const cb of listeners) cb();
}
export function removePage(id: string) {
  if (id === MAIN || !pageOf(id)) return;
  for (const x of each) { x.ends.get(id)?.(); x.ends.delete(id); }
  const gone = pageOf(id)!.view;
  pages = pages.filter((p) => p.id !== id);
  for (const [n, f] of [...frames]) if (f.view === gone) { frames.delete(n); ask(n, f.fn); }
  if (active === id) setActivePage(MAIN);
  for (const cb of listeners) cb();
}

// Chrome draws no frames for a page nobody sees. While the Studio's own page is hidden (minimised, covered) and an extra
// OS window is not, the page's frames are that window's, or everything that moves in it would stand still: a playhead, a
// map, Preact's effects.
const frames = new Map<number, { view: PageView; id: number; fn: FrameRequestCallback }>();
const own = main?.requestAnimationFrame.bind(main), cancelOwn = main?.cancelAnimationFrame.bind(main);
let asked = 0;
function ask(n: number, fn: FrameRequestCallback) {
  const { view } = pages.find((p) => !p.view.document.hidden) ?? pages[0], run = () => { frames.delete(n); fn(main.performance.now()); };
  frames.set(n, { view, id: view === main ? own(run) : view.requestAnimationFrame(run), fn });
}
if (main) {
  main.requestAnimationFrame = (fn) => { if (pages.length === 1 || !main.document.hidden) return own(fn); ask(--asked, fn); return asked; };
  main.cancelAnimationFrame = (n) => { const f = frames.get(n); if (!f) { cancelOwn(n); return; } frames.delete(n); if (f.view === main) cancelOwn(f.id); else f.view.cancelAnimationFrame(f.id); };
}

// Our drags go from one to another, and what was dropped there is worked on there.
if (main) { eachPage(({ view }) => dragPage(view)); onArrival((view) => { const p = pages.find((x) => x.view === view); if (p) raise(p.id); }); }

// Whoever is pressed, typed into or given the focus is the window that is used.
if (main) eachPage(({ id, view }) => {
  const use = (e: Event) => { if (e.type !== "focus" || e.target === view) setActivePage(id); }, on = ["focus", "pointerdown", "keydown"] as const;
  for (const t of on) view.addEventListener(t, use, true);
  return () => { for (const t of on) view.removeEventListener(t, use, true); };
});

/** Copies text. The browser allows it only in the window that has the focus. */
export const copyText = (text: string): Promise<void> => activeView().navigator.clipboard.writeText(text);
/** Saves what an address holds as a file on this computer. */
export function download(href: string, name: string) {
  const a = activeView().document.createElement("a");
  a.href = href; a.download = name; a.click();
}
