// The drawing module's editor (#558): what is selected, the tool in hand, the pointer's work on the surface and the
// commands on objects, for any surface that draws (docs/design.md, "Drawing surfaces"). The surface keeps the
// document: it hands in the stored objects and takes the changed ones; what else is on it (frames, comments, lights)
// is its own and only meets the module where a press, a snapping line or the selection is shared.
import { useEffect, useRef, useState } from "preact/hooks";
import { startDrag, viewOf, type DragCursor, type IconName } from "@openclapper/design";
import { keepColour, type CanvasObject, type Colour, type PenType } from "@openclapper/model";
import { eraseAt, type EraseMode } from "./erase.ts";
import { anchorOf, angleTo, boundsOf, centreOf, inSteps, norm, pointOf, turn, type Box, type Handle, type P } from "./geom.ts";
import type { Steps } from "./history.ts";
import { DRAWN, emptyGroup, newId, objectFromDraft, placed, type Draft, type DrawnKind } from "./make.ts";
import { snapMove, targetsOf, type Guide, type Targets } from "./snap.ts";
import { duplicate, group, kidsOf, placeAt, reorder, topsOf, ungroup, type Order } from "./stack.ts";
import { TOOLS, type DrawCommand, type DrawHint, type DrawTool, type ToolDef } from "./tools.ts";
import { around, boxed, boxOf, inBoxOf, pointAt, sizeOnScreen, toEdit, toFraction, toPx, toStore, type Obj, type Paper } from "./units.ts";

/** How near, in px of the screen, something holds a thing that is moved. */
const SNAP_PX = 6;
/** A box drawn from empty paper smaller than this (a share of the surface) selects nothing. */
const LEAST_BAND = 0.003;

/** Lines a surface adds for snapping, in fractions: its frames' edges, its lights' places. */
export interface Lines { xs: number[]; ys: number[] }
/** Where a selection was made: a pick in the layer list leaves the list in view. */
export type From = "surface" | "layers";

/** What a surface passes in. Everything about places is in fractions of the surface. */
export interface DrawSurface {
  /** The stored objects, and where the changed ones go. The answer must be in `objects` by the next draw. */
  objects: readonly CanvasObject[];
  onObjects: (objects: CanvasObject[]) => void;
  /** The surface's history (history.ts): a drag and a command are one step each. */
  steps: Steps;
  /** The surface's size in px (a paper's own, or anything of its proportions). */
  paper: Paper;
  /** How many times as large the paper is as the one widths and new objects are measured on (1). */
  scale?: number;
  /** How far the surface is turned on screen, in degrees. */
  turned?: number;
  /** The least side of a resized object, as a share of the surface's height. */
  leastSide?: number;
  /** Someone else edits, or something runs: shown, not changed. */
  readonly: boolean;
  /** The selected objects. The surface keeps them, since what else it has can be selected instead. */
  selection: readonly string[];
  onSelect: (ids: string[], from: From) => void;
  /** The cells of a grid that is shown, in px of the paper: moved things snap to its lines. */
  grid?: number | null;
  /** Further lines to snap to, asked for when a drag begins. */
  lines?: () => Lines;
  /** A press on the surface that hit no object, before the module takes it: true when the surface did (one of its own things, a tool of its own). */
  onPress?: (e: PointerEvent, at: P, tool: string) => boolean;
  /** Tools of the surface's own, after the module's. */
  tools?: readonly ToolDef[];
  /** What the drawing keeps of its own colours, offered in every chooser. */
  colours?: readonly string[];
  onColours?: (colours: string[] | undefined) => void;
  /** The theme the surface has in both themes (a dark stage), so a colour looks in the panels as it does on it. */
  theme?: "light" | "dark";
  /** The address of a placed photo's picture. */
  photoSrc?: (id: string) => string;
  /** What a key is called in a hint. */
  hint: (h: DrawHint) => string;
  /** What the tools start with. */
  start?: { stroke?: Colour; stencil?: IconName };
}

