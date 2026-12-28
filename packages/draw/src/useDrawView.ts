// How a surface is seen: zoom and pan, the same on every one (#558). The wheel pans (Shift: sideways) and zooms with
// Ctrl, the middle button and a held Space pan, two fingers do both; once a stylus was used, a finger only pans, so
// the hand resting on the screen never draws. A picture that is looked at rather than drawn on zooms with the wheel alone
// (`wheelZooms`) and pans with a plain drag (`pan`). The surface puts `props`, `fit` and the class `dr-view` on the box around it.
import { useEffect, useRef, useState } from "preact/hooks";
import { startDrag, useView, viewOf } from "@openclapper/design";
import type { P } from "./geom.ts";

export interface View { z: number; x: number; y: number }
const FITTED: View = { z: 1, x: 0, y: 0 };
export const ZOOM = { min: 0.25, max: 8 } as const;
/** Something of the module's own that lies over the surface: it scrolls and takes its presses itself. */
const isOver = (e: Event) => !!(e.target as Element).closest?.(".dr-picker");

export interface DrawViewOptions {
  /** Takes back the drag under way: a second finger zooms instead. */
  abort: () => void;
  /** Space held pans; not where Space does something else. */
  space?: boolean;
  /** Whether the window has the focus: Space counts only then. */
  active?: boolean;
  /** The wheel zooms without a key held: for a picture, where a drag pans. */
  wheelZooms?: boolean;
  /** How far one may zoom, against the fitted size; else `ZOOM`. */
  min?: number; max?: number;
  /** The view the surface starts with and goes back to (`reset`): where everything on a board is seen. Absent: the fitted one. */
  home?: () => View;
  /** Keeps a view where it may be: the picture is not dragged out of sight. */
  bound?: (v: View) => View;
}

export function useDrawView({ abort, space, active = true, wheelZooms, min = ZOOM.min, max = ZOOM.max, bound = (v) => v, home = () => FITTED }: DrawViewOptions) {
  const [view, putView] = useState<View>(FITTED);
  const setView = (to: View | ((v: View) => View)) => putView((v) => bound(typeof to === "function" ? to(v) : to));
  const within = (z: number) => Math.min(max, Math.max(min, z));
  const fit = useRef<HTMLDivElement>(null);
  const win = useView(), hand = useRef(false), penSeen = useRef(false);
  const touches = useRef(new Map<number, P>());
  const pinch = useRef<{ d: number; mid: P; from: View } | null>(null);
  /** From the middle of the box to a point of the screen. */
  const fromMiddle = (x: number, y: number): P => { const r = fit.current!.getBoundingClientRect(); return [x - (r.left + r.width / 2), y - (r.top + r.height / 2)]; };
  /** `from` zoomed to `to` with the point `p` (from the middle) kept in place. */
  const zoomed = (from: View, to: number, p: P): View => { const z = within(to), k = z / from.z; return { z, x: p[0] - (p[0] - from.x) * k, y: p[1] - (p[1] - from.y) * k }; };
  const zoomBy = (k: number, x?: number, y?: number) => setView((v) => zoomed(v, v.z * k, x === undefined || !fit.current ? [0, 0] : fromMiddle(x, y!)));
  /** To a zoom, around a point of the screen or the middle. */
  const zoomTo = (z: number, x?: number, y?: number) => setView((v) => zoomed(v, z, x === undefined || !fit.current ? [0, 0] : fromMiddle(x, y!)));

  // No dependencies: the box may come and go.
  useEffect(() => {
    const el = fit.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (isOver(e)) return;
      e.preventDefault();
      if (wheelZooms || e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
      else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  useEffect(() => {
    const el = fit.current;
    if (!space || !active || !el) return;
    const hold = (on: boolean) => { hand.current = on; fit.current?.classList.toggle("is-hand", on); };
    const down = (e: KeyboardEvent) => {
      if (e.key !== " " || e.defaultPrevented || isOver(e) || (e.target as Element).closest?.("input, textarea, [contenteditable], [role=combobox], .oc-popover")) return;
      e.preventDefault(); hold(true);
    };
    const up = (e: KeyboardEvent) => { if (e.key === " ") hold(false); };
    win.addEventListener("keydown", down); win.addEventListener("keyup", up);
    return () => { win.removeEventListener("keydown", down); win.removeEventListener("keyup", up); hold(false); };
  }, [space, active, win]);

  /** Drags the view from a press; `tap`: it was let go where it was pressed. */
  const pan = (e: PointerEvent, tap?: () => void) => {
    const { clientX, clientY } = e, from = view;
    startDrag(e, { slop: tap ? undefined : 0, tap, cursor: "grabbing", move: (m) => setView({ ...from, x: from.x + m.clientX - clientX, y: from.y + m.clientY - clientY }) });
  };
  /** The middle button is not `startDrag`'s (that one follows the main button): it pans for as long as it is held. */
  const middle = (e: PointerEvent) => {
    const win = viewOf(e.currentTarget as Element), { clientX, clientY, pointerId } = e, from = view;
    const move = (m: PointerEvent) => { if (m.pointerId === pointerId) setView({ ...from, x: from.x + m.clientX - clientX, y: from.y + m.clientY - clientY }); };
    const end = (u: PointerEvent) => { if (u.pointerId !== pointerId) return; win.removeEventListener("pointermove", move); win.removeEventListener("pointerup", end); win.removeEventListener("pointercancel", end); };
    win.addEventListener("pointermove", move); win.addEventListener("pointerup", end); win.addEventListener("pointercancel", end);
  };
  const twoFingers = () => { const [a, b] = [...touches.current.values()]; return { d: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P }; };
  const mine = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
  const lift = (e: PointerEvent) => { touches.current.delete(e.pointerId); if (touches.current.size < 2) pinch.current = null; };
  return {
    view, setView, fit, pan, zoomTo,
    zoomIn: () => zoomBy(1.25), zoomOut: () => zoomBy(1 / 1.25), reset: () => setView(home()),
    /** For the box around the surface; it sees a press before the surface does. */
    props: {
      onPointerDownCapture: (e: PointerEvent) => {
        if (isOver(e)) return;
        if (e.pointerType === "pen") penSeen.current = true;
        if (e.pointerType === "touch") {
          touches.current.set(e.pointerId, [e.clientX, e.clientY]);
          if (touches.current.size === 2) { mine(e); abort(); pinch.current = { ...twoFingers(), from: view }; return; }
          if (penSeen.current) { mine(e); pan(e); return; }
        }
        if (hand.current || e.button === 1) { mine(e); if (e.button === 1) middle(e); else pan(e); }
      },
      onPointerMoveCapture: (e: PointerEvent) => {
        if (e.pointerType === "touch" && touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
        const from = pinch.current;
        if (!from || touches.current.size < 2) return;
        e.stopPropagation();
        const now = twoFingers(), v = zoomed(from.from, (from.from.z * now.d) / from.d, fromMiddle(...from.mid));
        setView({ ...v, x: v.x + now.mid[0] - from.mid[0], y: v.y + now.mid[1] - from.mid[1] });
      },
      onPointerUp: lift, onPointerCancel: lift,
      // The browser's menu never opens over a drawing; it stays where something is typed.
      onContextMenu: (e: MouseEvent) => { if (!(e.target as Element).closest("input, textarea, [contenteditable]")) e.preventDefault(); },
    },
  };
}
export type DrawView = ReturnType<typeof useDrawView>;
