import { SnapGrip, viewOf } from "@openclapper/design";
import { endGesture, startGesture } from "./gesture";
import * as wm from "./wm";

/**
 * Drag the side-by-side split: from the grip between two snapped windows, or from a snapped
 * window's inner edge. Both windows follow live (the variable on the desktop area is written
 * directly, rAF-throttled, with `wm-gesture` shielding window content); the store gets the result
 * once, on pointerup.
 */
export const startSplitDrag = (surface: string) => (e: PointerEvent) => {
  if (e.button !== 0) return;
  const handle = e.currentTarget as HTMLElement, view = viewOf(handle);
  // The desktop area the windows live in; the split is a CSS variable on it (`--oc-split`).
  const area = handle.closest<HTMLElement>(".oc-desktop__area");
  if (!area) return;
  const box = area.getBoundingClientRect();
  let ratio = wm.getSplit(surface);
  let raf = 0;
  const paint = () => { raf = 0; area.style.setProperty("--oc-split", String(ratio)); };
  const move = (ev: PointerEvent) => {
    ratio = wm.clampSplit((ev.clientX - box.left) / box.width, surface);
    if (!raf) raf = view.requestAnimationFrame(paint);
  };
  const done = (commit: boolean) => {
    handle.removeEventListener("pointermove", move);
    handle.removeEventListener("pointerup", up);
    handle.removeEventListener("pointercancel", cancel);
    endGesture(handle);
    if (raf) view.cancelAnimationFrame(raf);
    // The shell writes the variable from the store again on render; set it here so nothing jumps.
    area.style.setProperty("--oc-split", String(commit ? wm.clampSplit(ratio, surface) : wm.getSplit(surface)));
    if (commit) wm.setSplit(ratio, surface);
  };
  const up = () => done(true);
  const cancel = () => done(false);
  startGesture(handle);
  handle.setPointerCapture(e.pointerId);
  handle.addEventListener("pointermove", move);
  handle.addEventListener("pointerup", up);
  handle.addEventListener("pointercancel", cancel);
  e.preventDefault();
  e.stopPropagation();
};

/** The grip between snapped windows: drag it, double-click for half and half, or ←/→ when it has focus. */
export function SplitGrip({ surface }: { surface: string }) {
  const split = wm.useSplit(surface);
  const windows = wm.useWindows(surface);
  if (!windows.some((w) => w.mode === "snapped")) return null;
  return (
    <SnapGrip aria-valuemin={20} aria-valuemax={80} aria-valuenow={Math.round(split * 100)}
      onPointerDown={startSplitDrag(surface)}
      onDblClick={() => wm.setSplit(wm.SPLIT_DEFAULT, surface)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); wm.setSplit(split + (e.key === "ArrowLeft" ? -0.02 : 0.02), surface); }
        else if (e.key === "Home") { e.preventDefault(); wm.setSplit(wm.SPLIT_DEFAULT, surface); }
      }} />
  );
}
