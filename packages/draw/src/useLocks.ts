// The badge of a locked object (#585): it shows while the pointer is on the object, and a long press on it unlocks. A
// finger has no hover, so a tap on the object shows it for a moment.
import { useEffect, useRef, useState } from "preact/hooks";
import { viewOf } from "@openclapper/design";
import type { P } from "./geom.ts";
import { badgeAt } from "./locks.ts";
import type { Obj, Paper } from "./units.ts";

/** How long the badge is held to unlock, and how long it stays after a tap, in ms. */
export const HOLD_MS = 750;
const LINGER_MS = 3000;
/** A finger that goes further than this is no tap, and lets go of the badge, in px of the screen. */
const STRAY = 24, TAP = 8;
/** How far around the object's box the pointer may go without losing the badge, in px of the screen. */
const PAD = 14;
/** The selection's box with its handles, and the ends of a line (Surface). */
const HANDLES = ".dr-sel, .dr-node";

interface Locks {
  objs: readonly Obj[]; paper: Paper; scale: number;
  /** Something that selects is in hand, and one may edit. */
  on: boolean;
  /** The point (px of the paper) under the pointer, and how long a px of the screen is there. */
  at: (e: PointerEvent) => P; perPx: () => number;
  /** A drag is under way. */
  busy: () => boolean;
  unlock: (id: string) => void;
}

export function useLocks(l: Locks) {
  const [id, setId] = useState<string | null>(null);
  /** The badge was let go too soon: it says how. */
  const [hint, setHint] = useState(false);
  const [holding, setHolding] = useState(false);
  const hold = useRef<(() => void) | null>(null), linger = useRef<(() => void) | null>(null), tap = useRef<P | null>(null);
  const now = l.on && l.objs.some((o) => o.id === id && o.locked) ? id : null;

  const show = (to: string | null) => { linger.current?.(); if (to !== id) { setId(to); setHint(false); } };
  const stop = () => hold.current?.();
  const hide = () => { stop(); show(null); };
  const forAWhile = (win: Window) => {
    linger.current?.();
    const t = win.setTimeout(() => { linger.current = null; setId(null); setHint(false); }, LINGER_MS);
    linger.current = () => { win.clearTimeout(t); linger.current = null; };
  };
  useEffect(() => () => { stop(); linger.current?.(); }, []);
  const find = (e: PointerEvent, was: string | null) => badgeAt(l.objs, l.at(e), l.paper, l.scale, was, PAD * l.perPx());
  /** Where the pointer may go without losing the badge at once: the badge, and the surface with the selection's handles, which lie over objects and go on asking where it is. */
  const on = (e: PointerEvent) => { const to = e.relatedTarget as Element | null; return !!to?.closest?.(`.dr-lock, .dr-surface, ${HANDLES}`) && to.closest(".dr-view") === (e.currentTarget as Element).closest(".dr-view"); };

  return {
    id: now, hint, holding, stop, hide,
    /** For the surface's element. Something of the surface's own under the pointer (a light) hides what is under it. */
    surface: {
      move: (e: PointerEvent, own: boolean) => { if (e.pointerType !== "touch" && !hold.current && !l.busy()) show(l.on && !own ? find(e, now) : null); },
      leave: (e: PointerEvent) => { if (e.pointerType !== "touch" && !on(e)) show(null); },
      down: (e: PointerEvent) => { tap.current = e.pointerType === "touch" && e.isPrimary ? [e.clientX, e.clientY] : null; },
      up: (e: PointerEvent, own: boolean) => {
        const from = tap.current;
        tap.current = null;
        if (!from || !l.on || Math.hypot(e.clientX - from[0], e.clientY - from[1]) > TAP) return;
        const to = own ? null : find(e, null);
        show(to);
        if (to) forAWhile(viewOf(e.currentTarget as Element));
      },
    },
    /** For what is drawn over the surface: over a handle the pointer is still on the object under it; the badge itself stays, anything else there hides it. */
    over: {
      move: (e: PointerEvent) => {
        const at = e.target as Element;
        if (e.pointerType === "touch" || hold.current || l.busy() || at.closest(".dr-lock")) return;
        show(l.on && at.closest(HANDLES) ? find(e, now) : null);
      },
      leave: (e: PointerEvent) => { if (e.pointerType !== "touch" && !hold.current && !on(e)) show(null); },
    },
    /** The press under way is no tap: it opened a menu. */
    noTap: () => { tap.current = null; },
    badge: {
      onPointerLeave: (e: PointerEvent) => { if (e.pointerType !== "touch" && !hold.current && !on(e)) show(null); },
      // Pressing it takes the focus from nothing.
      onMouseDown: (e: MouseEvent) => e.preventDefault(),
      onPointerDown: (e: PointerEvent) => {
        if (e.button !== 0 || !now) return;
        e.stopPropagation();
        stop(); linger.current?.();
        const win = viewOf(e.currentTarget as Element), { pointerId, clientX, clientY } = e, touch = e.pointerType === "touch";
        const over = (say: boolean) => { win.clearTimeout(timer); win.removeEventListener("pointerup", up); win.removeEventListener("pointercancel", lost); win.removeEventListener("pointermove", move); hold.current = null; setHolding(false); setHint(say); if (touch) forAWhile(win); };
        const up = (u: PointerEvent) => { if (u.pointerId === pointerId) over(true); };
        const lost = (u: PointerEvent) => { if (u.pointerId === pointerId) over(false); };
        const move = (m: PointerEvent) => { if (m.pointerId === pointerId && Math.hypot(m.clientX - clientX, m.clientY - clientY) > STRAY) over(false); };
        const timer = win.setTimeout(() => { over(false); show(null); l.unlock(now); }, HOLD_MS);
        win.addEventListener("pointerup", up); win.addEventListener("pointercancel", lost); win.addEventListener("pointermove", move);
        hold.current = () => over(false);
        setHint(false); setHolding(true);
      },
    },
  };
}
