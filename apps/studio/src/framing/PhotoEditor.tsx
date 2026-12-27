// The Photo app's window (docs/features/media.md): the photo, large, with zoom; and its framing mode, where cameras,
// lenses and aspect ratios are tried on it as frames that stay on the photo. The app gives it the photo and the way
// to the next one; the phone's web view mounts it alone (embed.tsx).
import { useEffect, useRef, useState } from "preact/hooks";
import { AppFrame, Button, colorCss, cx, DropdownMenu, dockShow, EmptyState, PropertyList, SavedMark, Segmented, ToolbarSpacer, type DockSheets, type FrameMenuItem } from "@openclapper/design";
import { newId } from "@openclapper/draw";
import { focalsOf, framesOf, keepOnPhoto, photoAspect, TAKEN, type PhotoFrame, type PresetBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { sketchFromPhoto } from "../fileOps";
import * as store from "../files";
import { toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { imageUrl } from "../media";
import { presetsIn } from "../optics";
import { useEditorPanels, usePanels } from "../panels";
import { PhotoFactsSections } from "../photoParts";
import { PresetFlow, type draftOf } from "../PresetFlow";
import { tip } from "../shortcuts";
import { centreAll, changed, copyOf, newFrame, type Photo } from "./edit";
import { usePhotoFrames } from "./frames";
import { addMenu, FrameProperties, frameMenu, FramesPanel, type FrameActs } from "./FramesPanel";
import { CropView, Stage, stageOf, type ViewMode } from "./Stage";
import { usePhotoView } from "./usePhotoView";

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
  const [mode, setMode] = useState<ViewMode>("outline");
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
  const download = () => { const a = document.createElement("a"); a.href = imageUrl(f.id, "original"); a.download = f.name; a.click(); };
  const facts = <div className="st-info"><PropertyList>{cur ? <FrameProperties key={cur.id} photo={photo} f={cur} presets={presets} acts={acts} draft={draft} /> : <PhotoFactsSections f={f} map={map} frames={framing ? null : { list: frames, open: () => onFraming(true) }} />}</PropertyList></div>;
  const panes = look.all, cols = Math.ceil(Math.sqrt(panes.length));
  const covers = cur && look.all.find((t) => t.frame.id === cur.id);
  return (
    <>
      <AppFrame hosted={hosted} slate={fileSlate(f)} name={f.name} file={f.id} onRename={hosted ? undefined : (to) => store.rename(f, to).catch(toastError)}
        saved={framing || draft.state !== "saved" ? <SavedMark state={draft.state} /> : undefined}
        tools={(
          <>
            {list && <><Button size="sm" variant="quiet" icon="chevron-left" label={tip("Previous photo", "photo", "prev")} disabled={list.at <= 0} onClick={() => list.step(-1)} />
              <Button size="sm" variant="quiet" icon="chevron-right" label={tip("Next photo", "photo", "next")} disabled={list.at < 0 || list.at >= list.count - 1} onClick={() => list.step(1)} /></>}
            {src && !comparing && hosted && <Button size="sm" variant="quiet" icon="zoom-out" aria-label="Fit the photo" title="Fit the photo" onClick={view.reset}><span className="oc-num">{Math.round(view.scale * 100)} %</span></Button>}
            {src && !comparing && !hosted && <span className="dr-zoomer">
              <Button size="sm" variant="quiet" icon="minus" label={tip("Zoom out", "photo", "zoomOut")} onClick={view.zoomOut} />
              <button type="button" className="dr-zoomer__now" title={tip("Fit the photo", "photo", "fit")} onClick={view.reset}>{Math.round(view.scale * 100)} %</button>
              <Button size="sm" variant="quiet" icon="plus" label={tip("Zoom in", "photo", "zoomIn")} onClick={view.zoomIn} />
              <Button size="sm" variant="quiet" title={tip("100 %", "photo", "full")} onClick={() => view.full()}>1:1</Button>
            </span>}
          </>
        )}
        views={hosted ? undefined : <Segmented label="Mode" value={framing ? "framing" : "photo"} onChange={(v) => onFraming(v === "framing")} options={[{ value: "photo", label: "Photo", icon: "image" }, { value: "framing", label: "Framing", icon: "frame", title: tip("Framing", "photo", "framing") }]} />}
        action={hosted || framing ? undefined : <Button size="sm" icon="brush" onClick={() => void sketchFromPhoto(f, map)}>Make a sketch</Button>}
        menu={hosted ? [] : [...(framing ? [{ id: "sketch", label: "Make a sketch", icon: "brush", run: () => void sketchFromPhoto(f, map) } as FrameMenuItem] : []), { id: "download", label: "Download the original", icon: "download", disabled: !p.stored.original, run: download }]}
        second={framing ? (
          <>
            <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "framing", "undo")} disabled={!draft.canUndo} onClick={() => draft.undo()} />
            <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "framing", "redo")} disabled={!draft.canRedo} onClick={() => draft.redo()} />
            <DropdownMenu size="sm" icon="plus" label="Frame" items={addMenu(photo, presets)} onSelect={acts.add} />
            {drawing && <span className="oc-meta">Drag a rectangle on the photo</span>}
            <ToolbarSpacer />
            <Button size="sm" variant="quiet" icon="columns" selected={compare} aria-pressed={compare} title={tip("Compare", "framing", "compare")} disabled={!compare && look.all.length < 2} onClick={() => setCompare(!compare)}>Compare</Button>
            {!comparing && <Segmented label="View mode" value={mode} onChange={(v) => { setMode(v as ViewMode); setDrawing(false); }} options={MODES} />}
          </>
        ) : undefined}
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
                  <header><i className="fr-dot" style={{ background: colorCss(t.frame.color) }} /><strong>{t.frame.name}</strong>{(t.view || t.frame.kind === "rect") && <small>{t.view ? `${t.view.horizontal.toFixed(0)}° × ${t.view.vertical.toFixed(0)}°` : `${Number(t.aspect.toFixed(2))}:1`}</small>}</header>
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
      </AppFrame>
      {flow && <PresetFlow projectId={projectId} files={files} start={flow.start} onCreated={flow.done} onClose={() => setFlow(null)} />}
    </>
  );
}