/** The keys held during a drag, as they are now: also when one is pressed while the pointer rests. */
export interface Mods { shift: boolean; alt: boolean; ctrl: boolean }
export interface SurfaceDrag {
  cursor?: DragCursor;
  /** How far the pointer goes before it is a drag, in px (5). */
  slop?: number;
  /** False: nothing to drag. */
  begin?: (m: Mods) => boolean | void;
  /** `e` is null when only a held key changed. */
  apply: (at: P, m: Mods, e: PointerEvent | null) => void;
  drop?: (at: P, m: Mods) => void;
  /** Released before it was a drag: a click. */
  tap?: (e: PointerEvent) => void;
  /** Taken back: the document is as it was already; what else the drag changed (the view) is the caller's to restore. */
  cancel?: () => void;
}
const modsOf = (e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): Mods => ({ shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });

/** Keys pressed in a field, a list or a popover (a colour chooser) are its own. */
const OWN_KEYS = "input, textarea, [contenteditable], [role=combobox], .oc-popover";
const guides = (gs: readonly Guide[]) => gs.flatMap((g) => ("line" in g ? [g] : []));

export function useDraw(s: DrawSurface) {
  const { paper, scale = 1, turned = 0, readonly } = s;
  // The stored objects in the module's shape; an unchanged one stays the same object.
  const seen = useRef(new WeakMap<CanvasObject, Obj>());
  const edit = (o: CanvasObject) => { let e = seen.current.get(o); if (!e) { e = toEdit(o); seen.current.set(o, e); } return e; };
  const objs = s.objects.map(edit);
  // What a drag's callbacks work on: the newest, also between two draws.
  const live = useRef(objs), now = useRef(s);
  live.current = objs; now.current = s;
  const change = (fn: (os: Obj[]) => readonly Obj[]) => {
    const next = fn(live.current);
    if (next === live.current || now.current.readonly) return;
    const stored = next.map(toStore);
    live.current = stored.map(edit);
    now.current.onObjects(stored);
  };
  const put = (changed: readonly Obj[]) => { const m = new Map(changed.map((o) => [o.id, o])); change((os) => os.map((o) => m.get(o.id) ?? o)); };
  /** A change that is a step of its own in the history. */
  const command = (fn: (os: Obj[]) => readonly Obj[]) => { s.steps.begin(); change(fn); s.steps.end(); };

  const [tool, setTool] = useState("select");
  const [stroke, setStroke] = useState<Colour>(s.start?.stroke ?? "#ff2d2d");
  const [width, setWidth] = useState(3);
  const [pen, setPen] = useState<PenType>("pen");
  const [stencil, setStencil] = useState<IconName>(s.start?.stencil ?? "camera");
  const [eraser, setEraser] = useState<{ mode: EraseMode; size: number }>({ mode: "partial", size: 24 });
  const [snap, setSnap] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [held, setHeld] = useState<Guide[]>([]);
  const [band, setBand] = useState<[P, P] | null>(null);
  const [eraserAt, setEraserAt] = useState<P | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  const el = useRef<HTMLDivElement>(null);
  const running = useRef<(() => void) | null>(null);

  // ---------- What is there, what is selected ----------
  const byId = new Map(objs.map((o) => [o.id, o]));
  const parent = (os: readonly Obj[], o: Obj) => (o.group ? os.find((g) => g.id === o.group) : undefined);
  const shownIn = (os: readonly Obj[], o: Obj) => o.visible && parent(os, o)?.visible !== false;
  const frozenIn = (os: readonly Obj[], o: Obj) => o.locked || !!parent(os, o)?.locked;
  const shown = (o: Obj) => o.visible && (!o.group || byId.get(o.group)?.visible !== false);
  const frozen = (o: Obj) => o.locked || (!!o.group && !!byId.get(o.group)?.locked);
  const boundsIn = (os: readonly Obj[], o: Obj): Box => around(o.kind === "group" ? kidsOf(os, o.id) : [o], paper);
  /** The objects a selection moves: itself or a group's members, not the locked ones. */
  const parts = (os: readonly Obj[], which: readonly string[]) => os.filter((o) => o.kind !== "group" && (which.includes(o.id) || (!!o.group && which.includes(o.group))) && !frozenIn(os, o));
  const ids = s.selection.filter((id) => byId.has(id));
  const marks = ids.map((id) => byId.get(id)!);
  const one = marks.length === 1 ? marks[0] : null;
  /** The one object with handles. */
  const single = one && one.kind !== "group" && !frozen(one) ? one : null;
  const select = (to: string[], from: From = "surface") => s.onSelect(to, from);

  // ---------- The pointer ----------
  const rect = () => el.current!.getBoundingClientRect();
  const at = (e: { clientX: number; clientY: number }): P => pointAt(rect(), paper, e.clientX, e.clientY, turned);
  const onScreen = () => sizeOnScreen(rect(), paper, turned);
  /**
   * A drag on the surface, the module's or the surface's own (a light, a frame, a comment's pin), on the design system's
   * `startDrag`: Esc and a second finger take it back, and everything it changes is one step of the history.
   */
  const drag = (e: PointerEvent, d: SurfaceDrag) => {
    const win = viewOf(e.currentTarget as Element);
    let m = modsOf(e), p = at(e), on = false;
    const keys = (k: KeyboardEvent) => {
      if (k.key !== "Shift" && k.key !== "Alt" && k.key !== "Control" && k.key !== "Meta") return;
      k.preventDefault();
      m = modsOf(k); d.apply(p, m, null);
    };
    const stop = startDrag(e, {
      slop: d.slop, cursor: d.cursor ?? "default",
      start: (ev) => {
        m = modsOf(ev);
        s.steps.begin();
        if (d.begin?.(m) === false) { s.steps.end(); return false; }
        on = true;
        win.addEventListener("keydown", keys); win.addEventListener("keyup", keys);
        return true;
      },
      move: (ev) => { m = modsOf(ev); p = at(ev); d.apply(p, m, ev); },
      drop: (ev) => { d.drop?.(at(ev), modsOf(ev)); s.steps.end(); },
      cancel: () => { s.steps.cancel(); d.cancel?.(); },
      end: () => { on = false; win.removeEventListener("keydown", keys); win.removeEventListener("keyup", keys); setHeld([]); setBand(null); setDraft(null); running.current = null; },
      tap: d.tap,
    });
    running.current = () => { if (on) { s.steps.cancel(); d.cancel?.(); } stop(); running.current = null; };
  };
  /** Takes back the drag under way (a second finger began to zoom). */
  const abort = () => running.current?.();

  /** What holds a moved thing: the shown objects but the moving ones, the paper, its grid, the surface's own lines (`own`: others, when one of the surface's things moves). */
  const targets = (moving: ReadonlySet<string> = new Set(), own: Lines | undefined = s.lines?.()): Targets => {
    const os = live.current;
    const t = targetsOf(os.filter((o) => o.kind !== "group" && !moving.has(o.id) && shownIn(os, o)).map((o) => { const b = boxOf(o, paper); return { id: o.id, name: o.name, box: b, bounds: boundsOf([b]) }; }), paper, s.grid);
    if (own) { t.xs.push(...own.xs.map((x) => x * paper.w)); t.ys.push(...own.ys.map((y) => y * paper.h)); }
    return t;
  };
  /** How far a box (in fractions) really goes when it is dragged by `d`: held by what is near, unless snapping is off or Ctrl is held. */
  const snapped = (b: Box, d: P, t: Targets, m: Mods): P => {
    if (!snap || m.ctrl) { setHeld([]); return d; }
    const r = snapMove(boxOf(b, paper), toPx(d, paper), t, (SNAP_PX * paper.w) / onScreen().w);
    setHeld(guides(r.guides));
    return toFraction(r.d, paper);
  };

  /** Pressed on an object: selects it (Shift adds or leaves out, so does Ctrl with a click), and a drag moves what is selected (Alt: a copy). */
  const grab = (e: PointerEvent, o: Obj) => {
    if (e.button !== 0 || readonly || tool !== "select") return;
    e.stopPropagation();
    const id = o.group ?? o.id, toggled = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    const next = e.shiftKey ? toggled : ids.includes(id) ? ids : [id], ctrl = !e.shiftKey && (e.ctrlKey || e.metaKey);
    if (!ctrl) select(next);
    const p0 = at(e);
    let orig: Obj[] = [], box: Box = { x: 0, y: 0, w: 0, h: 0 }, to: Targets = { xs: [], ys: [], sizes: [] };
    drag(e, {
      cursor: "grabbing",
      begin: (m) => {
        let moving = next;
        if (m.alt && next.length) { const c = copy(next, () => ({})); moving = c.map((x) => x.id); }
        orig = parts(live.current, moving);
        if (ctrl || m.alt) select(moving);
        if (!orig.length) return false;
        box = around(orig, paper); to = targets(new Set(orig.map((x) => x.id)));
      },
      apply: (p, m) => { const d = snapped(box, [p[0] - p0[0], p[1] - p0[1]], to, m); put(orig.map((x) => ({ ...x, x: x.x + d[0], y: x.y + d[1] }))); },
      tap: () => { if (ctrl) select(toggled); },
    });
  };
  /** A corner of the one selected object: the opposite corner stays. */
  const resize = (e: PointerEvent, h: Handle) => {
    if (e.button !== 0 || !single) return;
    e.stopPropagation();
    const o = single, b = boxOf(o, paper), rot = b.rot ?? 0, fixed = anchorOf(b, h, false), least = (s.leastSide ?? 0.03) * paper.h;
    drag(e, {
      slop: 0,
      apply: (p) => {
        const q = toPx(p, paper), d = turn([q[0] - fixed[0], q[1] - fixed[1]], -rot), w = Math.max(least, Math.abs(d[0])), hh = Math.max(least, Math.abs(d[1]));
        const half = turn([((Math.sign(d[0]) || 1) * w) / 2, ((Math.sign(d[1]) || 1) * hh) / 2], rot);
        put([inBoxOf(o, { x: fixed[0] + half[0] - w / 2, y: fixed[1] + half[1] - hh / 2, w, h: hh }, paper)]);
      },
    });
  };
  /** Just outside a corner: turns the one selected object around its centre (Shift: in steps). */
  const rotate = (e: PointerEvent) => {
    if (e.button !== 0 || !single) return;
    e.stopPropagation();
    const o = single, c = centreOf(boxOf(o, paper)), from = angleTo(c, toPx(at(e), paper));
    drag(e, { slop: 0, apply: (p, m) => { const deg = (o.rot ?? 0) + angleTo(c, toPx(p, paper)) - from; put([{ ...o, rot: (m.shift ? norm(inSteps(deg)) : Math.round(norm(deg) * 10) / 10) % 360 }]); } });
  };
  /** The ends of a line or an arrow, on the surface. */
  const endsOf = (o: Obj): [P, P] | null => (o.pts?.length ? ([o.pts[0], o.pts[o.pts.length - 1]].map((q) => toFraction(pointOf(boxOf(o, paper), [q[0] * 2 - 1, q[1] * 2 - 1]), paper)) as [P, P]) : null);
  const moveEnd = (e: PointerEvent, which: 0 | 1) => {
    const ends = single && endsOf(single);
    if (e.button !== 0 || !single || !ends) return;
    e.stopPropagation();
    const { rot: _rot, ...o } = single, from = ends[which], to = targets(new Set([o.id]));
    drag(e, {
      slop: 0,
      apply: (p, m) => { const d = snapped({ x: from[0], y: from[1], w: 0, h: 0 }, [p[0] - from[0], p[1] - from[1]], to, m), q: P = [from[0] + d[0], from[1] + d[1]]; put([{ ...o, ...boxed(which === 0 ? [q, ends[1]] : [ends[0], q], 0.0005) }]); },
    });
  };

  /** The points of a move, also those the browser took together (a stylus reports more than one per frame). */
  const pointsOf = (e: PointerEvent): P[] => { const more = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : []; return (more.length ? more : [e]).map(at); };
  /** A stroke or box drawn from this press; `done` gets its points (two of the same for a click). For a tool of the surface's own too. */
  const drawFrom = (e: PointerEvent, id: string, done: (pts: P[]) => void) => {
    const p0 = at(e);
    let pts: P[] = [p0, p0];
    const show = () => setDraft({ tool: id, pts, pen, stroke, width });
    drag(e, { slop: 0, begin: show, apply: (p, _m, ev) => { if (!ev) return; pts = id === "pen" ? [...pts, ...pointsOf(ev)] : [p0, p]; show(); }, drop: () => done(pts), tap: () => done(pts) });
  };
  /** The eraser at points of its path; it is round on screen, whatever the zoom. */
  const rub = (ps: readonly P[]) => {
    const r = eraser.size / 2 / onScreen().h;
    change((os) => { let cur: readonly Obj[] = os; for (const q of ps) cur = eraseAt(cur, q, r, paper.w / paper.h, eraser.mode, () => newId()); return cur; });
  };
  const erase = (e: PointerEvent) => {
    let last = at(e);
    drag(e, {
      slop: 0,
      begin: () => rub([last]),
      apply: (_p, _m, ev) => {
        if (!ev) return;
        // Along the way, in steps of a quarter of the eraser, so a fast stroke leaves no gaps.
        const path: P[] = [], step = eraser.size / 4 / onScreen().h;
        for (const q of pointsOf(ev)) {
          const n = Math.max(1, Math.ceil(Math.hypot(((q[0] - last[0]) * paper.w) / paper.h, q[1] - last[1]) / step));
          for (let i = 1; i <= n; i++) path.push([last[0] + ((q[0] - last[0]) * i) / n, last[1] + ((q[1] - last[1]) * i) / n]);
          last = q;
        }
        rub(path);
      },
      tap: () => { s.steps.begin(); rub([last]); s.steps.end(); },
    });
  };
  /** From empty paper: a box that selects the objects it touches, those not in a group and groups as a whole (Shift: adds them). */
  const marquee = (e: PointerEvent) => {
    const p0 = at(e), add = e.shiftKey ? ids : [];
    if (!add.length) select([]);
    drag(e, {
      apply: (p) => setBand([p0, p]),
      drop: (p) => {
        const x0 = Math.min(p0[0], p[0]), x1 = Math.max(p0[0], p[0]), y0 = Math.min(p0[1], p[1]), y1 = Math.max(p0[1], p[1]), os = live.current;
        if (x1 - x0 < LEAST_BAND && y1 - y0 < LEAST_BAND) return;
        const hit = topsOf(os).filter((o) => o.visible && !o.locked).filter((o) => { const b = boundsIn(os, o); return b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0; }).map((o) => o.id);
        select([...add, ...hit.filter((id) => !add.includes(id))]);
      },
    });
  };
  /** Pressed on the surface where no object is. */
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (readonly) { select([]); return; }
    const p = at(e);
    if (s.onPress?.(e, p, tool)) return;
    if (tool === "select") marquee(e);
    else if (tool === "eraser") erase(e);
    else if (tool === "text" || tool === "stencil") {
      // No focus change from this press, or it would take the focus from the text about to be typed in place.
      e.preventDefault();
      const o = placed(tool === "text" ? { text: "Text" } : { icon: stencil }, p, paper, { id: newId(), stroke, width, scale });
      add(o);
      if (tool === "text") setTyping(o.id);
    } else if ((DRAWN as readonly string[]).includes(tool)) drawFrom(e, tool, (pts) => {
      const size = onScreen(), o = objectFromDraft(tool as DrawnKind, pts, { id: newId(), pen, stroke, width, minStep: 2.5 / Math.max(size.w, size.h), scale });
      if (o) { command((os) => [...os, o]); select([o.id]); }
    });
  };

  // ---------- Commands ----------
  /** A new object on top, selected, with Move in hand. */
  const add = (o: Obj) => { command((os) => [...os, o]); setTool("select"); select([o.id]); };
  const patch = (which: readonly string[], c: Partial<Obj>) => change((os) => os.map((o) => (which.includes(o.id) ? { ...o, ...c } : o)));
  const remove = (which: readonly string[] = ids) => { command((os) => os.filter((o) => !which.includes(o.id) && !(o.group && which.includes(o.group)))); select([]); };
  /** Copies on top of the stack; the ones to select: a copied group stands for its members. */
  const copy = (which: readonly string[], moved: (o: Obj) => Partial<Obj>): Obj[] => {
    const d = duplicate(live.current, which, () => newId(), moved);
    change(() => d.objs);
    const tops = d.copies.filter((c) => !c.group);
    setOpen((was) => [...was, ...tops.filter((c) => c.kind === "group").map((c) => c.id)]);
    return tops;
  };
  const duplicateThem = (which: readonly string[] = ids) => { s.steps.begin(); const made = copy(which, (o) => (o.kind === "group" ? {} : { x: o.x + 0.02, y: o.y + 0.02 })); s.steps.end(); select(made.map((c) => c.id)); };
  const groupThem = () => { const g = group(live.current, ids, () => emptyGroup(newId("g"))); if (!g) return; command(() => g.objs); select([g.id]); setOpen([...open, g.id]); };
  const ungroupIt = (id = marks.find((m) => m.kind === "group")?.id) => { if (!id) return; const kids = kidsOf(live.current, id).map((k) => k.id); command((os) => ungroup(os, id)); select(kids); };
  const order = (how: Order) => command((os) => reorder(os, ids, how));
  const place = (id: string, to: number) => command((os) => placeAt(os, id, to));

  // ---------- Keys ----------
  /** A handler of a key: not while its press belongs to a field, a list or a popover, or someone else edits. */
  const key = (fn: () => void | boolean) => (e: KeyboardEvent) => ((e.target as Element | null)?.closest?.(OWN_KEYS) || readonly ? false : fn());
  const commands: Record<DrawCommand, () => void | boolean> = {
    remove: () => (ids.length ? remove() : false),
    duplicate: () => (ids.length ? duplicateThem() : false),
    group: () => groupThem(),
    ungroup: () => ungroupIt(),
    clear: () => { if (tool === "select" && !s.selection.length) return false; setTool("select"); select([]); },
    type: () => (single?.kind === "text" && tool === "select" ? setTyping(single.id) : false),
  };
  const keys = Object.fromEntries([...Object.entries(commands).map(([k, fn]) => [k, key(fn)]), ...TOOLS.map((t) => [t.id, key(() => setTool(t.id))])]) as Record<DrawCommand | DrawTool, (e: KeyboardEvent) => void | boolean>;

  // Becoming a viewer drops what was in hand: the tool, the selection, a text being typed, a stroke.
  useEffect(() => { if (readonly) { abort(); setTool("select"); setTyping(null); if (ids.length) select([]); } }, [readonly]);

  return {
    objs, byId, paper, scale, readonly, theme: s.theme, photoSrc: s.photoSrc, hint: s.hint,
    tools: [...TOOLS, ...(s.tools ?? [])] as readonly ToolDef[],
    /** The tool and what it draws with. */
    tool, setTool, stroke, setStroke, width, setWidth, pen, setPen, stencil, setStencil, eraser, setEraser, snap, setSnap,
    // The selection.
    ids, marks, one, single, select, shown, frozen, boundsOf: (o: Obj) => boundsIn(objs, o), open, setOpen,
    // The pointer: for the module's own parts, and for what a surface drags itself.
    el, at, drag, abort, drawFrom, targets, snapped, grab, resize, rotate, moveEnd, endsOf,
    /** For the surface's element: the one the objects are drawn in. */
    surface: { onPointerDown: press, onPointerMove: (e: PointerEvent) => { if (tool === "eraser") setEraserAt(at(e)); }, onPointerLeave: () => setEraserAt(null) },
    draft, held, band, eraserAt: tool === "eraser" ? eraserAt : null, typing,
    startTyping: (o: Obj) => { if (!readonly && tool === "select" && !frozen(o)) setTyping(o.id); },
    endTyping: (o: Obj, text: string) => { if (text !== o.text) command((os) => os.map((x) => (x.id === o.id ? { ...x, text } : x))); setTyping(null); },
    // Commands.
    add, patch, remove, duplicate: duplicateThem, group: groupThem, ungroup: ungroupIt, order, place, keys, key,
    /** Colours of one's own the drawing keeps (#551): the one used is kept when its chooser closes. */
    kept: s.onColours && {
      colours: s.colours ?? [],
      keep: (c: Colour) => { const was = now.current.colours, n = keepColour(was, c); if (n && n.join() !== (was ?? []).join()) now.current.onColours!(n); },
      forget: (c: string) => now.current.onColours!(now.current.colours?.filter((x) => x !== c)),
    },
  };
}
export type Draw = ReturnType<typeof useDraw>;
