// The drawing module's editor (#558): what is selected, the tool in hand, the pointer's work on the surface and the
// commands on objects, for any surface that draws (docs/design.md, "Drawing surfaces"). The surface keeps the
// document: it hands in the stored objects and takes the changed ones; what else is on it (comments, lights)
// is its own and only meets the module where a press, a snapping line or the selection is shared.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { ownsKey, startDrag, viewOf, type DragCursor } from "@openclapper/design";
import { keepColour, REACH, TEXT_SIZE, type DrawObject, type Colour, type PenType } from "@openclapper/model";
import { eraseAt, type EraseMode } from "./erase.ts";
import { anchorOf, angleTo, boundsOf, boxAt, centreOf, clampFactors, inSteps, norm, pointOf, resizeFactors, turnPart, type Box, type Handle, type P } from "./geom.ts";
import type { Steps } from "./history.ts";
import { DRAWN, emptyGroup, hasFill, isOwn, newId, newText, objectFromDraft, placedStencil, type Draft, type DrawnKind } from "./make.ts";
import { lockOf, underPoint, type Under } from "./locks.ts";
import { can as able, freeOf, menuFor, type DrawMenuEntry, type MenuAction, type MenuKey, type Once } from "./menu.ts";
import { measureIn, rgbOf, textFontReady, textZoom } from "./measure.ts";
import { boxAround, chainOf, grow, holdsPress, isPoints, typed, withChain } from "./size.ts";
import type { Endless } from "./plane.ts";
import { sameAs, snapMove, snapResize, targetsOf, type Guide, type Targets } from "./snap.ts";
import { duplicate, group, kidsOf, placeAt, reorder, topsOf, ungroup, type Order } from "./stack.ts";
import { fillBehind, fitText, heightOf, LEAST_WIDTH, needsFit, textPx, toTextSize, wrapping } from "./text.ts";
import { swapped, usedLast, type Stencil } from "./stencils.ts";
import { nameOf as ownName, TOOLS, type DrawCommand, type DrawHint, type DrawTool, type ToolDef } from "./tools.ts";
import { useLocks } from "./useLocks.ts";
import { around, boxed, boxOf, inBoxOf, pointAt, sizeOnScreen, toEdit, toFraction, toPx, toStore, type Obj, type Paper } from "./units.ts";

/** How near, in px of the screen, something holds a thing that is moved. */
const SNAP_PX = 6;
/** The least side of a resized object, as a share of the paper's shorter side (8 px of 1080). */
const LEAST_SIDE = 0.0075;
/** A side of a stroke or a line up to this share of the paper is none: the box only has it to be hit (make.ts), there is nothing to stretch. */
const NO_SIDE = 0.0011;
/** A box drawn from empty paper smaller than this (a share of the surface) selects nothing. */
const LEAST_BAND = 0.003;

/** Lines a surface adds for snapping, in fractions: its lights' places. */
export interface Lines { xs: number[]; ys: number[] }
/** What places and sizes are shown and typed in: its name and how many px of the paper one is. */
export interface Unit { name: string; px: number }
const PX: Unit = { name: "px", px: 1 };
/** Where a selection was made: a pick in the layer list leaves the list in view. */
export type From = "surface" | "layers";

/** What a surface says about the objects only it can show (`isOwn`: placed files, areas); the module knows them by their boxes. */
export interface OwnObjects {
  /** What stands in the object's box. */
  view: (o: Obj) => ComponentChildren;
  /** What it is called, and its icon, in Layers. */
  name: (o: Obj) => string;
  icon: (o: Obj) => ComponentChildren;
  /** A double click. */
  open: (o: Obj) => void;
  /** The menu's first entries for these objects; `locked`: they may not be changed. */
  menu?: (objs: readonly Obj[], locked: boolean) => DrawMenuEntry[];
  /** Those that stand once and by themselves. */
  once?: Once;
}

