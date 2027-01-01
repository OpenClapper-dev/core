// The sketch tool (docs/features/sketch.md): the drawing module (packages/draw) on a paper or on one photo, with what
// only a sketch has: the paper's size, colour and grid, the photo's look, and comments. It edits a sketch's body; the
// Sketch app saves it, keeps its history and holds the edit lock.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Button, Checkbox, colorCss, Icon, LockControl, NumberInput, NumberSlider, PropertyLine, PropertyList, PropertySection, Segmented, Select, Switch, TextArea, ToolbarSpacer, ToolRail, BAR_GAP, SavedMark, type CommandEntry, type CommandMenu, type SavedState, cx, dockCollapse, dockShow, dockShown, useDropTargets, type DockSheets, type Dragged,
} from "@openclapper/design";
import { ColourButton, DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, lookFilter, newId, NO_LOOK, StencilPicker, SnapButton, useDraw, useDrawView, type Draft, type From, type P, type Steps, type ToolDef, type View } from "@openclapper/draw";
import { GRID_PX, paperSize, resizePaper, type Look, type SketchBody, type SketchComment as Comment } from "@openclapper/model";
import "./sketch.css";
import type { FileRec } from "../api";
import { placing, type Placing } from "../composition/placing";
import { fitted, type Files } from "../composition/read";
import { drawBar, drawEdit, drawTools, drawZoom } from "../drawCommands";
import { fileSlate } from "../fileKinds";
import { Frame } from "../Frame";
import { contextMenu } from "../hosts";
import { bind, useKeys } from "../keys";
import { useEditorPanels } from "../panels";
import { setPrefs, useAppView, usePrefs } from "../prefs";
import type { BasePhoto } from "./base";
import { keyFor, tip } from "../shortcuts";
import { count } from "../count";

/** The sketch's own tools, after the module's. */
const OWN_TOOLS: readonly ToolDef[] = [{ id: "comment", icon: "comment", label: "Comment: click a point, or drag a region" }];
type ToolKey = Parameters<typeof keyFor<"sketch">>[1];
const BLANK_ASPECTS: { label: string; ratio: number }[] = [{ label: "16:9", ratio: 16 / 9 }, { label: "4:3", ratio: 4 / 3 }, { label: "3:2", ratio: 1.5 }, { label: "1:1", ratio: 1 }, { label: "3:4", ratio: 3 / 4 }, { label: "9:16", ratio: 9 / 16 }, { label: "A4 landscape", ratio: 297 / 210 }, { label: "A4 portrait", ratio: 210 / 297 }];
const when = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };

export interface SketchEditorProps {
  body: SketchBody;
  /** Every change; the changed body comes back as `body`. */
  onChange: (b: SketchBody) => void;
  /** The history of the body: a drag or a command is one step. */
  steps: Steps;
  base: BasePhoto | null;
  /** The docked Files panel, where the photo underneath is chosen; and the photo a drag brings, if it brings one. */
  photos: { panel: ComponentChildren; in: (d: Dragged) => string | null };
  /** The files around it, for the compositions placed in it (#616): those a drag brings, and told how the Files panel places some. */
  around: { f: FileRec; projectId: string; files: Files; bin: Files; in: (d: Dragged) => string[]; add: { current: ((ids: string[]) => void) | null } };
  /** Puts a photo underneath, or takes it away; the app keeps it as the sketch's base reference. */
  onBase: (photoId: string | null) => void;
  me: { id: string; name: string };
  nameOf: (userId: string) => string;
  /**
   * Who edits. This window (onStop saves, lets the sketch go and turns the window into a viewer), or not:
   * then the sketch is shown read-only as it changes; by is who edits it (null: nobody, onEdit takes it).
   */
  access: { editing: true; onStop: () => void } | { editing: false; by: string | null; onEdit: () => void; onTakeOver?: () => void };
  undo?: { can: boolean; run: () => void }; redo?: { can: boolean; run: () => void };
  /** The stroke or box being drawn, as it grows (null when it ends): the editor hands it on for viewers. */
  onDraft?: (d: Draft | null) => void;
  /** A viewer: the editor's stroke or box being drawn, shown as it grows. */
  remoteDraft?: Draft | null;
  status?: ComponentChildren;
  saved?: SavedState;
  onRename?: (to: string) => Promise<unknown>;
  /** Its File menu, in a window of its own. */
  file?: CommandEntry[];
  /** What the app adds to View. */
  more?: CommandEntry[];
  /** Mounted in another app (the tablet's web view): its own key for the panel layout. */
  hosted?: boolean;
  /** The whole page of that web view, whose header names the sketch; and how its panels show on a small screen. */
  alone?: boolean; sheets?: DockSheets;
  /** Told the document the editor stands in: what is drawn from the sketch elsewhere (its render) takes theme and fonts from it. */
  page?: { current: Document | null };
  /** Whether its window has the focus: keys act only then. */
  active?: boolean;
}

