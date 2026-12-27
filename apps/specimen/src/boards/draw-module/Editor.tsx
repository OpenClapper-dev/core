// The small live editor every frame of the draw-module board runs (#558): a paper with objects, the selection box
// with corner and edge handles and its rotation zones, the Scale tool, snapping, the text box, locked objects that
// let clicks through, the right-click menu and the stencil tool. The rules are the pure modules beside this file
// (geom, snap, text, stack); this file is only the pointer, the keys and the drawing, and is not meant to be lifted.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Button, ContextMenu, cx, EditorLayout, Icon, startDrag, StatusBar, Switch, Toolbar, ToolbarSpacer, ToolRail, Tooltip, type DragCursor, type IconName, type MenuItemData } from "@openclapper/design";
import { keyFor } from "@studio/shortcuts";
import { anchorOf, angleTo, boundsOf, boxAt, centreOf, clampFactors, cornersOf, inBox, inSteps, isEdge, keepsRatio, norm, pointOf, resizeFactors, scalePart, turnPart, type Box, type Handle, type P } from "./geom";
import { fitTexts, forgetWidths, isLine, ObjView, StencilArt, type DObj } from "./objects";
import { labelOf, Layers, Properties, type PanelApi } from "./panels";
import type { Scene, ToolId } from "./scenes";
import { snapMove, snapResize, targetsOf, type Guide, type Targets } from "./snap";
import { canReorder, duplicate, group, kidsOf, reorder, topsOf, ungroup, type Order } from "./stack";
import { StencilPicker, type Stencil } from "./stencils";
import { LINE, PAD } from "./text";

