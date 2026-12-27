// The board's window (docs/features/board.md): the drawing module (packages/draw) on a surface without edges, with what
// only a board has: files placed by their picture, their properties, and the docked Files panel they come from. It edits
// a board's body; the Board app saves it, keeps its history and holds the edit lock.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Button, Checkbox, colorCss, cx, dockShow, EmptyState, LockControl, NumberInput, PropertyLine, PropertyList, PropertySection, SavedMark, Segmented, Select, Switch, ToolbarSpacer, ToolRail, useDropTargets, viewOf, type Dragged, type FrameMenuItem, type SavedState,
} from "@openclapper/design";
import { boundsOf, cellsAt, ColourButton, DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, inRows, newId, SnapButton, StencilPicker, seenIn, toEdit, toStore, useDraw, useDrawView, viewOn, ZoomButtons, type Draft, type DrawMenuEntry, type From, type Obj, type P, type Steps } from "@openclapper/draw";
import { BOARD_GRID, BOARD_REACH, BOARD_UNIT, describePhotoFrame, fitFile, framesOf, placedSize, PLACEABLE, throughFrame, type BoardBody, type DrawObject, type Through } from "@openclapper/model";
import "./board.css";
import type { FileRec } from "../api";
import type { BrowserSession } from "../browser";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { fileSlate } from "../fileKinds";
import { openFile, showInFiles } from "../fileOps";
import { contextMenu } from "../hosts";
import { bind, useKeys } from "../keys";
import { usePanels } from "../panels";
import { picksIn } from "../picking";
import { setPrefs, usePrefs } from "../prefs";
import { PropertySections } from "../propertyEditors";
import { labelTip, readerOf } from "../props";
import { keyFor, tip } from "../shortcuts";
import { count } from "../count";
import { FileView, placedOf, type Placed, type Placing } from "./placed";