export function SketchEditor(props: SketchEditorProps) {
  const { base, photos, around, me, access, sheets, alone } = props;
  const locked = !access.editing;
  // The body is the app's; a change starts from the newest one, also between two draws.
  const { surface, comments, colours } = props.body;
  const now = useRef(props.body);
  now.current = props.body;
  const change = (fn: (b: SketchBody) => SketchBody) => {
    const b = fn(now.current);
    if (b === now.current || locked) return;
    const { colours: kept, ...rest } = b;
    const next: SketchBody = { ...rest, ...(kept?.length ? { colours: kept } : {}) };
    now.current = next;
    props.onChange(next);
  };
  const part = <K extends keyof SketchBody>(k: K) => (to: SketchBody[K] | ((was: SketchBody[K]) => SketchBody[K])) => change((b) => ({ ...b, [k]: typeof to === "function" ? (to as (was: SketchBody[K]) => SketchBody[K])(b[k]) : to }));
  const setSurface = part("surface"), setComments = part("comments");

  const [sel, setSel] = useState<string[]>([]);
  const [rootSel, setRootSel] = useState(false);
  const [panels, setPanels, resetPanels] = useEditorPanels("sketch", { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files"], collapsed: true }], sizes: [1, 1] }, right: { dir: "col", kids: [{ tabs: ["properties"] }, { tabs: ["layers", "comments"] }], sizes: [1, 1] } }, { hosted: props.hosted, sheets, list: ["files", "properties", "layers", "comments"] });
  // Where one panel shows at a time it is the person who changes it.
  const setTab = (id: string) => { if (!sheets) setPanels(dockShow(panels, id, false)); };
  // The photo asked for was chosen: the sheet it was chosen in covers most of the paper.
  const under = useRef(base?.id);
  useEffect(() => { if (sheets && base && base.id !== under.current && dockShown(panels, "files")) setPanels(dockCollapse(panels, "files", true)); under.current = base?.id; }, [base?.id]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => { if (props.page && root.current) props.page.current = root.current.ownerDocument; });
  const [redraw, setRedraw] = useState<string | null>(null);
  const [selC, setSelC] = useState<string | null>(null);
  const [showC, setShowC] = useAppView("sketch", "comments", true), [showDone, setShowDone] = useAppView("sketch", "resolved", false);
  const [compose, setCompose] = useState<{ x: number; y: number; w?: number; h?: number } | null>(null);
  const [words, setWords] = useState("");
  const [reply, setReply] = useState("");

  const photo = surface.kind === "photo";
  const aspect = surface.kind === "photo" ? base?.aspect ?? 4 / 3 : surface.aspect;
  const paper = surface.kind === "blank" ? { w: paperSize(surface)[0], h: paperSize(surface)[1] } : { w: base?.width ?? 1000, h: (base?.width ?? 1000) / aspect };

  // ---------- The drawing (packages/draw) ----------
  function onSelect(ids: string[], from: From): void { setRootSel(false); setSel(ids); if (ids.length && from !== "layers") setTab("properties"); }
  /** What the sketch takes for itself: its Comment tool. */
  function onPress(e: PointerEvent, p: P, tool: string): boolean {
    if (draw.pointing) setSelC(null);
    if (tool === "comment") { draw.drawFrom(e, "comment", commentAt); return true; }
    return false;
  }
  const objects = useMemo(() => fitted(props.body.objects, around.files, aspect), [props.body.objects, around.files, aspect]);
  const put: Placing = placing({
    f: around.f, projectId: around.projectId, files: around.files, bin: around.bin, what: "sketch", paper, locked, now: () => now.current.objects,
    command: (fn) => { props.steps.begin(); part("objects")((os) => fn(os)); props.steps.end(); }, undo: () => props.undo?.run(), select: setSel,
  });
  around.add.current = (ids) => void put.place(ids, [0.5, 0.5]);
  const draw = useDraw({
    own: { view: put.view, name: put.label, icon: put.icon, open: put.open, menu: put.menu },
    objects, onObjects: part("objects"), steps: props.steps, paper, readonly: locked, selection: sel, onSelect,
    grid: surface.kind === "blank" ? surface.grid : null, onPress, tools: OWN_TOOLS, colours, onColours: part("colours"), menu: contextMenu, hint: (h) => keyFor("sketch", h),
    textSize: usePrefs().textSize, onTextSize: (textSize) => setPrefs({ textSize }), stencils: usePrefs().stencils, onStencils: (stencils) => setPrefs({ stencils }),
  });
  const view = useDrawView({ abort: () => draw.abort(), space: true, active: props.active !== false && !locked });
  const { tool, setTool, pointing, objs } = draw;
  useEffect(() => { if (!locked) props.onDraft?.(draw.draft); }, [draw.draft]);
  // Becoming a viewer drops what was in hand (the module drops its own).
  useEffect(() => { if (locked) setCompose(null); }, [locked]);

  // ---------- Comments ----------
  const post = () => { if (!compose || !words.trim()) return; const c: Comment = { id: newId("c"), n: Math.max(0, ...comments.map((x) => x.n)) + 1, ...compose, author: me.id, at: new Date().toISOString(), text: words.trim(), replies: [], resolved: false }; setComments([...comments, c]); setCompose(null); setWords(""); setSelC(c.id); setTool("select"); setTab("comments"); setShowC(true); };
  useEffect(() => { if (compose) root.current?.querySelector<HTMLTextAreaElement>(".sk-thread textarea")?.focus(); }, [compose]);
  const openC = (id: string | null) => { setSelC(id); setReply(""); setCompose(null); if (id) { setSel([]); setRootSel(false); setTab("comments"); } };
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

  // ---------- Keys ----------
  const stop = () => { if (locked) return false; setRootSel(false); setRedraw(null); setSelC(null); setCompose(null); };
  useKeys(bind("sketch", {
    undo: draw.key(() => props.undo?.run()), redo: draw.key(() => props.redo?.run()),
    select: draw.keys.select, scale: draw.keys.scale, nudge: draw.keys.nudge, nudgeMore: draw.keys.nudge, pen: draw.keys.pen, eraser: draw.keys.eraser, line: draw.keys.line, arrow: draw.keys.arrow, rect: draw.keys.rect, ellipse: draw.keys.ellipse, text: draw.keys.text, stencil: draw.keys.stencil,
    comment: draw.key(() => setTool("comment")),
    remove: draw.keys.remove, duplicate: draw.keys.duplicate, group: draw.keys.group, ungroup: draw.keys.ungroup, type: draw.keys.type,
    front: draw.keys.front, forward: draw.keys.forward, backward: draw.keys.backward, back: draw.keys.back,
    clear: (e) => { const own = draw.key(stop)(e), its = draw.keys.clear(e); return own === false && its === false ? false : undefined; },
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit: view.reset,
  }), props.active !== false);

  // ---------- The paper ----------
  const look = (l: Look, set: (l: Look) => void) => ([["exposure", "Exposure", -2, 2], ["contrast", "Contrast", -0.6, 0.6], ["saturation", "Saturation", -1, 1]] as const).map(([k, label, min, max]) => <PropertyLine key={k} label={label}><NumberSlider label={label} min={min} max={max} step={0.02} digits={2} value={l[k]} onChange={(v) => set({ ...l, [k]: v })} /></PropertyLine>);
  /** The Files panel to choose the photo in. */
  const pickPhoto = (label: string) => <Button size="sm" icon="image" onClick={() => setPanels(dockShow(panels, "files"))}>{label}</Button>;
  const drops = useDropTargets(), photoIn = (d: Dragged) => (locked ? null : photos.in(d));
  const placedIn = (d: Dragged) => (locked ? [] : around.in(d));
  const onto = drops.target("under", { takes: (d) => (placedIn(d).length ? "Place in the sketch" : photoIn(d) ? "Put underneath" : null), onDrop: (d, e) => { const ids = placedIn(d); if (ids.length) void put.place(ids, draw.at(e)); else props.onBase(photoIn(d)); } });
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
  const resize = (w: number, h: number, from: { body: SketchBody; view: View } = { body: props.body, view: view.view }) => {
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
    if (k === surface.kind) return;
    if (k === "photo") { setPanels(dockShow(panels, "files")); return; }
    // The paper and its photo change together: one step.
    props.steps.begin();
    change((b) => ({ ...b, surface: { kind: "blank", aspect: base?.aspect ?? 16 / 9, color: null } }));
    props.onBase(null);
    props.steps.end();
  };
  const layersTab = <DrawLayers draw={draw} foot={
    <div className={cx("dr-row dr-row--root", rootSel && "is-current")} onClick={() => { setSel([]); setRootSel(true); setTab("properties"); }}><span className="dr-row__twist" /><Icon name={photo ? "image" : "file"} /><span className="dr-row__name">{photo ? base?.name ?? "Missing file" : "Paper"}{photo && <small> · photo underneath</small>}</span><Icon name="lock" size={12} /></div>
  } />;

  // Inspector: properties (#552): the selection, or with nothing selected the surface.
  const size = surface.kind === "blank" ? paperSize(surface) : null;
  const ratioNow = BLANK_ASPECTS.find((a) => surface.kind === "blank" && Math.abs(a.ratio - surface.aspect) < 0.001);
  const propsTab = <>
      {!draw.marks.length && (
        <PropertySection title={photo ? "Photo underneath" : "Paper"} icon={photo ? "image" : "file"}>
          <PropertyLine><Segmented label="What the sketch is drawn on" value={surface.kind} onChange={(v) => setSurfaceKind(v as "photo" | "blank")} options={[{ value: "photo", label: "A photo" }, { value: "blank", label: "Paper" }]} /></PropertyLine>
          {photo ? (
            <>
              <PropertyLine label="Photo"><span className="sk-photoname" title={base?.name}>{base?.name ?? "Missing file"}</span>{pickPhoto("Change…")}</PropertyLine>
              {look(surface.look ?? NO_LOOK, (l) => setSurface({ kind: "photo", look: l }))}
            </>
          ) : surface.kind === "blank" && size && (
            <>
              <PropertyLine label="Under">{pickPhoto("Put a photo underneath…")}</PropertyLine>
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
              {surface.grid != null && <p className="dr-note">The grid shows only here, not in the sketch's picture.</p>}
            </>
          )}
        </PropertySection>
      )}
      {draw.one?.kind === "file" && put.section(draw.one)}
      <DrawInspector draw={draw} />
      {draw.marks.length > 0 && put.makeBar(draw.ids)}
  </>;

  // Inspector: comments.
  const listed = comments.filter((c) => !c.resolved || showDone);
  const commentsTab = (
    <PropertySection title={`Comments · ${comments.filter((c) => !c.resolved).length} open`} icon="comment">
      <div className="dr-bar sk-bar--wrap"><Switch checked={showC} onChange={setShowC}>Show on the sketch</Switch><span style={{ flex: 1 }} /><Checkbox checked={showDone} onChange={setShowDone}>Resolved too</Checkbox></div>
      {!listed.length ? <p className="dr-note">No comments. Take the {tip("Comment tool", "sketch", "comment")}, then click a point or drag a region.</p> : (
        <ul className="sk-comments">
          {listed.map((c) => (
            <li key={c.id} className={cx(selC === c.id && "is-current", c.resolved && "is-done")} onClick={() => openC(selC === c.id ? null : c.id)}>
              <span className={cx("sk-pin sk-pin--list", c.resolved && "is-done")}>{c.resolved ? <Icon name="check" size={12} /> : c.n}</span>
              <div><span className="sk-msg__who"><strong>{props.nameOf(c.author)}</strong><small>{when(c.at)}{c.w != null && " · a region"}</small></span><p>{c.text}</p>{c.replies.length > 0 && <small>{c.replies.length} {c.replies.length === 1 ? "reply" : "replies"}</small>}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="dr-bar"><Button size="sm" icon="comment" disabled={locked} onClick={() => { setTool("comment"); setShowC(true); }}>New comment</Button></div>
    </PropertySection>
  );

  // A viewer: what changes the sketch cannot be used and looks it (muted like a disabled control); comments stay readable.
  const ro = locked ? { inert: true, className: "dr-readonly" } : {};
  const kbd = (t: { id: string }) => keyFor("sketch", t.id as ToolKey);
  const [move, scaleTool, ...rest] = draw.tools.map((t) => ({ ...t, kbd: kbd(t) }));
  const photoImg = photo && base ? <img className="sk-photo" src={base.src} alt="" draggable={false} style={{ filter: lookFilter(surface.kind === "photo" ? surface.look : undefined) }} /> : null;
  const drawOptions = <DrawOptions draw={draw} own={tool === "comment" && <span className="oc-meta">{redraw ? "click a point or drag a region: the comment moves there" : "click a point, or drag a region to comment on"}</span>} />;
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: props.file ?? [] },
    drawEdit("sketch", draw, locked ? undefined : props.undo, locked ? undefined : props.redo),
    { id: "view", label: "View", entries: [
      ...drawZoom("sketch", view, "Fit the sketch"), "-",
      { id: "comments", label: "Comments", icon: "comment", checked: showC, run: () => setShowC(!showC), button: { draw: () => <Button size="sm" variant="quiet" icon="comment" selected={showC} aria-label="Comments" title={showC ? "Hide comments on the sketch" : "Show comments on the sketch"} onClick={() => setShowC(!showC)}>{comments.filter((c) => !c.resolved).length || undefined}</Button> } },
      { id: "resolved", label: "Resolved comments too", checked: showDone, disabled: !showC, run: () => setShowDone(!showDone) }, ...(props.more?.length ? ["-" as const, ...props.more] : []),
    ] },
    drawTools("sketch", draw, setTool),
  ];
  return (
    <div ref={root} className={cx("sk", props.hosted && "sk--hosted")}>
      <div className="sk-work">
        <Frame app="sketch" className="sk-editor" file={around.f} slate={fileSlate(around.f)} name={around.f.name} onRename={props.onRename} menus={menus}
          lock={<LockControl what="sketch" {...access} />} saved={!locked && props.saved && <SavedMark state={props.saved} />}
          bar={alone && locked ? ["zoom-fit", "comments"] : drawBar(alone, [BAR_GAP, ...(alone ? [] : ["snap"]), "comments"])}
          options={locked || alone ? undefined : drawOptions}
          second={locked || !alone ? undefined : <>{drawOptions}<ToolbarSpacer /><SnapButton draw={draw} /></>}
          status={<>{count(objs.filter((o) => o.kind !== "group").length, "object")}{props.status && <> · {props.status}</>}</>}
          dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, sheets, zoneSizes: { right: 340, left: 400, bottom: 260 }, panels: [
          { id: "tools", title: "Tools", icon: "brush", slim: true, body: <div {...ro}><ToolRail value={tool} onChange={setTool} tools={[move, scaleTool, { separator: true }, ...rest.slice(0, 6), { separator: true }, ...rest.slice(6, 8), { separator: true }, ...rest.slice(8)]} /></div> },
          { id: "files", title: "Files", icon: "folder", tall: true, body: photos.panel },
          { id: "properties", title: "Properties", icon: "sliders", body: <PropertyList {...ro} className={cx("sk-inspector", ro.className)}>{propsTab}</PropertyList> },
          { id: "layers", title: "Layers", icon: "layers", body: <PropertyList {...ro} className={cx("sk-inspector", ro.className)}>{layersTab}</PropertyList> },
          { id: "comments", title: `Comments · ${comments.filter((c) => !c.resolved).length}`, icon: "comment", body: <PropertyList className="sk-inspector">{commentsTab}</PropertyList> },
        ] }}>
          <div className="oc-app__canvas">
            <div ref={view.fit} className={cx("sk-fit dr-view", drops.over === "under" && "is-drop")} style={{ "--aspect": aspect }} {...view.props} {...onto}>
              <div className="sk-stage" style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${view.view.z})`, "--inv": 1 / view.view.z }}>
                <DrawObjects draw={draw} className={cx("sk-surface", surface.kind === "blank" && surface.color === null && "is-clear")} style={{ background: surface.kind === "blank" && surface.color !== null ? colorCss(surface.color) : undefined }}
                  remote={locked && props.remoteDraft?.tool !== "comment" ? props.remoteDraft : null}>
                  {photoImg}
                  {surface.kind === "blank" && surface.grid != null && <span className="sk-grid" style={{ "--gw": `${(surface.grid / paper.w) * 100}%`, "--gh": `${(surface.grid / paper.h) * 100}%`, ...(surface.gridColor != null ? { "--sk-grid-line": colorCss(surface.gridColor) } : {}) }} aria-hidden="true" />}
                </DrawObjects>
                <DrawOverlay draw={draw} zoom={view.view.z} className="sk-surface">
                  {surface.kind === "blank" && !locked && pointing && ([[1, 0, "e"], [0, 1, "s"], [1, 1, "se"]] as const).map(([dx, dy, k]) => <i key={k} className={`sk-edge sk-edge--${k}`} title="Drag to resize the paper" onPointerDown={(e) => grabPaper(e, dx, dy)} />)}
                  {showC && comments.filter((c) => !c.resolved || showDone || c.id === selC).map((c) => { const on = selC === c.id, px = c.x + (c.w ?? 0), flip = px > 0.62; return [
                    on && c.w != null && <span key={`${c.id}r`} className="dr-region" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, width: `${c.w * 100}%`, height: `${(c.h ?? 0) * 100}%` }} />,
                    <button type="button" key={c.id} className={cx("sk-pin", on && "is-current", c.resolved && "is-done")} style={{ left: `${px * 100}%`, top: `${c.y * 100}%` }} title={`${props.nameOf(c.author)}: ${c.text} (drag to move)`} onPointerDown={(e) => grabPin(e, c, on)}>{c.resolved ? <Icon name="check" size={12} /> : c.n}</button>,
                    on && (
                      <div key={`${c.id}t`} className={cx("sk-thread", flip && "is-left")} style={{ left: `${px * 100}%`, top: `${c.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                        {[c, ...c.replies].map((m, i) => <div key={i} className="sk-msg"><span className="sk-msg__who"><i>{props.nameOf(m.author)[0]}</i><strong>{props.nameOf(m.author)}</strong><small>{when(m.at)}</small></span><p>{m.text}</p></div>)}
                        {!locked && <><TextArea rows={2} value={reply} placeholder="Reply…" onInput={(e) => setReply(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && reply.trim()) { e.preventDefault(); setComments(comments.map((x) => (x.id === c.id ? { ...x, replies: [...x.replies, { author: me.id, at: new Date().toISOString(), text: reply.trim() }] } : x))); setReply(""); } }} />
                        <div className="dr-bar"><Button size="sm" variant="quiet" icon="crop" title="Give the comment a new point or region: click or drag on the sketch" onClick={() => { setRedraw(c.id); setSelC(null); setTool("comment"); }}>{c.w != null ? "Redraw region" : "Set a region"}</Button><Button size="sm" variant="quiet" icon="check" onClick={() => { setComments(comments.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x))); if (!c.resolved) setSelC(null); }}>{c.resolved ? "Reopen" : "Resolve"}</Button><span style={{ flex: 1 }} /><Button size="sm" variant="quiet" icon="trash" label="Delete the comment" onClick={() => { setComments(comments.filter((x) => x.id !== c.id)); setSelC(null); }} /></div></>}
                      </div>
                    ),
                  ]; })}
                  {compose && [
                    compose.w != null && <span key="r" className="dr-region" style={{ left: `${compose.x * 100}%`, top: `${compose.y * 100}%`, width: `${compose.w * 100}%`, height: `${(compose.h ?? 0) * 100}%` }} />,
                    <span key="p" className="sk-pin is-current" style={{ left: `${(compose.x + (compose.w ?? 0)) * 100}%`, top: `${compose.y * 100}%` }}><Icon name="plus" size={12} /></span>,
                    <div key="c" className={cx("sk-thread", compose.x + (compose.w ?? 0) > 0.62 && "is-left")} style={{ left: `${(compose.x + (compose.w ?? 0)) * 100}%`, top: `${compose.y * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
                      <TextArea rows={3} value={words} placeholder={compose.w != null ? "Comment on this region…" : "Comment on this point…"} onInput={(e) => setWords(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); post(); } else if (e.key === "Escape") setCompose(null); }} />
                      <div className="dr-bar"><Button size="sm" variant="quiet" onClick={() => setCompose(null)}>Cancel</Button><span style={{ flex: 1 }} /><Button size="sm" variant="primary" disabled={!words.trim()} onClick={post}>Comment</Button></div>
                    </div>,
                  ]}
                </DrawOverlay>
              </div>
            </div>
            <StencilPicker draw={draw} />
          </div>
        </Frame>
      </div>
    </div>
  );
}
