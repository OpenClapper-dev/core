// The canvas tool (docs/features/canvas.md; UX workshop U2, apps/specimen/src/ux/u2/Canvas.tsx at tag v0.20.2): objects in
// one stack (pens, lines, arrows, rectangles, ellipses, text, stencils, placed photos, groups) selected,
// moved, resized, rotated and layered as in a drawing program; a surface (a base photo or paper) at the
// bottom; frames on a base photo drawn with the optics math; comments; view modes, Compare, zoom and pan,
// snapping. It edits a canvas body; the Canvas app saves it, keeps its history and holds the edit lock.
import "./canvas.css";
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Button, Checkbox, ColorChooser, colorCss, DropdownMenu, EditorLayout, Icon, NumberInput, NumberSlider, Popover, PropertyLine, PropertyList, PropertyRow, PropertySection, Segmented, Select, Slider, StatusBar, Switch, TextArea, TextInput, Toolbar, ToolbarSpacer, ToolRail, cx, dockShow, useDockLayout,
  type IconName, type MenuItemData,
} from "@openclapper/design";
import { DELIVERIES, FORMATS, PRIMES, SQUEEZES } from "@openclapper/fov-math";
import { focalsOf, GRID_PX, keepColour, paperSize, resizePaper, type CanvasBody, type CanvasComment as Comment, type CanvasFrame as Frame, type Colour, type Look, type PenType, type PresetBody } from "@openclapper/model";
import { eraseAt, type EraseMode } from "./erase";
import { clampCentre, lookFilter, NO_LOOK, PENS, rectOf as rectIn, toEdit, toStore, type BasePhoto, type Obj, type P } from "./geometry";
import { DraftView, KIND, objectFromDraft, ObjectView, STENCILS, type Draft } from "./objects";

type Tool = "select" | "pen" | "eraser" | "line" | "arrow" | "rect" | "ellipse" | "text" | "stencil" | "picture" | "comment";
const TOOLS: { id: Tool; icon: IconName; label: string; kbd: string }[] = [
  { id: "select", icon: "cursor", label: "Move", kbd: "V" }, { id: "pen", icon: "pencil", label: "Pen", kbd: "P" }, { id: "eraser", icon: "eraser", label: "Eraser", kbd: "E" }, { id: "line", icon: "line-tool", label: "Line", kbd: "L" }, { id: "arrow", icon: "arrow-up-right", label: "Arrow", kbd: "A" },
  { id: "rect", icon: "square", label: "Rectangle", kbd: "R" }, { id: "ellipse", icon: "circle", label: "Ellipse", kbd: "O" }, { id: "text", icon: "text", label: "Text", kbd: "T" }, { id: "stencil", icon: "stencil", label: "Stencil", kbd: "S" }, { id: "picture", icon: "image", label: "Place a photo", kbd: "I" }, { id: "comment", icon: "comment", label: "Comment: click a point, or drag a region", kbd: "C" },
];
const BLANK_ASPECTS: { label: string; ratio: number }[] = [{ label: "16:9", ratio: 16 / 9 }, { label: "4:3", ratio: 4 / 3 }, { label: "3:2", ratio: 1.5 }, { label: "1:1", ratio: 1 }, { label: "3:4", ratio: 3 / 4 }, { label: "9:16", ratio: 9 / 16 }, { label: "A4 landscape", ratio: 297 / 210 }, { label: "A4 portrait", ratio: 210 / 297 }];
type Act =
  | { type: "move"; start: P; orig: Record<string, P>; box: [number, number, number, number] }
  | { type: "pan"; x: number; y: number; ox: number; oy: number }
  | { type: "pin"; id: string; start: P; orig: P; moved: boolean }
  | { type: "resize"; id: string; rot: number; fixed: P }
  | { type: "rotate"; id: string; centre: P; from: number; orig: number }
  | { type: "end"; id: string; which: 0 | 1; other: P }
  | { type: "draw"; tool: Tool; pts: P[] }
  | { type: "frame"; id: string; start: P; orig: Record<string, P> }
  | { type: "pinch"; d: number; mid: P; z: number; x: number; y: number }
  | { type: "erase"; last: P }
  | { type: "box"; start: P; end: P; add: string[] };

