import { viewOf } from "@openclapper/design";

/**
 * `wm-gesture` on the page's <body> while a window drag, resize or split drag runs: it turns pointer events
 * off inside window content (maps and canvases must not see the drag) and every window transition
 * off (motion.css), since the gesture writes geometry per frame.
 */
let gen = 0;

export function startGesture(el: Element, docking = false): void {
  gen++;
  el.ownerDocument.body.classList.add("wm-gesture");
  // A panel that may go back into a dock has to find it in the window under it.
  el.ownerDocument.body.classList.toggle("wm-docking", docking);
}

/**
 * Ends it two frames later: the committed geometry must be painted first, or the windows would
 * transition from where they were before the gesture. A gesture started meanwhile keeps the class.
 */
export function endGesture(el: Element): void {
  const mine = gen, view = viewOf(el), { body } = el.ownerDocument;
  view.requestAnimationFrame(() => view.requestAnimationFrame(() => { if (gen === mine) body.classList.remove("wm-gesture", "wm-docking"); }));
}
