/**
 * A drag that goes on in another OS window (#567). While a button is held Chrome gives every pointer event to the window
 * it was pressed in, also outside that window, and the one under the pointer hears nothing. So the drag stays where it
 * began, and this says over which window the pointer is and where in it: from its place on the screen, which every
 * pointer event carries, and the place of each window's page on it. Whoever draws into several windows names them (`dragPage`).
 */
type View = Window & typeof globalThis;
interface Sizes { screenX: number; screenY: number; outerWidth: number; outerHeight: number; innerWidth: number; innerHeight: number }
/** Where a page lies on the screen: its top left corner, and how many px of the screen one of its px takes (the browser's zoom). */
export interface PageAt { x: number; y: number; zoom: number }
/** What a real pointer event told about it: how far the page's corner is from the window's, while the window's borders are these. */
interface Known { dx: number; dy: number; zoom: number; across: number; down: number }

const ZOOMS = [0.25, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
const near = (z: number) => ZOOMS.reduce((a, b) => (Math.abs(b / z - 1) < Math.abs(a / z - 1) ? b : a));
/** The browser's zoom, from the window's width against the page's: one of its steps, since borders of a few px must not count. */
export const zoomOf = (w: Pick<Sizes, "outerWidth" | "innerWidth">) => near(w.outerWidth / Math.max(1, w.innerWidth));
const borders = (w: Sizes, zoom: number) => ({ across: Math.round(w.outerWidth - w.innerWidth * zoom), down: Math.round(w.outerHeight - w.innerHeight * zoom) });

/** Reads a page's place off a pointer event in it. */
export function learn(w: Sizes, e: { screenX: number; screenY: number; clientX: number; clientY: number }): Known {
  const zoom = zoomOf(w);
  return { dx: e.screenX - e.clientX * zoom - w.screenX, dy: e.screenY - e.clientY * zoom - w.screenY, zoom, ...borders(w, zoom) };
}
/** Where a page lies: as an event told, else worked out from the window's borders (the same at the left, right and below, the rest above the page). */
export function pageAt(w: Sizes, known?: Known): PageAt {
  const zoom = zoomOf(w), b = borders(w, zoom);
  if (known && known.zoom === zoom && Math.abs(known.across - b.across) < 2 && Math.abs(known.down - b.down) < 2) return { x: w.screenX + known.dx, y: w.screenY + known.dy, zoom };
  const side = Math.max(0, b.across / 2);
  return { x: w.screenX + side, y: w.screenY + Math.max(0, b.down - side), zoom };
}
/** A point of the screen in a page's own px, null when it lies outside the page. */
export function inPage(p: { x: number; y: number }, at: PageAt, w: Pick<Sizes, "innerWidth" | "innerHeight">): { x: number; y: number } | null {
  const x = (p.x - at.x) / at.zoom, y = (p.y - at.y) / at.zoom;
  return x >= 0 && y >= 0 && x < w.innerWidth && y < w.innerHeight ? { x, y } : null;
}

const pages = new Map<View, { known?: Known; used: number }>();
let uses = 0;
/** A browser window drags may go to and come from, until the returned end. */
export function dragPage(view: View): () => void {
  const page: { known?: Known; used: number } = { used: ++uses };
  pages.set(view, page);
  const seen = (e: PointerEvent) => { if (!e.buttons && e.isTrusted) page.known = learn(view, e); }, use = () => { page.used = ++uses; };
  view.addEventListener("pointermove", seen, { capture: true, passive: true });
  view.addEventListener("pointerdown", use, true); view.addEventListener("focus", use);
  return () => {
    pages.delete(view);
    view.removeEventListener("pointermove", seen, { capture: true }); view.removeEventListener("pointerdown", use, true); view.removeEventListener("focus", use);
  };
}
const arrivals = new Set<(view: View) => void>();
/** Told when something was dropped in another OS window than it came from: whoever draws them brings that one to the front. */
export function onArrival(cb: (view: View) => void): () => void { arrivals.add(cb); return () => { arrivals.delete(cb); }; }
export function arrived(view: View) { for (const cb of arrivals) cb(view); }

/** A pointer event once more, as one of `view`, with something of it changed. */
export const likeEvent = (view: View, e: PointerEvent, but: PointerEventInit): PointerEvent => new view.PointerEvent(e.type, { clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, button: e.button, buttons: e.buttons, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, bubbles: true, ...but });

/** Where a drag's pointer is: the window, and the event in that window's own px. */
export interface Over { view: View; e: PointerEvent }
/**
 * The window under the pointer of a drag that began in `from`. Over no other one it is still the one it began in: that one
 * lies in front where they overlap (it was pressed), then the one used last.
 */
export function across(from: View, e: PointerEvent): Over {
  if (pages.size < 2 || (e.clientX >= 0 && e.clientY >= 0 && e.clientX < from.innerWidth && e.clientY < from.innerHeight)) return { view: from, e };
  const point = { x: e.screenX, y: e.screenY };
  for (const [view, page] of [...pages].sort((a, b) => b[1].used - a[1].used)) {
    if (view === from || view.closed || view.document.hidden) continue;
    const at = inPage(point, pageAt(view, page.known), view);
    if (at) return { view, e: likeEvent(view, e, { clientX: at.x, clientY: at.y }) };
  }
  return { view: from, e };
}
