// The canvas tool (docs/features/canvas.md): the drawing module (packages/draw) on a surface that is a base photo or
// paper, with what only a canvas has: frames on the photo drawn with the optics math, comments, placed photos, the
// paper's size, view modes and Compare. It edits a canvas body; the Canvas app saves it, keeps its history and holds
// the edit lock.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Button, Checkbox, colorCss, DropdownMenu, EditorLayout, Icon, LockControl, NumberInput, NumberSlider, Popover, PropertyLine, PropertyList, PropertyRow, PropertySection, Segmented, Select, Slider, StatusBar, Switch, TextArea, TextInput, Toolbar, ToolbarSpacer, ToolRail, cx, dockShow,
  type MenuItemData,
} from "@openclapper/design";
import { ColourButton, DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, DrawPicture, lookFilter, newId, NO_LOOK, PhotoGrid, StencilPicker, SnapButton, useDraw, useDrawView, ZoomButtons, type Draft, type From, type Lines, type P, type Steps, type ToolDef, type View } from "@openclapper/draw";
import { DELIVERIES, FORMATS, PRIMES, SQUEEZES } from "@openclapper/fov-math";
import { focalsOf, GRID_PX, paperSize, resizePaper, type CanvasBody, type CanvasComment as Comment, type CanvasFrame as Frame, type Look, type PresetBody } from "@openclapper/model";
import "./canvas.css";
import { contextMenu } from "../hosts";
import { bind, useKeys } from "../keys";
import { usePanels } from "../panels";
import { setPrefs, usePrefs } from "../prefs";
import { clampCentre, rectOf as rectIn, type BasePhoto } from "./geometry";
import { keyFor, tip } from "../shortcuts";
import { count } from "../count";

/** The canvas's own tools, after the module's. */
const OWN_TOOLS: readonly ToolDef[] = [{ id: "picture", icon: "image", label: "Place a photo" }, { id: "comment", icon: "comment", label: "Comment: click a point, or drag a region" }];
type ToolKey = Parameters<typeof keyFor<"canvas">>[1];
const BLANK_ASPECTS: { label: string; ratio: number }[] = [{ label: "16:9", ratio: 16 / 9 }, { label: "4:3", ratio: 4 / 3 }, { label: "3:2", ratio: 1.5 }, { label: "1:1", ratio: 1 }, { label: "3:4", ratio: 3 / 4 }, { label: "9:16", ratio: 9 / 16 }, { label: "A4 landscape", ratio: 297 / 210 }, { label: "A4 portrait", ratio: 210 / 297 }];
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

export interface Preset { id: string; name: string; body: PresetBody }
/** `name` names the object placed, `label` the photo in the picker. */
export interface PlaceablePhoto { id: string; name: string; label: string; thumb: string; src: string }

export interface CanvasEditorProps {
  body: CanvasBody;
  /** Every change; the changed body comes back as `body`. */
  onChange: (b: CanvasBody) => void;
  /** The history of the body: a drag or a command is one step. */
  steps: Steps;
  base: BasePhoto | null;
  presets: readonly Preset[];
  photos: readonly PlaceablePhoto[];
  /** The source of a placed photo's picture. */
  photoSrc: (id: string) => string;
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
  /** Told the document the editor stands in: what is drawn from the canvas elsewhere (its render) takes theme and fonts from it. */
  page?: { current: Document | null };
  /** Whether its window has the focus: keys act only then. */
  active?: boolean;
}