/** What a surface passes in. Everything about places is in fractions of the surface. */
export interface DrawSurface {
  /** The stored objects, and where the changed ones go. The answer must be in `objects` by the next draw. */
  objects: readonly DrawObject[];
  onObjects: (objects: DrawObject[]) => void;
  /** The surface's history (history.ts): a drag and a command are one step each. */
  steps: Steps;
  /** The surface's size in px (a paper's own, or anything of its proportions). */
  paper: Paper;
  /** How many times as large the paper is as the one widths and new objects are measured on (1). */
  scale?: number;
  /** How far the surface is turned on screen, in degrees. */
  turned?: number;
  /** The unit of places and sizes in the inspector and under a box that is resized (px of the paper). */
  unit?: Unit;
  /** Someone else edits, or something runs: shown, not changed. */
  readonly: boolean;
  /** The selected objects. The surface keeps them, since what else it has can be selected instead. */
  selection: readonly string[];
  /** `add`: with Shift, so what else the surface has selected stays selected. */
  onSelect: (ids: string[], from: From, add?: boolean) => void;
  /** What else is selected on the surface moves with the objects: asked for when a drag of them begins, told how far they went (in fractions). */
  along?: () => (d: P) => void;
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
  /** The size a new text starts with, as it is stored, and where the one used last is kept (the account's preferences). Without them the module keeps it itself. */
  textSize?: number;
  onTextSize?: (size: number) => void;
  /** The stencils used last, by name, and where they are kept (the account's preferences); without them the module keeps them itself (#553). */
  stencils?: readonly string[];
  onStencils?: (names: string[]) => void;
  /** The theme the surface has in both themes (a dark stage), so a colour looks in the panels as it does on it. */
  theme?: "light" | "dark";
  /** The surface has no edges (a board): `paper` is then only what its fractions are fractions of. */
  endless?: Endless;
  /** Objects it shows itself. */
  own?: OwnObjects;
  /** What else moves, and is copied, when these objects do (what lies in an area), by id. */
  carried?: (objects: readonly Obj[], ids: readonly string[]) => readonly string[];
  /**
   * Objects were dragged and let go: how everything was before, what was dragged (a group by its id, copies by theirs), what went
   * along, and the keys held then. Called inside the drag's step, with the objects where they are now already handed over.
   */
  onDropped?: (before: readonly Obj[], moved: readonly string[], carried: readonly string[], keys: Mods) => void;
  /** Shows a menu at the pointer: the surface's own menu host (#583). Without it a right click does nothing. */
  menu?: (at: MouseEvent, entries: DrawMenuEntry[]) => void;
  /** What a key is called in a hint or the menu. */
  hint: (h: DrawHint) => string;
  /** Tools of the module this surface does without. */
  without?: readonly DrawTool[];
  /** Each object is a clip on a track (a progression, a timeline): there are no groups, and a track is locked and hidden, not an object. */
  tracks?: boolean;
  /** These are sized around their middle, and Alt holds the opposite side instead: what has a size over time. */
  centred?: (o: Obj) => boolean;
  /** What the tools start with. */
  start?: { stroke?: Colour };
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

/** Keys pressed in a list or a popover (a colour chooser) are its own, and so is a right click there or in a field. */
const OWN_KEYS = "[role=combobox], .oc-popover, .dr-picker", OWN_MENU = `input, textarea, [contenteditable], ${OWN_KEYS}`;
/** The cursor for as long as an edge is dragged, on a box that is turned by `deg` on screen; between the directions there is none. */
const edgeCursor = (h: Handle, deg: number): DragCursor => {
  const quarter = norm(deg) / 90;
  if ((h[0] && h[1]) || quarter % 1) return "default";
  return (h[1] === 0) === (quarter % 2 === 0) ? "col" : "row";
};
const ARROWS: Record<string, P> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function useDraw(s: DrawSurface) {
  const { paper, scale = 1, turned = 0, unit = PX, readonly, endless, own, tracks = false } = s, reach = endless?.reach ?? REACH;
  const nameOf = (o: Obj) => (isOwn(o.kind) && own ? own.name(o) : ownName(o));
  const el = useRef<HTMLDivElement>(null);
  /** The document the surface is drawn in, also after it was taken away; none before the first draw. */
  const page = useRef<Document | null>(null);
  const pageNow = () => el.current?.ownerDocument ?? page.current;
  /** A text's box as its letters need it; before there is a page to measure on only as high as its lines. */
  const fit = (o: Obj) => { const doc = pageNow(); return doc ? fitText(o, measureIn(doc), paper, scale) : heightOf(o, paper, scale); };
  // The stored objects in the module's shape; an unchanged one stays the same object.
  const seen = useRef(new WeakMap<DrawObject, Obj>());
  const edit = (o: DrawObject) => {
    let e = seen.current.get(o);
    if (!e) { e = toEdit(o); if (e.kind === "text") e = e.size == null ? fit(e) : heightOf(e, paper, scale); seen.current.set(o, e); }
    return e;
  };
  // A surface of another shape: a text's box is measured in it.
  const shape = `${paper.w / paper.h} ${scale}`, shaped = useRef(shape);
  if (shaped.current !== shape) { shaped.current = shape; seen.current = new WeakMap(); }
  const stored = s.objects.map(edit);
  /** The text being typed, as it is so far; `fresh`: a new one, not in the drawing until it ends. */
  const [typing, setTyping] = useState<{ o: Obj; fresh: boolean } | null>(null);
  const objs = !typing ? stored : typing.fresh ? [...stored, typing.o] : stored.map((o) => (o.id === typing.o.id ? typing.o : o));
  // What a drag's callbacks work on: the newest, also between two draws.
  const live = useRef(stored), now = useRef(s);
  live.current = stored; now.current = s;
  const change = (fn: (os: Obj[]) => readonly Obj[]) => {
    const next = fn(live.current);
    if (next === live.current || now.current.readonly) return;
    const was = new Map(live.current.map((o) => [o.id, o]));
    const to = next.map((o) => toStore(o.kind === "text" && o !== was.get(o.id) && needsFit(o, was.get(o.id)) ? fit(o) : o, reach));
    live.current = to.map(edit);
    now.current.onObjects(to);
  };
  const put = (changed: readonly Obj[]) => { const m = new Map(changed.map((o) => [o.id, o])); change((os) => os.map((o) => m.get(o.id) ?? o)); };
  /** A change that is a step of its own in the history. */
  const command = (fn: (os: Obj[]) => readonly Obj[]) => { s.steps.begin(); change(fn); s.steps.end(); };

  const [tool, take] = useState("select");
  const [stroke, setStroke] = useState<Colour>(s.start?.stroke ?? "#ff2d2d");
  const [width, setWidth] = useState(3);
  const [pen, setPen] = useState<PenType>("pen");
  /** The stencil that is placed with the next click (#553), and where it would go. */
  const [hand, setHand] = useState<Stencil | null>(null);
  const [ghostAt, setGhostAt] = useState<P | null>(null);
  /** The stencil picker is open: for the tool, or for another drawing of a placed stencil. */
  const [picker, setPicker] = useState<{ of: string | null } | null>(null);
  const [ownStencils, setOwnStencils] = useState<readonly string[]>([]);
  /** A tool in hand; the Stencil tool begins with the picker. */
  const setTool = (id: string) => { take(id); setHand(null); setGhostAt(null); setPicker(id === "stencil" && !s.readonly ? { of: null } : null); };
  const [eraser, setEraser] = useState<{ mode: EraseMode; size: number }>({ mode: "partial", size: 24 });
  const [snap, setSnap] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [ownSize, setOwnSize] = useState(TEXT_SIZE);
  /** The text being typed, for its field's events (it can end twice: Enter, then the field goes); `left`: something else was selected meanwhile. */
  const atWork = useRef<{ o: Obj; fresh: boolean; left: boolean } | null>(null);
  const [, drawn] = useState(0);
  const [held, setHeld] = useState<Guide[]>([]);
  const [band, setBand] = useState<[P, P] | null>(null);
  const [eraserAt, setEraserAt] = useState<P | null>(null);
  const [open, setOpen] = useState<string[]>([]);
  /** The box of a selection while it is turned: it turns with it, and stands upright again afterwards. */
  const [turning, setTurning] = useState<Box | null>(null);
  /** What a resize or a turn has come to, shown under the box. */
  const [note, setNote] = useState<string | null>(null);
  /** Several objects have no object to keep their chain on: the ones it was switched on for. */
  const [loose, setLoose] = useState("");
  const running = useRef<(() => void) | null>(null), dragging = useRef(false);

  // ---------- What is there, what is selected ----------
  const byId = new Map(objs.map((o) => [o.id, o]));
  const parent = (os: readonly Obj[], o: Obj) => (o.group ? os.find((g) => g.id === o.group) : undefined);
  const shownIn = (os: readonly Obj[], o: Obj) => o.visible && parent(os, o)?.visible !== false;
  const frozenIn = (os: readonly Obj[], o: Obj) => lockOf(os, o) !== null;
  const shown = (o: Obj) => o.visible && (!o.group || byId.get(o.group)?.visible !== false);
  const frozen = (o: Obj) => o.locked || (!!o.group && !!byId.get(o.group)?.locked);
  const boundsIn = (os: readonly Obj[], o: Obj): Box => around(o.kind === "group" ? kidsOf(os, o.id) : [o], paper);
  /** The objects a selection moves: itself or a group's members, not the locked ones. */
  const parts = (os: readonly Obj[], which: readonly string[]) => os.filter((o) => o.kind !== "group" && (which.includes(o.id) || (!!o.group && which.includes(o.group))) && !frozenIn(os, o));
  /** What goes along when these are moved, by id, and as objects: also what is locked, or it would be left behind. */
  const alongWith = (which: readonly string[]) => { const moved = parts(live.current, which); return moved.length ? now.current.carried?.(live.current, moved.map((o) => o.id)) ?? [] : []; };
  const partsAlong = (os: readonly Obj[], along: readonly string[]) => os.filter((o) => o.kind !== "group" && (along.includes(o.id) || (!!o.group && along.includes(o.group))));
  const ids = typing?.fresh ? [typing.o.id] : s.selection.filter((id) => byId.has(id));
  const marks = ids.map((id) => byId.get(id)!);
  const one = marks.length === 1 ? marks[0] : null;
  /** The one object that is selected by itself and can be changed. */
  const single = one && one.kind !== "group" && !frozen(one) ? one : null;
  /** What follows the handles: the selected objects and the members of selected groups, not the locked ones. */
  const following = parts(objs, ids);
  /** The box with the handles, in px of the paper: one object's own, the upright one around several (what is shown of them). */
  const boxOver = (os: readonly Obj[]): Box | null => { const seen = os.filter(shown); return single ? boxOf(single, paper) : os.length ? boxAround(seen.length ? seen : os, paper) : null; };
  const frame = boxOver(following);
  const chain = chainOf(marks, following, loose === ids.join());
  const pointing = tool === "select" || tool === "scale", scaling = tool === "scale";
  /** The directions in which there is nothing to stretch: a level line has no height. */
  const flat: [boolean, boolean] = following.length && following.every(isPoints) && frame ? [frame.w <= NO_SIDE * paper.w, frame.h <= NO_SIDE * paper.h] : [false, false];
  const select = (to: string[], from: From = "surface", add = false) => { if (atWork.current) atWork.current.left = true; s.onSelect(to, from, add); };
  const can = (os: readonly Obj[], which: readonly string[], what: MenuKey) => able(os, which, what, own?.once);

  // ---------- The pointer ----------
  const rect = () => el.current!.getBoundingClientRect();
  /** Whether an element is something the surface laid over the objects (a light). */
  const isTheirs = (on: Element) => on !== el.current && !on.closest("[data-obj]");
  const at = (e: { clientX: number; clientY: number }): P => pointAt(rect(), paper, e.clientX, e.clientY, turned);
  const onScreen = () => sizeOnScreen(rect(), paper, turned);
  /**
   * A drag on the surface, the module's or the surface's own (a light, a comment's pin), on the design system's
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
        on = true; dragging.current = true; locks.hide();
        win.addEventListener("keydown", keys); win.addEventListener("keyup", keys);
        return true;
      },
      move: (ev) => { m = modsOf(ev); p = at(ev); d.apply(p, m, ev); },
      drop: (ev) => { d.drop?.(at(ev), modsOf(ev)); s.steps.end(); },
      cancel: () => { s.steps.cancel(); d.cancel?.(); },
      end: () => { on = false; dragging.current = false; win.removeEventListener("keydown", keys); win.removeEventListener("keyup", keys); setHeld([]); setBand(null); setDraft(null); setTurning(null); setNote(null); running.current = null; },
      tap: d.tap,
    });
    running.current = () => { if (on) { s.steps.cancel(); d.cancel?.(); } stop(); running.current = null; };
  };
  const locks = useLocks({
    objs, paper, scale, on: pointing && !readonly, at: (e) => toPx(at(e), paper), perPx: () => paper.w / onScreen().w, busy: () => dragging.current,
    unlock: (id) => command((os) => os.map((o) => (o.id === id ? { ...o, locked: false } : o))),
  });
  /** Takes back the drag under way (a second finger began to zoom), and lets go of a lock badge that is held. */
  const abort = () => { running.current?.(); locks.stop(); };

  /** What holds a moved thing: the shown objects but the moving ones, the paper, its grid, the surface's own lines (`own`: others, when one of the surface's things moves). */
  const targets = (moving: ReadonlySet<string> = new Set(), own: Lines | undefined = s.lines?.()): Targets => {
    const os = live.current;
    const t = targetsOf(os.filter((o) => o.kind !== "group" && !moving.has(o.id) && shownIn(os, o)).map((o) => { const b = boxOf(o, paper); return { id: o.id, name: nameOf(o), box: b, bounds: boundsOf([b]) }; }), paper, s.grid, now.current.endless?.near);
    // Nothing is made as thin as a line is.
    t.sizes = t.sizes.map((x) => ({ ...x, w: x.w < least ? 0 : x.w, h: x.h < least ? 0 : x.h }));
    if (own) { t.xs.push(...own.xs.map((x) => x * paper.w)); t.ys.push(...own.ys.map((y) => y * paper.h)); }
    return t;
  };
  const least = (LEAST_SIDE * Math.min(paper.w, paper.h)) / scale;
  /** How near something holds, in px of the paper. */
  const tol = () => (SNAP_PX * paper.w) / onScreen().w;
  /** How far a box (in fractions) really goes when it is dragged by `d`: held by what is near, unless snapping is off or Ctrl is held. */
  const snapped = (b: Box, d: P, t: Targets, m: Mods): P => {
    if (!snap || m.ctrl) { setHeld([]); return d; }
    const r = snapMove(boxOf(b, paper), toPx(d, paper), t, tol());
    setHeld(r.guides);
    return toFraction(r.d, paper);
  };

  /** Pressed on an object: selects it (Shift adds or leaves out, so does Ctrl with a click), and a drag moves what is selected (Alt: a copy). */
  const grab = (e: PointerEvent, o: Obj) => {
    if (e.button !== 0 || readonly || !pointing) return;
    e.stopPropagation();
    const id = o.group ?? o.id, toggled = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    const next = e.shiftKey ? toggled : ids.includes(id) ? ids : [id], ctrl = !e.shiftKey && (e.ctrlKey || e.metaKey);
    if (!ctrl) select(next, "surface", e.shiftKey || ids.includes(id));
    carry(e, next, { ctrl, tap: () => { if (ctrl) select(toggled); } });
  };
  /** A drag from this press moves these objects (Alt: a copy of them); `tap`: released before it was one. */
  const carry = (e: PointerEvent, which: readonly string[], { ctrl, tap }: { ctrl?: boolean; tap: () => void }) => {
    const p0 = at(e);
    let orig: Obj[] = [], box: Box = { x: 0, y: 0, w: 0, h: 0 }, to: Targets = { xs: [], ys: [], sizes: [] }, before: readonly Obj[] = [], moving = which, along: readonly string[] = [], others: ((d: P) => void) | undefined;
    drag(e, {
      cursor: "grabbing",
      begin: (m) => {
        before = live.current; along = alongWith(which);
        if (m.alt && which.length && !live.current.some((x) => own?.once?.(x) && (which.includes(x.id) || which.includes(x.group ?? "")))) { const c = copy(which, () => ({}), along); moving = c.made; along = c.along; }
        const mine = parts(live.current, moving);
        if (ctrl || m.alt) select([...moving]);
        if (!mine.length) return false;
        others = now.current.along?.();
        box = around(mine, paper); orig = [...mine, ...partsAlong(live.current, along)]; to = targets(new Set(orig.map((x) => x.id)));
      },
      apply: (p, m) => { const d = snapped(box, [p[0] - p0[0], p[1] - p0[1]], to, m); put(orig.map((x) => ({ ...x, x: x.x + d[0], y: x.y + d[1] }))); others?.(d); },
      drop: (_p, m) => now.current.onDropped?.(before, moving, along, m),
      tap,
    });
  };
  /** A px of the paper in the surface's unit: pixels to a tenth, a larger unit to a hundredth. */
  const inUnit = (v: number) => { const k = unit.px > 1 ? 100 : 10; return Math.round((v / unit.px) * k) / k; };
  /**
   * A handle of the box, a corner or an edge (#575), of one object or of several (#589). With Move an edge stretches one
   * side and a corner both; with the scale tool, or the chain on, every handle scales in proportion. Alt holds the
   * centre instead of the opposite side; Shift does nothing. A text's sides are where it wraps (#571).
   */
  const resize = (e: PointerEvent, h: Handle) => {
    if (e.button !== 0 || !frame) return;
    e.stopPropagation();
    const b = frame, solo = single, orig = following, ratio = scaling || chain.on, content = scaling, still = flat, wrap = solo?.kind === "text" && !scaling, middle = !wrap && orig.some((o) => s.centred?.(o));
    // A text is no narrower than a letter.
    const min = wrap ? Math.max(least, LEAST_WIDTH * textPx(solo!, paper, scale)) : least;
    const to = targets(new Set(orig.map((x) => x.id)));
    // From where the handle is, not where it was pressed: it lies beside the object, and an edge is taken anywhere along it.
    const at0 = toPx(at(e), paper), on = pointOf(b, h), off: P = [on[0] - at0[0], on[1] - at0[1]];
    drag(e, {
      slop: 0, cursor: edgeCursor(h, (b.rot ?? 0) + turned),
      apply: (p, m) => {
        const q = toPx(p, paper), centre = m.alt !== middle, mode = { ratio, centre }, free = resizeFactors(b, h, [q[0] + off[0], q[1] + off[1]], mode);
        let f = clampFactors(b, ratio ? free : [still[0] ? 1 : free[0], still[1] ? 1 : free[1]], min, ratio), hold: Guide[] = [];
        if (snap && !m.ctrl) {
          const r = snapResize(b, h, f, mode, to, tol()), g = clampFactors(b, r.f, min, ratio);
          // What holds it below the least size does not.
          if (g[0] === r.f[0] && g[1] === r.f[1]) { f = g; hold = r.guides; }
        }
        if (solo) put([{ ...inBoxOf(wrap ? wrapping(solo) : solo, boxAt(b, h, f, centre), paper), ...(content ? { width: solo.width * f[0], ...(solo.size != null ? { size: solo.size * f[0] } : {}) } : {}) }]);
        else { const anchor = anchorOf(b, h, centre); put(orig.map((x) => grow(x, anchor, f, content, paper))); }
        setHeld(hold);
        const after = solo && !wrap ? boxAt(b, h, f, centre) : boxOver(parts(live.current, ids)) ?? b;
        setNote([`${inUnit(after.w)} × ${inUnit(after.h)} ${unit.name}`, ...sameAs(hold)].join(" · "));
      },
      drop: () => { const t = content && solo?.kind === "text" ? live.current.find((x) => x.id === solo.id) : null; if (t?.size) keepSize(t.size); },
    });
  };
  /** Just outside a corner: turns one object around its centre, several around the middle of their box (Shift: in steps). */
  const rotate = (e: PointerEvent) => {
    if (e.button !== 0 || !frame) return;
    e.stopPropagation();
    const b = frame, solo = single, orig = following, was = solo?.rot ?? 0, c = centreOf(b), from = angleTo(c, toPx(at(e), paper));
    drag(e, {
      slop: 0,
      apply: (p, m) => {
        const to = was + angleTo(c, toPx(p, paper)) - from, deg = (m.shift ? norm(inSteps(to)) : Math.round(norm(to) * 10) / 10) % 360;
        if (solo) put([{ ...solo, rot: deg }]);
        else { put(orig.map((x) => { const n = turnPart(boxOf(x, paper), c, deg); return inBoxOf(x, { ...n, rot: Math.round(n.rot! * 10) / 10 }, paper); })); setTurning({ ...b, rot: deg }); }
        setNote(`${deg}°`);
      },
    });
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
  /** From empty paper: a box that selects the objects it touches (an area only when it is all in it), those not in a group and groups as a whole (Shift: adds them). */
  const marquee = (e: PointerEvent) => {
    const p0 = at(e), add = e.shiftKey ? ids : [];
    if (!add.length) select([]);
    drag(e, {
      apply: (p) => setBand([p0, p]),
      drop: (p) => {
        const x0 = Math.min(p0[0], p[0]), x1 = Math.max(p0[0], p[0]), y0 = Math.min(p0[1], p[1]), y1 = Math.max(p0[1], p[1]), os = live.current;
        if (x1 - x0 < LEAST_BAND && y1 - y0 < LEAST_BAND) return;
        const hit = topsOf(os).filter((o) => o.visible && !o.locked).filter((o) => { const b = boundsIn(os, o); return o.kind === "area" ? b.x >= x0 && b.x + b.w <= x1 && b.y >= y0 && b.y + b.h <= y1 : b.x < x1 && b.x + b.w > x0 && b.y < y1 && b.y + b.h > y0; }).map((o) => o.id);
        select([...add, ...hit.filter((id) => !add.includes(id))], "surface", e.shiftKey);
      },
    });
  };
  /** Pressed on the surface where no object is. */
  const press = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (readonly) { select([]); return; }
    const p = at(e);
    if (s.onPress?.(e, p, tool)) return;
    // Inside the selection's box, where none of its objects is: a drag moves the selection, a click lets go of it as anywhere on the paper.
    if (pointing && frame && !e.shiftKey && holdsPress(frame, single, scaling, toPx(p, paper))) carry(e, ids, { tap: () => select([]) });
    else if (pointing) marquee(e);
    else if (tool === "eraser") erase(e);
    else if (tool === "text") {
      // No focus change from this press, or it would take the focus from the text about to be typed in place.
      e.preventDefault();
      setTool("select"); s.onSelect([], "surface");
      type(newText(p, paper, { id: newId(), stroke, size: s.onTextSize ? s.textSize ?? TEXT_SIZE : ownSize, scale }), true);
    } else if (tool === "stencil") {
      e.preventDefault();
      // Nothing chosen yet: the picker is open and waits.
      if (!hand) return;
      keepStencil(hand.name);
      add(placedStencil(hand, p, paper, { id: newId(), stroke, width, scale }));
    } else if ((DRAWN as readonly string[]).includes(tool)) drawFrom(e, tool, (pts) => {
      const size = onScreen(), o = objectFromDraft(tool as DrawnKind, pts, { id: newId(), pen, stroke, width, minStep: 2.5 / Math.max(size.w, size.h), scale });
      if (o) { command((os) => [...os, o]); select([o.id]); }
    });
  };

  // ---------- Commands ----------
  /** New objects on top, selected, with Move in hand. */
  const add = (...os: Obj[]) => { command((was) => [...was, ...os]); setTool("select"); select(os.map((o) => o.id)); };
  const patch = (which: readonly string[], c: Partial<Obj>) => change((os) => os.map((o) => (which.includes(o.id) ? { ...o, ...c } : o)));
  // A locked object is left alone by every command but Unlock, as it is by the pointer (#585).
  const free = (which: readonly string[]) => freeOf(live.current, which).map((o) => o.id);
  const remove = (of: readonly string[] = ids) => { const which = free(of); if (!which.length) return; command((os) => os.filter((o) => !which.includes(o.id) && !(o.group && which.includes(o.group)))); select([]); };
  /** The size a new text starts with from now on. */
  const keepSize = (size: number) => (s.onTextSize ? s.onTextSize(size) : setOwnSize(size));
  /** A text's size typed in, in the surface's unit. */
  const setTextSize = (v: number) => {
    const size = toStore({ ...objs[0], size: toTextSize(v * unit.px, paper, scale) }, reach).size!;
    command((os) => os.map((o) => (o.kind === "text" && ids.includes(o.id) ? { ...o, size } : o)));
    keepSize(size);
  };
  /** The fill of what has one switched on (a text's behind its letters, readable; a shape's in its line's colour) or off. */
  const setFilled = (on: boolean) => command((os) => os.map((o) => (!ids.includes(o.id) || !hasFill(o.kind) ? o : { ...o, fill: !on ? null : o.kind === "text" ? fillBehind(rgbOf(o.stroke, el.current ?? pageNow()!.documentElement)) : o.stroke })));
  // ---------- Stencils (#553) ----------
  const usedStencils = s.onStencils ? s.stencils ?? [] : ownStencils;
  const keepStencil = (name: string) => (s.onStencils ?? setOwnStencils)(usedLast(usedStencils, name));
  /** Whether the picker shows: for a placed stencil only as long as that one is selected. */
  const picking = !picker || readonly ? null : picker.of === null ? (tool === "stencil" ? "place" : null) : one?.id === picker.of ? "change" : null;
  /** To place one, or to give the selected one another drawing (with Move in hand). */
  const openStencils = (what: "place" | "change") => { setTool(what === "place" ? "stencil" : "select"); if (what === "change" && one) setPicker({ of: one.id }); };
  /** Closed without a choice: with nothing to place, Move is back. */
  const closeStencils = () => { if (tool === "stencil" && !hand) setTool("select"); else setPicker(null); };
  const pickStencil = (x: Stencil) => {
    const of = picker?.of;
    if (of) { command((os) => os.map((o) => (o.id === of ? swapped(o, x) : o))); keepStencil(x.name); }
    else setHand(x);
    setPicker(null);
  };
  // A text is typed beside the drawing and put into it when typing ends, as one step: nobody saves a half or an empty one.
  const type = (o: Obj, fresh: boolean) => { const t = { o: fit(o), fresh, left: false }; atWork.current = t; setTyping(t); };
  const typeOn = (text: string) => {
    const t = atWork.current, doc = pageNow();
    if (!t || !doc) return;
    const lay = () => { t.o = fit({ ...t.o, text }); if (atWork.current === t) setTyping({ ...t }); };
    lay();
    // The first letter from another part of the font (an Ł) fetches it.
    void textFontReady(doc, text).then((came) => { if (came && t.o.text === text) lay(); });
  };
  /** Typing is over; `keep` false: the text as it was before. One left empty is no object. */
  const endTyping = (keep: boolean) => {
    const t = atWork.current;
    if (!t) return;
    atWork.current = null; setTyping(null);
    const text = keep ? (t.o.text ?? "").replace(/\s+$/, "") : null;
    if (t.fresh) { if (text) { command((os) => [...os, { ...t.o, text }]); if (!t.left) s.onSelect([t.o.id], "surface"); } }
    else if (text === "") { command((os) => os.filter((o) => o.id !== t.o.id)); if (!t.left) s.onSelect([], "surface"); }
    else if (text !== null && text !== live.current.find((o) => o.id === t.o.id)?.text) command((os) => os.map((o) => (o.id === t.o.id ? { ...o, text } : o)));
  };
  /** A text emptied in the inspector goes when its field is left. */
  const dropEmpty = (id: string) => { if (live.current.some((o) => o.id === id && o.kind === "text" && !o.text?.trim())) command((os) => os.filter((o) => o.id !== id)); };
  /** Copies on top of the stack, also of what goes along (`with_`): the ones to select (a copied group stands for its members), and the others. */
  const copy = (which: readonly string[], moved: (o: Obj) => Partial<Obj>, with_: readonly string[]): { made: string[]; along: string[] } => {
    const os = live.current, mine = free(which), out = new Set(os.filter((o) => mine.includes(o.id) && o.group).map((o) => o.group));
    // A group that goes along is copied as one, but not the group an object is copied out of.
    const more = os.filter((o) => with_.includes(o.id)).map((o) => (o.group && !out.has(o.group) ? o.group : o.id)), all = [...new Set([...mine, ...free(more)])];
    const d = duplicate(os, all, () => newId(), moved), from = os.filter((o) => all.includes(o.id) && !(o.group && all.includes(o.group)));
    change(() => d.objs);
    const tops = d.copies.filter((c) => !c.group);
    setOpen((was) => [...was, ...tops.filter((c) => c.kind === "group").map((c) => c.id)]);
    return { made: tops.filter((_, i) => mine.includes(from[i].id)).map((c) => c.id), along: tops.filter((_, i) => !mine.includes(from[i].id)).map((c) => c.id) };
  };
  const duplicateThem = (which: readonly string[] = ids) => { if (!can(live.current, which, "duplicate")) return; s.steps.begin(); const { made } = copy(which, (o) => (o.kind === "group" ? {} : { x: o.x + 0.02, y: o.y + 0.02 }), alongWith(which)); s.steps.end(); select(made); };
  const groupThem = (which: readonly string[] = ids) => { if (!can(live.current, which, "group")) return; const g = group(live.current, free(which), () => emptyGroup(newId("g"))); if (!g) return; command(() => g.objs); select([g.id]); setOpen([...open, g.id]); };
  const ungroupIt = (which: readonly string[] = ids) => { const id = freeOf(live.current, which).find((o) => o.kind === "group")?.id; if (!id) return; const kids = kidsOf(live.current, id).map((k) => k.id); command((os) => ungroup(os, id)); select(kids); };
  const order = (how: Order, which: readonly string[] = ids) => { if (!dragging.current && can(live.current, which, how)) command((os) => reorder(os, free(which), how)); };
  const place = (id: string, to: number) => command((os) => placeAt(os, id, to));
  /** The chain switched: kept with the object or the group, for several objects as long as they are selected. */
  const setChain = (on: boolean) => { if (one) command((os) => os.map((o) => (o.id === one.id ? withChain(o, on) : o))); else setLoose(on ? ids.join() : ""); };
  /** A place or a size typed in, in the surface's unit. */
  const setBox = (which: "x" | "y" | "w" | "h", v: number) => {
    if (!frame) return;
    const dx = which === "x" ? (v * unit.px - frame.x) / paper.w : 0, dy = which === "y" ? (v * unit.px - frame.y) / paper.h : 0, along = dx || dy ? alongWith(ids) : [];
    command((os) => {
      const m = new Map([...typed(parts(os, ids), !!single, { [which]: v * unit.px }, chain.on, paper), ...partsAlong(os, along).map((o) => ({ ...o, x: o.x + dx, y: o.y + dy }))].map((o) => [o.id, o]));
      return os.map((o) => m.get(o.id) ?? o);
    });
  };
  /** An arrow key moves what is selected by 1 px of the paper, with Shift by 10. Presses that follow each other quickly are one step (`History`, `merge`). */
  const nudge = (e: KeyboardEvent) => {
    const d = ARROWS[e.key], step = e.shiftKey ? 10 : 1;
    if (!d || !following.length || dragging.current) return false;
    put([...parts(live.current, ids), ...partsAlong(live.current, alongWith(ids))].map((o) => ({ ...o, x: o.x + (d[0] * step) / paper.w, y: o.y + (d[1] * step) / paper.h })));
  };

  // ---------- The right-click menu (#583) ----------
  const act = (what: MenuAction, which: readonly string[]) => {
    const set = (to: readonly string[], c: Partial<Obj>) => command((os) => os.map((o) => (to.includes(o.id) ? { ...o, ...c } : o)));
    if (what === "duplicate") duplicateThem(which);
    else if (what === "group") groupThem(which);
    else if (what === "ungroup") ungroupIt(which);
    else if (what === "remove") remove(which);
    else if (what === "lock") set(free(which), { locked: true });
    else if (what === "unlock") set(live.current.filter((o) => which.includes(o.id)).map((o) => lockOf(live.current, o) ?? ""), { locked: false });
    else if (what === "show") set(free(which), { visible: true });
    else if (what === "hide") { set(free(which), { visible: false }); select([]); }
    else order(what, which);
  };
  /** The menu for these objects; ones that are not the selection are selected first (as in Files). */
  const openMenu = (e: MouseEvent, which: readonly string[], from: From) => {
    e.preventDefault(); e.stopPropagation();
    if (!s.menu || !which.length) return;
    // Who only watches selects and changes nothing: what is left is what the surface offers for looking (opening a placed file).
    if (readonly) { const looks = own?.menu?.(live.current.filter((o) => which.includes(o.id)), true) ?? []; if (looks.length) s.menu(e, [...looks]); return; }
    // A long press opens it too: the finger that is still down drags nothing.
    abort(); locks.noTap();
    if (which.join() !== ids.join()) select([...which], from);
    const its = menuFor(live.current, which, s.hint, (what) => act(what, which), tracks, own?.once), them = live.current.filter((o) => which.includes(o.id)), first = own?.menu?.(them, !freeOf(live.current, which).length) ?? [];
    s.menu(e, first.length ? [...first, { separator: true }, ...its] : its);
  };
  /** Right click on the surface or on what the module draws over it. What is typed in keeps the browser's menu; a thing of the surface's own has none here. */
  const menuAt = (e: MouseEvent) => {
    const on = e.target as Element;
    if (on.closest(OWN_MENU)) return;
    if (on.closest(".dr-lock")) { openMenu(e, locks.id && !locks.holding ? [locks.id] : [], "surface"); return; }
    if (!pointing) { e.preventDefault(); return; }
    if (on.closest(".dr-sel, .dr-node")) { openMenu(e, ids, "surface"); return; }
    if (isTheirs(on)) { e.preventDefault(); return; }
    // A title that reaches further than it looks (a finger's) is worked out by nothing but where the press landed.
    const title = on.closest(".dr-grab")?.closest<HTMLElement>("[data-obj]")?.dataset.obj;
    const p = toPx(at(e), paper), under: Under = title && byId.has(title) ? { id: title, lock: false } : underPoint(live.current, p, paper, scale);
    if (under && !under.lock) {
      const o = byId.get(under.id)!, id = o.group && !readonly && !ids.includes(o.id) ? o.group : o.id;
      openMenu(e, ids.includes(id) ? ids : [id], "surface");
    }
    // The gap in the box of several belongs to them, also over a locked object behind them (as for a press).
    else openMenu(e, frame && !single && holdsPress(frame, single, scaling, p) ? ids : under ? [under.id] : [], "surface");
  };
  /** Right click on a row of the layer list. */
  const menuOn = (e: MouseEvent, o: Obj) => openMenu(e, ids.includes(o.id) && !frozen(o) ? ids : [o.id], "layers");

  // ---------- Keys ----------
  /** A handler of a key: not while its press belongs to a field, a list or a popover, or someone else edits. */
  const key = (fn: (e: KeyboardEvent) => void | boolean) => (e: KeyboardEvent) => (readonly || ownsKey(e.target, e.key) || (e.target as Element | null)?.closest?.(OWN_KEYS) ? false : fn(e));
  const commands: Record<DrawCommand, (e: KeyboardEvent) => void | boolean> = {
    remove: () => (ids.length ? remove() : false),
    duplicate: () => (ids.length ? duplicateThem() : false),
    front: () => (ids.length ? order("front") : false), forward: () => (ids.length ? order("forward") : false), backward: () => (ids.length ? order("backward") : false), back: () => (ids.length ? order("back") : false),
    group: () => groupThem(),
    ungroup: () => ungroupIt(),
    clear: () => { if (picking) { closeStencils(); return; } if (tool === "select" && !s.selection.length) return false; setTool("select"); select([]); },
    type: () => (single?.kind === "text" && pointing ? type(single, false) : false),
    nudge,
  };
  const keys = Object.fromEntries([...Object.entries(commands).map(([k, fn]) => [k, key(fn)]), ...TOOLS.map((t) => [t.id, key(() => setTool(t.id))])]) as Record<DrawCommand | DrawTool, (e: KeyboardEvent) => void | boolean>;

  // Becoming a viewer drops what was in hand: the tool, the selection, a text being typed, a stroke.
  useEffect(() => { if (readonly) { abort(); setTool("select"); atWork.current = null; setTyping(null); if (ids.length) select([]); } }, [readonly]);
  // The surface is there, or stands in another document now: a text that has no box of its own yet is measured there, and again when the font arrives.
  useEffect(() => {
    const doc = el.current?.ownerDocument;
    if (!doc || doc === page.current) return;
    page.current = doc;
    doc.documentElement.style.setProperty("--dr-text-zoom", String(textZoom(doc)));
    const again = () => { if (page.current === doc) { seen.current = new WeakMap(); drawn((n) => n + 1); } };
    again();
    void textFontReady(doc).then((came) => { if (came) again(); });
  });

  return {
    objs, byId, paper, scale, readonly, theme: s.theme, hint: s.hint, endless, own, nameOf, /** How far from its zero an object may lie, in fractions. */ reach,
    tools: [...TOOLS.filter((t) => !s.without?.includes(t.id)), ...(s.tools ?? [])] as readonly ToolDef[],
    /** The tool and what it draws with. */
    tool, setTool, /** Move or Scale is in hand: a press selects and drags. */ pointing, scaling, stroke, setStroke, width, setWidth, pen, setPen, eraser, setEraser, snap, setSnap,
    /** The stencil that is placed next, how it shows under the pointer, the picker, and the ones used last. */
    hand, ghost: hand && ghostAt ? { ...placedStencil(hand, ghostAt, paper, { id: "ghost", stroke, width, scale }), opacity: 0.45 } : null, picking, openStencils, closeStencils, pickStencil, usedStencils,
    // The selection.
    ids, marks, one, single, select, shown, frozen, boundsOf: (o: Obj) => boundsIn(objs, o), open, setOpen,
    // The pointer: for the module's own parts, and for what a surface drags itself.
    el, at, drag, abort, drawFrom, targets, snapped, grab, resize, rotate, moveEnd, endsOf,
    /** The selection's box (px of the paper), how it is while it is turned, what follows it, its chain, and its place and size in the surface's unit. */
    frame, box: turning ?? frame, turning: !!turning, following, flat, chain, setChain, setBox, unit, inUnit, note, turned,
    /** For the surface's element: the one the objects are drawn in. */
    surface: {
      onPointerDownCapture: locks.surface.down, onPointerDown: press, onPointerUp: (e: PointerEvent) => locks.surface.up(e, isTheirs(e.target as Element)), onContextMenu: menuAt,
      onPointerMove: (e: PointerEvent) => { if (tool === "eraser") setEraserAt(at(e)); if (hand) setGhostAt(at(e)); locks.surface.move(e, isTheirs(e.target as Element)); },
      onPointerLeave: (e: PointerEvent) => { setEraserAt(null); setGhostAt(null); locks.surface.leave(e); },
    },
    /** For the element over the surface. */
    overlay: { onContextMenu: menuAt, onPointerMove: locks.over.move, onPointerLeave: locks.over.leave },
    /** For a row of the layer list. */ menuOn, /** The lock badge that shows, and how it is used. */ locks,
    /** Whether a command would change something of what is selected. */
    can: (what: MenuKey) => can(objs, ids, what),
    draft, held, band, eraserAt: tool === "eraser" ? eraserAt : null, typing: typing?.o.id ?? null,
    startTyping: (o: Obj) => { if (!readonly && pointing && !frozen(o)) type(o, false); }, typeOn, endTyping, dropEmpty,
    /** A text's size in the surface's unit, and set for the selected texts. */
    textSize: (o: Obj) => inUnit(textPx(o, paper, scale)), setTextSize, setFilled,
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