/** The keys of what is new here, written as the shortcut table writes them (docs/design.md, "Text"); the build adds them to `shortcuts.ts`. */
const KEYS = { scale: "K", front: "Ctrl + Shift + ]", forward: "Ctrl + ]", backward: "Ctrl + [", back: "Ctrl + Shift + [" } as const;
const TOOLS: Record<ToolId, { icon: IconName; label: string; kbd: string }> = {
  select: { icon: "cursor", label: "Move", kbd: keyFor("canvas", "select") },
  scale: { icon: "expand", label: "Scale", kbd: KEYS.scale },
  text: { icon: "text", label: "Text", kbd: keyFor("canvas", "text") },
  stencil: { icon: "stencil", label: "Stencil", kbd: keyFor("canvas", "stencil") },
};
const ROTATE = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12a7 7 0 1 1 3 5.7" stroke="white" stroke-width="5"/><path d="M5 12a7 7 0 1 1 3 5.7"/><path d="M4 16l4 2l1 -4.5" stroke="white" stroke-width="5"/><path d="M4 16l4 2l1 -4.5"/></svg>')}") 12 12, crosshair`;
/** The handles by name, for the markup and the cursor. */
const HANDLES: [string, Handle][] = [["nw", [-1, -1]], ["n", [0, -1]], ["ne", [1, -1]], ["e", [1, 0]], ["se", [1, 1]], ["s", [0, 1]], ["sw", [-1, 1]], ["w", [-1, 0]]];
const CURSORS = ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"];
/** No side gets shorter than this by dragging, in px of the paper; a press on the lock badge unlocks after this long. */
const MIN = 8, HOLD_MS = 600;
const SNAP_PX = 6, STENCIL_PX = 96;

interface Mods { shift: boolean; alt: boolean; ctrl: boolean }
let serial = 0;
const uid = () => `n${(++serial).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const r0 = (v: number) => Math.round(v);
const cursorOf = (h: Handle, rot: number) => CURSORS[((Math.round((Math.atan2(h[1], h[0]) * 180 / Math.PI + rot) / 45) % 4) + 4) % 4];

export function Editor({ scene, children }: { scene: Scene; children?: ComponentChildren }) {
  const { paper } = scene;
  // The objects: what is drawn, the same for a drag's callbacks (`live`), and what Ctrl + Z goes back to.
  const [objs, setShown] = useState<DObj[]>(() => fitTexts(scene.objs));
  const live = useRef(objs), past = useRef<DObj[][]>([]), future = useRef<DObj[][]>([]);
  const set = (next: DObj[]) => { const n = fitTexts(next); live.current = n; setShown(n); };
  const begin = () => { past.current.push(live.current); future.current = []; };
  const change = (next: DObj[]) => { begin(); set(next); };
  const put = (changed: DObj[]) => { const m = new Map(changed.map((o) => [o.id, o])); set(live.current.map((o) => m.get(o.id) ?? o)); };
  const undo = () => { const p = past.current.pop(); if (p) { future.current.push(live.current); set(p); } };
  const redo = () => { const p = future.current.pop(); if (p) { past.current.push(live.current); set(p); } };

  const [sel, setSel] = useState<string[]>(scene.sel ?? []);
  const [tool, setTool] = useState<ToolId>("select");
  const [snap, setSnap] = useState(true);
  const [gridOn, setGridOn] = useState(!!scene.gridOn);
  const [multiLock, setMultiLock] = useState(true);
  const [open, setOpen] = useState<string[]>(scene.open ?? []);
  const [editing, setEditing] = useState<string | null>(null);
  const [lastSize, setLastSize] = useState(32);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [band, setBand] = useState<[P, P] | null>(null);
  const [turning, setTurning] = useState<Box | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; ids: string[] } | null>(null);
  const [hoverLock, setHoverLock] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [hint, setHint] = useState(false);
  const [hand, setHand] = useState<Stencil | null>(null);
  const [picker, setPicker] = useState(false);
  const [recent, setRecent] = useState<Stencil[]>([]);
  const [ghost, setGhost] = useState<P | null>(null);
  const [view, setView] = useState({ z: 0.5, x: 0, y: 0 });
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), paperEl = useRef<HTMLDivElement>(null);
  const z = useRef(view.z), before = useRef(""), hold = useRef<number | null>(null), busy = useRef(false);
  z.current = view.z;

  useLayoutEffect(() => {
    const el = stage.current!;
    const fit = () => { const r = el.getBoundingClientRect(), k = Math.max(0.05, Math.min((r.width - 72) / paper.w, (r.height - 72) / paper.h)); setView({ z: k, x: (r.width - paper.w * k) / 2, y: (r.height - paper.h * k) / 2 }); };
    fit();
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  // The text font arrives after the first paint: measure again with it.
  useEffect(() => { void root.current!.ownerDocument.fonts.ready.then(() => { forgetWidths(); set(live.current.map((o) => (o.kind === "text" ? { ...o } : o))); }); }, []);

  // ---------- What is selected ----------
  const byId = new Map(objs.map((o) => [o.id, o]));
  const frozenIn = (os: readonly DObj[], o: DObj) => o.locked || (!!o.group && !!os.find((g) => g.id === o.group)?.locked);
  const shownIn = (os: readonly DObj[], o: DObj) => o.visible && (!o.group || os.find((g) => g.id === o.group)?.visible !== false);
  const frozen = (o: DObj) => frozenIn(objs, o), shown = (o: DObj) => shownIn(objs, o);
  /** The objects a selection stands for: itself, or a group's members. */
  const partsOf = (os: readonly DObj[], ids: readonly string[]) => os.filter((o) => o.kind !== "group" && (ids.includes(o.id) || (!!o.group && ids.includes(o.group))));
  const free = (os: readonly DObj[], ids: readonly string[]) => partsOf(os, ids).filter((o) => !frozenIn(os, o) && shownIn(os, o));
  const ids = sel.filter((id) => byId.has(id));
  const one = ids.length === 1 ? byId.get(ids[0])! : null, single = one && one.kind !== "group" ? one : null;
  const parts = free(objs, ids);
  const box: Box | null = turning ?? (single ? (parts.length ? single : null) : parts.length ? boundsOf(parts) : null);
  const lockFixed = single?.kind === "stencil";
  const lock = lockFixed || (single ? !!single.keepRatio : one ? one.keepRatio !== false : multiLock);
  const scaling = tool === "scale", pointing = tool === "select" || tool === "scale";
  const pick = (to: string[]) => { setSel(to); setMenu(null); };

  // ---------- The pointer ----------
  const at = (e: { clientX: number; clientY: number }): P => { const r = paperEl.current!.getBoundingClientRect(); return [(e.clientX - r.left) / z.current, (e.clientY - r.top) / z.current]; };
  const modsOf = (e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): Mods => ({ shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
  /**
   * One drag on the design system's `startDrag` (Esc puts everything back, the release is never a click). Shift, Alt
   * and Ctrl count from the moment they are pressed, also while the pointer rests. `undoable`: one step for Ctrl + Z.
   */
  const drag = (e: PointerEvent, s: { slop?: number; cursor?: DragCursor; undoable?: boolean; begin?: (p: P, m: Mods) => boolean | void; apply: (p: P, m: Mods) => void; done?: (p: P, m: Mods) => void }) => {
    const win = (e.currentTarget as Element).ownerDocument.defaultView!;
    let m = modsOf(e), p = at(e), snapshot: DObj[] | null = null;
    const keys = (k: KeyboardEvent) => {
      if (k.key !== "Shift" && k.key !== "Alt" && k.key !== "Control" && k.key !== "Meta") return;
      k.preventDefault();
      m = modsOf(k); s.apply(p, m);
    };
    startDrag(e, {
      slop: s.slop, cursor: s.cursor ?? "default",
      start: (ev) => {
        m = modsOf(ev);
        if (s.undoable) { snapshot = live.current; begin(); }
        if (s.begin?.(at(e), m) === false) { if (s.undoable) past.current.pop(); return false; }
        busy.current = true;
        win.addEventListener("keydown", keys); win.addEventListener("keyup", keys);
        return true;
      },
      move: (ev) => { m = modsOf(ev); p = at(ev); s.apply(p, m); },
      drop: (ev) => s.done?.(at(ev), modsOf(ev)),
      cancel: () => { if (snapshot) { set(snapshot); past.current.pop(); } },
      end: () => { busy.current = false; win.removeEventListener("keydown", keys); win.removeEventListener("keyup", keys); setGuides([]); setNote(null); setBand(null); setTurning(null); },
    });
  };
  /** Everything a moved or resized box can be held by: the other objects that are shown, the paper, the grid. */
  const targetsFor = (os: readonly DObj[], moving: ReadonlySet<string>): Targets =>
    targetsOf(os.filter((o) => o.kind !== "group" && !moving.has(o.id) && shownIn(os, o)).map((o) => ({ id: o.id, name: labelOf(o), box: o, bounds: boundsOf([o]) })), paper, gridOn ? scene.grid : null);
  const scaled = (o: DObj, anchor: P, f: P, content: boolean): DObj => {
    // A text without a wrap width keeps its box to its lines; it only moves, and grows with the scale tool.
    const { fixed: _fixed, ...n } = scalePart({ ...o, fixed: o.kind === "stencil" || (o.kind === "picture" && !!o.keepRatio) }, anchor, f, content);
    return n;
  };
  const sameAs = (gs: Guide[]) => gs.flatMap((g) => ("same" in g ? [`same ${g.same === "w" ? "width" : "height"} as ${g.as}`] : []));

  /** Pressed on an object: selects it (Shift adds or leaves out), and a drag moves what is selected (Alt: a copy). */
  const grab = (o: DObj) => (e: PointerEvent) => {
    if (e.button !== 0 || !pointing) return;
    e.stopPropagation();
    const id = o.group && !ids.includes(o.id) ? o.group : o.id;
    const next = e.shiftKey ? (ids.includes(id) ? ids.filter((s) => s !== id) : [...ids, id]) : ids.includes(id) ? ids : [id];
    pick(next);
    const p0 = at(e);
    let orig: DObj[] = [], box0: Box = { x: 0, y: 0, w: 0, h: 0 }, targets: Targets = { xs: [], ys: [], sizes: [] }, dragged = false;
    // A click on one of several selected objects, without a drag, selects that one alone.
    if (!e.shiftKey && ids.length > 1 && ids.includes(id)) (e.currentTarget as Element).ownerDocument.defaultView!.addEventListener("pointerup", () => { if (!dragged) pick([id]); }, { once: true });
    drag(e, {
      undoable: true, cursor: "grabbing",
      begin: (_p, m) => {
        dragged = true;
        let os = live.current, moving = next;
        if (m.alt) { const d = duplicate(os, next, uid); os = d.objs; set(os); moving = d.copies.filter((c) => !c.group).map((c) => c.id); setSel(moving); }
        orig = free(os, moving);
        if (!orig.length) return false;
        box0 = boundsOf(orig); targets = targetsFor(os, new Set(orig.map((x) => x.id)));
        return true;
      },
      apply: (p, m) => {
        const s = snap && !m.ctrl ? snapMove(box0, [p[0] - p0[0], p[1] - p0[1]], targets, SNAP_PX / z.current) : { d: [p[0] - p0[0], p[1] - p0[1]] as P, guides: [] };
        put(orig.map((x) => ({ ...x, x: x.x + s.d[0], y: x.y + s.d[1] })));
        setGuides(s.guides);
      },
    });
  };

  /** A handle of the selection's box: a corner or an edge (#575), of one object or of several (#589). */
  const resize = (h: Handle) => (e: PointerEvent) => {
    if (e.button !== 0 || !box) return;
    e.stopPropagation();
    const os = live.current, box0 = box, one0 = single, orig = one0 ? [one0] : free(os, ids), lock0 = lock;
    const targets = targetsFor(os, new Set(orig.map((x) => x.id)));
    // A text's side handle sets where it wraps; its letters keep their size (#571).
    const wrap = one0?.kind === "text" && !scaling;
    drag(e, {
      slop: 0, undoable: true, cursor: box0.rot ? "default" : h[1] === 0 ? "col" : h[0] === 0 ? "row" : "default",
      apply: (p, m) => {
        const ratio = !wrap && keepsRatio(h, { lock: lock0, shift: m.shift, fixed: one0?.kind === "stencil", scaling }), mode = { ratio, centre: m.alt };
        let f = clampFactors(box0, resizeFactors(box0, h, p, mode), MIN, ratio), held: Guide[] = [];
        if (snap && !m.ctrl) { const s = snapResize(box0, h, f, mode, targets, SNAP_PX / z.current); f = clampFactors(box0, s.f, MIN, ratio); held = s.guides; }
        const nb = boxAt(box0, h, f, m.alt);
        if (one0) put([{ ...one0, x: nb.x, y: nb.y, w: nb.w, h: nb.h, ...(scaling ? { width: one0.width * f[0], ...(one0.size != null ? { size: one0.size * f[0] } : {}) } : {}), ...(wrap ? { auto: false } : {}) }]);
        else { const anchor = anchorOf(box0, h, m.alt); put(orig.map((x) => scaled(x, anchor, f, scaling))); }
        setGuides(held);
        setNote([`${r0(nb.w)} × ${r0(one0?.kind === "text" ? live.current.find((x) => x.id === one0.id)!.h : nb.h)}`, ...sameAs(held)].join(" · "));
      },
      done: () => { const t = one0?.kind === "text" && scaling ? live.current.find((x) => x.id === one0.id) : null; if (t?.size) setLastSize(Math.round(t.size)); },
    });
  };

  /** A rotation zone outside a corner: turns one object around its centre, several around the middle of their box. */
  const rotate = (e: PointerEvent) => {
    if (e.button !== 0 || !box) return;
    e.stopPropagation();
    const box0 = box, one0 = single, orig = one0 ? [one0] : free(live.current, ids), c = centreOf(box0), from = angleTo(c, at(e));
    drag(e, {
      slop: 0, undoable: true,
      apply: (p, m) => {
        let deg = angleTo(c, p) - from;
        if (m.shift) deg = one0 ? inSteps((one0.rot ?? 0) + deg) - (one0.rot ?? 0) : inSteps(deg);
        put(orig.map((x) => turnPart(x, c, deg)));
        if (!one0) setTurning({ ...box0, rot: deg });
        setNote(`${r0(one0 ? norm((one0.rot ?? 0) + deg) : norm(deg))}°`);
      },
    });
  };

  /** One end of a line or an arrow: the other end stays. */
  const endNode = (o: DObj, which: 0 | 1) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const ends = [o.pts![0], o.pts![o.pts!.length - 1]].map((q) => pointOf(o, [q[0] * 2 - 1, q[1] * 2 - 1])), other = ends[1 - which];
    drag(e, {
      slop: 0, undoable: true,
      apply: (p) => {
        const a = which === 0 ? p : other, b = which === 0 ? other : p, x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]);
        put([{ ...o, x, y, w, h, rot: 0, pts: [a, b].map((q): P => [w ? (q[0] - x) / w : 0, h ? (q[1] - y) / h : 0]) }]);
      },
    });
  };

  /** Pressed on the paper or beside it: a tool acts there; with Move a drag draws a box that selects what it touches. */
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = at(e);
    if (tool === "text") {
      // No focus change from this press, or it would take the focus from the text about to be typed.
      e.preventDefault();
      const id = uid(), size = lastSize;
      before.current = "";
      change([...live.current, { id, kind: "text", name: "", text: "", size, auto: true, x: p[0] - PAD * size, y: p[1] - (LINE * size) / 2 - PAD * size, w: 0, h: 0, stroke: "#1c1c1c", width: 0, opacity: 1, visible: true, locked: false }]);
      pick([id]); setEditing(id); setTool("select");
      return;
    }
    if (tool === "stencil") {
      if (!hand) { setPicker(true); return; }
      const id = uid();
      change([...live.current, { id, kind: "stencil", name: `Stencil: ${hand.name}`, icon: hand.name, art: hand.art, x: p[0] - STENCIL_PX / 2, y: p[1] - STENCIL_PX / 2, w: STENCIL_PX, h: STENCIL_PX, stroke: "#1c1c1c", width: 0, opacity: 1, visible: true, locked: false }]);
      setRecent((r) => [hand, ...r.filter((x) => x.name !== hand.name)].slice(0, 12));
      pick([id]); setTool("select"); setGhost(null);
      return;
    }
    const add = e.shiftKey ? ids : [];
    if (!add.length) pick([]);
    drag(e, {
      apply: (q) => setBand([p, q]),
      done: (q) => {
        const x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), y0 = Math.min(p[1], q[1]), y1 = Math.max(p[1], q[1]), os = live.current;
        // Objects that are not in a group and groups as a whole, shown and not locked, by their box.
        const hit = topsOf(os).filter((t) => !t.locked && shownIn(os, t)).filter((t) => { const b = boundsOf(t.kind === "group" ? kidsOf(os, t.id) : [t]); return b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0; }).map((t) => t.id);
        pick([...add, ...hit.filter((id) => !add.includes(id))]);
      },
    });
  };

  // ---------- Locked objects (#585) ----------
  /** A locked object or group that is not inside a locked group, the topmost under a point. */
  const lockedAt = (p: P) => [...topsOf(objs)].reverse().find((t) => t.locked && shown(t) && (t.kind === "group" ? kidsOf(objs, t.id).some((k) => inBox(k, p)) : inBox(t, p)))?.id ?? null;
  const hover = (e: PointerEvent) => {
    if (busy.current) return;
    if (tool === "stencil" && hand) { setGhost(at(e)); return; }
    if (!pointing) return;
    const on = e.target as Element;
    // The badge keeps what it belongs to; an object that can be clicked hides the locked one under it.
    if (on.closest(".dm-lock")) return;
    const id = on.closest("[data-obj], .dm-sel, .dm-node") ? null : lockedAt(at(e));
    if (id !== hoverLock) { setHoverLock(id); setHint(false); }
  };
  const lockBox = (id: string): Box | null => { const o = byId.get(id); return !o ? null : o.kind === "group" ? boundsOf(kidsOf(objs, id)) : o; };
  const unlock = (id: string) => { change(live.current.map((o) => (o.id === id ? { ...o, locked: false } : o))); setHoverLock(null); setHolding(false); setHint(false); };
  const pressLock = (id: string) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    const win = (e.currentTarget as Element).ownerDocument.defaultView!;
    setHolding(true); setHint(false);
    hold.current = win.setTimeout(() => { hold.current = null; unlock(id); }, HOLD_MS);
    // Let go too soon, on the badge or beside it: it stays locked and says how.
    win.addEventListener("pointerup", () => { if (hold.current == null) return; win.clearTimeout(hold.current); hold.current = null; setHolding(false); setHint(true); }, { once: true });
  };

  // ---------- The right-click menu (#583) ----------
  /** The menu for an object: one outside the selection is selected first (as in Files). On the paper a group's member stands for its group. */
  const openMenu = (e: MouseEvent, id: string | null, fromList = false) => {
    const o = id ? byId.get(id) : null, target = o ? (!fromList && o.group && !ids.includes(o.id) ? o.group : o.id) : null;
    showMenu(e, target ? (ids.includes(target) ? ids : [target]) : []);
  };
  const showMenu = (e: MouseEvent, cur: string[]) => {
    e.preventDefault(); e.stopPropagation();
    setSel(cur);
    if (!cur.length) { setMenu(null); return; }
    const r = root.current!.getBoundingClientRect();
    setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, ids: cur });
  };
  const menuBox = useRef<HTMLDivElement>(null);
  // Kept inside the frame: near an edge it opens the other way.
  useLayoutEffect(() => {
    const el = menuBox.current?.firstElementChild as HTMLElement | null, r = root.current?.getBoundingClientRect();
    if (!el || !r || !menu) return;
    const m = el.getBoundingClientRect(), x = menu.x + m.width > r.width - 4 ? Math.max(4, menu.x - m.width) : menu.x, y = menu.y + m.height > r.height - 4 ? Math.max(4, menu.y - m.height) : menu.y;
    if (x !== menu.x || y !== menu.y) setMenu({ ...menu, x, y });
  }, [menu]);
  const selected = (os: readonly DObj[], which: readonly string[]) => os.filter((o) => which.includes(o.id));
  const order = (how: Order, which = ids) => { if (which.length && canReorder(live.current, which, how)) change(reorder(live.current, which, how)); };
  const remove = (which = ids) => { if (!which.length) return; change(live.current.filter((o) => !which.includes(o.id) && !(o.group && which.includes(o.group)))); pick([]); };
  const copy = (which = ids) => {
    if (!which.length) return;
    const d = duplicate(live.current, which, uid, (o) => (o.kind === "group" ? {} : { x: o.x + 24, y: o.y + 24 }));
    change(d.objs); pick(d.copies.filter((c) => !c.group).map((c) => c.id));
  };
  const makeGroup = (which = ids) => {
    const g = group<DObj>(live.current, which, () => ({ id: uid(), kind: "group", name: "Group", x: 0, y: 0, w: 0, h: 0, stroke: 0, width: 0, opacity: 1, visible: true, locked: false, keepRatio: true }));
    if (g) { change(g.objs); pick([g.id]); setOpen([...open, g.id]); }
  };
  const takeApart = (which = ids) => { const g = selected(live.current, which).find((o) => o.kind === "group"); if (!g) return; const kids = kidsOf(live.current, g.id).map((k) => k.id); change(ungroup(live.current, g.id)); pick(kids); };
  const patch = (which: string[], c: Partial<DObj>) => change(live.current.map((o) => (which.includes(o.id) ? { ...o, ...c } : o)));
  const menuItems = (which: string[]): (MenuItemData & { run?: () => void })[] => {
    const os = selected(objs, which), allLocked = os.every((o) => o.locked), aGroup = os.find((o) => o.kind === "group"), loose = os.filter((o) => !o.group && o.kind !== "group");
    // A locked object offers only its way out: it is not moved in the stack, copied or deleted by accident.
    if (allLocked) return [{ id: "lock", label: "Unlock", icon: "unlock", run: () => patch(which, { locked: false }) }];
    const step = (how: Order, label: string) => ({ id: how, label, kbd: KEYS[how], disabled: !canReorder(objs, which, how), run: () => order(how, which) });
    return [
      step("front", "Bring to front"), step("forward", "Bring forward"), step("backward", "Send backward"), step("back", "Send to back"),
      { separator: true },
      { id: "duplicate", label: "Duplicate", icon: "copy", kbd: keyFor("canvas", "duplicate"), disabled: os.some((o) => !!o.group), run: () => copy(which) },
      aGroup && os.length === 1
        ? { id: "ungroup", label: "Ungroup", icon: "group", kbd: keyFor("canvas", "ungroup"), run: () => takeApart(which) }
        : { id: "group", label: "Group", icon: "group", kbd: keyFor("canvas", "group"), disabled: loose.length < 2, run: () => makeGroup(which) },
      { id: "lock", label: "Lock", icon: "lock", run: () => patch(which, { locked: true }) },
      { id: "hide", label: "Hide", icon: "eye-off", run: () => { patch(which, { visible: false }); pick([]); } },
      { separator: true },
      { id: "delete", label: "Delete", icon: "trash", danger: true, kbd: keyFor("canvas", "remove"), run: () => remove(which) },
    ];
  };

  // ---------- Keys ----------
  useEffect(() => {
    const doc = root.current!.ownerDocument;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input:not([type=checkbox]), textarea, [contenteditable], [role=combobox], .oc-popover, .dm-picker")) return;
      const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
      // The bracket keys by where they are on the keyboard, so a layout without them at hand has the same two keys.
      const bracket = e.code === "BracketRight" || e.key === "]" || e.key === "}" ? 1 : e.code === "BracketLeft" || e.key === "[" || e.key === "{" ? -1 : 0;
      if (mod && bracket) { e.preventDefault(); order(bracket > 0 ? (e.shiftKey ? "front" : "forward") : e.shiftKey ? "back" : "backward"); }
      else if (mod && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && k === "y") { e.preventDefault(); redo(); }
      else if (mod && k === "d") { e.preventDefault(); copy(); }
      else if (mod && k === "g") { e.preventDefault(); if (e.shiftKey) takeApart(); else makeGroup(); }
      else if (mod && k === "a") { e.preventDefault(); pick(topsOf(objs).filter((o) => !o.locked && shown(o)).map((o) => o.id)); }
      else if ((e.key === "Delete" || e.key === "Backspace") && ids.length) { e.preventDefault(); remove(); }
      else if (e.key === "Escape") { pick([]); setTool("select"); setHand(null); setPicker(false); setGhost(null); }
      else if (e.key === "Enter" && single?.kind === "text" && !frozen(single)) { e.preventDefault(); startEdit(single); }
      else if (e.key.startsWith("Arrow") && parts.length && !mod) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1, dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0, dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
        // From what is there now, not from the last drawing: two presses can come within one frame.
        begin(); put(free(live.current, ids).map((o) => ({ ...o, x: o.x + dx, y: o.y + dy })));
      }
      else if (!mod && !e.altKey) { const hit = scene.tools.find((id) => TOOLS[id].kbd.toLowerCase() === k); if (hit) chooseTool(hit); }
    };
    doc.addEventListener("keydown", key);
    return () => doc.removeEventListener("keydown", key);
  });
  const chooseTool = (id: string) => { setTool(id as ToolId); setHoverLock(null); if (id === "stencil") { setPicker(true); setHand(null); } else { setPicker(false); setHand(null); setGhost(null); } };
  const startEdit = (o: DObj) => { before.current = o.text ?? ""; begin(); pick([o.id]); setEditing(o.id); };
  const endEdit = (o: DObj, keep: boolean) => {
    setEditing(null);
    const now = live.current.find((x) => x.id === o.id);
    if (!now) return;
    const text = (keep ? now.text ?? "" : before.current).replace(/\s+$/, "");
    // A text left empty is no object.
    if (!text.trim()) { set(live.current.filter((x) => x.id !== o.id)); pick([]); return; }
    put([{ ...now, text }]);
  };

  // ---------- The panels ----------
  const api: PanelApi = {
    objs, ids, one, single, box: single ?? (parts.length ? boundsOf(parts) : null), lock, lockFixed: !!lockFixed, open, setOpen, frozen, shown,
    setLock: (on) => { if (single) patch([single.id], { keepRatio: on }); else if (one) patch([one.id], { keepRatio: on }); else setMultiLock(on); },
    patch,
    setBox: (c) => {
      if (single) {
        const k = c.w != null ? c.w / single.w : c.h != null ? c.h / single.h : 1, both = lock && single.kind !== "text" && !isLine(single);
        patch([single.id], { ...c, ...(both && c.w != null ? { h: single.h * k } : {}), ...(both && c.h != null ? { w: single.w * k } : {}), ...(single.kind === "text" && c.w != null ? { auto: false } : {}) });
        return;
      }
      const b = boundsOf(parts);
      if (c.x != null || c.y != null) { begin(); put(parts.map((o) => ({ ...o, x: o.x + (c.x ?? b.x) - b.x, y: o.y + (c.y ?? b.y) - b.y }))); return; }
      const fx = c.w != null ? c.w / b.w : lock && c.h != null ? c.h / b.h : 1, fy = c.h != null ? c.h / b.h : lock && c.w != null ? c.w / b.w : 1;
      begin(); put(parts.map((o) => scaled(o, [b.x, b.y], [fx, fy], false)));
    },
    setRot: (deg) => { if (single) patch([single.id], { rot: norm(deg) }); },
    setTextSize: (px) => { if (single) { patch([single.id], { size: px }); setLastSize(px); } },
    pick: (id, add) => pick(add ? (ids.includes(id) ? ids.filter((s) => s !== id) : [...ids, id]) : [id]),
    menu: (e, id) => openMenu(e, id, true),
  };

  // ---------- Drawing ----------
  // A level line has no edge to pull, and a stencil's ratio is fixed (#575: edge handles are for objects without a fixed ratio): corners only.
  const handles = !box || turning ? [] : single?.kind === "stencil" ? HANDLES.filter(([, h]) => !isEdge(h)) : single && isLine(single) ? (scaling ? HANDLES.filter(([, h]) => !isEdge(h)) : []) : single?.kind === "text" && !scaling ? HANDLES.filter(([n]) => n === "e" || n === "w") : HANDLES;
  const small = (side: number) => side * view.z < 28;
  const nodes = single && isLine(single) && !scaling && parts.length && single.pts ? [single.pts[0], single.pts[single.pts.length - 1]].map((q) => pointOf(single, [q[0] * 2 - 1, q[1] * 2 - 1])) : [];
  const under = box ? boundsOf([box]) : null;
  const badge = hoverLock && pointing && byId.get(hoverLock)?.locked ? lockBox(hoverLock) : null, badgeAt = badge ? cornersOf(badge)[1] : null;
  const count = objs.filter((o) => o.kind !== "group").length;
  const dim = (b: Box, side: "w" | "h", key: string) => <span key={key} className={`dm-dim dm-dim--${side}`} style={{ left: b.x, top: b.y, width: side === "w" ? b.w : undefined, height: side === "h" ? b.h : undefined }} />;

  return (
    <div ref={root} className="dm">
      <EditorLayout
        toolbar={
          <Toolbar>
            <Button size="sm" variant="quiet" icon="undo" label={`Undo (${keyFor("canvas", "undo")})`} disabled={!past.current.length} onClick={undo} />
            <Button size="sm" variant="quiet" icon="redo" label={`Redo (${keyFor("canvas", "redo")})`} disabled={!future.current.length} onClick={redo} />
            <Switch checked={snap} onChange={setSnap}>Snap</Switch>
            {scene.grid && <Switch checked={gridOn} onChange={setGridOn}>Grid</Switch>}
            <ToolbarSpacer />
            {children}
          </Toolbar>
        }
        toolRail={<ToolRail tools={scene.tools.map((id) => ({ id, ...TOOLS[id] }))} value={tool} onChange={chooseTool} />}
        inspector={scene.panels.length ? <div className="dm-side">{scene.panels.includes("properties") && <Properties api={api} />}{scene.panels.includes("layers") && <Layers api={api} />}</div> : undefined}
        inspectorWidth={scene.panels.length ? 288 : undefined}
        statusBar={<StatusBar>{count} objects{ids.length > 0 && <> · {ids.length} selected</>}{scaling && <> · Scale: line widths and text sizes grow with the object</>}{tool === "stencil" && hand && <> · <strong>{hand.name}</strong> is placed where you click</>}</StatusBar>}
        canvas={
          <div ref={stage} className={cx("dm-stage", tool === "text" && "is-text", tool === "stencil" && hand && "is-placing")} onPointerDown={down} onPointerMove={hover} onPointerLeave={() => { setGhost(null); }}
            onContextMenu={(e) => { const p = at(e); if (box && ids.length && inBox(box, p, 8 / view.z)) showMenu(e, ids); else openMenu(e, lockedAt(p), true); }}>
            {/* The paper is white in both themes, so what is drawn on it (handles, guides, the badge) takes Sun's colours. */}
            <div ref={paperEl} className="dm-paper" data-theme="light" style={{ width: paper.w, height: paper.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, "--inv": 1 / view.z }}>
              {gridOn && scene.grid && <div className="dm-grid" style={{ "--g": `${scene.grid}px` }} />}
              {objs.filter((o) => o.kind !== "group" && shown(o)).map((o) => (
                <ObjView key={o.id} o={o} paper={paper} onGrab={frozen(o) || !pointing ? undefined : grab(o)} onMenu={frozen(o) ? undefined : (e) => openMenu(e, o.id)}
                  editing={editing === o.id} onType={(text) => put([{ ...live.current.find((x) => x.id === o.id)!, text }])} onDone={(keep) => endEdit(o, keep)} onEdit={() => { if (pointing && !frozen(o)) startEdit(o); }} />
              ))}
              <div className="dm-ui">
                {/* A locked object selected in Layers: an outline to find it by, nothing to drag. */}
                {partsOf(objs, ids).filter((o) => frozen(o) && shown(o)).map((o) => <span key={o.id} className="dm-mark dm-mark--locked" style={{ left: o.x, top: o.y, width: o.w, height: o.h, transform: o.rot ? `rotate(${o.rot}deg)` : undefined }} />)}
                {!single && !turning && parts.map((o) => <span key={o.id} className="dm-mark" style={{ left: o.x, top: o.y, width: o.w, height: o.h, transform: o.rot ? `rotate(${o.rot}deg)` : undefined }} />)}
                {box && pointing && !editing && !nodes.length && (
                  <span className={cx("dm-sel", scaling && "is-scaling")} data-sel style={{ left: box.x, top: box.y, width: box.w, height: box.h, transform: box.rot ? `rotate(${box.rot}deg)` : undefined }}>
                    {handles.length > 0 && [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => <i key={`r${x}${y}`} className="dm-rot" data-rot={`${y < 0 ? "n" : "s"}${x < 0 ? "w" : "e"}`} style={{ left: x < 0 ? undefined : "100%", right: x < 0 ? "100%" : undefined, top: y < 0 ? undefined : "100%", bottom: y < 0 ? "100%" : undefined, cursor: ROTATE }} title={`Rotate (${keyFor("canvas", "turnSteps")}: steps of 15°)`} onPointerDown={rotate} />)}
                    {handles.filter(([, h]) => isEdge(h) && !small(h[0] ? box.h : box.w)).map(([n, h]) => <i key={n} className={`dm-edge dm-edge--${n}`} data-handle={n} style={{ cursor: cursorOf(h, box.rot ?? 0) }} onPointerDown={resize(h)} />)}
                    {handles.filter(([, h]) => !isEdge(h)).map(([n, h]) => <i key={n} className={`dm-handle dm-handle--${n}`} data-handle={n} style={{ cursor: cursorOf(h, box.rot ?? 0) }} onPointerDown={resize(h)} />)}
                  </span>
                )}
                {pointing && nodes.map((q, k) => <i key={k} className="dm-node" data-node={k} style={{ left: q[0], top: q[1] }} onPointerDown={endNode(single!, k as 0 | 1)} />)}
                {guides.map((g, i) => ("line" in g
                  ? <span key={i} className={`dm-guide dm-guide--${g.line}`} style={g.line === "v" ? { left: g.at } : { top: g.at }} />
                  : [byId.get(g.id) && dim(byId.get(g.id)!, g.same, `o${i}`), box && dim(box, g.same, `m${i}`)]))}
                {note && under && <span className="dm-note" style={{ left: under.x + under.w / 2, top: under.y + under.h }}>{note}</span>}
                {band && <span className="dm-band" style={{ left: Math.min(band[0][0], band[1][0]), top: Math.min(band[0][1], band[1][1]), width: Math.abs(band[1][0] - band[0][0]), height: Math.abs(band[1][1] - band[0][1]) }} />}
                {badgeAt && hoverLock && (
                  <span className="dm-lock" style={{ left: badgeAt[0], top: badgeAt[1] }}>
                    <Tooltip label={hint ? "Press and hold to unlock" : "Unlock"} open={hint || undefined} side="bottom">
                      <button type="button" className={cx("dm-lock__btn", holding && "is-holding")} aria-label="Unlock" style={{ "--hold": `${HOLD_MS}ms` }} onPointerDown={pressLock(hoverLock)} onContextMenu={(e) => e.preventDefault()}>
                        <svg className="dm-lock__ring" viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="14" pathLength="100" /></svg>
                        <Icon name="lock" size={16} />
                      </button>
                    </Tooltip>
                  </span>
                )}
                {ghost && hand && <span className="dm-ghost" style={{ left: ghost[0] - STENCIL_PX / 2, top: ghost[1] - STENCIL_PX / 2, width: STENCIL_PX, height: STENCIL_PX }}><StencilArt art={hand.art} /></span>}
              </div>
            </div>
            {picker && <StencilPicker recent={recent} onClose={() => { setPicker(false); if (!hand) setTool("select"); }} onPick={(s) => { setHand(s); setPicker(false); }} />}
          </div>
        }
      />
      {menu && (
        <div ref={menuBox} className="dm-menu">
          <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.ids)} onClose={() => setMenu(null)} onSelect={(id) => { const it = menuItems(menu.ids).find((i) => "id" in i && i.id === id); setMenu(null); it?.run?.(); }} />
        </div>
      )}
    </div>
  );
}