export function CanvasEditor(props: CanvasEditorProps) {
  const { base, presets, photos, me, access } = props;
  const locked = !access.editing;
  // The body is the app's; a change starts from the newest one, also between two draws.
  const { surface, frames, picture: pic, linkCentres: linked, comments, colours } = props.body;
  const now = useRef(props.body);
  now.current = props.body;
  const change = (fn: (b: CanvasBody) => CanvasBody) => {
    const b = fn(now.current);
    if (b === now.current || locked) return;
    const { colours: kept, ...rest } = b;
    const next: CanvasBody = { ...rest, picture: b.frames.some((f) => f.id === b.picture) ? b.picture : null, ...(kept?.length ? { colours: kept } : {}) };
    now.current = next;
    props.onChange(next);
  };
  const part = <K extends keyof CanvasBody>(k: K) => (to: CanvasBody[K] | ((was: CanvasBody[K]) => CanvasBody[K])) => change((b) => ({ ...b, [k]: typeof to === "function" ? (to as (was: CanvasBody[K]) => CanvasBody[K])(b[k]) : to }));
  const setFrames = part("frames"), setPic = part("picture"), setLinked = part("linkCentres"), setSurface = part("surface"), setComments = part("comments");

  const [sel, setSel] = useState<string[]>([]);
  const [rootSel, setRootSel] = useState(false);
  const [placing, setPlacing] = useState<string | null>(photos[0]?.id ?? null);
  const [selF, setSelF] = useState<string | null>(null);
  // The free-form frame whose format is "Own width and height" by choice (#562), even while its numbers match one of the list.
  const [ownFormat, setOwnFormat] = useState<string | null>(null);
  const [mode, setMode] = useState("outline");
  const [panels, setPanels] = usePanels("canvas", { left: { tabs: ["tools"] }, right: { dir: "col", kids: [{ tabs: ["properties"] }, { tabs: ["layers", "frames", "comments"] }], sizes: [1, 1] } }, props.hosted ? "hosted" : undefined);
  const setTab = (id: string) => setPanels(dockShow(panels, id, false));
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { if (props.page && root.current) props.page.current = root.current.ownerDocument; });
  /** Too narrow for what a tool draws with beside the rest of the toolbar: it gets a row of its own, always there while editing, so the paper keeps its size (as on a flow's stage). */
  const [width, setWidth] = useState(Infinity);
  useEffect(() => {
    const el = root.current, win = el?.ownerDocument.defaultView;
    if (!el || !win) return;
    const watch = new win.ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const narrow = width < (props.body.surface.kind === "photo" ? 1300 : 1080);
  const [redraw, setRedraw] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [sideA, setSideA] = useState<string | null>(null);
  const [sideB, setSideB] = useState<string | null>(null);
  const [selC, setSelC] = useState<string | null>(null);
  const [showC, setShowC] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [compose, setCompose] = useState<{ x: number; y: number; w?: number; h?: number } | null>(null);
  const [words, setWords] = useState("");
  const [reply, setReply] = useState("");

  const photo = surface.kind === "photo";
  const aspect = surface.kind === "photo" ? base?.aspect ?? 4 / 3 : surface.aspect;
  const paper = surface.kind === "blank" ? { w: paperSize(surface)[0], h: paperSize(surface)[1] } : { w: base?.width ?? 1000, h: (base?.width ?? 1000) / aspect };
  const presetMap = useMemo(() => new Map(presets.map((p) => [p.id, p.body])), [presets]);
  const ctx = { base, presets: presetMap };
  const rectOf = (f: Frame) => rectIn(f, ctx);
  const R = (f: Frame) => rectOf(f) ?? { w: 0, h: 0, inner: null };
  const usable = presets.filter((p) => !p.body.archived);

  // ---------- The drawing (packages/draw) ----------
  function onSelect(ids: string[], from: From): void { setRootSel(false); setSelF(null); setSel(ids); if (ids.length && from !== "layers") setTab("properties"); }
  /** The shown frames' edges and middles hold what is moved. */
  function lines(): Lines { const r = shownFrames.map((f) => ({ f, q: R(f) })); return { xs: r.flatMap(({ f, q }) => [f.cx - q.w / 2, f.cx, f.cx + q.w / 2]), ys: r.flatMap(({ f, q }) => [f.cy - q.h / 2, f.cy, f.cy + q.h / 2]) }; }
  /** What the canvas takes for itself: a frame by its edge, and its own tools. */
  function onPress(e: PointerEvent, p: P, tool: string): boolean {
    if (draw.pointing) {
      setSelC(null);
      const f = frameAt(p);
      if (f) grabF(e, f);
      return !!f;
    }
    if (tool === "picture") {
      e.preventDefault();
      const ph = photos.find((x) => x.id === placing);
      if (ph) draw.add({ id: newId(), kind: "picture", name: ph.name, x: p[0] - 0.15, y: p[1] - 0.15, w: 0.3, h: 0.3, stroke: draw.stroke, width: draw.width, opacity: 1, visible: true, locked: false, photo: ph.id, look: NO_LOOK });
      return true;
    }
    if (tool === "comment") { draw.drawFrom(e, "comment", commentAt); return true; }
    return false;
  }
  const draw = useDraw({
    objects: props.body.objects, onObjects: part("objects"), steps: props.steps, paper, readonly: locked, selection: sel, onSelect,
    grid: surface.kind === "blank" ? surface.grid : null, lines, onPress, tools: OWN_TOOLS, colours, onColours: part("colours"), photoSrc: props.photoSrc, menu: contextMenu, hint: (h) => keyFor("canvas", h),
    textSize: usePrefs().textSize, onTextSize: (textSize) => setPrefs({ textSize }), stencils: usePrefs().stencils, onStencils: (stencils) => setPrefs({ stencils }),
  });
  const view = useDrawView({ abort: () => draw.abort(), space: true, active: props.active !== false && !locked });
  const { tool, setTool, pointing, objs } = draw;
  useEffect(() => { if (!locked) props.onDraft?.(draw.draft); }, [draw.draft]);
  // Becoming a viewer drops what was in hand (the module drops its own).
  useEffect(() => { if (locked) setCompose(null); }, [locked]);

  // ---------- Comments ----------
  const post = () => { if (!compose || !words.trim()) return; const c: Comment = { id: newId("c"), n: Math.max(0, ...comments.map((x) => x.n)) + 1, ...compose, author: me.id, at: new Date().toISOString(), text: words.trim(), replies: [], resolved: false }; setComments([...comments, c]); setCompose(null); setWords(""); setSelC(c.id); setTool("select"); setTab("comments"); setShowC(true); };
  useEffect(() => { if (compose) root.current?.querySelector<HTMLTextAreaElement>(".cv-thread textarea")?.focus(); }, [compose]);
  const openC = (id: string | null) => { setSelC(id); setReply(""); setCompose(null); if (id) { setSel([]); setSelF(null); setRootSel(false); setTab("comments"); } };
  /** The Comment tool's click or box: where a new comment goes, or the one that gets another place. */
  const commentAt = (pts: P[]) => {
    const [a, b] = [pts[0], pts[pts.length - 1]], x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), h = Math.abs(b[1] - a[1]), point = w < 0.02 && h < 0.02;
    if (redraw) {
      setComments((cs) => cs.map((c) => { if (c.id !== redraw) return c; if (!point) return { ...c, x, y, w, h }; const { w: _w, h: _h, ...rest } = c; return { ...rest, x: a[0], y: a[1] }; }));
      setSelC(redraw); setRedraw(null); setTool("select");
      return;
    }
    setWords(""); setSelC(null); setCompose(point ? { x: a[0], y: a[1] } : { x, y, w, h });
  };
  const grabPin = (e: PointerEvent, c: Comment, on: boolean) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const toggle = () => openC(on ? null : c.id);
    if (locked) { toggle(); return; }
    const from = draw.at(e);
    draw.drag(e, { apply: (p) => setComments((cs) => cs.map((x) => (x.id === c.id ? { ...x, x: c.x + p[0] - from[0], y: c.y + p[1] - from[1] } : x))), tap: toggle });
  };

  // ---------- Frames ----------
  const shownFrames = photo ? frames.filter((f) => f.visible && rectOf(f)) : [];
  const scale = 1 / Math.max(1, ...shownFrames.map((f) => { const r = R(f); return Math.max(r.w, r.h); }));
  const picF = photo ? shownFrames.find((f) => f.id === pic) : undefined;
  const place = (f: Frame, inner = false) => { const r = R(f), s = inner && r.inner ? r.inner : r; return { left: `${(0.5 + (f.cx - 0.5 - s.w / 2) * scale) * 100}%`, top: `${(0.5 + (f.cy - 0.5 - s.h / 2) * scale) * 100}%`, width: `${s.w * scale * 100}%`, height: `${s.h * scale * 100}%` }; };
  const patchF = (id: string, c: Partial<Frame>) => setFrames((fs) => fs.map((f) => { if (f.id !== id) return f; const n = { ...f, ...c }, r = R(n); return { ...n, cx: clampCentre(n.cx, r.w), cy: clampCentre(n.cy, r.h) }; }));
  const centreAll = (cx: number, cy: number) => setFrames((fs) => { const fitting = fs.map(R).filter((r) => r.w < 1 && r.h < 1), w = Math.max(0, ...fitting.map((r) => r.w)), h = Math.max(0, ...fitting.map((r) => r.h)); const x = clampCentre(cx, w), y = clampCentre(cy, h); return fs.map((f) => { const r = R(f); return { ...f, cx: r.w >= 1 ? 0.5 : x, cy: r.h >= 1 ? 0.5 : y }; }); });
  const cur = frames.find((f) => f.id === selF) ?? null;
  const preset = cur?.kind === "preset" && cur.preset ? presets.find((p) => p.id === cur.preset) : undefined;
  const curR = cur ? rectOf(cur) : null;
  const fitBy = (f: Frame) => { const r = R(f); return Math.min(1 / (r.w * scale), 1 / (r.h * scale)); };
  const fitTo = (f: Frame) => { const k = fitBy(f), cx = 0.5 + (f.cx - 0.5) * scale, cy = 0.5 + (f.cy - 0.5) * scale; return `translate(${(0.5 - cx * k) * 100}%, ${(0.5 - cy * k) * 100}%) scale(${k})`; };
  const crop = mode === "crop" && picF ? fitTo(picF) : undefined;
  /** How much larger than fitted the surface is shown: the view's zoom, and Crop's. */
  const zoom = view.view.z * (mode === "crop" && picF ? fitBy(picF) : 1);
  /** The frame whose edge is under a point where no object is: a frame is taken by its edge (or its label). */
  const frameAt = (p: P): Frame | undefined => {
    if (!photo || mode === "full" || mode === "crop") return undefined;
    const r = draw.el.current!.getBoundingClientRect(), tx = 7 / r.width, ty = 7 / r.height;
    return [...shownFrames].reverse().find((x) => {
      if (mode === "mask" && x.id !== pic && x.id !== selF) return false;
      const q = R(x), l = x.cx - q.w / 2, t = x.cy - q.h / 2, inX = p[0] > l - tx && p[0] < l + q.w + tx, inY = p[1] > t - ty && p[1] < t + q.h + ty;
      return inX && inY && (Math.abs(p[0] - l) < tx || Math.abs(p[0] - l - q.w) < tx || Math.abs(p[1] - t) < ty || Math.abs(p[1] - t - q.h) < ty);
    });
  };
  const pickF = (id: string) => { setSel([]); setRootSel(false); setSelF(id); };
  const grabF = (e: PointerEvent, f: Frame) => {
    if (e.button !== 0 || locked || !pointing) return;
    e.stopPropagation();
    pickF(f.id); setTab("frames");
    const from = draw.at(e), middle = { xs: [paper.w / 2], ys: [paper.h / 2], sizes: [] };
    draw.drag(e, {
      cursor: "grabbing",
      apply: (p, m) => { const d = draw.snapped({ x: f.cx, y: f.cy, w: 0, h: 0 }, [p[0] - from[0], p[1] - from[1]], middle, m), cx = f.cx + d[0], cy = f.cy + d[1]; if (linked) centreAll(cx, cy); else patchF(f.id, { cx, cy }); },
    });
  };

  // ---------- Keys ----------
  const stop = () => { if (locked) return false; setRootSel(false); setSelF(null); setRedraw(null); setSelC(null); setCompose(null); };
  useKeys(bind("canvas", {
    undo: draw.key(() => props.undo?.run()), redo: draw.key(() => props.redo?.run()),
    select: draw.keys.select, scale: draw.keys.scale, nudge: draw.keys.nudge, nudgeMore: draw.keys.nudge, pen: draw.keys.pen, eraser: draw.keys.eraser, line: draw.keys.line, arrow: draw.keys.arrow, rect: draw.keys.rect, ellipse: draw.keys.ellipse, text: draw.keys.text, stencil: draw.keys.stencil,
    picture: draw.key(() => setTool("picture")), comment: draw.key(() => setTool("comment")),
    remove: draw.keys.remove, duplicate: draw.keys.duplicate, group: draw.keys.group, ungroup: draw.keys.ungroup, type: draw.keys.type,
    front: draw.keys.front, forward: draw.keys.forward, backward: draw.keys.backward, back: draw.keys.back,
    clear: (e) => { const own = draw.key(stop)(e), its = draw.keys.clear(e); return own === false && its === false ? false : undefined; },
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit: view.reset,
  }), props.active !== false);

  // ---------- The paper ----------
  const look = (l: Look, set: (l: Look) => void) => ([["exposure", "Exposure", -2, 2], ["contrast", "Contrast", -0.6, 0.6], ["saturation", "Saturation", -1, 1]] as const).map(([k, label, min, max]) => <PropertyLine key={k} label={label}><NumberSlider label={label} min={min} max={max} step={0.02} digits={2} value={l[k]} onChange={(v) => set({ ...l, [k]: v })} /></PropertyLine>);
  const photoPicker = (value: string | null, onPick: (id: string) => void, label: string) => (
    <Popover maxWidth={420} trigger={<Button size="sm" className="cv-pickphoto" icon="image" iconAfter="chevron-down"><span>{photos.find((p) => p.id === value)?.label ?? label}</span></Button>}>
      <PhotoGrid photos={photos.map((p) => ({ ...p, title: p.label === p.name ? p.name : `${p.label} · ${p.name}` }))} value={value} onPick={onPick} />
    </Popover>
  );
  const [gridCell, setGridCell] = useState(surface.kind === "blank" && surface.grid ? surface.grid : 60);
  /** The view's zoom at which a paper of this size shows at `s` screen pixels per paper pixel (the stage is fitted to the view). */
  const zoomFor = (s: number, w: number, h: number) => {
    const el = view.fit.current; if (!el) return null;
    const cs = el.ownerDocument.defaultView!.getComputedStyle(el), cw = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), ch = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const fitW = (a: number) => Math.min(cw, ch * a);
    return { z: (s * w) / fitW(w / h), scale: (z0: number, w0: number, h0: number) => (fitW(w0 / h0) * z0) / w0 };
  };
  /**
   * The paper at a new size in pixels (#551): its top-left corner and its objects stay where they are on screen and on
   * the paper (resizePaper), and the view keeps its scale, so the paper grows or shrinks at the right and bottom
   * instead of being fitted into the window again. `from`: the body and view a drag started from.
   */
  const resize = (w: number, h: number, from: { body: CanvasBody; view: View } = { body: props.body, view: view.view }) => {
    const { body: b0, view: v0 } = from;
    if (b0.surface.kind !== "blank") return;
    const [w0, h0] = paperSize(b0.surface);
    const out = resizePaper(b0, Math.round(w), Math.round(h));
    if (out.surface.kind !== "blank") return;
    const [w1, h1] = paperSize(out.surface);
    const zf = zoomFor(1, w1, h1);
    if (zf) {
      const s = zf.scale(v0.z, w0, h0), z = Math.min(8, Math.max(0.05, zoomFor(s, w1, h1)!.z)), s1 = zf.scale(z, w1, h1);
      view.setView({ z, x: v0.x + (w1 * s1 - w0 * s) / 2, y: v0.y + (h1 * s1 - h0 * s) / 2 });
    }
    change((b) => ({ ...b, objects: out.objects, comments: out.comments, surface: out.surface }));
  };
  /** A drag on one of the paper's edges (right, bottom, or the corner): its size follows the pointer. */
  const grabPaper = (e: PointerEvent, dx: 0 | 1, dy: 0 | 1) => {
    if (e.button !== 0 || locked || surface.kind !== "blank") return;
    e.preventDefault(); e.stopPropagation();
    const from = { body: props.body, view: view.view }, s = zoomFor(1, paper.w, paper.h)?.scale(from.view.z, paper.w, paper.h) ?? 1, { clientX: sx, clientY: sy } = e;
    draw.drag(e, {
      slop: 0, cursor: dx && dy ? "default" : dx ? "col" : "row", cancel: () => view.setView(from.view),
      apply: (_p, _m, ev) => { if (ev) resize(paper.w + (dx ? (ev.clientX - sx) / s : 0), paper.h + (dy ? (ev.clientY - sy) / s : 0), from); },
    });
  };
  const setSurfaceKind = (k: "photo" | "blank") => {
    if (k === surface.kind || k !== "blank") return;
    setSelF(null);
    // The paper and its photo change together: one step.
    props.steps.begin();
    change((b) => ({ ...b, frames: [], picture: null, surface: { kind: "blank", aspect: base?.aspect ?? 16 / 9, color: "#ffffff" } }));
    props.onBase(null);
    props.steps.end();
  };
  const layersTab = <DrawLayers draw={draw} foot={
    <div className={cx("dr-row dr-row--root", rootSel && "is-current")} onClick={() => { setSel([]); setSelF(null); setRootSel(true); setTab("properties"); }}><span className="dr-row__twist" /><Icon name={photo ? "image" : "file"} /><span className="dr-row__name">{photo ? base?.name ?? "Photo" : "Paper"}<small> · the surface</small></span><Icon name="lock" size={12} /></div>
  } />;

  // Inspector: properties (#552): the selection, or with nothing selected the surface.
  const size = surface.kind === "blank" ? paperSize(surface) : null;
  const ratioNow = BLANK_ASPECTS.find((a) => surface.kind === "blank" && Math.abs(a.ratio - surface.aspect) < 0.001);
  const propsTab = <>
      {!draw.marks.length && (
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
              <PropertyLine label="Under">{photoPicker(null, (id) => { props.steps.begin(); setSurface({ kind: "photo" }); props.onBase(id); props.steps.end(); }, "Put a photo underneath…")}</PropertyLine>
              <PropertyLine label="Size">
                <NumberInput size="sm" className="dr-px" aria-label="Width" value={Math.round(size[0])} unit="W" min={16} max={20000} step={10} commitOnBlur onChange={(w) => resize(w, size[1])} />
                <NumberInput size="sm" className="dr-px" aria-label="Height" value={Math.round(size[1])} unit="H" min={16} max={20000} step={10} commitOnBlur onChange={(h) => resize(size[0], h)} />
              </PropertyLine>
              <PropertyLine label="Ratio"><Select size="sm" value={ratioNow ? String(ratioNow.ratio) : "free"} onChange={(v) => { if (v !== "free") resize(size[1] * Number(v), size[1]); }} options={[...(ratioNow ? [] : [{ value: "free", label: "Free" }]), ...BLANK_ASPECTS.map((a) => ({ value: String(a.ratio), label: a.label }))]} /></PropertyLine>
              <PropertyLine label="Fill">{surface.color !== null && <ColourButton value={surface.color} label="Paper colour" draw={draw} onChange={(c) => setSurface({ ...surface, color: c })} />}<Checkbox checked={surface.color === null} onChange={(c) => setSurface({ ...surface, color: c ? null : "#ffffff" })}>Transparent</Checkbox></PropertyLine>
              <PropertyLine label="Grid">
                <Switch checked={surface.grid != null} aria-label="Grid" onChange={(on) => { const { grid: _g, ...rest } = surface; setSurface(on ? { ...rest, grid: gridCell } : rest); }} />
                {surface.grid != null && <>
                  <NumberInput size="sm" className="dr-px" aria-label="Cell size" value={surface.grid} min={GRID_PX.min} max={GRID_PX.max} step={10} unit="px" commitOnBlur onChange={(n) => { const c = Math.round(Math.min(GRID_PX.max, Math.max(GRID_PX.min, n))); setGridCell(c); setSurface({ ...surface, grid: c }); }} />
                  <ColourButton value={surface.gridColor ?? 0} label="Grid colour" draw={draw} onChange={(c) => setSurface({ ...surface, gridColor: c })} />
                </>}
              </PropertyLine>
              <p className="dr-note">The grid shows only here, not in the canvas's picture.</p>
            </>
          )}
        </PropertySection>
      )}
      <DrawInspector draw={draw} own={(o) => o.kind === "picture" && <>
        <PropertyLine label="Photo">{photoPicker(o.photo ?? null, (id) => draw.patch([o.id], { photo: id, name: photos.find((p) => p.id === id)?.name ?? o.name }), "Choose")}</PropertyLine>
        {look(o.look ?? NO_LOOK, (l) => draw.patch([o.id], { look: l }))}
      </>} />
  </>;

  // Inspector: frames.
  const newFrame = (n: number, more: Partial<Frame>): Frame => ({ id: newId("f"), name: "Frame", color: (n % 8) + 1, kind: "aspect", aspect: 2.39, size: 0.8, portrait: false, cx: 0.5, cy: 0.5, visible: true, ...more });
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
    pickF(f.id); setTab("frames"); if (!pic) setPic(f.id);
  };
  const frameMenu: MenuItemData[] = [
    ...(base?.view ? [{ heading: "From an optics preset" } as MenuItemData, ...(usable.length ? usable.map((p): MenuItemData => ({ id: p.id, label: p.name, icon: "lens" })) : [{ id: "none", label: "No presets yet", disabled: true } as MenuItemData]), { separator: true } as MenuItemData, { id: "free", label: "Free-form values", icon: "sliders" } as MenuItemData] : []),
    { id: "aspect", label: "Aspect ratio only", icon: "aspect" },
    ...(base?.view ? [{ separator: true } as MenuItemData, { id: "new", label: "New optics preset…", icon: "plus" } as MenuItemData] : []),
  ];
  const framesTab = !photo ? <PropertySection title="Frames" icon="frame"><p className="dr-note">Frames need a base photo: a frame is what a camera sees of the picture. Select the surface in Layers to put a photo underneath.</p></PropertySection> : (
    <>
      <PropertySection title={`Frames · ${frames.length}`} icon="frame">
        {!base?.view && <p className="dr-note">This photo has no angle of view (its EXIF does not say), so only aspect frames can be drawn on it.</p>}
        <ul className="dr-stack">
          {frames.map((f) => { const fr = rectOf(f); return (
            <li key={f.id} className={cx("dr-row cv-row--frame", selF === f.id && "is-current", pic === f.id && "is-picture", (!f.visible || !fr) && "is-hidden")} onClick={() => pickF(f.id)}>
              <i style={{ background: colorCss(f.color) }} />
              <span className="dr-row__name">{f.name}<small>{f.kind === "preset" ? presets.find((p) => p.id === f.preset)?.name ?? "A preset that is gone" : f.kind === "free" ? `Free-form · ${f.format?.[0]} × ${f.format?.[1]} mm` : "Aspect ratio"}</small></span>
              {fr && Math.max(fr.w, fr.h) > 1 && <span title="Sees more than the photo"><Icon name="expand" size={12} /></span>}
              {pic === f.id ? <button type="button" className="cv-picture" title="The picture of this canvas; click to take it away" onClick={(e) => { e.stopPropagation(); setPic(null); }}><Icon name="crop" size={12} /> Picture</button> : <Button size="sm" variant="quiet" icon="crop" label="Make it the picture of this canvas" onClick={(e) => { e.stopPropagation(); setPic(f.id); }} />}
              <Button size="sm" variant="quiet" icon={f.visible ? "eye" : "eye-off"} label={f.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); patchF(f.id, { visible: !f.visible }); }} />
            </li>
          ); })}
        </ul>
        <div className="dr-bar">
          <DropdownMenu size="sm" icon="plus" label="Frame" items={frameMenu} onSelect={addFrame} />
          <span style={{ flex: 1 }} />
          <Switch checked={linked} onChange={(c) => { setLinked(c); if (c) { const f = cur ?? picF ?? frames[0]; if (f) centreAll(f.cx, f.cy); } }}>Link centres</Switch>
        </div>
        <p className="dr-note">{linked ? "Linked: the frames share one centre and move together." : "Each frame is moved on its own."} The frame marked <strong>Picture</strong> is what this canvas stands for: in Mask and Crop, in thumbnails, in a shot.</p>
      </PropertySection>
      {cur && (
        <PropertySection title={`Frame: ${cur.name}`} icon="sliders">
          <PropertyRow label="Name"><TextInput size="sm" value={cur.name} maxLength={80} onInput={(e) => patchF(cur.id, { name: e.currentTarget.value })} /></PropertyRow>
          <PropertyRow label="Colour"><ColourButton value={cur.color} label="Frame colour" draw={draw} onChange={(c) => patchF(cur.id, { color: c })} /></PropertyRow>
          {cur.kind === "preset" && (preset ? (
            <>
              <PropertyRow label="Preset"><Select size="sm" value={preset.id} onChange={(v) => { const p = presets.find((x) => x.id === v)!; const f = focalsOf(p.body.lenses); const focal = f.includes(cur.focal ?? 0) ? cur.focal! : f[0]; patchF(cur.id, { preset: p.id, focal, name: `${focal} mm` }); }} options={presets.filter((p) => !p.body.archived || p.id === preset.id).map((p) => ({ value: p.id, label: p.name }))} /></PropertyRow>
              <PropertyRow label="Focal length">
                {preset.body.lenses.kind === "primes" ? <span className="cv-chips cv-chips--wrap">{focalsOf(preset.body.lenses).map((mm) => <button type="button" key={mm} className={cx(cur.focal === mm && "is-on")} onClick={() => patchF(cur.id, { focal: mm, name: `${mm} mm` })}>{mm}</button>)}</span>
                  : <span className="cv-zoom"><Slider min={preset.body.lenses.from} max={preset.body.lenses.to} step={1} value={cur.focal ?? preset.body.lenses.from} onChange={(mm) => patchF(cur.id, { focal: mm, name: `${mm} mm` })} /><b className="oc-num">{cur.focal} mm</b></span>}
              </PropertyRow>
              <PropertyRow label="From the preset" value={`${preset.body.format[0]} × ${preset.body.format[1]} mm${preset.body.multiplier !== 1 ? ` · ×${preset.body.multiplier}` : ""}${preset.body.squeeze > 1 ? ` · ${preset.body.squeeze}× squeeze` : ""}${preset.body.delivery ? ` · ${preset.body.delivery}:1` : ""}`} />
            </>
          ) : <p className="dr-note">The preset of this frame is gone, so it cannot be drawn. Delete it, or restore the preset from the recycle bin.</p>)}
          {cur.kind === "free" && (
            <>
              <PropertyRow label="Format"><Select size="sm" value={ownFormat === cur.id || !FORMATS.some((f) => f.w === cur.format?.[0] && f.h === cur.format?.[1]) ? "own" : FORMATS.find((f) => f.w === cur.format?.[0] && f.h === cur.format?.[1])!.name} onChange={(v) => { const f = FORMATS.find((x) => x.name === v); setOwnFormat(f ? null : cur.id); if (f) patchF(cur.id, { format: [f.w, f.h] }); }} options={[...FORMATS.map((f) => ({ value: f.name, label: f.name })), { value: "own", label: "Own width and height…" }]} /></PropertyRow>
              {(ownFormat === cur.id || !FORMATS.some((f) => f.w === cur.format?.[0] && f.h === cur.format?.[1])) && <PropertyLine label="Size"><NumberInput size="sm" className="dr-px" aria-label="Format width" value={cur.format?.[0] ?? 36} unit="mm" min={0.5} max={200} step={0.01} commitOnBlur onChange={(w) => patchF(cur.id, { format: [w, cur.format?.[1] ?? 24] })} /><NumberInput size="sm" className="dr-px" aria-label="Format height" value={cur.format?.[1] ?? 24} unit="mm" min={0.5} max={200} step={0.01} commitOnBlur onChange={(h) => patchF(cur.id, { format: [cur.format?.[0] ?? 36, h] })} /></PropertyLine>}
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
          <div className="dr-bar">
            {cur.kind === "free" && <Button size="sm" variant="quiet" icon="plus" onClick={() => props.onNewPreset({ format: cur.format!, multiplier: cur.multiplier ?? 1, squeeze: cur.squeeze ?? 1, delivery: cur.delivery ?? null, focal: cur.focal ?? 35 }, (pid, focal) => patchF(cur.id, { kind: "preset", preset: pid, focal, name: `${focal} mm`, format: undefined, multiplier: undefined, squeeze: undefined, delivery: undefined }))}>New preset from it</Button>}
            <span style={{ flex: 1 }} />
            <Button size="sm" variant="quiet" icon="trash" onClick={() => { setFrames(frames.filter((f) => f.id !== cur.id)); setSelF(null); if (pic === cur.id) setPic(null); }}>Delete</Button>
          </div>
        </PropertySection>
      )}
    </>
  );

  // Inspector: comments.
  const listed = comments.filter((c) => !c.resolved || showDone);
  const commentsTab = (
    <PropertySection title={`Comments · ${comments.filter((c) => !c.resolved).length} open`} icon="comment">
      <div className="dr-bar cv-bar--wrap"><Switch checked={showC} onChange={setShowC}>Show on the canvas</Switch><span style={{ flex: 1 }} /><Checkbox checked={showDone} onChange={setShowDone}>Resolved too</Checkbox></div>
      {!listed.length ? <p className="dr-note">No comments. Take the {tip("Comment tool", "canvas", "comment")}, then click a point or drag a region.</p> : (
        <ul className="cv-comments">
          {listed.map((c) => (
            <li key={c.id} className={cx(selC === c.id && "is-current", c.resolved && "is-done")} onClick={() => openC(selC === c.id ? null : c.id)}>
              <span className={cx("cv-pin cv-pin--list", c.resolved && "is-done")}>{c.resolved ? <Icon name="check" size={12} /> : c.n}</span>
              <div><span className="cv-msg__who"><strong>{props.nameOf(c.author)}</strong><small>{when(c.at)}{c.w != null && " · a region"}</small></span><p>{c.text}</p>{c.replies.length > 0 && <small>{c.replies.length} {c.replies.length === 1 ? "reply" : "replies"}</small>}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="dr-bar"><Button size="sm" icon="comment" disabled={locked} onClick={() => { setTool("comment"); setShowC(true); }}>New comment</Button></div>
    </PropertySection>
  );

  // A viewer: what changes the canvas cannot be used and looks it (muted like a disabled control); comments stay readable.
  const ro = locked ? { inert: true, className: "dr-readonly" } : {};
  const kbd = (t: { id: string }) => keyFor("canvas", t.id as ToolKey);
  const [move, scaleTool, ...rest] = draw.tools.map((t) => ({ ...t, kbd: kbd(t) }));
  const photoImg = photo && base ? <img className="cv-photo" src={base.src} alt="" draggable={false} style={{ filter: lookFilter(surface.kind === "photo" ? surface.look : undefined) }} /> : null;
  const label = (f: Frame) => (f.kind === "preset" ? presets.find((q) => q.id === f.preset)?.name ?? "preset" : f.kind === "free" ? "free-form" : "aspect");
  const drawOptions = <DrawOptions draw={draw} own={<>
    {tool === "picture" && <>{photoPicker(placing, setPlacing, "Choose a photo")}<span className="oc-meta">click on the canvas to place it</span></>}
    {tool === "comment" && <span className="oc-meta">{redraw ? "click a point or drag a region: the comment moves there" : "click a point, or drag a region to comment on"}</span>}
  </>} />;
  const filled = { width: `${scale * 100}%`, height: `${scale * 100}%` };
  const inner = (f: Frame, fr: NonNullable<ReturnType<typeof rectOf>>) => fr.inner && <span className="cv-frame__inner" style={{ width: `${(fr.inner.w / fr.w) * 100}%`, height: `${(fr.inner.h / fr.h) * 100}%` }}><span>{DELIVERIES.find((d) => d.ratio === (f.delivery ?? presetMap.get(f.preset ?? "")?.delivery))?.label ?? "delivery"}</span></span>;
  return (
    <div ref={root} className={cx("cv", props.hosted && "cv--hosted")}>
      <div className="cv-work">
        <EditorLayout className="cv-editor" dock={{ layout: panels, onLayoutChange: setPanels, zoneSizes: { right: 340, left: 320, bottom: 260 }, panels: [
          { id: "tools", title: "Tools", icon: "brush", slim: true, body: <div {...ro}><ToolRail value={tool} onChange={setTool} tools={[move, scaleTool, { separator: true }, ...rest.slice(0, 6), { separator: true }, ...rest.slice(6, 9), { separator: true }, ...rest.slice(9)]} /></div> },
          { id: "properties", title: "Properties", icon: "sliders", body: <PropertyList {...ro} className={cx("cv-inspector", ro.className)}>{propsTab}</PropertyList> },
          { id: "layers", title: "Layers", icon: "layers", body: <PropertyList {...ro} className={cx("cv-inspector", ro.className)}>{layersTab}</PropertyList> },
          { id: "frames", title: `Frames${photo ? ` · ${frames.length}` : ""}`, icon: "frame", body: <PropertyList {...ro} className={cx("cv-inspector", ro.className)}>{framesTab}</PropertyList> },
          { id: "comments", title: `Comments · ${comments.filter((c) => !c.resolved).length}`, icon: "comment", body: <PropertyList className="cv-inspector">{commentsTab}</PropertyList> },
        ] }}
          toolbar={<><Toolbar>
            <strong className="cv-title" title={typeof props.title === "string" ? props.title : undefined}>{props.title}</strong>
            <LockControl what="canvas" {...access} />
            <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "canvas", "undo")} disabled={locked || !props.undo?.can} onClick={() => props.undo?.run()} /><Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "canvas", "redo")} disabled={locked || !props.redo?.can} onClick={() => props.redo?.run()} />
            {!narrow && drawOptions}
            <ToolbarSpacer />
            <ZoomButtons view={view} labels={{ out: tip("Zoom out", "canvas", "zoomOut"), fit: tip("Fit the canvas into the view", "canvas", "fit"), in: tip("Zoom in", "canvas", "zoomIn") }} />
            <SnapButton draw={draw} />
            {photo && shownFrames.length > 1 && <Button size="sm" variant="quiet" icon="columns" selected={compare} onClick={() => { setCompare(!compare); onSelect([], "surface"); setSelC(null); if (!compare && mode === "full") setMode("crop"); }}>Compare</Button>}
            <Button size="sm" variant="quiet" icon="comment" selected={showC} aria-label={showC ? "Hide comments on the canvas" : "Show comments on the canvas"} title={showC ? "Hide comments on the canvas" : "Show comments on the canvas"} onClick={() => setShowC(!showC)}>{comments.filter((c) => !c.resolved).length || ""}</Button>
            {photo && <span className={cx(compare && "cv-nofull")} title={compare ? "Full has no frame, so it is not offered while comparing" : undefined}><Segmented label="View mode" value={compare && mode === "full" ? "crop" : mode} onChange={setMode} options={[{ value: "outline", label: "Outline" }, { value: "mask", label: "Mask" }, { value: "crop", label: "Crop" }, { value: "full", label: "Full" }]} /></span>}
          </Toolbar>{narrow && !locked && <Toolbar className="cv-opts" aria-label="Tool options">{drawOptions}</Toolbar>}</>}
          canvas={<>
            {compare && photo ? (
              <div className="cv-compare" style={{ "--aspect": aspect }}>
                {([[sideA ?? pic ?? shownFrames[0]?.id, setSideA, "A"], [sideB ?? shownFrames.find((f) => f.id !== (sideA ?? pic ?? shownFrames[0]?.id))?.id, setSideB, "B"]] as const).map(([id, set, tag]) => { const f = shownFrames.find((x) => x.id === id); const fr = f ? rectOf(f) : null; return (
                  <section key={tag} className="cv-pane">
                    <header><b>{tag}</b><Select size="sm" value={id ?? ""} onChange={(v) => set(v)} options={shownFrames.map((x) => ({ value: x.id, label: `${x.name} · ${label(x)}` }))} />{fr?.hfov && <span className="oc-meta">{fr.hfov.toFixed(0)}° × {fr.vfov!.toFixed(0)}°</span>}</header>
                    <div className="cv-fit"><div className={cx("cv-stage", `cv-stage--${mode === "full" ? "crop" : mode}`, scale < 1 && mode !== "crop" && mode !== "full" && "is-beyond")}><div className="cv-world" style={{ transform: f && (mode === "crop" || mode === "full") ? fitTo(f) : undefined, transformOrigin: "0 0" }}>
                      <div className="cv-surface dr-surface" style={filled}>{photoImg}<DrawPicture draw={draw} id={tag} /></div>
                      {f && mode !== "outline" && <span className={cx("cv-mask", (mode === "crop" || mode === "full") && "cv-mask--solid")} style={place(f, true)} />}
                      {f && fr && (mode === "outline" || mode === "mask") && <div className={cx("cv-frame", "is-picture", Math.max(fr.w, fr.h) > 1 && "is-beyond")} style={{ ...place(f), "--c": colorCss(f.color) }}><span className="cv-frame__label">{f.name}</span>{inner(f, fr)}</div>}
                    </div></div></div>
                  </section>
                ); })}
              </div>
            ) :
            <div ref={view.fit} className="cv-fit dr-view" style={{ "--aspect": aspect }} {...view.props}>
              <div className={cx("cv-stage", `cv-stage--${photo ? mode : "blank"}`, scale < 1 && "is-beyond")} style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${view.view.z})`, "--inv": 1 / zoom }}>
                <div className="cv-world" style={{ transform: crop, transformOrigin: "0 0" }}>
                  <DrawObjects draw={draw} className={cx("cv-surface", surface.kind === "blank" && surface.color === null && !props.backdrop && "is-clear")} style={{ ...filled, background: surface.kind === "blank" && surface.color !== null ? colorCss(surface.color) : undefined }}
                    remote={locked && props.remoteDraft?.tool !== "comment" ? props.remoteDraft : null}>
                    {props.backdrop && <div className="cv-backdrop" aria-hidden="true">{props.backdrop}</div>}
                    {photoImg}
                    {surface.kind === "blank" && surface.grid != null && <span className="cv-grid" style={{ "--gw": `${(surface.grid / paper.w) * 100}%`, "--gh": `${(surface.grid / paper.h) * 100}%`, ...(surface.gridColor != null ? { "--cv-grid-line": colorCss(surface.gridColor) } : {}) }} aria-hidden="true" />}
                  </DrawObjects>
                  {photo && (mode === "mask" || mode === "crop") && picF && <span className={cx("cv-mask", mode === "crop" && "cv-mask--solid")} style={place(picF, true)} />}
                  {photo && mode !== "full" && mode !== "crop" && shownFrames.filter((f) => mode === "outline" || f.id === pic || f.id === selF).map((f) => { const fr = rectOf(f)!; return (
                    <div key={f.id} className={cx("cv-frame", selF === f.id && "is-current", pic === f.id && "is-picture", Math.max(fr.w, fr.h) > 1 && "is-beyond", !pointing && "is-passive")} style={{ ...place(f), "--c": colorCss(f.color) }} onPointerDown={(e) => grabF(e, f)}>
                      <span className="cv-frame__label">{f.name}{pic === f.id && <b><Icon name="crop" size={12} />Picture</b>}</span>
                      {inner(f, fr)}
                    </div>
                  ); })}
                  <DrawOverlay draw={draw} zoom={zoom} className="cv-surface" style={filled}>
                    {surface.kind === "blank" && !locked && pointing && ([[1, 0, "e"], [0, 1, "s"], [1, 1, "se"]] as const).map(([dx, dy, k]) => <i key={k} className={`cv-edge cv-edge--${k}`} title="Drag to resize the paper" onPointerDown={(e) => grabPaper(e, dx, dy)} />)}
                    {showC && comments.filter((c) => !c.resolved || showDone || c.id === selC).map((c) => { const on = selC === c.id, px = c.x + (c.w ?? 0), flip = px > 0.62; return [
                      on && c.w != null && <span key={`${c.id}r`} className="dr-region" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${(c.h ?? 0) * 100}%` }} />,
                      <button type="button" key={c.id} className={cx("cv-pin", on && "is-current", c.resolved && "is-done")} style={{ left: `${px * 100}%`, top: `${c.y * 100}%` }} title={`${props.nameOf(c.author)}: ${c.text} (drag to move)`} onPointerDown={(e) => grabPin(e, c, on)}>{c.resolved ? <Icon name="check" size={12} /> : c.n}</button>,
                      on && (
                        <div key={`${c.id}t`} className={cx("cv-thread", flip && "is-left")} style={{ left: `${px * 100}%`, top: `${c.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                          {[c, ...c.replies].map((m, i) => <div key={i} className="cv-msg"><span className="cv-msg__who"><i>{props.nameOf(m.author)[0]}</i><strong>{props.nameOf(m.author)}</strong><small>{when(m.at)}</small></span><p>{m.text}</p></div>)}
                          {!locked && <><TextArea rows={2} value={reply} placeholder="Reply…" onInput={(e) => setReply(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && reply.trim()) { e.preventDefault(); setComments(comments.map((x) => (x.id === c.id ? { ...x, replies: [...x.replies, { author: me.id, at: new Date().toISOString(), text: reply.trim() }] } : x))); setReply(""); } }} />
                          <div className="dr-bar"><Button size="sm" variant="quiet" icon="crop" title="Give the comment a new point or region: click or drag on the canvas" onClick={() => { setRedraw(c.id); setSelC(null); setTool("comment"); }}>{c.w != null ? "Redraw region" : "Set a region"}</Button><Button size="sm" variant="quiet" icon="check" onClick={() => { setComments(comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x))); if (!c.resolved) setSelC(null); }}>{c.resolved ? "Reopen" : "Resolve"}</Button><span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="trash" label="Delete the comment" onClick={() => { setComments(comments.filter((x) => x.id !== c.id)); setSelC(null); }} /></div></>}
                        </div>
                      ),
                    ]; })}
                    {compose && [
                      compose.w != null && <span key="r" className="dr-region" style={{ left: `${compose.x * 100}%`, top: `${compose.y * 100}%`, width: `${compose.w * 100}%`, height: `${(compose.h ?? 0) * 100}%` }} />,
                      <span key="p" className="cv-pin is-current" style={{ left: `${(compose.x + (compose.w ?? 0)) * 100}%`, top: `${compose.y * 100}%` }}><Icon name="plus" size={12} /></span>,
                      <div key="c" className={cx("cv-thread", compose.x + (compose.w ?? 0) > 0.62 && "is-left")} style={{ left: `${(compose.x + (compose.w ?? 0)) * 100}%`, top: `${compose.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                        <TextArea rows={3} value={words} placeholder={compose.w != null ? "Comment on this region…" : "Comment on this point…"} onInput={(e) => setWords(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); post(); } else if (e.key === "Escape") setCompose(null); }} />
                        <div className="dr-bar"><Button size="sm" variant="quiet" onClick={() => setCompose(null)}>Cancel</Button><span style={{ flex: 1 }} /><Button size="sm" variant="primary" disabled={!words.trim()} onClick={post}>Comment</Button></div>
                      </div>,
                    ]}
                  </DrawOverlay>
                </div>
              </div>
            </div>}
            <StencilPicker draw={draw} />
          </>}
          statusBar={<StatusBar>{count(objs.filter((o) => o.kind !== "group").length, "object")}{photo && <> · {count(frames.length, "frame")}{picF && <> · the picture is <strong>{picF.name}</strong></>}{scale < 1 && <> · a frame sees more than the photo: the hatched area is beyond it</>}</>}{compare && <> · Compare: view only</>}{mode === "crop" && picF && <> · Crop: fitted to the picture's frame</>}{cur && curR?.hfov && <> · <strong>{cur.name}</strong> covers {Math.min(100, curR.w * 100).toFixed(0)} % of the photo's width</>}{props.status && <> · {props.status}</>}</StatusBar>} />
      </div>
    </div>
  );
}
