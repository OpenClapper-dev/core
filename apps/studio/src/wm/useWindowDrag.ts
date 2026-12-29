import type { RefObject } from "preact";
import { across, viewOf, type Over } from "@openclapper/design";
import { allPages } from "../pages";
import { endGesture, startGesture } from "./gesture";
import { dockOf } from "./panelWindows";
import { areaOf } from "./places";
import * as wm from "./wm";
import type { Rect, SnapZone, Win } from "./wm";

/** Resize handle directions (8 handles around the frame). */
export type HandleDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const HANDLE_DIRS: readonly HandleDir[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

/** Px the pointer must travel before a bar press counts as a drag, not a click. */
const DRAG_START = 4;
/** Snap zones at the desktop edges: left/right halves, top maximizes. */
const SNAP_X = 16;
const SNAP_Y = 8;

/** The desktop area the window lives in (its offset parent), as a viewport rect. */
const areaBox = (el: HTMLElement) => (el.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? el.ownerDocument.documentElement.getBoundingClientRect();

function zoneAt(e: PointerEvent, area: DOMRect): SnapZone | null {
  if (e.clientY - area.top < SNAP_Y) return "max";
  if (e.clientX - area.left < SNAP_X) return "left";
  if (area.right - e.clientX < SNAP_X) return "right";
  return null;
}

/**
 * The window over another OS window while it is dragged there: its bar over an empty frame, where a drop puts it. The
 * window itself stays where it was, unseen: moved with the button held it would lose the pointer.
 */
interface Visit { surface: string; box: HTMLElement; area: DOMRect; w: number; h: number; zone: SnapZone | null }
function visit(el: HTMLElement, size: { w: number; h: number }, surface: string): Visit | null {
  const host = areaOf(surface);
  if (!host) return null;
  const area = host.closest(".oc-desktop__area")!.getBoundingClientRect(), box = host.ownerDocument.createElement("section");
  const w = Math.min(size.w, area.width), h = Math.min(size.h, area.height);
  box.className = "oc-window is-focused st-visit";
  Object.assign(box.style, { width: `${w}px`, height: `${h}px` });
  box.append(el.querySelector(".oc-window__bar")!.cloneNode(true));
  host.append(box);
  return { surface, box, area, w, h, zone: null };
}

/**
 * Pointer-capture drag and resize for one window (pattern: the Panel grip in ui/layout.tsx).
 * During a gesture the element is written directly (rAF-throttled) and `wm-gesture` on <body>
 * turns off pointer events inside every window content (Leaflet/canvas must not see the drag);
 * the result is committed to the store once, on pointerup. Dragged over another OS window the window goes there.
 */
export function useWindowDrag(win: Win, rootRef: RefObject<HTMLElement>) {
  const onBarPointerDown = (e: PointerEvent) => {
    const el = rootRef.current;
    if (e.button !== 0 || !el || (e.target as HTMLElement).closest("button, input")) return;
    const bar = e.currentTarget as HTMLElement, view = viewOf(el);
    const start = { x: e.clientX, y: e.clientY };
    // base is the geometry the deltas apply to; for a maxed/snapped window it is fixed on the
    // first real move, when the window restores to its normal size under the cursor.
    let base: Rect | null = win.mode === "normal" ? win.bounds : null;
    let origin = start;
    let moved = false;
    let raf = 0;
    let zone: SnapZone | null = null;
    let last = { dx: 0, dy: 0 };
    let guest: Visit | null = null;
    const area = areaBox(el), dock = dockOf(win);
    let landing: Over | null = null;
    /** A detached panel over the dock it came from: that shows where it would go. */
    const over = (ev: PointerEvent) => {
      if (!dock) return;
      const at = across(view, ev), would = dock.aim(win.panel!.id, at);
      landing = would ? at : null;
      el.classList.toggle("is-landing", would); guest?.box.classList.toggle("is-landing", would);
      if (would) { zone = null; wm.setSnapPreview(null, win.surface); }
    };
    const home = () => { if (!guest) return; wm.setSnapPreview(null, guest.surface); guest.box.remove(); guest = null; el.style.visibility = ""; };
    /** Over another OS window: drawn there, held where it was gripped. */
    const abroad = (ev: PointerEvent): boolean => {
      const over = across(view, ev), page = over.view === view ? undefined : allPages().find((p) => p.view === over.view);
      if (!page || !wm.isShown(page.id)) { home(); return false; }
      if (guest?.surface !== page.id) {
        home();
        guest = visit(el, base!, page.id);
        if (!guest) return false;
        el.style.visibility = "hidden";
        if (zone) { zone = null; wm.setSnapPreview(null, win.surface); }
      }
      const { box, w, zone: was } = guest, z = zoneAt(over.e, guest.area);
      const spot = { x: over.e.clientX - guest.area.left - Math.min(origin.x - area.left - base!.x, w - 60), y: over.e.clientY - guest.area.top - (origin.y - area.top - base!.y) };
      box.style.left = `${spot.x}px`; box.style.top = `${spot.y}px`; box.dataset.at = `${Math.round(spot.x)},${Math.round(spot.y)}`;
      if (z !== was) { guest.zone = z; wm.setSnapPreview(z, page.id); }
      return true;
    };

    const paint = () => { raf = 0; el.style.transform = `translate(${last.dx}px, ${last.dy}px)`; };
    const onMove = (ev: PointerEvent) => {
      if (!moved) {
        if (Math.abs(ev.clientX - start.x) < DRAG_START && Math.abs(ev.clientY - start.y) < DRAG_START) return;
        moved = true;
        startGesture(el, !!dock);
        el.classList.add("is-carried");
        if (!base) {
          // Restore under the cursor: normal width/height, the grab point kept proportional.
          const r = el.getBoundingClientRect();
          const { w, h } = win.bounds;
          base = {
            x: Math.round(ev.clientX - area.left - ((start.x - r.left) / r.width) * w),
            y: Math.round(ev.clientY - area.top - (start.y - r.top)),
            w, h,
          };
          origin = { x: ev.clientX, y: ev.clientY };
          wm.setBounds(win.id, base, "normal");
          base = wm.getAllWindows().find((x) => x.id === win.id)?.bounds ?? base;
        }
      }
      if (abroad(ev)) { over(ev); return; }
      last = { dx: ev.clientX - origin.x, dy: ev.clientY - origin.y };
      if (!raf) raf = view.requestAnimationFrame(paint);
      over(ev);
      const z = landing ? null : zoneAt(ev, area);
      if (z !== zone) { zone = z; wm.setSnapPreview(z, win.surface); }
    };
    const done = (commit: boolean) => {
      bar.removeEventListener("pointermove", onMove);
      bar.removeEventListener("pointerup", onUp);
      bar.removeEventListener("pointercancel", onCancel);
      endGesture(el);
      wm.setSnapPreview(null, win.surface);
      if (raf) view.cancelAnimationFrame(raf);
      el.style.transform = "";
      const there = guest;
      home();
      el.classList.remove("is-carried", "is-landing");
      if (landing && commit && dock?.land(win.panel!.id, landing)) { wm.close(win.id); return; }
      dock?.aim(win.panel!.id, null);
      if (!commit || !moved || !base) return;
      if (there) {
        const [x, y] = there.box.dataset.at!.split(",").map(Number);
        wm.moveToSurface(win.id, there.surface, { x, y });
        if (there.zone === "max") wm.toggleMax(win.id); else if (there.zone) wm.setSnap(win.id, there.zone);
        return;
      }
      if (zone === "max") wm.toggleMax(win.id);
      else if (zone) wm.setSnap(win.id, zone);
      else wm.setBounds(win.id, { ...base, x: base.x + last.dx, y: base.y + last.dy }, "normal");
    };
    const onUp = () => done(true);
    const onCancel = () => done(false);
    bar.setPointerCapture(e.pointerId);
    bar.addEventListener("pointermove", onMove);
    bar.addEventListener("pointerup", onUp);
    bar.addEventListener("pointercancel", onCancel);
    e.preventDefault();
  };

  const onHandlePointerDown = (e: PointerEvent, dir: HandleDir) => {
    const el = rootRef.current;
    if (e.button !== 0 || !el || win.mode !== "normal") return;
    const handle = e.currentTarget as HTMLElement, view = viewOf(el);
    const start = { x: e.clientX, y: e.clientY };
    const base = win.bounds;
    const { min } = win;
    let raf = 0;
    let next: Rect = base;
    const apply = () => {
      raf = 0;
      el.style.left = `${next.x}px`;
      el.style.top = `${next.y}px`;
      el.style.width = `${next.w}px`;
      el.style.height = `${next.h}px`;
    };
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      let { x, y, w, h } = base;
      if (dir.includes("e")) w = base.w + dx;
      if (dir.includes("s")) h = base.h + dy;
      if (dir.includes("w")) { w = base.w - dx; x = base.x + dx; }
      if (dir.includes("n")) { h = base.h - dy; y = base.y + dy; }
      // The min size pins the edge being dragged, not the opposite one.
      if (w < min.w) { if (dir.includes("w")) x -= min.w - w; w = min.w; }
      if (h < min.h) { if (dir.includes("n")) y -= min.h - h; h = min.h; }
      next = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      if (!raf) raf = view.requestAnimationFrame(apply);
    };
    const done = (commit: boolean) => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onCancel);
      endGesture(el);
      if (raf) view.cancelAnimationFrame(raf);
      if (commit) wm.setBounds(win.id, next);
      else { next = base; apply(); }
    };
    const onUp = () => done(true);
    const onCancel = () => done(false);
    startGesture(el);
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onCancel);
    e.preventDefault();
    wm.focus(win.id);
  };

  return { onBarPointerDown, onHandlePointerDown };
}