const turn = (v: P, deg: number): P => { const r = (deg * Math.PI) / 180, c = Math.cos(r), n = Math.sin(r); return [v[0] * c - v[1] * n, v[0] * n + v[1] * c]; };
const ROTATE = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12a7 7 0 1 1 3 5.7" stroke="white" stroke-width="5"/><path d="M5 12a7 7 0 1 1 3 5.7"/><path d="M4 16l4 2l1 -4.5" stroke="white" stroke-width="5"/><path d="M4 16l4 2l1 -4.5"/></svg>')}") 12 12, crosshair`;
const uid = (p = "o") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

/** Colours of one's own this canvas keeps (#551): offered in every chooser, the one used kept when the chooser closes. */
interface Kept { colours: readonly string[]; keep: (c: Colour) => void; forget: (c: string) => void }

/** A colour dot that opens the chooser (the eight colours, the canvas's own ones, or a new one). */
function ColourButton({ value, onChange, label, kept }: { value: Colour; onChange: (c: Colour) => void; label: string; kept?: Kept }) {
  const last = useRef(value);
  last.current = value;
  return (
    <Popover onOpenChange={(open) => { if (!open) kept?.keep(last.current); }} trigger={<button type="button" className="cv-swatch" style={{ background: colorCss(value) }} aria-label={`${label}: choose a colour`} />}>
      <ColorChooser value={value} onChange={onChange} label={label} kept={kept?.colours} onForget={kept?.forget} />
    </Popover>
  );
}

export interface Preset { id: string; name: string; body: PresetBody }
export interface PlaceablePhoto { id: string; name: string; thumb: string; src: string }

export interface CanvasEditorProps {
  body: CanvasBody;
  /** Raised when the body is replaced from outside (undo, redo, a reload): the editor starts again from it. */
  rev: number;
  base: BasePhoto | null;
  presets: readonly Preset[];
  photos: readonly PlaceablePhoto[];
  /** The source of a placed photo's picture. */
  photoSrc: (id: string) => string;
  onChange: (b: CanvasBody) => void;
  /** Sets or clears the base photo; the app keeps it as the canvas's base reference. */
  onBase: (photoId: string | null) => void;
  title: ComponentChildren;
  me: { id: string; name: string };
  nameOf: (userId: string) => string;
  /**
   * Who edits. This window (onStop saves, lets the canvas go and turns the window into a viewer), or not:
   * then the canvas is shown read-only as it changes; by is who edits it (null: nobody, onEdit takes it).
   */
  access: { editing: true; onStop: () => void } | { editing: false; by: string | null; onEdit: () => void; onTakeOver?: () => void };
  undo?: { can: boolean; run: () => void }; redo?: { can: boolean; run: () => void };
  /** The stroke or box being drawn, as it grows (null when it ends): the editor hands it on for viewers. */
  onDraft?: (d: Draft | null) => void;
  /** A viewer: the editor's stroke or box being drawn, shown as it grows. */
  remoteDraft?: Draft | null;
  onNewPreset: (start: { format: [number, number]; multiplier: number; squeeze: number; delivery: number | null; focal: number } | null, then: (id: string, firstFocal: number) => void) => void;
  status?: ComponentChildren;
  /**
   * Something to see through transparent paper while drawing (#426 feedback 4: the picture at a progression's
   * playhead behind its overlay). Not part of the canvas: never saved, never rendered.
   */
  backdrop?: ComponentChildren;
  /** Mounted in another app (the tablet's web view): its own key for the panel layout. */
  hosted?: boolean;
  /** Whether its window has the focus: keys act only then. */
  active?: boolean;
}
export type { Draft } from "./objects";

export function CanvasEditor(props: CanvasEditorProps) {
  const { base, presets, photos, me, access } = props;
  const locked = !access.editing;
  const [objs, setObjs] = useState<Obj[]>(() => props.body.objects.map(toEdit));
  const [frames, setFrames] = useState<Frame[]>(props.body.frames);
  const [pic, setPic] = useState<string | null>(props.body.picture);
  const [linked, setLinked] = useState(props.body.linkCentres);
  const [surface, setSurface] = useState(props.body.surface);
  const [comments, setComments] = useState<Comment[]>(props.body.comments);
  const [colours, setColours] = useState<string[] | undefined>(props.body.colours);
  // What the editor last handed out or was given: a state that equals it is no change (an undo applied, the first draw).
  const last = useRef(JSON.stringify(props.body));
  // An outside change of the body (undo, redo): start again from it.
  const firstRev = useRef(true);
  useEffect(() => {
    if (firstRev.current) { firstRev.current = false; return; }
    const b = props.body;
    last.current = JSON.stringify(b);
    setObjs(b.objects.map(toEdit)); setFrames(b.frames); setPic(b.picture); setLinked(b.linkCentres); setSurface(b.surface); setComments(b.comments); setColours(b.colours);
  }, [props.rev]);
  useEffect(() => {
    const b: CanvasBody = { surface, objects: objs.map(toStore), frames, picture: frames.some((f) => f.id === pic) ? pic : null, linkCentres: linked, comments, ...(colours?.length ? { colours } : {}) };
    const json = JSON.stringify(b);
    if (json === last.current) return;
    last.current = json;
    props.onChange(b);
  }, [objs, frames, pic, linked, surface, comments, colours]);
  const kept: Kept = { colours: colours ?? [], keep: (c) => setColours((k) => { const n = keepColour(k, c); return n && n.join() !== (k ?? []).join() ? n : k; }), forget: (c) => setColours((k) => k?.filter((x) => x !== c)) };

  const [sel, setSel] = useState<string[]>([]);
  const [rootSel, setRootSel] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>("select");
  const [stroke, setStroke] = useState<Colour>("#ff2d2d");
  const [strokeW, setStrokeW] = useState(3);
  const [stencil, setStencil] = useState<IconName>("camera");
  const [penType, setPenType] = useState<PenType>("pen");
  const [eraseMode, setEraseMode] = useState<EraseMode>("partial");
  const [eraseSize, setEraseSize] = useState(24);
  const [eraserAt, setEraserAt] = useState<P | null>(null);
  const [placing, setPlacing] = useState<string | null>(photos[0]?.id ?? null);
  const [editing, setEditing] = useState<string | null>(null);
  const [selF, setSelF] = useState<string | null>(null);
  // The free-form frame whose format is "Own width and height" by choice (#562), even while its numbers match one of the list.
  const [ownFormat, setOwnFormat] = useState<string | null>(null);
  const [mode, setMode] = useState("outline");
  const [panels, setPanels] = useDockLayout(props.hosted ? "canvas-hosted.v2" : "canvas.v2", { left: { tabs: ["tools"] }, right: { dir: "col", kids: [{ tabs: ["properties"] }, { tabs: ["layers", "frames", "comments"] }], sizes: [1, 1] } });
  const setTab = (id: string) => setPanels(dockShow(panels, id, false));
  const [draft, setDraft] = useState<{ tool: Tool; pts: P[] } | null>(null);
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [guides, setGuides] = useState<{ v?: number; h?: number }>({});
  // A box drawn from empty paper with Move: chooses the objects it touches.
  const [band, setBand] = useState<[P, P] | null>(null);
  const [snap, setSnap] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const [redraw, setRedraw] = useState<string | null>(null);
  const [sort, setSort] = useState<{ id: string; from: number; to: number; h: number; x: number; w: number; y: number; grab: number; mids: number[]; tops: number[]; hs: number[]; drop?: boolean } | null>(null);
  const sortStart = useRef<{ id: string; y: number } | null>(null);
  const justSorted = useRef(false);
  const [compare, setCompare] = useState(false);
  const [sideA, setSideA] = useState<string | null>(null);
  const [sideB, setSideB] = useState<string | null>(null);
  const fit = useRef<HTMLDivElement>(null);
  const space = useRef(false);
  // Touch and stylus (the tablet): fingers on the canvas, and whether a pen was used (then a finger pans, it does not draw).
  const touches = useRef(new Map<number, P>());
  const penSeen = useRef(false);
  const [selC, setSelC] = useState<string | null>(null);
  const [showC, setShowC] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [compose, setCompose] = useState<{ x: number; y: number; w?: number; h?: number } | null>(null);
  useEffect(() => { if (!locked) props.onDraft?.(draft ? { tool: draft.tool, pts: draft.pts, pen: penType, stroke, width: strokeW } : null); }, [draft]);
  // Becoming a viewer drops what was in hand: the tool, the selection, a text being typed, a stroke.
  useEffect(() => { if (locked) { setTool("select"); setSel([]); setEditing(null); setDraft(null); setCompose(null); act.current = null; } }, [locked]);
  const [words, setWords] = useState("");
  const [reply, setReply] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const act = useRef<Act | null>(null);

  const photo = surface.kind === "photo";
  const aspect = photo ? base?.aspect ?? 4 / 3 : surface.aspect;
  const toPx = (q: P): P => [q[0] * aspect, q[1]], toFr = (q: P): P => [q[0] / aspect, q[1]];
  const VH = 1000 / aspect;
  const presetMap = useMemo(() => new Map(presets.map((p) => [p.id, p.body])), [presets]);
  const ctx = { base, presets: presetMap };
  const rectOf = (f: Frame) => rectIn(f, ctx);
  const R = (f: Frame) => rectOf(f) ?? { w: 0, h: 0, inner: null };
  const usable = presets.filter((p) => !p.body.archived);

  const post = () => { if (!compose || !words.trim()) return; const c: Comment = { id: uid("c"), n: Math.max(0, ...comments.map((x) => x.n)) + 1, ...compose, author: me.id, at: new Date().toISOString(), text: words.trim(), replies: [], resolved: false }; setComments([...comments, c]); setCompose(null); setWords(""); setSelC(c.id); setTool("select"); setTab("comments"); setShowC(true); };
  useEffect(() => { if (compose) document.querySelector<HTMLTextAreaElement>(".cv-thread textarea")?.focus(); }, [compose]);
  const openC = (id: string | null) => { setSelC(id); setReply(""); setCompose(null); if (id) { setSel([]); setSelF(null); setRootSel(false); setTab("comments"); } };

  const byId = new Map(objs.map((o) => [o.id, o]));
  const kids = (g: string) => objs.filter((o) => o.group === g);
  const shown = (o: Obj) => o.visible && (!o.group || byId.get(o.group)?.visible !== false);
  const frozen = (o: Obj) => o.locked || (!!o.group && !!byId.get(o.group)?.locked);
  const bounds = (o: Obj): [number, number, number, number] => { if (o.kind !== "group") return [o.x, o.y, o.w, o.h]; const k = kids(o.id); if (!k.length) return [0, 0, 0, 0]; const x = Math.min(...k.map((c) => c.x)), y = Math.min(...k.map((c) => c.y)); return [x, y, Math.max(...k.map((c) => c.x + c.w)) - x, Math.max(...k.map((c) => c.y + c.h)) - y]; };
  const moved = (ids: string[]) => objs.filter((o) => (ids.includes(o.id) && o.kind !== "group") || (o.group && ids.includes(o.group))).filter((o) => !frozen(o));
  const patchO = (ids: string[], c: Partial<Obj>) => setObjs((os) => os.map((o) => (ids.includes(o.id) ? { ...o, ...c } : o)));
  const pick = (id: string | null, add = false, fromList = false) => { setRootSel(false); setSelF(null); setSel(id == null ? [] : add ? (sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]) : [id]); if (id && !fromList) setTab("properties"); };

  // Frames
  const shownFrames = photo ? frames.filter((f) => f.visible && rectOf(f)) : [];
  const scale = 1 / Math.max(1, ...shownFrames.map((f) => { const r = R(f); return Math.max(r.w, r.h); }));
  const picF = photo ? shownFrames.find((f) => f.id === pic) : undefined;
  const place = (f: Frame, inner = false) => { const r = R(f), s = inner && r.inner ? r.inner : r; return { left: `${(0.5 + (f.cx - 0.5 - s.w / 2) * scale) * 100}%`, top: `${(0.5 + (f.cy - 0.5 - s.h / 2) * scale) * 100}%`, width: `${s.w * scale * 100}%`, height: `${s.h * scale * 100}%` }; };
  const patchF = (id: string, c: Partial<Frame>) => setFrames((fs) => fs.map((f) => { if (f.id !== id) return f; const n = { ...f, ...c }, r = R(n); return { ...n, cx: clampCentre(n.cx, r.w), cy: clampCentre(n.cy, r.h) }; }));
  const centreAll = (cx: number, cy: number) => setFrames((fs) => { const fitting = fs.map(R).filter((r) => r.w < 1 && r.h < 1), w = Math.max(0, ...fitting.map((r) => r.w)), h = Math.max(0, ...fitting.map((r) => r.h)); const x = clampCentre(cx, w), y = clampCentre(cy, h); return fs.map((f) => { const r = R(f); return { ...f, cx: r.w >= 1 ? 0.5 : x, cy: r.h >= 1 ? 0.5 : y }; }); });
  const cur = frames.find((f) => f.id === selF) ?? null;
  const preset = cur?.kind === "preset" && cur.preset ? presets.find((p) => p.id === cur.preset) : undefined;
  const curR = cur ? rectOf(cur) : null;
  const fitTo = (f: Frame) => { const r = R(f), k = Math.min(1 / (r.w * scale), 1 / (r.h * scale)), cx = 0.5 + (f.cx - 0.5) * scale, cy = 0.5 + (f.cy - 0.5) * scale; return `translate(${(0.5 - cx * k) * 100}%, ${(0.5 - cy * k) * 100}%) scale(${k})`; };
  const crop = mode === "crop" && picF ? fitTo(picF) : undefined;
  const zoomAt = (to: number, cx?: number, cy?: number) => setView((v) => { const z = Math.min(8, Math.max(0.25, to)), r = fit.current?.getBoundingClientRect(); if (!r) return { ...v, z }; const px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2), k = z / v.z; return { z, x: px - (px - v.x) * k, y: py - (py - v.y) * k }; });
  useEffect(() => {
    const el = fit.current; if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); if (e.ctrlKey || e.metaKey) zoomAt(view.z * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY); else setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) })); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  // The grid's lines as fractions of the paper, for snapping (at most a few hundred each way).
  const gridLines = (() => {
    if (surface.kind !== "blank" || !surface.grid) return { xs: [], ys: [] };
    const [w, h] = paperSize(surface), c = surface.grid, nx = Math.min(400, Math.floor(w / c)), ny = Math.min(400, Math.floor(h / c));
    return { xs: Array.from({ length: nx + 1 }, (_, i) => (i * c) / w), ys: Array.from({ length: ny + 1 }, (_, i) => (i * c) / h) };
  })();
  const at = (e: PointerEvent): P => { const r = box.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const capture = (e: PointerEvent) => { try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* no pointer to capture */ } };
  const down = (e: PointerEvent) => {
    if (locked) return;
    if (tool === "select") {
      // Nothing was hit on the way here, so no object is under the pointer: a frame is taken by its edge.
      const p = at(e), r = box.current!.getBoundingClientRect(), tx = 7 / r.width, ty = 7 / r.height;
      const f = photo && mode !== "full" && mode !== "crop" ? [...shownFrames].reverse().find((x) => { if (mode === "mask" && x.id !== pic && x.id !== selF) return false; const q = R(x), l = x.cx - q.w / 2, t = x.cy - q.h / 2, inX = p[0] > l - tx && p[0] < l + q.w + tx, inY = p[1] > t - ty && p[1] < t + q.h + ty; return inX && inY && (Math.abs(p[0] - l) < tx || Math.abs(p[0] - l - q.w) < tx || Math.abs(p[1] - t) < ty || Math.abs(p[1] - t - q.h) < ty); }) : undefined;
      setSelC(null);
      if (f) { grabF(e, f); return; }
      // Empty paper: a drag draws a box that chooses what it touches (Shift adds to the selection); a click clears it.
      const add = e.shiftKey ? sel : [];
      if (!add.length) pick(null);
      capture(e); act.current = { type: "box", start: p, end: p, add };
      return;
    }
    capture(e);
    const p = at(e);
    if (tool === "eraser") { act.current = { type: "erase", last: p }; rub([p]); return; }
    if (tool === "text" || tool === "stencil" || tool === "picture") {
      // No focus change from this press, or it would take the focus from the text about to be typed in place.
      e.preventDefault();
      if (tool === "picture" && !placing) return;
      const ph = tool === "picture" ? photos.find((x) => x.id === placing) : undefined;
      const size: P = tool === "text" ? [0.26, 0.06] : tool === "stencil" ? [0.07, 0.07 * aspect] : [0.3, 0.3];
      const o: Obj = { id: uid(), kind: tool, name: tool === "text" ? "Text" : tool === "stencil" ? `Stencil: ${stencil}` : ph?.name ?? "Photo", x: p[0] - size[0] / 2, y: p[1] - size[1] / 2, w: size[0], h: size[1], stroke, width: strokeW, opacity: 1, visible: true, locked: false, ...(tool === "text" ? { text: "Text" } : {}), ...(tool === "stencil" ? { icon: stencil } : {}), ...(tool === "picture" ? { photo: placing!, look: NO_LOOK } : {}) };
      setObjs((os) => [...os, o]); setTool("select"); setRootSel(false); setSelF(null); setSel([o.id]); setTab("properties"); if (tool === "text") setEditing(o.id);
      return;
    }
    act.current = { type: "draw", tool, pts: [p, p] }; setDraft({ tool, pts: [p, p] });
  };
  /** The eraser at points of its path: its radius is half its size on screen, as a fraction of the surface's height. */
  const rub = (ps: P[]) => {
    const h = box.current!.getBoundingClientRect().height, r = eraseSize / 2 / h;
    setObjs((os) => { let cur: Obj[] = os; for (const q of ps) cur = eraseAt(cur, q, r, aspect, eraseMode, () => uid()) as Obj[]; return cur; });
  };
  const move = (e: PointerEvent) => {
    if (tool === "eraser") setEraserAt(at(e));
    const a = act.current; if (!a) return;
    const p = at(e);
    if (a.type === "box") { a.end = p; setBand([a.start, p]); return; }
    if (a.type === "erase") {
      // Along the way, in steps of a quarter of the eraser, so a fast stroke leaves no gaps.
      const more = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents().map(at) : [p];
      const path: P[] = [];
      let last = a.last;
      const h = box.current!.getBoundingClientRect().height, step = eraseSize / 4 / h;
      for (const q of more.length ? more : [p]) {
        const d = Math.hypot((q[0] - last[0]) * aspect, q[1] - last[1]), n = Math.max(1, Math.ceil(d / step));
        for (let i = 1; i <= n; i++) path.push([last[0] + ((q[0] - last[0]) * i) / n, last[1] + ((q[1] - last[1]) * i) / n]);
        last = q;
      }
      a.last = last;
      rub(path);
      return;
    }
    if (a.type === "draw") {
      // A stylus reports more points than frames are drawn: take all of them for a smooth stroke.
      const more = a.tool === "pen" && typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents().map(at) : [p];
      a.pts = a.tool === "pen" ? [...a.pts, ...(more.length ? more : [p])] : [a.pts[0], p];
      setDraft({ tool: a.tool, pts: a.pts });
    }
    else if (a.type === "move") {
      let dx = p[0] - a.start[0], dy = p[1] - a.start[1]; const g: { v?: number; h?: number } = {};
      if (snap && !e.ctrlKey && !e.metaKey) {
        const r = box.current!.getBoundingClientRect(), tx = 6 / r.width, ty = 6 / r.height, [bx, by, bw, bh] = a.box;
        const others = objs.filter((o) => !a.orig[o.id] && o.kind !== "group" && shown(o)).map((o): [number, number, number, number] => [o.x, o.y, o.w, o.h]).concat(shownFrames.map((f): [number, number, number, number] => { const q = R(f); return [f.cx - q.w / 2, f.cy - q.h / 2, q.w, q.h]; }));
        const xs = [0, 0.5, 1, ...others.flatMap((o) => [o[0], o[0] + o[2] / 2, o[0] + o[2]]), ...gridLines.xs], ys = [0, 0.5, 1, ...others.flatMap((o) => [o[1], o[1] + o[3] / 2, o[1] + o[3]]), ...gridLines.ys];
        let best = tx; for (const m of [bx, bx + bw / 2, bx + bw]) for (const t of xs) { const d = t - (m + dx); if (Math.abs(d) < Math.abs(best)) { best = d; g.v = t; } } if (g.v != null) dx += best;
        best = ty; for (const m of [by, by + bh / 2, by + bh]) for (const t of ys) { const d = t - (m + dy); if (Math.abs(d) < Math.abs(best)) { best = d; g.h = t; } } if (g.h != null) dy += best;
      }
      setGuides(g);
      setObjs((os) => os.map((o) => (a.orig[o.id] ? { ...o, x: a.orig[o.id][0] + dx, y: a.orig[o.id][1] + dy } : o)));
    }
    else if (a.type === "pin") { const dx = p[0] - a.start[0], dy = p[1] - a.start[1]; if (Math.abs(dx) + Math.abs(dy) > 0.004) a.moved = true; if (a.moved) setComments((cs) => cs.map((c) => (c.id === a.id ? { ...c, x: a.orig[0] + dx, y: a.orig[1] + dy } : c))); }
    else if (a.type === "pan") setView((v) => ({ ...v, x: a.ox + e.clientX - a.x, y: a.oy + e.clientY - a.y }));
    else if (a.type === "resize") {
      const q = toPx(p), d = turn([q[0] - a.fixed[0], q[1] - a.fixed[1]], -a.rot), w = Math.max(0.03, Math.abs(d[0])), h = Math.max(0.03, Math.abs(d[1]));
      const half = turn([(Math.sign(d[0]) || 1) * w / 2, (Math.sign(d[1]) || 1) * h / 2], a.rot), c: P = [a.fixed[0] + half[0], a.fixed[1] + half[1]], tl = toFr([c[0] - w / 2, c[1] - h / 2]);
      patchO([a.id], { x: tl[0], y: tl[1], w: w / aspect, h });
    }
    else if (a.type === "rotate") { const q = toPx(p), ang = (Math.atan2(q[1] - a.centre[1], q[0] - a.centre[0]) * 180) / Math.PI; let rot = a.orig + ang - a.from; if (e.shiftKey) rot = Math.round(rot / 15) * 15; patchO([a.id], { rot: ((rot % 360) + 360) % 360 }); }
    else if (a.type === "end") { const ends: [P, P] = a.which === 0 ? [p, a.other] : [a.other, p], x = Math.min(ends[0][0], ends[1][0]), y = Math.min(ends[0][1], ends[1][1]), w = Math.abs(ends[1][0] - ends[0][0]), h = Math.abs(ends[1][1] - ends[0][1]); patchO([a.id], { x, y, w: Math.max(w, 0.0005), h: Math.max(h, 0.0005), pts: ends.map((q): P => [w ? (q[0] - x) / w : 0, h ? (q[1] - y) / h : 0]) }); }
    else if (a.type === "frame") {
      const r = box.current!.getBoundingClientRect(); let cx = a.orig[a.id][0] + p[0] - a.start[0], cy = a.orig[a.id][1] + p[1] - a.start[1]; const g: { v?: number; h?: number } = {};
      if (snap && !e.ctrlKey && !e.metaKey) { if (Math.abs(cx - 0.5) < 6 / r.width) { cx = 0.5; g.v = 0.5; } if (Math.abs(cy - 0.5) < 6 / r.height) { cy = 0.5; g.h = 0.5; } }
      setGuides(g);
      if (linked) centreAll(cx, cy); else patchF(a.id, { cx, cy });
    }
  };
  const up = () => {
    const a = act.current; act.current = null; setGuides({});
    if (a?.type === "box") {
      setBand(null);
      const x0 = Math.min(a.start[0], a.end[0]), x1 = Math.max(a.start[0], a.end[0]), y0 = Math.min(a.start[1], a.end[1]), y1 = Math.max(a.start[1], a.end[1]);
      if (x1 - x0 < 0.003 && y1 - y0 < 0.003) return;
      // Top-level objects (a group as a whole) that are shown and not locked, by their box.
      const hit = tops.filter((o) => shown(o) && !o.locked).filter((o) => { const [x, y, w, h] = bounds(o); return x < x1 && x + w > x0 && y < y1 && y + h > y0; }).map((o) => o.id);
      const ids = [...a.add, ...hit.filter((id) => !a.add.includes(id))];
      setRootSel(false); setSelF(null); setSel(ids);
      if (ids.length) setTab("properties");
      return;
    }
    if (a?.type !== "draw") return;
    setDraft(null);
    const xs = a.pts.map((q) => q[0]), ys = a.pts.map((q) => q[1]);
    const x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
    if (a.tool === "comment" && redraw) { const point = w < 0.02 && h < 0.02; setComments((cs) => cs.map((c) => (c.id === redraw ? (point ? (({ w: _w, h: _h, ...rest }) => ({ ...rest, x: a.pts[0][0], y: a.pts[0][1] }))(c) : { ...c, x, y, w, h }) : c))); setSelC(redraw); setRedraw(null); setTool("select"); return; }
    if (a.tool === "comment") { setWords(""); setSelC(null); setCompose(w < 0.02 && h < 0.02 ? { x: a.pts[0][0], y: a.pts[0][1] } : { x, y, w, h }); return; }
    // A pen stroke keeps a point only every few pixels, so a body stays small.
    const r = box.current!.getBoundingClientRect();
    const o = objectFromDraft(a.tool as "pen" | "line" | "arrow" | "rect" | "ellipse", a.pts, { id: uid(), pen: penType, stroke, width: strokeW, minStep: 2.5 / Math.max(r.width, r.height) });
    if (!o) return;
    setObjs((os) => [...os, o]); setRootSel(false); setSelF(null); setSel([o.id]); setTab("properties");
  };
  const grabO = (e: PointerEvent, o: Obj) => {
    if (locked || tool !== "select") return;
    e.stopPropagation();
    if (editing === o.id) return;
    const id = o.group ?? o.id; let ids = e.shiftKey ? (sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]) : sel.includes(id) ? sel : [id];
    let mv = moved(ids);
    if (e.altKey && mv.length) {
      const names: Record<string, string> = {}, copies: Obj[] = [];
      for (const src of objs) { if (!ids.includes(src.id) && !(src.group && ids.includes(src.group))) continue; names[src.id] = uid(); }
      for (const src of objs) { if (names[src.id]) copies.push({ ...src, id: names[src.id], name: src.group && names[src.group] ? src.name : `${src.name} copy`, group: src.group && names[src.group] ? names[src.group] : src.kind === "group" ? null : src.group && !ids.includes(src.id) ? src.group : null }); }
      setObjs((os) => [...os, ...copies]);
      ids = copies.filter((c) => !c.group).map((c) => c.id); mv = copies.filter((c) => c.kind !== "group");
      setOpen((op) => [...op, ...copies.filter((c) => c.kind === "group").map((c) => c.id)]);
    }
    setRootSel(false); setSelF(null); setSel(ids); setTab("properties");
    capture(e);
    const x0 = Math.min(...mv.map((m) => m.x)), y0 = Math.min(...mv.map((m) => m.y));
    act.current = { type: "move", start: at(e), orig: Object.fromEntries(mv.map((m) => [m.id, [m.x, m.y] as P])), box: mv.length ? [x0, y0, Math.max(...mv.map((m) => m.x + m.w)) - x0, Math.max(...mv.map((m) => m.y + m.h)) - y0] : [0, 0, 0, 0] };
  };
  const grabF = (e: PointerEvent, f: Frame) => { if (locked || tool !== "select") return; e.stopPropagation(); setSel([]); setRootSel(false); setSelF(f.id); setTab("frames"); capture(e); act.current = { type: "frame", id: f.id, start: at(e), orig: Object.fromEntries(frames.map((x) => [x.id, [x.cx, x.cy] as P])) }; };

  // The stack. A block is a top-level object, or a group with its children.
  const tops = objs.filter((o) => !o.group);
  const flat = (order: Obj[]) => order.flatMap((t) => (t.kind === "group" ? [...kids(t.id), t] : [t]));
  const reorder = (id: string, to: number) => { const order = tops.filter((t) => t.id !== id), it = byId.get(id)!; order.splice(Math.max(0, Math.min(order.length, to)), 0, it); setObjs(flat(order)); };
  const step = (id: string, d: number) => reorder(id, tops.findIndex((t) => t.id === id) + d);
  const remove = (ids: string[]) => { setObjs((os) => os.filter((o) => !ids.includes(o.id) && !(o.group && ids.includes(o.group)))); setSel([]); };
  const duplicate = (ids: string[]) => { const copies: Obj[] = []; for (const o of objs) { if (ids.includes(o.id) && o.kind !== "group") copies.push({ ...o, id: uid(), name: `${o.name} copy`, x: o.x + 0.02, y: o.y + 0.02, group: null }); } setObjs((os) => [...os, ...copies]); setSel(copies.map((c) => c.id)); };
  const group = () => { const members = tops.filter((t) => sel.includes(t.id) && t.kind !== "group"); if (members.length < 2) return; const g: Obj = { id: uid("g"), kind: "group", name: "Group", x: 0, y: 0, w: 0, h: 0, stroke: 0, width: 0, opacity: 1, visible: true, locked: false }; const ids = members.map((m) => m.id), last = Math.max(...ids.map((i) => tops.findIndex((t) => t.id === i))); const order = tops.filter((t) => !ids.includes(t.id)); order.splice(last - ids.length + 1, 0, g); setObjs(order.flatMap((t) => (t.id === g.id ? [...members.map((m) => ({ ...m, group: g.id })), g] : t.kind === "group" ? [...kids(t.id), t] : [t]))); setSel([g.id]); setOpen([...open, g.id]); };
  const ungroup = (id: string) => { setObjs((os) => os.filter((o) => o.id !== id).map((o) => (o.group === id ? { ...o, group: null } : o))); setSel(kids(id).map((k) => k.id)); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // Keys in a popover (a colour chooser) are its own: Escape closes it and keeps the selection.
      if (locked || t.closest("input, textarea, [contenteditable], [role=combobox], .oc-popover") || !root.current?.isConnected) return;
      // Keys belong to the canvas only while its window has focus.
      if (props.active === false) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") { e.preventDefault(); if (e.shiftKey) props.redo?.run(); else props.undo?.run(); }
      else if ((e.metaKey || e.ctrlKey) && k === "y") { e.preventDefault(); props.redo?.run(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && sel.length) { e.preventDefault(); remove(sel); }
      else if ((e.metaKey || e.ctrlKey) && k === "g") { e.preventDefault(); if (e.shiftKey) { const g = sel.find((s) => byId.get(s)?.kind === "group"); if (g) ungroup(g); } else group(); }
      else if ((e.metaKey || e.ctrlKey) && k === "d" && sel.length) { e.preventDefault(); duplicate(sel); }
      else if (e.key === " ") { e.preventDefault(); space.current = true; fit.current?.classList.add("is-hand"); }
      else if (k === "0") { e.preventDefault(); setView({ z: 1, x: 0, y: 0 }); }
      else if (k === "+" || k === "=") zoomAt(view.z * 1.25); else if (k === "-") zoomAt(view.z / 1.25);
      else if (e.key === "Escape") { pick(null); setTool("select"); setRedraw(null); setSelC(null); setCompose(null); }
      else if (e.key === "Enter" && sel.length === 1 && byId.get(sel[0])?.kind === "text") { e.preventDefault(); setEditing(sel[0]); }
      else if (!e.metaKey && !e.ctrlKey && !e.altKey) { const hit = TOOLS.find((x) => x.kbd.toLowerCase() === k); if (hit) setTool(hit.id); }
    };
    const keyup = (e: KeyboardEvent) => { if (e.key === " ") { space.current = false; fit.current?.classList.remove("is-hand"); } };
    window.addEventListener("keydown", key); window.addEventListener("keyup", keyup);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener("keyup", keyup); };
  });

  // Drawing one object (objects.tsx, shared with a flow's stage).
  const abs = (o: Pick<Obj, "x" | "y" | "w" | "h">, q: P): P => [o.x + q[0] * o.w, o.y + q[1] * o.h];
  const draw = (o: Obj, ghost = false) => <ObjectView key={o.id} o={o} vh={VH} photoSrc={props.photoSrc} onGrab={ghost ? undefined : (e) => grabO(e, o)}
    editing={editing === o.id} onText={(t) => { patchO([o.id], { text: t }); setEditing(null); }} onEdit={() => { if (!locked && tool === "select" && !frozen(o)) setEditing(o.id); }} />;
  const one = sel.length === 1 ? byId.get(sel[0]) ?? null : null;
  const marks = sel.map((s) => byId.get(s)).filter((o): o is Obj => !!o);

  // Inspector: the stack.
  const order = [...tops].reverse();
  const row = (o: Obj, depth = 0) => (
    <div key={o.id} className={cx("cv-row", sel.includes(o.id) && "is-current", !shown(o) && "is-hidden")} style={{ paddingLeft: 6 + depth * 18 }}
      onClick={(e) => { if (justSorted.current) { justSorted.current = false; return; } pick(o.id, e.shiftKey || e.metaKey || e.ctrlKey, true); }}>
      {o.kind === "group" ? <button type="button" className="cv-row__twist" aria-label={open.includes(o.id) ? "Collapse" : "Expand"} onClick={(e) => { e.stopPropagation(); setOpen(open.includes(o.id) ? open.filter((x) => x !== o.id) : [...open, o.id]); }}><Icon name={open.includes(o.id) ? "chevron-down" : "chevron-right"} size={12} /></button> : <span className="cv-row__twist" />}
      <Icon name={o.kind === "stencil" && o.icon ? (o.icon as IconName) : KIND[o.kind].icon} />
      <span className="cv-row__name">{o.name}{o.kind === "group" && <small> · {kids(o.id).length}</small>}</span>
      <Button size="sm" variant="quiet" icon={o.locked ? "lock" : "unlock"} selected={o.locked} label={o.locked ? "Unlock" : "Lock"} onClick={(e) => { e.stopPropagation(); patchO([o.id], { locked: !o.locked }); }} />
      <Button size="sm" variant="quiet" icon={o.visible ? "eye" : "eye-off"} label={o.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); patchO([o.id], { visible: !o.visible }); }} />
    </div>
  );
  const blockOf = (t: Obj) => <>{row(t)}{t.kind === "group" && open.includes(t.id) && [...kids(t.id)].reverse().map((k) => row(k, 1))}</>;
  const sortDown = (e: PointerEvent, t: Obj) => { if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return; sortStart.current = { id: t.id, y: e.clientY }; };
  const sortMove = (e: PointerEvent) => {
    const st = sortStart.current; if (!st) return;
    if (!sort) {
      if (Math.abs(e.clientY - st.y) < 4 || !(e.buttons & 1)) return;
      // Captured only once it is a drag: captured at the press, a plain click would land on the block, not on its row.
      capture(e);
      const els = [...(e.currentTarget as HTMLElement).parentElement!.querySelectorAll<HTMLElement>(":scope > .cv-block")], rects = els.map((el) => el.getBoundingClientRect()), from = order.findIndex((t) => t.id === st.id), r = rects[from];
      setSort({ id: st.id, from, to: from, h: r.height, x: r.left, w: r.width, y: e.clientY, grab: st.y - r.top, mids: rects.map((q) => q.top + q.height / 2), tops: rects.map((q) => q.top), hs: rects.map((q) => q.height) });
      return;
    }
    const mid = e.clientY - sort.grab + sort.h / 2, to = sort.mids.filter((m, i) => i !== sort.from && m < mid).length;
    setSort({ ...sort, y: e.clientY, to });
  };
  const sortUp = () => {
    sortStart.current = null;
    if (!sort) return;
    justSorted.current = true;
    const { id, from, to } = sort;
    setSort({ ...sort, drop: true });
    setTimeout(() => { if (to !== from) reorder(id, order.length - 1 - to); setSort(null); }, 170);
  };
  const shift = (i: number) => (!sort || i === sort.from ? 0 : i > sort.from && i - 1 < sort.to ? -sort.h : i < sort.from && i >= sort.to ? sort.h : 0);
  const landing = sort ? (sort.to > sort.from ? sort.tops[sort.to] + sort.hs[sort.to] - sort.h : sort.tops[sort.to]) : 0;
  const look = (l: Look, set: (l: Look) => void) => ([["exposure", "Exposure", -2, 2], ["contrast", "Contrast", -0.6, 0.6], ["saturation", "Saturation", -1, 1]] as const).map(([k, label, min, max]) => <PropertyLine key={k} label={label}><NumberSlider label={label} min={min} max={max} step={0.02} digits={2} value={l[k]} onChange={(v) => set({ ...l, [k]: v })} /></PropertyLine>);
  const photoPicker = (value: string | null, onPick: (id: string) => void, label: string) => (
    <Popover maxWidth={420} trigger={<Button size="sm" icon="image" iconAfter="chevron-down">{photos.find((p) => p.id === value)?.name ?? label}</Button>}>
      {photos.length ? <div className="cv-photos">{photos.map((p) => <button type="button" key={p.id} title={p.name} className={cx(value === p.id && "is-on")} onClick={() => onPick(p.id)}><img src={p.thumb} alt="" /><span>{p.name}</span></button>)}</div> : <p className="cv-note">No photos in this project yet.</p>}
    </Popover>
  );
  const [gridCell, setGridCell] = useState(surface.kind === "blank" && surface.grid ? surface.grid : 60);
  /** The view's zoom at which a paper of this size shows at `s` screen pixels per paper pixel (the stage is fitted to the view). */
  const zoomFor = (s: number, w: number, h: number) => {
    const el = fit.current; if (!el) return null;
    const cs = getComputedStyle(el), cw = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ch = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const fitW = (a: number) => Math.min(cw, ch * a);
    return { z: (s * w) / fitW(w / h), scale: (z0: number, w0: number, h0: number) => (fitW(w0 / h0) * z0) / w0 };
  };
  /**
   * The paper at a new size in pixels (#551): its top-left corner and its objects stay where they are on screen and on
   * the paper (resizePaper), and the view keeps its scale, so the paper grows or shrinks at the right and bottom
   * instead of being fitted into the window again. `from`: the body and view a drag started from.
   */
  const resize = (w: number, h: number, from?: { body: CanvasBody; view: { z: number; x: number; y: number } }) => {
    const b0 = from?.body ?? { surface, objects: objs.map(toStore), frames, picture: null, linkCentres: linked, comments }, v0 = from?.view ?? view;
    if (b0.surface.kind !== "blank") return;
    const [w0, h0] = paperSize(b0.surface);
    const out = resizePaper(b0, Math.round(w), Math.round(h));
    if (out.surface.kind !== "blank") return;
    const [w1, h1] = paperSize(out.surface);
    const zf = zoomFor(1, w1, h1);
    if (zf) {
      const s = zf.scale(v0.z, w0, h0), z = Math.min(8, Math.max(0.05, zoomFor(s, w1, h1)!.z)), s1 = zf.scale(z, w1, h1);
      setView({ z, x: v0.x + (w1 * s1 - w0 * s) / 2, y: v0.y + (h1 * s1 - h0 * s) / 2 });
    }
    setObjs(out.objects.map(toEdit)); setComments(out.comments); setSurface(out.surface);
  };
  /** A drag on one of the paper's edges (right, bottom, or the corner): its size follows the pointer. */
  const grabPaper = (e: PointerEvent, dx: 0 | 1, dy: 0 | 1) => {
    if (locked || surface.kind !== "blank") return;
    e.preventDefault(); e.stopPropagation();
    const body: CanvasBody = { surface, objects: objs.map(toStore), frames, picture: null, linkCentres: linked, comments }, v0 = view;
    const [w0, h0] = paperSize(surface), s = zoomFor(1, w0, h0)?.scale(view.z, w0, h0) ?? 1, sx = e.clientX, sy = e.clientY;
    const mv = (m: PointerEvent) => resize(w0 + (dx ? (m.clientX - sx) / s : 0), h0 + (dy ? (m.clientY - sy) / s : 0), { body, view: v0 });
    const done = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", done); };
    addEventListener("pointermove", mv); addEventListener("pointerup", done);
  };
  const setSurfaceKind = (k: "photo" | "blank") => {
    if (k === surface.kind) return;
    if (k === "blank") { setFrames([]); setPic(null); setSelF(null); setSurface({ kind: "blank", aspect: base?.aspect ?? 16 / 9, color: "#ffffff" }); props.onBase(null); }
  };
  const layersTab = (
    <>
      <PropertySection title={`Layers · ${objs.length}`} icon="layers">
        <div className="cv-bar">
          <Button size="sm" variant="quiet" icon="group" disabled={marks.filter((m) => !m.group && m.kind !== "group").length < 2} onClick={group}>Group</Button>
          <Button size="sm" variant="quiet" disabled={one?.kind !== "group"} onClick={() => one && ungroup(one.id)}>Ungroup</Button>
          <span style={{ flex: 1 }} />
          <Button size="sm" variant="quiet" icon="arrow-up" label="Bring forward" disabled={!one || !!one.group} onClick={() => one && step(one.id, 1)} />
          <Button size="sm" variant="quiet" icon="arrow-down" label="Send backward" disabled={!one || !!one.group} onClick={() => one && step(one.id, -1)} />
        </div>
        <div className={cx("cv-stack", sort && "is-sorting")}>
          {order.map((t, i) => <div key={t.id} className={cx("cv-block", sort?.id === t.id && "is-lifted")} style={{ transform: shift(i) ? `translateY(${shift(i)}px)` : undefined }} onPointerDown={(e) => sortDown(e, t)} onPointerMove={sortMove} onPointerUp={sortUp} onPointerCancel={sortUp}>{blockOf(t)}</div>)}
          {sort && root.current && createPortal(<div className={cx("cv-ghost", sort.drop && "is-dropping")} style={{ left: sort.x, width: sort.w, top: sort.drop ? landing : sort.y - sort.grab }}>{blockOf(byId.get(sort.id)!)}</div>, root.current)}
          <div className={cx("cv-row cv-row--root", rootSel && "is-current")} onClick={() => { setSel([]); setSelF(null); setRootSel(true); setTab("properties"); }}><span className="cv-row__twist" /><Icon name={photo ? "image" : "file"} /><span className="cv-row__name">{photo ? base?.name ?? "Photo" : "Paper"}<small> · the surface</small></span><Icon name="lock" size={12} /></div>
        </div>
        <p className="cv-note">Top of the list is in front. Drag a row to reorder; Shift-click to select several.</p>
      </PropertySection>
    </>
  );

  // Inspector: properties (#552): the selection, or with nothing selected the surface.
  const strokeKinds = ["pen", "line", "arrow", "rect", "ellipse"];
  const size = surface.kind === "blank" ? paperSize(surface) : null;
  const ratioNow = BLANK_ASPECTS.find((a) => surface.kind === "blank" && Math.abs(a.ratio - surface.aspect) < 0.001);
  const propsTab = <>
      {!marks.length && (
        <PropertySection title={photo ? "Surface" : "Paper"} icon={photo ? "image" : "file"}>
          <PropertyLine><Segmented label="Surface" value={surface.kind} onChange={(v) => setSurfaceKind(v as "photo" | "blank")} options={[{ value: "photo", label: "Base photo" }, { value: "blank", label: "Blank" }]} /></PropertyLine>
          {photo ? (
            <>
              <PropertyLine label="Photo">{photoPicker(base?.id ?? null, (id) => props.onBase(id), "Choose a photo")}</PropertyLine>
              <PropertyLine label="View"><span className="oc-meta">{base?.view ? `${base.view.horizontal.toFixed(0)}° × ${base.view.vertical.toFixed(0)}° · from EXIF` : "No angle of view: aspect frames only"}</span></PropertyLine>
              {look(surface.look ?? NO_LOOK, (l) => setSurface({ kind: "photo", look: l }))}
            </>
          ) : surface.kind === "blank" && size && (
            <>
              <PropertyLine label="Under">{photoPicker(null, (id) => { setSurface({ kind: "photo" }); props.onBase(id); }, "Put a photo underneath…")}</PropertyLine>
              <PropertyLine label="Size">
                <NumberInput size="sm" className="cv-px" aria-label="Width" value={Math.round(size[0])} unit="W" min={16} max={20000} step={10} commitOnBlur onChange={(w) => resize(w, size[1])} />
                <NumberInput size="sm" className="cv-px" aria-label="Height" value={Math.round(size[1])} unit="H" min={16} max={20000} step={10} commitOnBlur onChange={(h) => resize(size[0], h)} />
              </PropertyLine>
              <PropertyLine label="Ratio"><Select size="sm" value={ratioNow ? String(ratioNow.ratio) : "free"} onChange={(v) => { if (v !== "free") resize(size[1] * Number(v), size[1]); }} options={[...(ratioNow ? [] : [{ value: "free", label: "Free" }]), ...BLANK_ASPECTS.map((a) => ({ value: String(a.ratio), label: a.label }))]} /></PropertyLine>
              <PropertyLine label="Fill">{surface.color !== null && <ColourButton value={surface.color} label="Paper colour" kept={kept} onChange={(c) => setSurface({ ...surface, color: c })} />}<Checkbox checked={surface.color === null} onChange={(c) => setSurface({ ...surface, color: c ? null : "#ffffff" })}>Transparent</Checkbox></PropertyLine>
              <PropertyLine label="Grid">
                <Switch checked={surface.grid != null} aria-label="Grid" onChange={(on) => { const { grid: _g, ...rest } = surface; setSurface(on ? { ...rest, grid: gridCell } : rest); }} />
                {surface.grid != null && <>
                  <NumberInput size="sm" className="cv-px" aria-label="Cell size" title="The size of a cell, in pixels of the paper" value={surface.grid} min={GRID_PX.min} max={GRID_PX.max} step={10} unit="px" commitOnBlur onChange={(n) => { const c = Math.round(Math.min(GRID_PX.max, Math.max(GRID_PX.min, n))); setGridCell(c); setSurface({ ...surface, grid: c }); }} />
                  <ColourButton value={surface.gridColor ?? 0} label="Grid colour" kept={kept} onChange={(c) => setSurface({ ...surface, gridColor: c })} />
                </>}
              </PropertyLine>
              <p className="cv-note">Drag the paper's right or bottom edge to resize it; objects stay where they are. The grid shows only here, never in the picture of the canvas.</p>
            </>
          )}
        </PropertySection>
      )}
      {marks.length > 0 && (
        <PropertySection title={one ? KIND[one.kind].label : `${marks.length} selected`} icon={one ? (one.kind === "stencil" && one.icon ? (one.icon as IconName) : KIND[one.kind].icon) : "layers"}>
          {one && <PropertyLine><TextInput size="sm" className="cv-grow" aria-label="Name" value={one.name} maxLength={120} onInput={(e) => patchO([one.id], { name: e.currentTarget.value })} /></PropertyLine>}
          {one?.kind === "text" && <PropertyLine><TextArea rows={2} className="cv-grow" aria-label="Text" value={one.text} onInput={(e) => patchO([one.id], { text: e.currentTarget.value })} /></PropertyLine>}
          {one?.kind === "stencil" && <PropertyLine label="Stencil"><Popover trigger={<Button size="sm" icon={(one.icon ?? "camera") as IconName}>Change</Button>}><div className="cv-stencils">{STENCILS.map((s) => <button type="button" key={s} title={s} className={cx(one.icon === s && "is-on")} onClick={() => patchO([one.id], { icon: s, name: `Stencil: ${s}` })}><Icon name={s} size={20} /></button>)}</div></Popover></PropertyLine>}
          {one?.kind === "picture" && <PropertyLine label="Photo">{photoPicker(one.photo ?? null, (id) => patchO([one.id], { photo: id, name: photos.find((p) => p.id === id)?.name ?? one.name }), "Choose")}</PropertyLine>}
          {one?.kind === "picture" && look(one.look ?? NO_LOOK, (l) => patchO([one.id], { look: l }))}
          {one?.kind === "pen" && <PropertyLine label="Pen"><Select size="sm" value={one.pen ?? "pen"} onChange={(v) => patchO([one.id], { pen: v as PenType })} options={Object.entries(PENS).map(([k, v]) => ({ value: k, label: v.label }))} /></PropertyLine>}
          {marks.some((m) => m.kind !== "group" && m.kind !== "picture") && <PropertyLine label={marks.some((m) => strokeKinds.includes(m.kind)) ? "Stroke" : "Colour"}>
            <ColourButton value={marks[0].stroke} label="Stroke colour" kept={kept} onChange={(c) => patchO(sel, { stroke: c })} />
            {marks.some((m) => strokeKinds.includes(m.kind)) && <NumberSlider label="Stroke width" min={1} max={40} value={marks[0].width} onChange={(v) => patchO(sel, { width: v })} />}
          </PropertyLine>}
          {marks.some((m) => m.kind === "rect" || m.kind === "ellipse") && <PropertyLine label="Fill"><Checkbox checked={marks[0].fill != null} aria-label="Filled" onChange={(c) => patchO(sel, { fill: c ? marks[0].stroke : null })} />{marks[0].fill != null && <ColourButton value={marks[0].fill} label="Fill colour" kept={kept} onChange={(c) => patchO(sel, { fill: c })} />}</PropertyLine>}
          {marks.some((m) => m.kind !== "group") && <PropertyLine label="Opacity"><NumberSlider label="Opacity" min={0.1} max={1} step={0.01} factor={100} unit="%" value={marks[0].opacity} onChange={(v) => patchO(sel, { opacity: v })} /></PropertyLine>}
          {one && one.kind !== "group" && one.kind !== "line" && one.kind !== "arrow" && <PropertyLine label="Rotation"><NumberInput size="sm" className="cv-px" aria-label="Rotation" value={Math.round(one.rot ?? 0)} unit="°" step={15} min={0} max={359} onChange={(v) => patchO([one.id], { rot: ((v % 360) + 360) % 360 })} /></PropertyLine>}
          <div className="cv-bar"><Button size="sm" variant="quiet" icon="copy" onClick={() => duplicate(sel)}>Duplicate</Button><Button size="sm" variant="quiet" icon="trash" onClick={() => remove(sel)}>Delete</Button></div>
        </PropertySection>
      )}
  </>;

  // Inspector: frames.
  const newFrame = (n: number, more: Partial<Frame>): Frame => ({ id: uid("f"), name: "Frame", color: (n % 8) + 1, kind: "aspect", aspect: 2.39, size: 0.8, portrait: false, cx: 0.5, cy: 0.5, visible: true, ...more });
  const addFrame = (id: string) => {
    if (id === "new") { props.onNewPreset(null, (pid, focal) => addFrom(pid, focal)); return; }
    const n = frames.length;
    if (id === "free") { if (!base?.view) return; addMade(newFrame(n, { kind: "free", name: "35 mm", format: [36, 24], multiplier: 1, squeeze: 1, focal: 35, delivery: null, aspect: undefined, size: undefined })); return; }
    if (id === "aspect") { addMade(newFrame(n, { kind: "aspect", name: "2.39:1" })); return; }
    const p = presets.find((x) => x.id === id);
    if (p) addFrom(p.id, focalsOf(p.body.lenses)[0]);
  };
  const addFrom = (pid: string, focal: number) => addMade(newFrame(frames.length, { kind: "preset", preset: pid, focal, name: `${focal} mm`, aspect: undefined, size: undefined }));
  const addMade = (f: Frame) => {
    const firstF = frames[0], r = rectOf(f) ?? { w: 0.5, h: 0.5 };
    setFrames((fs) => [...fs, linked && firstF ? { ...f, cx: clampCentre(firstF.cx, r.w), cy: clampCentre(firstF.cy, r.h) } : f]);
    setSel([]); setRootSel(false); setSelF(f.id); setTab("frames"); if (!pic) setPic(f.id);
  };
  const frameMenu: MenuItemData[] = [
    ...(base?.view ? [{ heading: "From an optics preset" } as MenuItemData, ...(usable.length ? usable.map((p): MenuItemData => ({ id: p.id, label: p.name, icon: "lens" })) : [{ id: "none", label: "No presets yet", disabled: true } as MenuItemData]), { separator: true } as MenuItemData, { id: "free", label: "Free-form values", icon: "sliders" } as MenuItemData] : []),
    { id: "aspect", label: "Aspect ratio only", icon: "aspect" },
    ...(base?.view ? [{ separator: true } as MenuItemData, { id: "new", label: "New optics preset…", icon: "plus" } as MenuItemData] : []),
  ];
  const framesTab = !photo ? <PropertySection title="Frames" icon="frame"><p className="cv-note">Frames need a base photo: a frame is what a camera sees of the picture. Select the surface in Layers to put a photo underneath.</p></PropertySection> : (
    <>
      <PropertySection title={`Frames · ${frames.length}`} icon="frame">
        {!base?.view && <p className="cv-note">This photo has no angle of view (its EXIF does not say), so only aspect frames can be drawn on it.</p>}
        <ul className="cv-stack">
          {frames.map((f) => { const fr = rectOf(f); return (
            <li key={f.id} className={cx("cv-row cv-row--frame", selF === f.id && "is-current", pic === f.id && "is-picture", (!f.visible || !fr) && "is-hidden")} onClick={() => { setSel([]); setRootSel(false); setSelF(f.id); }}>
              <i style={{ background: colorCss(f.color) }} />
              <span className="cv-row__name">{f.name}<small>{f.kind === "preset" ? presets.find((p) => p.id === f.preset)?.name ?? "A preset that is gone" : f.kind === "free" ? `Free-form · ${f.format?.[0]} × ${f.format?.[1]} mm` : "Aspect ratio"}</small></span>
              {fr && Math.max(fr.w, fr.h) > 1 && <span title="Sees more than the photo"><Icon name="expand" size={12} /></span>}
              {pic === f.id ? <button type="button" className="cv-picture" title="The picture of this canvas; click to take it away" onClick={(e) => { e.stopPropagation(); setPic(null); }}><Icon name="crop" size={12} /> Picture</button> : <Button size="sm" variant="quiet" icon="crop" label="Make it the picture of this canvas" onClick={(e) => { e.stopPropagation(); setPic(f.id); }} />}
              <Button size="sm" variant="quiet" icon={f.visible ? "eye" : "eye-off"} label={f.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); patchF(f.id, { visible: !f.visible }); }} />
            </li>
          ); })}
        </ul>
        <div className="cv-bar">
          <DropdownMenu size="sm" icon="plus" label="Frame" items={frameMenu} onSelect={addFrame} />
          <span style={{ flex: 1 }} />
          <Switch checked={linked} onChange={(c) => { setLinked(c); if (c) { const f = cur ?? picF ?? frames[0]; if (f) centreAll(f.cx, f.cy); } }}>Link centres</Switch>
        </div>
        <p className="cv-note">{linked ? "Linked: the frames share one centre and move together." : "Each frame is moved on its own."} The frame marked <strong>Picture</strong> is what this canvas stands for: in Mask and Crop, in thumbnails, in a shot.</p>
      </PropertySection>
      {cur && (
        <PropertySection title={`Frame: ${cur.name}`} icon="sliders">
          <PropertyRow label="Name"><TextInput size="sm" value={cur.name} maxLength={80} onInput={(e) => patchF(cur.id, { name: e.currentTarget.value })} /></PropertyRow>
          <PropertyRow label="Colour"><ColourButton value={cur.color} label="Frame colour" kept={kept} onChange={(c) => patchF(cur.id, { color: c })} /></PropertyRow>
          {cur.kind === "preset" && (preset ? (
            <>
              <PropertyRow label="Preset"><Select size="sm" value={preset.id} onChange={(v) => { const p = presets.find((x) => x.id === v)!; const f = focalsOf(p.body.lenses); const focal = f.includes(cur.focal ?? 0) ? cur.focal! : f[0]; patchF(cur.id, { preset: p.id, focal, name: `${focal} mm` }); }} options={presets.filter((p) => !p.body.archived || p.id === preset.id).map((p) => ({ value: p.id, label: p.name }))} /></PropertyRow>
              <PropertyRow label="Focal length">
                {preset.body.lenses.kind === "primes" ? <span className="cv-chips cv-chips--wrap">{focalsOf(preset.body.lenses).map((mm) => <button type="button" key={mm} className={cx(cur.focal === mm && "is-on")} onClick={() => patchF(cur.id, { focal: mm, name: `${mm} mm` })}>{mm}</button>)}</span>
                  : <span className="cv-zoom"><Slider min={preset.body.lenses.from} max={preset.body.lenses.to} step={1} value={cur.focal ?? preset.body.lenses.from} onChange={(mm) => patchF(cur.id, { focal: mm, name: `${mm} mm` })} /><b className="oc-num">{cur.focal} mm</b></span>}
              </PropertyRow>
              <PropertyRow label="From the preset" value={`${preset.body.format[0]} × ${preset.body.format[1]} mm${preset.body.multiplier !== 1 ? ` · ×${preset.body.multiplier}` : ""}${preset.body.squeeze > 1 ? ` · ${preset.body.squeeze}× squeeze` : ""}${preset.body.delivery ? ` · ${preset.body.delivery}:1` : ""}`} />
            </>
          ) : <p className="cv-note">The preset of this frame is gone, so it cannot be drawn. Remove it, or restore the preset from the recycle bin.</p>)}
          {cur.kind === "free" && (
            <>
              <PropertyRow label="Format"><Select size="sm" value={ownFormat === cur.id || !FORMATS.some((f) => f.w === cur.format?.[0] && f.h === cur.format?.[1]) ? "own" : FORMATS.find((f) => f.w === cur.format?.[0] && f.h === cur.format?.[1])!.name} onChange={(v) => { const f = FORMATS.find((x) => x.name === v); setOwnFormat(f ? null : cur.id); if (f) patchF(cur.id, { format: [f.w, f.h] }); }} options={[...FORMATS.map((f) => ({ value: f.name, label: f.name })), { value: "own", label: "Own width and height…" }]} /></PropertyRow>
              {(ownFormat === cur.id || !FORMATS.some((f) => f.w === cur.format?.[0] && f.h === cur.format?.[1])) && <PropertyLine label="Size"><NumberInput size="sm" className="cv-px" aria-label="Format width" value={cur.format?.[0] ?? 36} unit="mm" min={0.5} max={200} step={0.01} commitOnBlur onChange={(w) => patchF(cur.id, { format: [w, cur.format?.[1] ?? 24] })} /><NumberInput size="sm" className="cv-px" aria-label="Format height" value={cur.format?.[1] ?? 24} unit="mm" min={0.5} max={200} step={0.01} commitOnBlur onChange={(h) => patchF(cur.id, { format: [cur.format?.[0] ?? 36, h] })} /></PropertyLine>}
              <PropertyRow label="Focal length"><NumberInput size="sm" value={cur.focal ?? 35} unit="mm" min={1} max={2000} step={1} onChange={(mm) => { const n = Math.round(mm); patchF(cur.id, { focal: n, name: cur.name === `${cur.focal} mm` ? `${n} mm` : cur.name }); }} /></PropertyRow>
              <PropertyRow label="Stops"><span className="cv-chips cv-chips--wrap">{PRIMES.map((mm) => <button type="button" key={mm} className={cx(cur.focal === mm && "is-on")} onClick={() => patchF(cur.id, { focal: mm, name: cur.name === `${cur.focal} mm` ? `${mm} mm` : cur.name })}>{mm}</button>)}</span></PropertyRow>
              <PropertyRow label="Multiplier"><NumberInput size="sm" value={cur.multiplier ?? 1} step={0.01} min={0.2} max={5} onChange={(m) => patchF(cur.id, { multiplier: m })} /></PropertyRow>
              <PropertyRow label="Squeeze"><Select size="sm" value={String(cur.squeeze ?? 1)} onChange={(v) => patchF(cur.id, { squeeze: Number(v) })} options={SQUEEZES.map((s) => ({ value: String(s), label: s === 1 ? "Spherical" : `${s}×` }))} /></PropertyRow>
              <PropertyRow label="Delivery"><Select size="sm" value={cur.delivery ? String(cur.delivery) : ""} onChange={(v) => patchF(cur.id, { delivery: v ? Number(v) : null })} options={[{ value: "", label: "As the camera sees" }, ...DELIVERIES.map((a) => ({ value: String(a.ratio), label: a.label }))]} /></PropertyRow>
            </>
          )}
          {cur.kind === "aspect" && (
            <>
              <PropertyRow label="Aspect"><Select size="sm" value={String(cur.aspect)} onChange={(v) => patchF(cur.id, { aspect: Number(v), name: DELIVERIES.find((a) => String(a.ratio) === v)?.label ?? cur.name })} options={DELIVERIES.map((a) => ({ value: String(a.ratio), label: a.label }))} /></PropertyRow>
              <PropertyRow label="Size"><Slider min={0.1} max={1} step={0.01} value={cur.size ?? 0.8} onChange={(s) => patchF(cur.id, { size: s })} /></PropertyRow>
            </>
          )}
          {cur.kind !== "aspect" && <PropertyRow label="Orientation"><Segmented label="Orientation" value={cur.portrait ? "p" : "l"} onChange={(v) => patchF(cur.id, { portrait: v === "p" })} options={[{ value: "l", label: "Landscape" }, { value: "p", label: "Portrait" }]} /></PropertyRow>}
          {curR?.hfov && <PropertyRow label="Sees" value={`${curR.hfov.toFixed(0)}° × ${curR.vfov!.toFixed(0)}° · like ${curR.ffeq!.toFixed(0)} mm on full frame`} />}
          <div className="cv-bar">
            {cur.kind === "free" && <Button size="sm" variant="quiet" icon="plus" onClick={() => props.onNewPreset({ format: cur.format!, multiplier: cur.multiplier ?? 1, squeeze: cur.squeeze ?? 1, delivery: cur.delivery ?? null, focal: cur.focal ?? 35 }, (pid, focal) => patchF(cur.id, { kind: "preset", preset: pid, focal, name: `${focal} mm`, format: undefined, multiplier: undefined, squeeze: undefined, delivery: undefined }))}>Create a preset from it</Button>}
            <span style={{ flex: 1 }} />
            <Button size="sm" variant="quiet" icon="trash" onClick={() => { setFrames(frames.filter((f) => f.id !== cur.id)); setSelF(null); if (pic === cur.id) setPic(null); }}>Remove</Button>
          </div>
        </PropertySection>
      )}
    </>
  );

  // Inspector: comments.
  const listed = comments.filter((c) => !c.resolved || showDone);
  const commentsTab = (
    <PropertySection title={`Comments · ${comments.filter((c) => !c.resolved).length} open`} icon="comment">
      <div className="cv-bar cv-bar--wrap"><Switch checked={showC} onChange={setShowC}>Show on the canvas</Switch><span style={{ flex: 1 }} /><Checkbox checked={showDone} onChange={setShowDone}>Resolved too</Checkbox></div>
      {!listed.length ? <p className="cv-note">No comments. Take the Comment tool (C), then click a point or drag a region.</p> : (
        <ul className="cv-comments">
          {listed.map((c) => (
            <li key={c.id} className={cx(selC === c.id && "is-current", c.resolved && "is-done")} onClick={() => openC(selC === c.id ? null : c.id)}>
              <span className={cx("cv-pin cv-pin--list", c.resolved && "is-done")}>{c.resolved ? <Icon name="check" size={12} /> : c.n}</span>
              <div><span className="cv-msg__who"><strong>{props.nameOf(c.author)}</strong><small>{when(c.at)}{c.w != null && " · a region"}</small></span><p>{c.text}</p>{c.replies.length > 0 && <small>{c.replies.length} {c.replies.length === 1 ? "reply" : "replies"}</small>}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="cv-bar"><Button size="sm" icon="comment" disabled={locked} onClick={() => { setTool("comment"); setShowC(true); }}>New comment</Button></div>
    </PropertySection>
  );

  /** A stroke or box being drawn: this window's, or (a viewer) the editor's. */
  const drawDraft = (d: Draft) => <DraftView d={d} vh={VH} />;
  const selBox = one && !frozen(one) ? bounds(one) : null;
  // A viewer: what changes the canvas cannot be used and looks it (muted like a disabled control); comments stay readable.
  const ro = locked ? { inert: true, className: "cv-readonly" } : {};
  const drawing = tool !== "select";
  const photoImg = photo && base ? <img className="cv-photo" src={base.src} alt="" draggable={false} style={{ filter: lookFilter(surface.kind === "photo" ? surface.look : undefined) }} /> : null;
  const label = (f: Frame) => (f.kind === "preset" ? presets.find((q) => q.id === f.preset)?.name ?? "preset" : f.kind === "free" ? "free-form" : "aspect");
  return (
    <div ref={root} className={cx("cv", props.hosted && "cv--hosted")}>
      <div className="cv-work">
        <EditorLayout className="cv-editor" dock={{ layout: panels, onLayoutChange: setPanels, zoneSizes: { right: 340, left: 320, bottom: 260 }, panels: [
          { id: "tools", title: "Tools", icon: "brush", slim: true, body: <div {...ro}><ToolRail value={tool} onChange={(t) => setTool(t as Tool)} tools={[TOOLS[0], { separator: true }, ...TOOLS.slice(1, 7), { separator: true }, ...TOOLS.slice(7, 10), { separator: true }, TOOLS[10]]} /></div> },
          { id: "properties", title: "Properties", icon: "sliders", body: <PropertyList {...ro} className={cx("cv-inspector", locked && "cv-readonly")}>{propsTab}</PropertyList> },
          { id: "layers", title: "Layers", icon: "layers", body: <PropertyList {...ro} className={cx("cv-inspector", locked && "cv-readonly")}>{layersTab}</PropertyList> },
          { id: "frames", title: `Frames${photo ? ` · ${frames.length}` : ""}`, icon: "frame", body: <PropertyList {...ro} className={cx("cv-inspector", locked && "cv-readonly")}>{framesTab}</PropertyList> },
          { id: "comments", title: `Comments · ${comments.filter((c) => !c.resolved).length}`, icon: "comment", body: <PropertyList className="cv-inspector">{commentsTab}</PropertyList> },
        ] }}
          toolbar={<Toolbar>
            <strong className="cv-title">{props.title}</strong>
            {access.editing
              ? <Button size="sm" variant="quiet" icon="eye" title="Save, let the canvas go and keep watching it: someone else can edit it now" onClick={access.onStop}>Stop editing</Button>
              : <span className="cv-viewing"><Icon name="eye" size={14} /><span>{access.by === "You" ? "Editing in another window of yours" : access.by ? `${access.by} is editing` : "Nobody is editing"}</span>
                  {access.by === "You" && access.onTakeOver ? <Button size="sm" variant="primary" icon="edit" title="Edit here: the other window stops editing and loses what it has not saved yet" onClick={access.onTakeOver}>Take over</Button>
                    : <Button size="sm" variant="primary" icon="edit" disabled={!!access.by} title={access.by ? "Only one can edit a canvas at a time" : "Edit the canvas: others see it read-only meanwhile"} onClick={access.onEdit}>Edit</Button>}</span>}
            <Button size="sm" variant="quiet" icon="undo" label="Undo (Ctrl+Z)" disabled={locked || !props.undo?.can} onClick={() => props.undo?.run()} /><Button size="sm" variant="quiet" icon="redo" label="Redo (Ctrl+Shift+Z)" disabled={locked || !props.redo?.can} onClick={() => props.redo?.run()} />
            {!drawing && !locked && marks.some((m) => m.kind !== "group" && m.kind !== "picture") && <span className="cv-toolopts"><span className="oc-meta">Selection</span>
              <ColourButton value={marks[0].stroke} label="Colour of the selection" kept={kept} onChange={(c) => { patchO(sel, { stroke: c }); setStroke(c); }} />
              {marks.some((m) => ["pen", "line", "arrow", "rect", "ellipse"].includes(m.kind)) && <span className="cv-toolnum"><NumberSlider label="Stroke width" min={1} max={40} value={marks[0].width} onChange={(v) => { patchO(sel, { width: v }); setStrokeW(v); }} /></span>}</span>}
            {drawing && <span className="cv-toolopts"><span className="oc-meta">{TOOLS.find((t) => t.id === tool)!.label}</span>
              {tool === "eraser" && <><Segmented label="Eraser" value={eraseMode} onChange={(v) => setEraseMode(v as EraseMode)} options={[{ value: "partial", label: "Cuts strokes" }, { value: "whole", label: "Whole objects" }]} /><span className="cv-zoom" style={{ width: 150 }}><Slider min={6} max={80} step={2} value={eraseSize} onChange={setEraseSize} /><b className="oc-num">{eraseSize}</b></span></>}
              {tool === "pen" && <Segmented label="Pen" value={penType} onChange={(v) => setPenType(v as PenType)} options={Object.entries(PENS).map(([k, v]) => ({ value: k, label: v.label }))} />}
              {tool !== "picture" && tool !== "comment" && tool !== "eraser" && <ColourButton value={stroke} label="Colour" kept={kept} onChange={setStroke} />}
              {["pen", "line", "arrow", "rect", "ellipse"].includes(tool) && <span className="cv-toolnum"><NumberSlider label="Stroke width" min={1} max={40} value={strokeW} onChange={setStrokeW} /></span>}
              {tool === "stencil" && <Popover trigger={<Button size="sm" icon={stencil} iconAfter="chevron-down">Stencil</Button>}><div className="cv-stencils">{STENCILS.map((s) => <button type="button" key={s} title={s} className={cx(stencil === s && "is-on")} onClick={() => setStencil(s)}><Icon name={s} size={20} /></button>)}</div></Popover>}
              {tool === "picture" && photoPicker(placing, setPlacing, "Choose a photo")}
              {(tool === "text" || tool === "stencil" || tool === "picture") && <span className="oc-meta">click on the canvas to place it</span>}
              {tool === "comment" && <span className="oc-meta">{redraw ? "click a point or drag a region: the comment moves there" : "click a point, or drag a region to comment on"}</span>}
            </span>}
            <ToolbarSpacer />
            <span className="cv-zoomer"><Button size="sm" variant="quiet" icon="minus" label="Zoom out (−)" onClick={() => zoomAt(view.z / 1.25)} /><button type="button" className="cv-zoomer__now" title="Fit the canvas into the view (0)" onClick={() => setView({ z: 1, x: 0, y: 0 })}>{Math.round(view.z * 100)} %</button><Button size="sm" variant="quiet" icon="plus" label="Zoom in (+)" onClick={() => zoomAt(view.z * 1.25)} /></span>
            <Button size="sm" variant="quiet" icon="crosshair" disabled={locked} selected={snap} title={snap ? "Snapping is on. Click to switch it off (or hold Ctrl while moving)" : "Snapping is off. Click to switch it on"} onClick={() => setSnap(!snap)}>Snap</Button>
            {photo && shownFrames.length > 1 && <Button size="sm" variant="quiet" icon="columns" selected={compare} onClick={() => { setCompare(!compare); pick(null); setSelC(null); if (!compare && mode === "full") setMode("crop"); }}>Compare</Button>}
            <Button size="sm" variant="quiet" icon="comment" selected={showC} aria-label={showC ? "Hide comments on the canvas" : "Show comments on the canvas"} title={showC ? "Hide comments on the canvas" : "Show comments on the canvas"} onClick={() => setShowC(!showC)}>{comments.filter((c) => !c.resolved).length || ""}</Button>
            {photo && <span className={cx(compare && "cv-nofull")} title={compare ? "Full has no frame, so it is not offered while comparing" : undefined}><Segmented label="View mode" value={compare && mode === "full" ? "crop" : mode} onChange={setMode} options={[{ value: "outline", label: "Outline" }, { value: "mask", label: "Mask" }, { value: "crop", label: "Crop" }, { value: "full", label: "Full" }]} /></span>}
          </Toolbar>}
          canvas={
            compare && photo ? (
              <div className="cv-compare" style={{ "--aspect": aspect }}>
                {([[sideA ?? pic ?? shownFrames[0]?.id, setSideA, "A"], [sideB ?? shownFrames.find((f) => f.id !== (sideA ?? pic ?? shownFrames[0]?.id))?.id, setSideB, "B"]] as const).map(([id, set, tag]) => { const f = shownFrames.find((x) => x.id === id); const fr = f ? rectOf(f) : null; return (
                  <section key={tag} className="cv-pane">
                    <header><b>{tag}</b><Select size="sm" value={id ?? ""} onChange={(v) => set(v)} options={shownFrames.map((x) => ({ value: x.id, label: `${x.name} · ${label(x)}` }))} />{fr?.hfov && <span className="oc-meta">{fr.hfov.toFixed(0)}° × {fr.vfov!.toFixed(0)}°</span>}</header>
                    <div className="cv-fit"><div className={cx("cv-stage", `cv-stage--${mode === "full" ? "crop" : mode}`, scale < 1 && mode !== "crop" && mode !== "full" && "is-beyond")}><div className="cv-world" style={{ transform: f && (mode === "crop" || mode === "full") ? fitTo(f) : undefined, transformOrigin: "0 0" }}>
                      <div className="cv-surface" style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}>{photoImg}{objs.filter((o) => o.kind !== "group" && shown(o)).map((o) => draw({ ...o, id: `${tag}${o.id}` }, true))}</div>
                      {f && mode !== "outline" && <span className={cx("cv-mask", (mode === "crop" || mode === "full") && "cv-mask--solid")} style={place(f, true)} />}
                      {f && fr && (mode === "outline" || mode === "mask") && <div className={cx("cv-frame", "is-picture", Math.max(fr.w, fr.h) > 1 && "is-beyond")} style={{ ...place(f), "--c": colorCss(f.color) }}><span className="cv-frame__label">{f.name}</span>{fr.inner && <span className="cv-frame__inner" style={{ width: `${(fr.inner.w / fr.w) * 100}%`, height: `${(fr.inner.h / fr.h) * 100}%` }}><span>{DELIVERIES.find((d) => d.ratio === (f.delivery ?? presetMap.get(f.preset ?? "")?.delivery))?.label ?? "delivery"}</span></span>}</div>}
                    </div></div></div>
                  </section>
                ); })}
              </div>
            ) :
            <div ref={fit} className="cv-fit" style={{ "--aspect": aspect }}
              onPointerDownCapture={(e) => {
                if (e.pointerType === "pen") penSeen.current = true;
                if (e.pointerType === "touch") {
                  touches.current.set(e.pointerId, [e.clientX, e.clientY]);
                  // Two fingers: zoom and pan the view; whatever the first finger began is let go.
                  if (touches.current.size === 2) {
                    e.stopPropagation(); e.preventDefault(); capture(e);
                    const [a, b] = [...touches.current.values()];
                    if (act.current?.type === "draw") setDraft(null);
                    act.current = { type: "pinch", d: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z: view.z, x: view.x, y: view.y };
                    return;
                  }
                  // After a pen was used, a finger pans: the hand resting on the screen never draws.
                  if (penSeen.current) { e.stopPropagation(); e.preventDefault(); capture(e); act.current = { type: "pan", x: e.clientX, y: e.clientY, ox: view.x, oy: view.y }; return; }
                }
                if (space.current || e.button === 1) { e.stopPropagation(); e.preventDefault(); capture(e); act.current = { type: "pan", x: e.clientX, y: e.clientY, ox: view.x, oy: view.y }; }
              }}
              onPointerMoveCapture={(e) => {
                if (e.pointerType === "touch" && touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
                const a = act.current;
                if (a?.type === "pinch" && touches.current.size >= 2) {
                  e.stopPropagation();
                  const [p1, p2] = [...touches.current.values()], d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) || 1, mid: P = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
                  const z = Math.min(8, Math.max(0.25, (a.z * d) / a.d)), r = fit.current!.getBoundingClientRect(), cx = a.mid[0] - (r.left + r.width / 2), cy = a.mid[1] - (r.top + r.height / 2), k = z / a.z;
                  setView({ z, x: cx - (cx - a.x) * k + (mid[0] - a.mid[0]), y: cy - (cy - a.y) * k + (mid[1] - a.mid[1]) });
                }
              }}
              onPointerMove={(e) => { if (act.current?.type === "pan") move(e); }}
              onPointerUp={(e) => { touches.current.delete(e.pointerId); if (act.current?.type === "pan" || (act.current?.type === "pinch" && touches.current.size < 2)) { act.current = null; setGuides({}); } }}
              onPointerCancel={(e) => { touches.current.delete(e.pointerId); if (act.current?.type === "pinch" || act.current?.type === "pan") act.current = null; }}>
              <div className={cx("cv-stage", `cv-stage--${photo ? mode : "blank"}`, drawing && "is-drawing", tool === "eraser" && "is-erasing", scale < 1 && "is-beyond")} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, "--inv": 1 / view.z }}>
                <div className="cv-world" style={{ transform: crop, transformOrigin: "0 0" }}>
                  <div ref={box} className={cx("cv-surface", surface.kind === "blank" && surface.color === null && !props.backdrop && "is-clear")} style={{ width: `${scale * 100}%`, height: `${scale * 100}%`, background: photo ? undefined : surface.kind === "blank" && surface.color === null ? undefined : colorCss(surface.kind === "blank" ? surface.color ?? 0 : 0) }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => setEraserAt(null)}>
                    {props.backdrop && <div className="cv-backdrop" aria-hidden="true">{props.backdrop}</div>}
                    {photoImg}
                    {surface.kind === "blank" && surface.grid != null && <span className="cv-grid" style={{ "--gw": `${(surface.grid / paperSize(surface)[0]) * 100}%`, "--gh": `${(surface.grid / paperSize(surface)[1]) * 100}%`, ...(surface.gridColor != null ? { "--cv-grid-line": colorCss(surface.gridColor) } : {}) }} aria-hidden="true" />}
                    {objs.filter((o) => o.kind !== "group" && shown(o)).map((o) => draw(o))}
                    {draft && drawDraft({ tool: draft.tool, pts: draft.pts, pen: penType, stroke, width: strokeW })}
                    {locked && props.remoteDraft && props.remoteDraft.tool !== "comment" && props.remoteDraft.pts.length > 0 && drawDraft(props.remoteDraft)}
                  </div>
                  {photo && (mode === "mask" || mode === "crop") && picF && <span className={cx("cv-mask", mode === "crop" && "cv-mask--solid")} style={place(picF, true)} />}
                  {photo && mode !== "full" && mode !== "crop" && shownFrames.filter((f) => mode === "outline" || f.id === pic || f.id === selF).map((f) => { const fr = R(f); return (
                    <div key={f.id} className={cx("cv-frame", selF === f.id && "is-current", pic === f.id && "is-picture", Math.max(fr.w, fr.h) > 1 && "is-beyond", drawing && "is-passive")} style={{ ...place(f), "--c": colorCss(f.color) }} onPointerDown={(e) => grabF(e, f)} onPointerMove={move} onPointerUp={up}>
                      <span className="cv-frame__label">{f.name}{pic === f.id && <b><Icon name="crop" size={12} />Picture</b>}</span>
                      {fr.inner && <span className="cv-frame__inner" style={{ width: `${(fr.inner.w / fr.w) * 100}%`, height: `${(fr.inner.h / fr.h) * 100}%` }}><span>{DELIVERIES.find((d) => d.ratio === (f.delivery ?? presetMap.get(f.preset ?? "")?.delivery))?.label ?? "delivery"}</span></span>}
                    </div>
                  ); })}
                  <div className="cv-surface cv-surface--ui" style={{ width: `${scale * 100}%`, height: `${scale * 100}%` }}>
                    {tool === "eraser" && eraserAt && <span className="cv-eraser" style={{ left: `${eraserAt[0] * 100}%`, top: `${eraserAt[1] * 100}%`, width: `calc(${eraseSize}px * var(--inv, 1))`, height: `calc(${eraseSize}px * var(--inv, 1))` }} />}
                    {surface.kind === "blank" && !locked && tool === "select" && ([[1, 0, "e"], [0, 1, "s"], [1, 1, "se"]] as const).map(([dx, dy, k]) => <i key={k} className={`cv-edge cv-edge--${k}`} title="Drag to resize the paper" onPointerDown={(e) => grabPaper(e, dx, dy)} />)}
                    {band && <span className="cv-band" style={{ left: `${Math.min(band[0][0], band[1][0]) * 100}%`, top: `${Math.min(band[0][1], band[1][1]) * 100}%`, width: `${Math.abs(band[1][0] - band[0][0]) * 100}%`, height: `${Math.abs(band[1][1] - band[0][1]) * 100}%` }} />}
                    {guides.v != null && <span className="cv-guide cv-guide--v" style={{ left: `${guides.v * 100}%` }} />}
                    {guides.h != null && <span className="cv-guide cv-guide--h" style={{ top: `${guides.h * 100}%` }} />}
                    {showC && comments.filter((c) => !c.resolved || showDone || c.id === selC).map((c) => { const on = selC === c.id, px = c.x + (c.w ?? 0), flip = px > 0.62; return [
                      on && c.w != null && <span key={`${c.id}r`} className="cv-region" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${(c.h ?? 0) * 100}%` }} />,
                      <button type="button" key={c.id} className={cx("cv-pin", on && "is-current", c.resolved && "is-done")} style={{ left: `${px * 100}%`, top: `${c.y * 100}%` }} title={`${props.nameOf(c.author)}: ${c.text} (drag to move)`} onPointerMove={move}
                        onPointerDown={(e) => { e.stopPropagation(); if (locked) { openC(on ? null : c.id); return; } capture(e); act.current = { type: "pin", id: c.id, start: at(e), orig: [c.x, c.y], moved: false }; }}
                        onPointerUp={() => { const a = act.current; up(); if (a?.type === "pin" && !a.moved) openC(on ? null : c.id); }}>{c.resolved ? <Icon name="check" size={12} /> : c.n}</button>,
                      on && (
                        <div key={`${c.id}t`} className={cx("cv-thread", flip && "is-left")} style={{ left: `${px * 100}%`, top: `${c.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                          {[c, ...c.replies].map((m, i) => <div key={i} className="cv-msg"><span className="cv-msg__who"><i>{props.nameOf(m.author)[0]}</i><strong>{props.nameOf(m.author)}</strong><small>{when(m.at)}</small></span><p>{m.text}</p></div>)}
                          {!locked && <><TextArea rows={2} value={reply} placeholder="Reply…" onInput={(e) => setReply(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && reply.trim()) { e.preventDefault(); setComments(comments.map((x) => (x.id === c.id ? { ...x, replies: [...x.replies, { author: me.id, at: new Date().toISOString(), text: reply.trim() }] } : x))); setReply(""); } }} />
                          <div className="cv-bar"><Button size="sm" variant="quiet" icon="crop" title="Give the comment a new point or region: click or drag on the canvas" onClick={() => { setRedraw(c.id); setSelC(null); setTool("comment"); }}>{c.w != null ? "Redraw region" : "Set a region"}</Button><Button size="sm" variant="quiet" icon="check" onClick={() => { setComments(comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x))); if (!c.resolved) setSelC(null); }}>{c.resolved ? "Reopen" : "Resolve"}</Button><span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="trash" label="Delete the comment" onClick={() => { setComments(comments.filter((x) => x.id !== c.id)); setSelC(null); }} /></div></>}
                        </div>
                      ),
                    ]; })}
                    {compose && [
                      compose.w != null && <span key="r" className="cv-region" style={{ left: `${compose.x * 100}%`, top: `${compose.y * 100}%`, width: `${compose.w * 100}%`, height: `${(compose.h ?? 0) * 100}%` }} />,
                      <span key="p" className="cv-pin is-current" style={{ left: `${(compose.x + (compose.w ?? 0)) * 100}%`, top: `${compose.y * 100}%` }}><Icon name="plus" size={12} /></span>,
                      <div key="c" className={cx("cv-thread", compose.x + (compose.w ?? 0) > 0.62 && "is-left")} style={{ left: `${(compose.x + (compose.w ?? 0)) * 100}%`, top: `${compose.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                        <TextArea rows={3} value={words} placeholder={compose.w != null ? "Comment on this region…" : "Comment on this point…"} onInput={(e) => setWords(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); post(); } else if (e.key === "Escape") setCompose(null); }} />
                        <div className="cv-bar"><Button size="sm" variant="quiet" onClick={() => setCompose(null)}>Cancel</Button><span style={{ flex: 1 }} /><Button size="sm" variant="primary" disabled={!words.trim()} onClick={post}>Comment</Button></div>
                      </div>,
                    ]}
                    {tool === "select" && marks.filter((m) => m !== one || !selBox).map((m) => { const [x, y, w, h] = bounds(m); return <span key={m.id} className="cv-sel" style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, transform: m.rot ? `rotate(${m.rot}deg)` : undefined }} />; })}
                    {tool === "select" && one && selBox && !editing && (one.kind === "line" || one.kind === "arrow") && one.pts && [0, 1].map((k) => { const q = abs(one, one.pts![k === 0 ? 0 : one.pts!.length - 1]); return (
                      <i key={k} className="cv-node" style={{ left: `${q[0] * 100}%`, top: `${q[1] * 100}%` }} onPointerMove={move} onPointerUp={up}
                        onPointerDown={(e) => { e.stopPropagation(); capture(e); act.current = { type: "end", id: one.id, which: k as 0 | 1, other: abs(one, one.pts![k === 0 ? one.pts!.length - 1 : 0]) }; }} />
                    ); })}
                    {tool === "select" && one && selBox && !editing && one.kind !== "line" && one.kind !== "arrow" && (
                      <span className="cv-sel" style={{ left: `${selBox[0] * 100}%`, top: `${selBox[1] * 100}%`, width: `${selBox[2] * 100}%`, height: `${selBox[3] * 100}%`, transform: one.rot ? `rotate(${one.rot}deg)` : undefined }}>
                        {one.kind !== "group" && [0, 1, 2, 3].map((k) => { const sx = k % 2 ? 1 : -1, sy = k >= 2 ? 1 : -1, rot = one.rot ?? 0, c = toPx([one.x + one.w / 2, one.y + one.h / 2]), half = (x: number, y: number) => turn([(x * one.w * aspect) / 2, (y * one.h) / 2], rot); return [
                          <i key={`r${k}`} className={`cv-rot cv-rot--${k}`} style={{ cursor: ROTATE }} title="Rotate (Shift: steps of 15°)" onPointerMove={move} onPointerUp={up}
                            onPointerDown={(e) => { e.stopPropagation(); capture(e); const q = toPx(at(e)); act.current = { type: "rotate", id: one.id, centre: c, from: (Math.atan2(q[1] - c[1], q[0] - c[0]) * 180) / Math.PI, orig: rot }; }} />,
                          <i key={`h${k}`} className={`cv-handle cv-handle--${k}`} onPointerMove={move} onPointerUp={up}
                            onPointerDown={(e) => { e.stopPropagation(); capture(e); const o = half(-sx, -sy); act.current = { type: "resize", id: one.id, rot, fixed: [c[0] + o[0], c[1] + o[1]] }; }} />,
                        ]; })}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          }
          statusBar={<StatusBar>{objs.filter((o) => o.kind !== "group").length} objects{photo && <> · {frames.length} frames{picF && <> · the picture is <strong>{picF.name}</strong></>}{scale < 1 && <> · a frame sees more than the photo: the hatched area is beyond it</>}</>}{compare && <> · Compare: two frames side by side, to look at, not to edit</>}{mode === "crop" && picF && <> · Crop: fitted to the picture's frame</>}{cur && curR?.hfov && <> · <strong>{cur.name}</strong> covers {Math.min(100, curR.w * 100).toFixed(0)} % of the photo's width</>}{props.status && <> · {props.status}</>}</StatusBar>} />
      </div>
    </div>
  );
}
