// The Photo app's window (docs/features/media.md): the photo, large, with zoom; and its framing mode, where cameras,
// lenses and aspect ratios are tried on it as frames that stay on the photo. The app gives it the photo and the way
// to the next one; the phone's web view mounts it alone (embed.tsx).
import { useEffect, useRef, useState } from "preact/hooks";
import { BAR_GAP, colorCss, commandsOf, cx, dockShow, EmptyState, PropertyList, SavedMark, Segmented, type Command, type CommandMenu, type DockSheets, type MenuEntry } from "@openclapper/design";
import { newId } from "@openclapper/draw";
import { ratioText } from "@openclapper/fov-math";
import { focalsOf, framesOf, keepOnPhoto, photoAspect, TAKEN, type PhotoFrame, type PresetBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { binFiles, duplicateFile, sketchFromPhoto } from "../fileOps";
import * as store from "../files";
import { fileCommands, Frame, historyCommands } from "../Frame";
import { bind, useKeys } from "../keys";
import { imageUrl } from "../media";
import { download } from "../pages";
import { presetsIn } from "../optics";
import { useEditorPanels, usePanels } from "../panels";
import { useAppView } from "../prefs";
import { PhotoFactsSections } from "../photoParts";
import { PresetFlow, type draftOf } from "../PresetFlow";
import { keyFor, tip } from "../shortcuts";
import { centreAll, changed, copyOf, newFrame, type Photo } from "./edit";
import { usePhotoFrames } from "./frames";
import { addMenu, FrameProperties, frameMenu, FramesPanel, type FrameActs } from "./FramesPanel";
import { CropView, Stage, stageOf, type ViewMode } from "./Stage";
import { usePhotoView } from "./usePhotoView";
import { placeRoot } from "../place";

const PLAIN = { right: { tabs: ["facts"] } };
const FRAMING = { right: { dir: "col" as const, kids: [{ tabs: ["frames"] }, { tabs: ["facts"] }], sizes: [1, 1] } };
const MODES: { value: ViewMode; label: string }[] = [{ value: "outline", label: "Outline" }, { value: "mask", label: "Mask" }, { value: "crop", label: "Crop" }, { value: "full", label: "Full" }];
/** Room around the photo for the frames' names while framing. */
const PAD = 28;

export interface PhotoEditorProps {
  /** A photo with its facts. */
  f: FileRec; files: readonly FileRec[]; map: ReadonlyMap<string, FileRec>; projectId: string;
  /** Whether its window has the focus: keys act only then. */
  active: boolean;
  framing: boolean; onFraming: (on: boolean) => void;
  /** The list it is stepped through. */
  list?: { at: number; count: number; step: (d: number) => void };
  /** What the status bar says first. */
  where?: string;
  /** Alone in the phone's web view, which has a header of its own: only framing. And how its panels show on a small screen. */
  hosted?: boolean; sheets?: DockSheets;
}

export function PhotoEditor({ f, files, map, projectId, active, framing, onFraming, list, where, hosted, sheets }: PhotoEditorProps) {
  const p = f.photo!;
  const plain = usePanels("photo", PLAIN), split = usePanels("photo", FRAMING, "framing");
  // Alone on an upright screen it starts with the list of the frames, which is what one comes for.
  const alone = useEditorPanels("photo", FRAMING, { hosted, sheets, list: ["frames", "facts"], open: sheets === "below" ? "frames" : undefined, bare: true });
  const [panels, setPanels, resetPanels] = hosted ? alone : framing ? split : plain;

  // The preview shows at once; the original replaces it as soon as it has loaded (#426).
  const [loaded, setLoaded] = useState<string | null>(null);
  const original = p.stored.original && p.media_type !== "image/heic" ? imageUrl(f.id, "original") : null;
  useEffect(() => {
    if (!original || loaded === original) return;
    const img = new Image();
    img.onload = () => setLoaded(original);
    img.src = original;
    return () => { img.onload = null; };
  }, [original]);
  const first = p.stored.preview ? imageUrl(f.id, "preview") : p.stored.thumbnail ? imageUrl(f.id, "thumbnail") : null;
  const src = original && loaded === original ? original : first ?? original;

  // ---------- Frames ----------
  const draft = usePhotoFrames(f), { doc } = draft;
  const photo: Photo = { width: p.width, height: p.height, angle_of_view: p.angle_of_view, frame: p.frame, frames: doc.frames, taken_hidden: doc.takenHidden };
  const frames = framesOf(photo), presets = presetsIn(files), bodies = new Map<string, PresetBody>(presets.map((x) => [x.id, x.body]));
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useAppView<ViewMode>("photo", "frames", "outline");
  const [compare, setCompare] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [linked, setLinked] = useState(false);
  const [flow, setFlow] = useState<{ start?: Partial<ReturnType<typeof draftOf>>; done: (id: string, body: PresetBody) => void } | null>(null);
  useEffect(() => { setSel(null); setNaming(null); setDrawing(false); }, [f.id, framing]);
  const cur = framing ? frames.find((x) => x.id === sel) ?? null : null;
  const look = stageOf(photo, frames, sel, framing ? mode : "full", bodies);
  const comparing = framing && compare;

  const running = useRef<(() => void) | null>(null);
  const view = usePhotoView({ id: f.id, width: p.width, aspect: framing ? look.aspect : photoAspect(p), share: framing ? look.pic.w : 1, pad: framing ? PAD : 0, active, abort: () => running.current?.() });
  // Another stage (a crop, the whole photo again) starts fitted.
  const shape = framing ? (look.crop ? `crop ${look.chosen?.frame.id}` : "photo") : "view";
  useEffect(() => { view.reset(); }, [shape]);

  const pick = (id: string | null) => { setSel(id); if (id !== naming) setNaming(null); };
  const rename = (id: string | null) => { if (id === TAKEN) return; if (id) { setSel(id); setPanels(dockShow(panels, "frames", true)); } setNaming(id); };
  const add = (x: PhotoFrame) => {
    const at = linked && doc.frames[0] ? { cx: doc.frames[0].cx, cy: doc.frames[0].cy } : {};
    draft.change((d) => ({ ...d, frames: [...d.frames, keepOnPhoto(photo, { ...x, ...at }, bodies)] }));
    setSel(x.id); setDrawing(false);
    if (mode === "full") setMode("outline");
  };
  const from = (preset: string, focal: number) => add(newFrame(newId("f"), doc.frames.length, { kind: "preset", preset, focal }));
  const acts: FrameActs = {
    pick, rename,
    add: (kind) => {
      if (kind === "rect") { setCompare(false); if (mode === "crop" || mode === "full") setMode("outline"); setSel(null); setDrawing(true); return; }
      if (kind === "new") { setFlow({ done: (id, b) => from(id, focalsOf(b.lenses)[0]) }); return; }
      if (kind === "aspect") add(newFrame(newId("f"), doc.frames.length, { kind, aspect: 2.39, size: 0.8 }));
      else if (kind === "free") add(newFrame(newId("f"), doc.frames.length, { kind, format: [36, 24], multiplier: 1, squeeze: 1, focal: 35, delivery: null }));
      else { const x = presets.find((y) => y.id === kind); if (x) from(x.id, focalsOf(x.body.lenses)[0]); }
    },
    patch: (id, c) => {
      if (id === TAKEN) { if (c.visible !== undefined) draft.change((d) => ({ ...d, takenHidden: !c.visible })); return; }
      draft.change((d) => ({ ...d, frames: d.frames.map((x) => (x.id === id ? changed(photo, x, c, bodies) : x)) }));
    },
    duplicate: (id) => { const x = frames.find((y) => y.id === id); if (x) { const copy = { ...copyOf(x, newId("f"), frames), ...(id === TAKEN ? { color: (doc.frames.length % 8) + 1 } : {}) }; draft.change((d) => { const i = d.frames.findIndex((y) => y.id === id) + 1; return { ...d, frames: [...d.frames.slice(0, i), copy, ...d.frames.slice(i)] }; }); setSel(copy.id); } },
    remove: (id) => { if (id === TAKEN) return; draft.change((d) => ({ ...d, frames: d.frames.filter((x) => x.id !== id) })); if (sel === id) setSel(null); },
    presetFrom: (x) => setFlow({
      start: { format: x.format, formatName: null, multiplier: x.multiplier, squeeze: x.squeeze, delivery: x.delivery, lenses: "primes", primes: [x.focal!] },
      done: (id, b) => { const all = focalsOf(b.lenses); acts.patch(x.id, { kind: "preset", preset: id, focal: all.includes(x.focal!) ? x.focal : all[0], format: undefined, multiplier: undefined, squeeze: undefined, delivery: undefined }); },
    }),
  };
  const link = (on: boolean) => { setLinked(on); const at = cur && cur.id !== TAKEN ? cur : doc.frames[0]; if (on && at) draft.change((d) => ({ ...d, frames: centreAll(photo, d.frames, at.cx, at.cy, bodies) })); };

  // ---------- Keys ----------
  const nudge = (px: number) => (e: KeyboardEvent) => {
    if (!cur || cur.id === TAKEN || comparing) return false;
    const [x, y] = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const cx = cur.cx + (x * px) / p.width, cy = cur.cy + (y * px) / p.height;
    draft.change((d) => ({ ...d, frames: linked ? centreAll(photo, d.frames, cx, cy, bodies) : d.frames.map((f0) => (f0.id === cur.id ? keepOnPhoto(photo, { ...f0, cx, cy }, bodies) : f0)) }));
  };
  // An arrow moves the selected frame; without one it steps to the next photo.
  const step = (d: number) => () => { if (cur && cur.id !== TAKEN && !comparing) return false; list?.step(d); };
  useKeys(bind("photo", {
    prev: step(-1), next: step(1), framing: () => { if (hosted) return false; onFraming(!framing); },
    zoomIn: () => view.zoomIn(), zoomOut: () => view.zoomOut(), fit: () => view.reset(), full: () => view.full(),
  }), active);
  useKeys(bind("framing", {
    undo: () => draft.undo(), redo: () => draft.redo(), rect: () => acts.add("rect"), compare: () => setCompare(!compare),
    rename: () => { if (!cur) return false; rename(cur.id); }, duplicate: () => { if (cur) acts.duplicate(cur.id); }, remove: () => { if (cur) acts.remove(cur.id); },
    nudge: nudge(1), nudgeMore: nudge(10),
    clear: () => { if (drawing) setDrawing(false); else if (sel) setSel(null); else return false; },
  }), active && framing);

  // ---------- The window ----------
  const saveOriginal = () => download(imageUrl(f.id, "original"), f.name);
  const facts = <div className="st-info"><PropertyList>{cur ? <FrameProperties key={cur.id} photo={photo} f={cur} presets={presets} acts={acts} draft={draft} /> : <PhotoFactsSections f={f} map={map} frames={framing ? null : { list: frames, open: () => onFraming(true) }} />}</PropertyList></div>;
  const panes = look.all, cols = Math.ceil(Math.sqrt(panes.length));
  const covers = cur && look.all.find((t) => t.frame.id === cur.id);
  const off = !framing, taken = cur?.id === TAKEN, key = (a: Parameters<typeof keyFor<"framing">>[1]) => keyFor("framing", a), eye = (a: Parameters<typeof keyFor<"photo">>[1]) => keyFor("photo", a), blind = !src || comparing;
  const addable = addMenu(photo, presets).map((e): MenuEntry => ("id" in e && e.id ? { ...e, items: undefined, run: () => acts.add(e.id) } : (e as MenuEntry)));
  const sketch: Command = { id: "make-sketch", label: "Make a sketch", icon: "brush", button: { text: true }, run: () => void sketchFromPhoto(f, map) };
  const menus: CommandMenu[] = [
    ...(hosted ? [] : [{ id: "file", label: "File", entries: [sketch, { id: "original", label: "Download the original", icon: "download", disabled: !p.stored.original, run: saveOriginal }, ...fileCommands({ duplicate: () => void duplicateFile(f), bin: () => void binFiles(placeRoot(projectId), [f]) })] } satisfies CommandMenu]),
    { id: "edit", label: "Edit", entries: historyCommands({ can: draft.canUndo, run: () => draft.undo() }, { can: draft.canRedo, run: () => draft.redo() }, { undo: key("undo"), redo: key("redo") }, off) },
    { id: "view", label: "View", entries: [
      !hosted && { id: "mode", label: "Mode", inline: true, value: framing ? "framing" : "photo", pick: (v) => onFraming(v === "framing"), options: [{ value: "photo", label: "Photo" }, { value: "framing", label: "Framing", kbd: eye("framing") }] }, "-",
      { id: "zoom-in", label: "Zoom in", icon: "plus", kbd: eye("zoomIn"), disabled: blind, run: view.zoomIn }, { id: "zoom-out", label: "Zoom out", icon: "minus", kbd: eye("zoomOut"), disabled: blind, run: view.zoomOut },
      { id: "zoom-fit", label: "Fit the photo", icon: "collapse", kbd: eye("fit"), disabled: blind, run: view.reset, button: { draw: () => (blind ? null : <button type="button" className="dr-zoomer__now" title={tip("Fit the photo", "photo", "fit")} onClick={view.reset}>{Math.round(view.scale * 100)} %</button>) } },
      { id: "zoom-full", label: "100 %", icon: "expand", kbd: eye("full"), disabled: blind, button: { text: "1:1" }, run: () => void view.full() }, "-",
      { id: "shown", label: "Frames shown as", icon: "frame", disabled: off || comparing, value: mode, pick: (v) => { setMode(v as ViewMode); setDrawing(false); }, options: MODES, button: { draw: () => <Segmented label="Frames shown as" disabled={off || comparing} value={mode} onChange={(v) => { setMode(v as ViewMode); setDrawing(false); }} options={MODES} /> } },
      { id: "compare", label: "Compare", icon: "columns", kbd: key("compare"), checked: compare, disabled: off || (!compare && look.all.length < 2), button: { text: true }, run: () => setCompare(!compare) },
      ...(list ? ["-" as const, { id: "prev", label: "Previous photo", icon: "chevron-left" as const, kbd: eye("prev"), disabled: list.at <= 0, run: () => list.step(-1) }, { id: "next", label: "Next photo", icon: "chevron-right" as const, kbd: eye("next"), disabled: list.at < 0 || list.at >= list.count - 1, run: () => list.step(1) }] : []),
    ] },
    { id: "frame", label: "Frame", entries: [
      { id: "frame-new", label: "New frame", icon: "plus", disabled: off, button: { text: "Frame" }, items: commandsOf(addable) }, "-",
      { id: "frame-rename", label: "Rename", icon: "edit", kbd: key("rename"), disabled: off || !cur || taken, run: () => { if (cur) rename(cur.id); } },
      { id: "frame-duplicate", label: "Duplicate", icon: "copy", kbd: key("duplicate"), disabled: off || !cur, run: () => { if (cur) acts.duplicate(cur.id); } },
      { id: "frame-link", label: "Link their centres", icon: "link", checked: linked, disabled: off || !frames.length, run: () => link(!linked) }, "-",
      { id: "frame-remove", label: "Delete", icon: "trash", danger: true, kbd: key("remove"), disabled: off || !cur || taken, run: () => { if (cur) acts.remove(cur.id); } },
    ] },
  ];
  const zooms = hosted ? ["zoom-fit"] : ["zoom-out", "zoom-fit", "zoom-in", "zoom-full"], frameBar = framing ? ["undo", "redo", "frame-new"] : [];
  return (
    <>
      <Frame app="photo" file={f} slate={fileSlate(f)} name={f.name} onRename={(to) => store.rename(f, to)} menus={menus}
        saved={framing || draft.state !== "saved" ? <SavedMark state={draft.state} /> : undefined}
        bar={[...(list ? ["prev", "next"] : []), ...zooms, ...frameBar, BAR_GAP, ...(framing ? ["compare", "shown"] : []), "mode", ...(framing ? [] : ["make-sketch"])]}
        options={drawing ? <span className="oc-meta">Drag a rectangle on the photo</span> : undefined}
        dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, sheets, zoneSizes: { right: framing ? 340 : 300, bottom: 300 }, panels: [
          ...(framing ? [{ id: "frames", title: "Frames", icon: "frame" as const, body: <PropertyList><FramesPanel photo={photo} draft={draft} frames={frames} presets={presets} sel={sel} naming={naming} acts={acts} linked={linked} onLinked={link} /></PropertyList> }] : []),
          { id: "facts", title: "Properties", icon: "info", body: facts },
        ] }}
        status={<>{where}{p.width} × {p.height}{framing && <> · {count(frames.length, "frame")}</>}{framing && look.beyond && " · hatched: beyond the photo"}{covers && <> · <strong>{cur!.name}</strong> covers {Math.min(100, covers.outer.w * 100).toFixed(0)} % of the photo’s width</>}{original && loaded !== original ? " · loading the original…" : ""}</>}>
        {!src ? <EmptyState icon="cloud-upload" title="Not uploaded yet" />
          : comparing ? (
            panes.length ? <div className="fr-compare" style={{ "--cols": cols }}>
              {panes.map((t) => (
                <button type="button" key={t.frame.id} className={cx("fr-pane", sel === t.frame.id && "is-current")} aria-pressed={sel === t.frame.id} onClick={() => pick(sel === t.frame.id ? null : t.frame.id)}>
                  <header><i className="fr-dot" style={{ background: colorCss(t.frame.color) }} /><strong>{t.frame.name}</strong>{(t.view || t.frame.kind === "rect") && <small>{t.view ? `${t.view.horizontal.toFixed(0)}° × ${t.view.vertical.toFixed(0)}°` : ratioText(t.aspect)}</small>}</header>
                  <span className="fr-pane__fit"><CropView src={src} through={t} /></span>
                </button>
              ))}
            </div> : <EmptyState icon="columns" title="Nothing to compare">Show at least one frame.</EmptyState>
          ) : (
            <Stage src={src} name={f.name} view={view} running={running} framing={framing ? {
              photo, draft, presets: bodies, look, mode, sel, pick, drawing, linked, rename, menu: (e, x) => frameMenu(e, x, acts),
              drawn: (r) => add(newFrame(newId("f"), doc.frames.length, { kind: "rect", w: Math.max(0.01, r.w), h: Math.max(0.01, r.h), cx: r.x + r.w / 2, cy: r.y + r.h / 2 })),
            } : null} />
          )}
      </Frame>
      {flow && <PresetFlow projectId={projectId} files={files} start={flow.start} onCreated={flow.done} onClose={() => setFlow(null)} />}
    </>
  );
}