const PLANE = { w: BOARD_UNIT, h: BOARD_UNIT };
const ZOOM = { min: 0.02, max: 4 } as const;
/** Between files placed together, and how far one placed on the very spot of another steps aside, in px. */
const GAP = 24;
/** Before the view is measured: nothing is left out. */
const EVERYWHERE = { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
type ToolKey = Parameters<typeof keyFor<"board">>[1];

export interface BoardEditorProps {
  f: FileRec; files: FileRec[]; projectId: string;
  body: BoardBody;
  /** Every change; the changed body comes back as `body`. */
  onChange: (b: BoardBody) => void;
  /** The history of the body: a drag or a command is one step. */
  steps: Steps;
  placing: Placing;
  /** Who edits, as the sketch says it. */
  access: { editing: true; onStop: () => void } | { editing: false; by: string | null; onEdit: () => void; onTakeOver?: () => void };
  undo: { can: boolean; run: () => void }; redo: { can: boolean; run: () => void };
  onRename?: (to: string) => Promise<unknown>;
  menu: FrameMenuItem[];
  saved: SavedState;
  /** The stroke or box being drawn, as it grows, handed on for viewers; and the editor's, for a viewer. */
  onDraft: (d: Draft | null) => void; remoteDraft: Draft | null;
  status: ComponentChildren;
  /** Told the document the board stands in: its picture takes theme and fonts from it. */
  page: { current: Document | null };
  active: boolean;
}

export function BoardEditor({ f, files, projectId, body, onChange, steps, placing, access, undo, redo, onRename, menu, saved, onDraft, remoteDraft, status, page, active }: BoardEditorProps) {
  const locked = !access.editing, { map } = placing, { surface } = body;
  const now = useRef(body);
  now.current = body;
  const change = (c: Partial<BoardBody>) => {
    if (locked) return;
    const { colours, ...rest } = { ...now.current, ...c };
    now.current = { ...rest, ...(colours?.length ? { colours } : {}) };
    onChange(now.current);
  };

  // ---------- The placed files ----------
  // Read once per state of the project's files and per object; the objects themselves stay the same while nothing changes.
  const placed = useMemo(() => {
    const known = new WeakMap<object, Placed>();
    return (o: Pick<Obj, "file" | "through">) => { let p = known.get(o); if (!p) known.set(o, p = placedOf(o, placing)); return p; };
  }, [placing]);
  /** The stored objects, each placed file as high as its picture is now. */
  const objects = useMemo(() => body.objects.map((o) => { if (o.kind !== "file") return o; const a = placed(o).aspect; return a === null ? o : fitFile(o, a); }), [body.objects, placed]);

  const [sel, setSel] = useState<string[]>([]);
  /** The object that the next file chosen in the Files panel takes the place in. */
  const [replacing, setReplacing] = useState<string | null>(null);
  const [panels, setPanels, resetPanels] = usePanels("board", { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files"] }], sizes: [1, 1] }, right: { dir: "col", kids: [{ tabs: ["properties"] }, { tabs: ["layers"] }], sizes: [3, 2] } });
  const session = useRef<BrowserSession | null>(null);

  // ---------- The surface ----------
  /** The room the board is seen in, in px of the screen. */
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null);
  const boxesOf = (os: readonly DrawObject[]) => boundsOf(os.filter((o) => o.kind !== "group").map((o) => ({ x: o.x * BOARD_UNIT, y: o.y * BOARD_UNIT, w: o.w * BOARD_UNIT, h: o.h * BOARD_UNIT, rot: o.rot })));
  /** The view with these objects in it, no larger than life. */
  const fittedOn = (os: readonly DrawObject[]) => (room && os.some((o) => o.kind !== "group") ? viewOn(boxesOf(os), room, { min: ZOOM.min, max: 1 }) : { z: 1, x: 0, y: 0 });
  const view = useDrawView({ abort: () => draw.abort(), space: true, active: active && !locked, ...ZOOM, home: () => fittedOn(objects.filter((o) => o.visible)) });
  const { z } = view.view;
  useEffect(() => {
    const el = view.fit.current;
    if (!el) return;
    page.current = el.ownerDocument;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight }), watch = new (viewOf(el).ResizeObserver)(read);
    read(); watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // It opens with everything on it in view.
  const opened = useRef(false);
  useEffect(() => { if (room && room.w > 0 && !opened.current) { opened.current = true; view.reset(); } }, [room]);
  const cell = surface.grid ? cellsAt(surface.grid, z) : null;

  function onSelect(ids: string[], from: From): void { setSel(ids); if (replacing && ids.join() !== replacing) setReplacing(null); if (ids.length && from !== "layers") setPanels(dockShow(panels, "properties", false)); }
  const open = (o: Pick<Obj, "file">) => { const x = o.file ? map.get(o.file) : undefined; if (x) openFile(x, map); };
  const fileMenu = (os: readonly Obj[], held: boolean): DrawMenuEntry[] => {
    const o = os.length === 1 && os[0].kind === "file" ? os[0] : null;
    if (!o) return [];
    const p = placed(o), x = p.file, frames = x?.photo ? framesOf(x.photo).filter((t) => throughFrame(x.photo!, t, placing.presets)) : [];
    const show = (id: string, label: string, t: Through | undefined): DrawMenuEntry => ({ id, label, checked: o.through?.frame === t?.frame && o.through?.as === t?.as, run: () => setThrough(o.id, t) });
    return [
      { id: "open", label: "Open", icon: "external", disabled: !x, run: () => open(o) },
      ...(held ? [] : [{ id: "replace", label: "Replace with…", icon: "refresh", run: () => replace(o.id) } as const]),
      { id: "files", label: "Show in Files", icon: "folder-open", disabled: !x, run: () => { if (x) showInFiles(x, map); } },
      ...(held || !frames.length ? [] : [{ separator: true } as const, show("whole", "Show the whole picture", undefined),
        // Many frames are chosen in the properties.
        ...frames.slice(0, 5).map((t) => show(`cut-${t.id}`, `Show through “${t.name}”`, { frame: t.id, as: "crop" }))]),
    ];
  };
  const draw = useDraw({
    objects, onObjects: (os) => change({ objects: os }), steps, paper: PLANE, endless: { near: room ? seenIn(view.view, room) : EVERYWHERE, reach: BOARD_REACH }, readonly: locked, selection: sel, onSelect,
    grid: cell && cell === surface.grid ? cell : null, colours: body.colours, onColours: (colours) => change({ colours }), menu: contextMenu, hint: (h) => keyFor("board", h),
    textSize: usePrefs().textSize, onTextSize: (textSize) => setPrefs({ textSize }), stencils: usePrefs().stencils, onStencils: (stencils) => setPrefs({ stencils }),
    files: { view: (o) => <FileView o={o} p={placed(o)} scale={z * (page.current ? viewOf(page.current.documentElement).devicePixelRatio : 1)} />, name: (o) => placed(o).label, icon: (o) => { const x = placed(o).file; return x ? <AppIcon {...fileSlate(x)} size={16} /> : null; }, open, menu: fileMenu },
  });
  const { tool, setTool, pointing, objs } = draw;
  useEffect(() => { if (!locked) onDraft(draw.draft); }, [draw.draft]);
  useEffect(() => { if (locked) setReplacing(null); }, [locked]);

  // ---------- Placing files ----------
  /** The files put on top of everything around a point (in units), in rows when there are several; selected. */
  const place = (ids: readonly string[], at: P) => {
    if (locked || !ids.length) return;
    const sizes = ids.map((file) => placedSize(placed({ file }).aspect ?? 4 / 3)), gap = GAP / BOARD_UNIT;
    let spots = inRows(sizes, at, gap);
    // In the very middle of another object it would hide that one: a step down and to the right.
    const mid = (x: number, y: number, s: { w: number; h: number }): P => [x + s.w / 2, y + s.h / 2], others = now.current.objects.filter((o) => o.kind !== "group").map((o) => mid(o.x, o.y, o));
    const taken = ([x, y]: P) => { const m = mid(x, y, sizes[0]); return others.some((o) => Math.abs(o[0] - m[0]) < gap / 2 && Math.abs(o[1] - m[1]) < gap / 2); };
    while (taken(spots[0])) spots = spots.map(([x, y]) => [x + gap, y + gap]);
    draw.add(...ids.map((file, i): Obj => ({ id: newId("f"), kind: "file", name: "", file, x: spots[i][0], y: spots[i][1], ...sizes[i], stroke: 0, width: 0, opacity: 1, visible: true, locked: false })));
  };
  /** The middle of what is seen, in units; asked when a file is added, since the panel is not drawn again while the view moves. */
  const seenNow = useRef(view.view);
  seenNow.current = view.view;
  const middle = (): P => { const v = seenNow.current; return [-v.x / v.z / BOARD_UNIT, -v.y / v.z / BOARD_UNIT]; };
  /** One object changed, as a step of its own. */
  const alter = (id: string, fn: (o: Obj) => Obj) => { steps.begin(); change({ objects: objects.map((o) => (o.id === id ? toStore(fn(toEdit(o)), BOARD_REACH) : o)) }); steps.end(); };
  /** Shown whole or through a frame; the height follows (`fitFile`). */
  const setThrough = (id: string, through: Through | undefined) => alter(id, (o) => { const n = { ...o, through }, a = placedOf(n, placing).aspect; return a === null ? n : fitFile(n, a); });
  /** Another file in the same place: as wide, or as high where its picture is upright and the other was not. */
  const swap = (id: string, file: string) => {
    alter(id, ({ through: _was, ...o }) => {
      const s = placedSize(placed({ file }).aspect ?? 4 / 3), k = Math.max(o.w, o.h) / Math.max(s.w, s.h), w = s.w * k, h = s.h * k;
      return { ...o, file, x: o.x + (o.w - w) / 2, y: o.y + (o.h - h) / 2, w, h };
    });
    setReplacing(null);
  };
  const replace = (id: string) => { setSel([id]); setReplacing(id); setPanels(dockShow(panels, "files")); };
  const timesOf = (id: string) => objs.filter((o) => o.kind === "file" && o.file === id).length;
  const target: FilesTarget = replacing
    ? { id: "replace", where: "the board", at: "on the board", act: "Replace with this", one: true, takes: PLACEABLE, again: true, used: timesOf, add: ([id]) => swap(replacing, id) }
    : { id: "board", where: "the board", at: "on the board", takes: PLACEABLE, again: true, used: timesOf, add: (ids) => place(ids, middle()) };
  const drops = useDropTargets(), dropped = (d: Dragged) => (locked ? [] : picksIn(d, map, PLACEABLE));
  const ontoBoard = drops.target("board", { accepts: (d) => dropped(d).length > 0, onDrop: (d, e) => { setReplacing(null); place(dropped(d), draw.at(e)); } });

  // ---------- What is selected ----------
  const chosen = draw.marks.filter((o) => o.kind === "file"), inGroups = draw.following.filter((o) => o.kind === "file");
  /** The files behind what is selected, each once, also those in a selected group. */
  const theirs = [...new Set([...chosen, ...inGroups].map((o) => o.file))].map((id) => (id ? placed({ file: id }).file : undefined)).filter((x): x is FileRec => !!x);
  /** Where else on the board the selected files are. */
  const also = pointing && theirs.length ? objs.filter((o) => o.kind === "file" && !!o.file && !draw.ids.includes(o.id) && !(o.group && draw.ids.includes(o.group)) && draw.shown(o) && theirs.some((x) => x.id === o.file)) : [];
  const goTo = (os: readonly DrawObject[]) => { if (os.some((o) => o.kind !== "group")) view.setView(fittedOn(os)); };
  const toSelection = () => { const ids = new Set([...draw.ids, ...draw.following.map((o) => o.id)]); if (!ids.size) return false; goTo(objects.filter((o) => ids.has(o.id))); };
  /** To the next place the same file has. */
  const nextPlace = (o: Obj) => { const all = objects.filter((x) => x.kind === "file" && x.file === o.file), n = all[(all.findIndex((x) => x.id === o.id) + 1) % all.length]; setSel([n.id]); view.setView({ z, x: -(n.x + n.w / 2) * BOARD_UNIT * z, y: -(n.y + n.h / 2) * BOARD_UNIT * z }); };

  // ---------- Keys ----------
  useKeys(bind("board", {
    undo: draw.key(() => undo.run()), redo: draw.key(() => redo.run()),
    select: draw.keys.select, scale: draw.keys.scale, nudge: draw.keys.nudge, nudgeMore: draw.keys.nudge, pen: draw.keys.pen, eraser: draw.keys.eraser, line: draw.keys.line, arrow: draw.keys.arrow, rect: draw.keys.rect, ellipse: draw.keys.ellipse, text: draw.keys.text, stencil: draw.keys.stencil,
    remove: draw.keys.remove, duplicate: draw.keys.duplicate, group: draw.keys.group, ungroup: draw.keys.ungroup, type: draw.keys.type,
    front: draw.keys.front, forward: draw.keys.forward, backward: draw.keys.backward, back: draw.keys.back,
    clear: (e) => { if (replacing) { setReplacing(null); return; } return draw.keys.clear(e); },
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit: view.reset, full: () => view.zoomTo(1), toSelection,
  }), active);

  // ---------- The panels ----------
  const ofFile = (o: Obj) => {
    if (o.kind !== "file") return null;
    const p = placed(o), x = p.file, frames = x?.photo ? framesOf(x.photo) : [], t = o.through, times = o.file ? timesOf(o.file) : 0;
    const gone = !!t && !p.crop && !p.outline;
    return (
      <>
        <PropertyLine><span className="bd-of" title={x && labelTip(x)}>{x && <AppIcon {...fileSlate(x)} size={20} />}<strong>{p.label}</strong></span></PropertyLine>
        <div className="dr-bar">
          <Button size="sm" icon="external" disabled={!x} onClick={() => open(o)}>Open</Button>
          <Button size="sm" selected={replacing === o.id} aria-pressed={replacing === o.id} onClick={() => (replacing === o.id ? setReplacing(null) : replace(o.id))}>Replace with…</Button>
        </div>
        {replacing === o.id && <p className="dr-note">Choose the file in the Files panel.</p>}
        {times > 1 && <PropertyLine label="Placed"><span>{times} times</span><Button size="sm" variant="quiet" icon="arrow-right" onClick={() => nextPlace(o)}>Next place</Button></PropertyLine>}
        {(frames.length > 0 || gone) && x?.photo && (
          <>
            <PropertyLine label="Show"><Select size="sm" value={t ? t.frame : ""} onChange={(v) => setThrough(o.id, v ? { frame: v, as: t?.as ?? "crop" } : undefined)}
              options={[{ value: "", label: "Whole picture" }, ...(t && !frames.some((fr) => fr.id === t.frame) ? [{ value: t.frame, label: "A frame that is gone" }] : []), ...frames.map((fr) => { const d = describePhotoFrame(fr, x.photo!, (id) => map.get(id)?.name); return { value: fr.id, label: d === fr.name ? fr.name : `${fr.name} · ${d}` }; })]} /></PropertyLine>
            {t && <PropertyLine label="As"><Segmented label="How the frame is shown" value={t.as} onChange={(as) => setThrough(o.id, { frame: t.frame, as: as as Through["as"] })} options={[{ value: "crop", label: "Cut to it" }, { value: "outline", label: "Outline" }]} /></PropertyLine>}
            {gone && <p className="dr-note">This frame cannot be shown on the photo any more, so the whole picture is.</p>}
          </>
        )}
      </>
    );
  };
  const setSurface = (c: Partial<BoardBody["surface"]>) => { const { grid, gridColor, ...rest } = { ...now.current.surface, ...c }; change({ surface: { ...rest, ...(grid ? { grid } : {}), ...(gridColor !== undefined ? { gridColor } : {}) } }); };
  const [gridCell, setGridCell] = useState(surface.grid ?? 50);
  const surfaceSection = (
    <PropertySection title="Board" icon="board">
      <PropertyLine label="Colour">{surface.color !== null && <ColourButton value={surface.color} label="Board colour" draw={draw} onChange={(color) => setSurface({ color })} />}<Checkbox checked={surface.color === null} onChange={(none) => setSurface({ color: none ? null : "#ffffff" })}>None</Checkbox></PropertyLine>
      <PropertyLine label="Grid">
        <Switch checked={surface.grid != null} aria-label="Grid" onChange={(on) => setSurface({ grid: on ? gridCell : undefined })} />
        {surface.grid != null && <>
          <NumberInput size="sm" className="dr-px" aria-label="Cell size" value={surface.grid} min={BOARD_GRID.min} max={BOARD_GRID.max} step={10} unit="px" commitOnBlur onChange={(n) => { const c = Math.round(Math.min(BOARD_GRID.max, Math.max(BOARD_GRID.min, n))); setGridCell(c); setSurface({ grid: c }); }} />
          <ColourButton value={surface.gridColor ?? 0} label="Grid colour" draw={draw} onChange={(gridColor) => setSurface({ gridColor })} />
        </>}
      </PropertyLine>
    </PropertySection>
  );
  const ro = locked ? { inert: true, className: "dr-readonly" } : {};
  const [move, scaleTool, ...rest] = draw.tools.map((t) => ({ ...t, kbd: keyFor("board", t.id as ToolKey) }));
  const properties = (
    <PropertyList {...ro}>
      {!draw.marks.length && surfaceSection}
      <DrawInspector draw={draw} own={ofFile} />
      {/* The files' own properties: saved with the files at once, no part of the board or its undo. */}
      {theirs.length > 0 && <>
        {theirs.length > 1 && <PropertySection title={count(theirs.length, "file")} icon="files"><p className="dr-note">Changes go to the files, wherever they are used.</p></PropertySection>}
        <PropertySections projectId={projectId} targets={theirs} defs={readerOf(files).defs} files={files} />
      </>}
    </PropertyList>
  );
  // Long lists, and nothing in them depends on the view: they are left alone while it moves.
  const quiet = [objects, files, sel, replacing, panels, locked];
  const filesPanel = useMemo(() => <FilesPanel about={f} files={files} projectId={projectId} targets={[target]} takes={replacing ? "the next one replaces the selected file" : "photos, sketches, shots, sets and locations only"} disabled={locked} session={session} />, quiet);
  const layers = useMemo(() => <PropertyList {...ro}><DrawLayers draw={draw} /></PropertyList>, [...quiet, draw.open]);

  const n = objs.filter((o) => o.kind === "file").length, drawn = objs.filter((o) => o.kind !== "group").length - n;
  return (
    <AppFrame slate={fileSlate(f)} name={f.name} file={f.id} onRename={onRename} menu={menu}
      lock={<LockControl what="board" {...access} />} saved={<SavedMark state={saved} />}
      tools={<>
        <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "board", "undo")} disabled={locked || !undo.can} onClick={undo.run} />
        <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "board", "redo")} disabled={locked || !redo.can} onClick={redo.run} />
        <ZoomButtons view={view} labels={{ out: tip("Zoom out", "board", "zoomOut"), fit: tip("Show everything", "board", "fit"), in: tip("Zoom in", "board", "zoomIn") }} />
      </>}
      second={locked ? undefined : <><DrawOptions draw={draw} /><ToolbarSpacer /><SnapButton draw={draw} /></>}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, oneSide: true, zoneSizes: { left: 440, right: 320 }, panels: [
        { id: "tools", title: "Tools", icon: "brush", slim: true, body: <div {...ro}><ToolRail value={tool} onChange={setTool} tools={[move, scaleTool, { separator: true }, ...rest.slice(0, 6), { separator: true }, ...rest.slice(6)]} /></div> },
        { id: "files", title: "Files", icon: "folder", body: filesPanel },
        { id: "properties", title: "Properties", icon: "info", body: properties },
        { id: "layers", title: "Layers", icon: "layers", body: layers },
      ] }}
      status={<>{count(n, "file")} · {count(drawn, "drawn object")}{draw.ids.length > 0 && <> · <strong>{draw.ids.length} selected</strong></>}{also.length > 0 && <> · {also.length} more {also.length === 1 ? "place" : "places"} on the board</>}{status}</>}>
      <div ref={view.fit} className={cx("bd-view dr-view", drops.over === "board" && "is-drop")} style={{ background: surface.color !== null ? colorCss(surface.color) : undefined }} {...view.props} {...ontoBoard}>
        {cell && room && <span className="bd-grid" aria-hidden="true" style={{ backgroundSize: `${cell * z}px ${cell * z}px`, backgroundPosition: `${room.w / 2 + view.view.x}px ${room.h / 2 + view.view.y}px`, ...(surface.gridColor != null ? { "--bd-line": colorCss(surface.gridColor) } : {}) }} />}
        <div className="bd-zero" style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${z})`, "--inv": 1 / z }}>
          <DrawObjects draw={draw} remote={locked ? remoteDraft : null} />
          <DrawOverlay draw={draw} zoom={z}>
            {also.map((o) => <span key={o.id} className="bd-also" style={{ left: `${o.x * 100}%`, top: `${o.y * 100}%`, width: `${o.w * 100}%`, height: `${o.h * 100}%`, transform: o.rot ? `rotate(${o.rot}deg)` : undefined }} />)}
          </DrawOverlay>
        </div>
        {!objs.length && !draw.draft && <div className="bd-empty"><EmptyState icon="board" title="An empty board">{locked ? "" : "Drag files here from the Files panel, or draw."}</EmptyState></div>}
        <StencilPicker draw={draw} />
      </div>
    </AppFrame>
  );
}
