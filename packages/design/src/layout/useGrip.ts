import type { JSX, RefObject } from "preact";
import { useRef, useState } from "preact/hooks";
import { startDrag } from "../drag/session";

/** Dragging a border: `move` hears how far the pointer is from the press, in px; `cancel` (Esc) puts the size back. `vertical`: a border that goes up and down. */
export function dragBorder(e: PointerEvent, vertical: boolean, on: { move: (delta: number, e: PointerEvent) => void; drop?: () => void; cancel?: () => void; end?: () => void }): () => void {
  e.preventDefault();
  if (e.button !== 0) return () => {};
  const from = vertical ? e.clientY : e.clientX;
  return startDrag(e, { slop: 1, cursor: vertical ? "row" : "col", move: (m) => on.move((vertical ? m.clientY : m.clientX) - from, m), drop: on.drop, cancel: on.cancel, end: on.end });
}

export interface GripOpts {
  min: number;
  max: number;
  vertical?: boolean;
  /** The sized element lies after the grip: its size grows towards the start. */
  fromEnd?: boolean;
  /** Told the unclamped size while dragging. Returning false ends the drag (the panel closed or opened under the pointer). */
  onRaw?: (raw: number) => boolean | void;
}

/** The grip on the border of a sized element: dragged, or moved 8 px with the arrow keys; Esc puts the size back. */
export function useGrip(ref: RefObject<HTMLDivElement>, size: number, setSize: (n: number) => void, opts: GripOpts) {
  const [dragging, setDragging] = useState(false);
  const now = useRef(opts);
  now.current = opts;
  const clamp = (n: number) => Math.max(now.current.min, Math.min(now.current.max, n));
  const onPointerDown = (e: JSX.TargetedPointerEvent<HTMLButtonElement>) => {
    if (e.button === 0) setDragging(true);
    const stop = dragBorder(e, !!opts.vertical, {
      move: (_, m) => {
        const o = now.current;
        if (!ref.current) return;
        const r = ref.current.getBoundingClientRect(), p = o.vertical ? m.clientY - r.top : m.clientX - r.left;
        const raw = o.fromEnd ? (o.vertical ? r.height : r.width) - p : p;
        if (o.onRaw && o.onRaw(raw) === false) { stop(); return; }
        setSize(clamp(raw));
      },
      cancel: () => setSize(size),
      end: () => setDragging(false),
    });
  };
  const onKeyDown = (e: JSX.TargetedKeyboardEvent<HTMLButtonElement>) => {
    const d = ({ ArrowLeft: -8, ArrowUp: -8, ArrowRight: 8, ArrowDown: 8 } as Record<string, number>)[e.key];
    if (d) { e.preventDefault(); setSize(clamp(size + (opts.fromEnd ? -d : d))); }
  };
  // A press without a drag ends here; a drag ends in the session.
  return { dragging, props: { onPointerDown, onPointerUp: () => setDragging(false), onKeyDown } };
}
