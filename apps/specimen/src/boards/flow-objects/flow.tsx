// A flow in a window of its own, with flow objects on its stage (#616, #631, #615). The window is the design system's
// `AppFrame`; the stage is the Studio's own `StagePane` on the drawing module, with a placed object as an object the
// surface shows itself (the module's `own`, as a board's placed file: one box, moved, turned and scaled as a whole);
// "Place a light", Layers and the inspector of a drawn object are the Studio's too. The lanes are the board's
// (`lanes.tsx`). Everything runs on a copy of the board's fake flow: placing, muting, solo, folding, removing, undo.
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Banner, Button, Confirm, ContextMenu, Dialog, EmptyState, FileBrowser, PropertyList, PropertyRow, PropertySection, Segmented, Select, Switch, TextInput, Toast, ToolbarSpacer,
  LockControl, SavedMark, cx, dragKind, dragThing, useDropTargets, type DockLayout, type DockPanel,
} from "@openclapper/design";
import { DrawInspector, DrawLayers, History, useDraw, useDrawView, type DrawMenuEntry, type P } from "@openclapper/draw";
import { fmtClock, fmtSeconds, STAGE_ASPECT, STAGE_COLS, STAGE_DRAW_COLOUR, type Flow, type FlowStage } from "@openclapper/ext-flows";
import type { DrawObject } from "@openclapper/model";
import { LightInspect, PlacePalette, placeLight, STAGE_CELL, STAGE_HINTS, STAGE_UNIT, StagePane, stagePaper, type StageSel } from "@studio/ext/flows/stage";
import { keyFor, tip } from "@studio/shortcuts";
import {
  count, deviceName, EMPTY_KEYS, fmtLength, GARAGE, INTERVIEW, MODEL_NAMES, NIGHT, OBJECTS, placed, placedId, PROJECT_NAME, trackOf, tracksOf, VAN,
  type Doc, type FlowDef, type FlowObject, type Kept, type ObjLight, type PTrack,
} from "./data";
import { FLOW_SLATE, Lanes, OBJECT_WORDS, type Words } from "./lanes";
import { ObjectArt, ObjectPicture, placedLights } from "./parts";

export interface FlowOpts {
  flow?: "night" | "garage" | "interview" | "van" | "empty";
  /** The stage shown above the lanes, and how high. */
  stage?: boolean; stageH?: number;
  /** The lights' name tags on the stage. */
  tags?: boolean;
  /** The object selected on the stage at the start. */
  select?: string;
  /** The left panel shown at the start: the docked Files panel, "Place a light" (with objects in variant B), or none. */
  left?: "files" | "place" | null;
  /** How an object gets onto the stage: from the docked Files panel (A), or from the Place panel (B). */
  from?: "files" | "panel";
  buttons?: "letters" | "icons"; groupMute?: boolean; graph?: boolean;
  folded?: string[]; muted?: string[]; solo?: string[];
  /** A track of the flow's own drives a device that a light of Car B has too. */
  conflict?: boolean;
  /** Car A lost its tail light, whose keyframes this flow keeps: shown as a line (A), not at all (B), or as its track greyed (C). */
  kept?: "line" | "none" | "ghost"; keptOpen?: boolean;
  /** Car A got a light after this flow was made. */
  fresh?: boolean;
  /** "Make an object of it": 1 the selection, 2 the name, 3 done. */
  make?: 1 | 2 | 3;
  /** A truck without lights stands on the stage. */
  bare?: boolean;
  /** Which flow drives the lights: this one, another one, another one that runs on the device; "ask": the question before taking over a playing flow. */
  driving?: "this" | "other" | "run" | "ask";
  /** Inside a window of the desktop frame: who drives is the desktop's. */
  onDrive?: () => void; playing?: boolean; other?: string;
  /** It plays from the start; the Properties panel is folded (two windows side by side). */
  plays?: boolean; slim?: boolean;
  /** The compositions board: another flow with other things on its stage, and what they are called there. */
  scene?: { def: FlowDef; objects: FlowObject[] }; words?: Words;
  /** Two tracks on one device: the upper one drives (this board's first proposal), or neither does until one is muted or gets another device (decided). */
  clash?: "upper" | "neither";
  /** The track selected in the lanes at the start. */
  track?: string;
}

const DEFS: Record<string, FlowDef> = { night: NIGHT, garage: GARAGE, interview: INTERVIEW, van: VAN, empty: { id: "empty", name: "Pier at dusk", durationMs: 30_000, doc: { tracks: [], drawn: [], lights: [], solo: [], kept: [] } } };
const OBJ = dragKind<string>("flow-object");
const ROOF: ObjLight = { id: "roof", name: "Roof", model: "aputure-mc", device: "mc-9", color: 5, x: 0.44, y: 0.5, rot: 0, mount: "ceiling" };
const VAN_PARTS = ["van-box", "van-cab", "van-door"], VAN_LIGHTS = ["van-key", "van-rear"];
const light = (o: DrawObject) => o.kind === "file";

/** The selected drawings and lights of a stage as a flow object, which takes their place; the lights' tracks keep their keyframes. */
function makeObject(doc: Doc, ids: string[], also: string[], name: string): { doc: Doc; object: FlowObject } {
  const parts = doc.drawn.filter((x) => ids.includes(x.id) && !light(x)), ls = doc.lights.filter((l) => also.includes(l.track));
  const pad = 0.03, xs = [...parts.flatMap((x) => [x.x, x.x + x.w]), ...ls.flatMap((l) => [l.x - pad, l.x + pad])], ys = [...parts.flatMap((x) => [x.y, x.y + x.h]), ...ls.flatMap((l) => [l.y - pad * STAGE_ASPECT, l.y + pad * STAGE_ASPECT])];
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, id = `made-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const object: FlowObject = {
    id, name, aspect: (w / h) * STAGE_ASPECT, cols: w * STAGE_COLS,
    objects: parts.map((x) => { const { group: _g, ...rest } = x; return { ...rest, x: (x.x - x0) / w, y: (x.y - y0) / h, w: x.w / w, h: x.h / h }; }),
    lights: ls.map((l) => { const t = doc.tracks.find((x) => x.id === l.track)!; return { id: l.track, name: t.name, model: t.model, device: t.device, color: t.color ?? 0, x: (l.x - x0) / w, y: (l.y - y0) / h, rot: l.rot, ...(l.mount ? { mount: l.mount } : {}), ...(l.angle ? { angle: l.angle } : {}) }; }),
  };
  const mine = doc.tracks.filter((t) => also.includes(t.id)).map((t) => ({ ...t, obj: id, light: t.id })), first = doc.tracks.findIndex((t) => also.includes(t.id)), rest = doc.tracks.filter((t) => !also.includes(t.id));
  const at = first < 0 ? rest.length : doc.tracks.slice(0, first).filter((t) => !also.includes(t.id)).length;
  return {
    object,
    doc: { ...doc, tracks: [...rest.slice(0, at), ...mine, ...rest.slice(at)], lights: doc.lights.filter((l) => !also.includes(l.track)), drawn: [...doc.drawn.filter((x) => !ids.includes(x.id)), { ...placed(object, x0, y0), id: placedId(id), w, h }] },
  };
}

/** The flow and the objects a frame starts with. */
function start(o: FlowOpts) {
  const def = o.scene?.def ?? DEFS[o.flow ?? "night"];
  let doc: Doc = { ...def.doc, solo: o.solo ?? [] }, objects = o.scene?.objects ?? OBJECTS, fresh: string[] = [];
  if (o.muted) doc = { ...doc, tracks: doc.tracks.map((t) => (o.muted!.includes(t.id) ? { ...t, muted: true } : t)) };
  if (o.conflict) doc = { ...doc, tracks: [...doc.tracks.slice(0, 2), { id: "fill", name: "Fill", model: "aputure-mc", device: "mc-5", color: 6, keyframes: [{ id: "start", at: 0, power: true, intensity: 0.5, kelvin: 4300, gm: 0 }, { id: "k1", at: 30_000, intensity: 0.2, fadeIn: "linear" }] }, ...doc.tracks.slice(2)], lights: [...doc.lights, { track: "fill", x: 0.86, y: 0.42, rot: 180 }] };
  if (o.kept) {
    const gone = doc.tracks.find((t) => t.id === trackOf("car-a", "tail"))!;
    objects = objects.map((x) => (x.id === "car-a" ? { ...x, lights: x.lights.filter((l) => l.id !== "tail") } : x));
    doc = { ...doc, tracks: doc.tracks.filter((t) => t !== gone), kept: [{ obj: "car-a", light: "tail", name: gone.name, model: gone.model, color: gone.color ?? 0, keyframes: gone.keyframes }] };
  }
  if (o.fresh) {
    objects = objects.map((x) => (x.id === "car-a" ? { ...x, lights: [...x.lights, ROOF] } : x));
    const last = doc.tracks.map((t) => t.obj).lastIndexOf("car-a"), id = trackOf("car-a", ROOF.id);
    doc = { ...doc, tracks: [...doc.tracks.slice(0, last + 1), { id, name: ROOF.name, model: ROOF.model, device: ROOF.device, color: ROOF.color, obj: "car-a", light: ROOF.id, keyframes: EMPTY_KEYS }, ...doc.tracks.slice(last + 1)] };
    fresh = [id];
  }
  if (o.bare) doc = { ...doc, drawn: [...doc.drawn, placed(objects.find((x) => x.id === "truck")!, 0.56, 0.64, 0, 0.8)] };
  let sel: StageSel = o.select ? { kind: "obj", ids: [placedId(o.select)] } : null, also: string[] = [];
  if (o.make === 1 || o.make === 2) { sel = { kind: "obj", ids: VAN_PARTS }; also = VAN_LIGHTS; }
  if (o.make === 3) { const made = makeObject(doc, VAN_PARTS, VAN_LIGHTS, "Van"); doc = made.doc; objects = [...objects, made.object]; sel = { kind: "obj", ids: [placedId(made.object.id)] }; }
  return { def, doc, objects, fresh, sel, also };
}

/** A flow's window. */
export function FlowWindow(o: FlowOpts) {
  const first = useRef<ReturnType<typeof start>>();
  const s0 = (first.current ??= start(o)), def = s0.def, w = o.words ?? OBJECT_WORDS, The = w.the.replace("the", "The"), thisOne = w.the.replace("the", "this");
  const [doc, setDoc] = useState(s0.doc), [objects, setObjects] = useState(s0.objects), [fresh, setFresh] = useState(s0.fresh);
  const [sel, setSel] = useState<StageSel>(s0.sel), [also, setAlso] = useState(s0.also), [pick, setPick] = useState<string | null>(o.track ?? null);
  const [folded, setFolded] = useState(o.folded ?? []), [keptOpen, setKeptOpen] = useState<string[]>(o.keptOpen ? ["car-a"] : []);
  const [playhead, setPlayhead] = useState(o.make ? 14_000 : 22_000), [playing, setPlaying] = useState(!!o.plays);
  const [tags, setTags] = useState(o.tags ?? false), [stageOn, setStageOn] = useState(o.stage ?? true);
  const [said, setSaid] = useState<{ text: string; undo?: boolean } | null>(o.make === 3 ? { text: "“Van” is a flow object now", undo: true } : o.fresh ? { text: "“Car A” has a new light: Roof" } : null);
  const [ask, setAsk] = useState<null | "make" | "remove" | "drive" | { forget: Kept }>(o.make === 2 ? "make" : o.driving === "ask" ? "drive" : null);
  const [name, setName] = useState("Van");
  const [own, setOwn] = useState<"this" | "other" | "run">(o.driving === "ask" ? "other" : o.driving ?? "this");
  const drives = o.onDrive ? o.driving === "this" : own === "this", runs = (o.onDrive ? o.driving : own) === "run", other = o.other ?? (def.id === "night" ? "Garage" : "Night drive");
  const [menu, setMenu] = useState<{ x: number; y: number; items: DrawMenuEntry[] } | null>(null);
  const [fq, setFq] = useState(""), [fsel, setFsel] = useState<string[]>([]), [fcur, setFcur] = useState<string | null>(null), [preview, setPreview] = useState(200);
  const from = o.from ?? "files";
  const panels0: DockLayout = { left: { tabs: from === "files" ? ["files", "place", "layers"] : ["place", "layers"], active: o.left ?? "place", collapsed: !o.left }, right: { tabs: ["props"], collapsed: !!o.slim } };
  const [layout, setLayout] = useState(panels0);
  const shift = useRef(false);
  const drops = useDropTargets();

  // One history of the whole flow, as in the Studio: a drag and a command are one step each.
  const now = useRef(doc), hist = useRef<History<Doc> | null>(null), history = (hist.current ??= new History<Doc>());
  const show = (d: Doc | undefined) => { if (d) { now.current = d; setDoc(d); } };
  // An object that left the stage takes its tracks along.
  const tidy = (d: Doc): Doc => { const on = new Set(d.drawn.filter(light).map((x) => x.file)); return d.tracks.every((t) => !t.obj || on.has(t.obj)) ? d : { ...d, tracks: d.tracks.filter((t) => !t.obj || on.has(t.obj)), solo: d.solo.filter((id) => d.tracks.some((t) => t.id === id && (!t.obj || on.has(t.obj)))) }; };
  const change = (fn: (d: Doc) => Doc) => { history.record(now.current); show(tidy(fn(now.current))); };
  const undo = () => show(history.undo(now.current)), redo = () => show(history.redo(now.current));

  const objectOf = (id: string | null | undefined) => objects.find((x) => x.id === id);
  const placedObjects = doc.drawn.filter(light).flatMap((x) => { const ob = objectOf(x.file); return ob ? [ob] : []; });
  // A device is driven by one track: of the unmuted tracks that name it, the first in the order.
  const waits = new Map<string, string>(), holder = new Map<string, string>();
  /** A track by a name no other has: with its group's, since two cars both have a "Headlight left". */
  const fullName = (t: PTrack) => (t.obj ? `${objects.find((x) => x.id === t.obj)?.name ?? ""} · ${t.name}` : t.name);
  /** With "neither": the other track on the device. */
  const rival = new Map<string, PTrack>();
  if (o.clash === "neither") {
    for (const t of doc.tracks) { if (!t.device || t.muted) continue; const other = doc.tracks.find((x) => x.id !== t.id && !x.muted && x.device === t.device); if (other) { waits.set(t.id, fullName(other)); rival.set(t.id, other); } }
  } else for (const t of doc.tracks) { if (!t.device || t.muted) continue; const by = holder.get(t.device); if (by) waits.set(t.id, by); else holder.set(t.device, t.name); }
  const soloOn = doc.solo.length > 0, driven = (t: PTrack) => !t.muted && (!soloOn || doc.solo.includes(t.id)) && !waits.has(t.id);
  const stage: FlowStage = { id: "s1", name: "Stage 1", aspect: STAGE_ASPECT, objects: doc.drawn, lights: [...doc.lights, ...placedLights(doc.drawn, doc.tracks, objects)] };
  const flow: Flow = { id: def.id, name: def.name, durationMs: def.durationMs, loop: false, tracks: doc.tracks.map((t) => ({ ...t, muted: !driven(t) })), updatedAt: "" };
  const ownFlow: Flow = { ...flow, tracks: flow.tracks.filter((t) => !(t as PTrack).obj) };
  const changeStage = (fn: (s: FlowStage) => FlowStage) => change((d) => { const n = fn({ ...stage, objects: d.drawn, lights: [...d.lights, ...placedLights(d.drawn, d.tracks, objects)] }); return { ...d, drawn: n.objects, lights: n.lights.filter((l) => d.tracks.some((t) => t.id === l.track && !t.obj)) }; });

  // One selection: on the stage or in the lanes. A light of an object selects its object; Shift with a light of the flow's own adds it to selected drawings.
  const pickOnStage = (s: StageSel) => {
    if (s?.kind === "light") {
      const t = doc.tracks.find((x) => x.id === s.track);
      if (t?.obj) { setSel({ kind: "obj", ids: [placedId(t.obj)] }); setAlso([]); setPick(null); return; }
      if (shift.current && sel?.kind === "obj" && sel.ids.length) { setAlso((a) => (a.includes(s.track) ? a.filter((x) => x !== s.track) : [...a, s.track])); return; }
    }
    if (s) setPick(null);
    if (!(s?.kind === "obj" && shift.current)) setAlso([]);
    setSel(s);
  };
  const steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => show(history.cancel()) };
  const say = (text: string) => setSaid({ text });
  const open = (id: string | null | undefined) => say(`“${objectOf(id)?.name ?? The}” opens in its own window`);
  const draw = useDraw({
    objects: doc.drawn, onObjects: (drawn) => change((d) => ({ ...d, drawn })), steps, paper: stagePaper(stage), unit: STAGE_UNIT, readonly: false,
    selection: sel?.kind === "obj" ? sel.ids : [], onSelect: (ids) => pickOnStage(ids.length ? { kind: "obj", ids } : null),
    grid: STAGE_CELL, lines: () => ({ xs: stage.lights.map((l) => l.x), ys: stage.lights.map((l) => l.y) }),
    theme: "dark", hint: (h) => keyFor("flows", STAGE_HINTS[h]), start: { stroke: STAGE_DRAW_COLOUR }, menu: (e, items) => setMenu({ x: e.clientX, y: e.clientY, items }),
    own: {
      view: (x) => { const ob = objectOf(x.file); return ob ? <><ObjectArt o={ob} /><span className="fob-at__name"><AppIcon {...w.slate} size={14} />{ob.name}</span></> : null; },
      name: (x) => objectOf(x.file)?.name ?? "Missing file", icon: () => <AppIcon {...w.slate} size={16} />, open: (x) => open(x.file),
      menu: (objs) => (objs.length === 1 ? [{ id: "open-object", label: `Open ${w.the}`, icon: "external", run: () => open(objs[0].file) }, { id: "remove-object", label: "Remove from the flow…", icon: "close", run: () => setAsk("remove") }, { separator: true }] : []),
    },
  });
  const view = useDrawView({ abort: () => draw.abort() });

  // Playing moves the playhead; who is not driving plays on its stage only.
  useEffect(() => {
    if (!playing) return;
    let h = 0, last = performance.now();
    const step = (t: number) => { setPlayhead((p) => { const n = p + (t - last); last = t; return n >= def.durationMs ? 0 : n; }); h = requestAnimationFrame(step); };
    h = requestAnimationFrame(step);
    return () => cancelAnimationFrame(h);
  }, [playing]);

  const one = sel?.kind === "obj" && sel.ids.length === 1 ? doc.drawn.find((x) => x.id === sel.ids[0] && light(x)) : undefined, chosen = one ? objectOf(one.file) : undefined;
  const place = (id: string, at?: P) => {
    const ob = objectOf(id);
    if (!ob) return;
    if (doc.drawn.some((x) => light(x) && x.file === id)) { setSel({ kind: "obj", ids: [placedId(id)] }); say(`“${ob.name}” is in this flow already`); return; }
    const box = placed(ob, 0, 0), x = Math.min(1 - box.w, Math.max(0, (at?.[0] ?? 0.5) - box.w / 2)), y = Math.min(1 - box.h, Math.max(0, (at?.[1] ?? 0.5) - box.h / 2));
    change((d) => ({ ...d, drawn: [...d.drawn, { ...box, x, y }], tracks: [...d.tracks, ...tracksOf(ob).map((t) => ({ ...t, keyframes: EMPTY_KEYS }))] }));
    draw.setTool("select"); setStageOn(true); setPick(null); setSel({ kind: "obj", ids: [placedId(id)] });
    const clash = ob.lights.filter((l) => l.device && doc.tracks.some((t) => !t.muted && t.device === l.device));
    say(clash.length ? `“${ob.name}” placed. ${count(clash.length, "light")} of it ${clash.length === 1 ? "has" : "have"} a device this flow drives already` : `“${ob.name}” placed: ${ob.lights.length ? count(ob.lights.length, "track") : "it has no lights"}`);
  };
  const removeChosen = () => { if (!one) return; change((d) => ({ ...d, drawn: d.drawn.filter((x) => x.id !== one.id), kept: d.kept.filter((k) => k.obj !== one.file) })); setSel(null); setAsk(null); setSaid({ text: `“${chosen?.name}” removed from the flow`, undo: true }); };
  const mute = (ids: string[], muted: boolean) => { change((d) => ({ ...d, tracks: d.tracks.map((t) => { if (!ids.includes(t.id)) return t; const { muted: _m, ...rest } = t; return muted ? { ...rest, muted: true } : rest; }) })); setFresh((f) => f.filter((id) => !ids.includes(id))); };
  const solo = (id: string) => change((d) => ({ ...d, solo: d.solo.includes(id) ? d.solo.filter((x) => x !== id) : [...d.solo, id] }));
  const make = () => {
    if (sel?.kind !== "obj") return;
    const made = makeObject(now.current, sel.ids, also, name.trim() || "Flow object");
    setObjects((all) => [...all, made.object]); history.record(now.current); show(made.doc);
    setSel({ kind: "obj", ids: [placedId(made.object.id)] }); setAlso([]); setAsk(null); setSaid({ text: `“${made.object.name}” is a flow object now`, undo: true });
  };
  const keys = (e: KeyboardEvent) => {
    if ((e.target as Element).closest("input, textarea, [contenteditable]")) return;
    if (e.key === "Delete" || e.key === "Backspace") { if (one) setAsk("remove"); else draw.keys.remove(e); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  };

  // ── Properties ─────────────────────────────────────────────────────────────────────────────────────────────────
  const picked = pick ? doc.tracks.find((t) => t.id === pick) : undefined;
  const drawnSel = sel?.kind === "obj" && !one ? doc.drawn.filter((x) => sel.ids.includes(x.id) && !light(x)) : [];
  const mixed = sel?.kind === "obj" && sel.ids.some((id) => doc.drawn.some((x) => x.id === id && light(x))) && sel.ids.length > 1;
  let props: JSX.Element;
  if (one && chosen) {
    const mine = doc.tracks.filter((t) => t.obj === chosen.id), kept = doc.kept.filter((k) => k.obj === chosen.id), size = Math.round((one.w / (chosen.cols / STAGE_COLS)) * 100);
    props = (
      <div className="fob-insp">
        <div className="fob-insp__art"><ObjectPicture o={chosen} /></div>
        <strong className="fob-insp__name"><AppIcon {...w.slate} size={20} />{chosen.name}</strong>
        <PropertyList>
          <PropertySection title="In this flow">
            <PropertyRow label="Tracks" value={mine.length ? `${mine.length} · ${mine.filter((t) => !t.muted).length} driven · ${mine.filter((t) => t.muted).length} muted` : `None: ${w.the} has no lights`} />
            <PropertyRow label="Size" value={`${(one.w * STAGE_COLS).toFixed(1)} × ${((one.h * STAGE_COLS) / STAGE_ASPECT).toFixed(1)} squares · ${size} %`} />
            <PropertyRow label="Turned" value={`${Math.round(one.rot ?? 0)}°`} />
            {o.kept === "none" && kept.length > 0 && <PropertyRow label="Kept">
              <span className="fob-kept-row">Keyframes of {count(kept.length, "removed light")}: {kept.map((k) => k.name).join(", ")}<Button size="sm" variant="quiet" icon="trash" onClick={() => setAsk({ forget: kept[0] })}>Delete them…</Button></span>
            </PropertyRow>}
          </PropertySection>
          <PropertySection title="Lights">
            {chosen.lights.map((l) => <PropertyRow key={l.id} label={<span className="fob-dot" style={{ "--track-c": `var(--cat-${l.color + 1})` }}>{l.name}</span>} value={`${deviceName(l.device) ?? "No device"} · ${MODEL_NAMES[l.model]}`} />)}
            {!chosen.lights.length && <p className="fl-note fob-pad">No lights on {thisOne}.</p>}
          </PropertySection>
        </PropertyList>
        <p className="fl-note fob-pad">Its drawing, lights and devices are changed in {w.the}, for every flow that uses it.</p>
        <div className="fob-insp__acts">
          <Button size="sm" icon="external" onClick={() => open(chosen.id)}>Open {w.the}</Button>
          <Button size="sm" variant="quiet" icon="close" onClick={() => setAsk("remove")}>Remove from the flow…</Button>
        </div>
      </div>
    );
  } else if (sel?.kind === "light") {
    props = <LightInspect flow={flow} stage={stage} track={sel.track} t={playhead} editing onLight={(fn) => changeStage((s) => ({ ...s, lights: s.lights.map((l) => (l.track === sel.track ? fn(l) : l)) }))} onShowTrack={() => { setPick(sel.track); setSel(null); }} onRemove={() => { changeStage((s) => ({ ...s, lights: s.lights.filter((l) => l.track !== sel.track) })); setSel(null); }} />;
  } else if (sel?.kind === "obj") {
    const ls = also.map((id) => doc.tracks.find((t) => t.id === id)).filter((t): t is PTrack => !!t);
    props = (
      <div className="fob-insp">
        {drawnSel.length > 0 && !mixed && <div className="fob-make">
          <strong>{count(drawnSel.length, "drawing")}{ls.length > 0 && <> and {count(ls.length, "light")}</>} selected</strong>
          {ls.map((t) => <span key={t.id} className="fob-dot" style={{ "--track-c": `var(--cat-${(t.color ?? 0) + 1})` }}>{t.name}<small>{deviceName(t.device) ?? "No device"}</small></span>)}
          <Button size="sm" variant="primary" icon="light-fixture" onClick={() => setAsk("make")}>Make an object of it…</Button>
        </div>}
        {mixed && <p className="fl-note fob-pad">A flow object in the selection: it cannot go into another object.</p>}
        <PropertyList><DrawInspector draw={draw} /></PropertyList>
      </div>
    );
  } else if (picked) {
    const ob = objectOf(picked.obj), by = waits.get(picked.id);
    props = (
      <div className="fob-insp">
        <strong className="fob-insp__name"><span className="fob-dot" style={{ "--track-c": `var(--cat-${(picked.color ?? 0) + 1})` }}>{picked.name}</span></strong>
        <PropertyList>
          <PropertySection title="Track">
            {ob && <PropertyRow label="Of"><span className="fob-of"><AppIcon {...w.slate} size={16} />{ob.name}</span></PropertyRow>}
            <PropertyRow label="Model" value={MODEL_NAMES[picked.model]} />
            <PropertyRow label="Device" value={deviceName(picked.device) ?? "None"} />
            <PropertyRow label="Mute"><Switch checked={!!picked.muted} onChange={(on: boolean) => mute([picked.id], on)} aria-label="Mute" /></PropertyRow>
            <PropertyRow label="Solo"><Switch checked={doc.solo.includes(picked.id)} onChange={() => solo(picked.id)} aria-label="Solo" /></PropertyRow>
          </PropertySection>
        </PropertyList>
        {by && rival.has(picked.id) && <Banner tone="warning" icon="warning" title={`Two tracks are on ${deviceName(picked.device)}`}>The other is “{by}”. Neither is driven until one is muted or gets another device.</Banner>}
        {by && rival.has(picked.id) && <div className="fob-insp__acts"><Button size="sm" onClick={() => mute([picked.id], true)}>Mute this track</Button><Button size="sm" onClick={() => mute([rival.get(picked.id)!.id], true)}>Mute the other</Button></div>}
        {by && !rival.has(picked.id) && <Banner tone="warning" icon="warning" title={`${deviceName(picked.device)} is driven by “${by}”`} action={<Button size="sm" onClick={() => mute([doc.tracks.find((t) => t.name === by)!.id], true)}>Mute “{by}”</Button>}>A device is driven by one track of a flow. This track is not driven until the other is muted or gets another device.</Banner>}
        {ob && <p className="fl-note fob-pad">Name, model, device and colour are {w.the}’s.</p>}
        {ob && <div className="fob-insp__acts"><Button size="sm" icon="external" onClick={() => open(ob.id)}>Open {w.the}</Button></div>}
      </div>
    );
  } else {
    props = (
      <PropertyList>
        <PropertySection title="Flow">
          <PropertyRow label="Length" value={fmtLength(def.durationMs)} />
          <PropertyRow label="Tracks" value={`${doc.tracks.length} · ${doc.tracks.filter(driven).length} driven`} />
          <PropertyRow label={w.Many} value={placedObjects.length ? placedObjects.map((x) => x.name).join(", ") : "None"} />
          <PropertyRow label="Loop"><Switch checked={false} aria-label="Loop" /></PropertyRow>
        </PropertySection>
      </PropertyList>
    );
  }

  // ── The left panels ────────────────────────────────────────────────────────────────────────────────────────────
  const on = (id: string) => doc.drawn.some((x) => light(x) && x.file === id);
  const dragObject = (id: string) => (e: PointerEvent) => { if (!on(id)) dragThing(e, () => OBJ.of(id, { icon: <AppIcon {...w.slate} size={20} />, name: objectOf(id)!.name })); };
  const listed = objects.filter((x) => x.name.toLowerCase().includes(fq.toLowerCase()));
  const files = (
    <FileBrowser frame={{ kind: "panel", places: false, onPlaces: () => {}, previewSize: preview, onPreviewSize: setPreview }}
      tools={<><TextInput size="sm" className="fob-search" placeholder={`Search ${w.many}`} value={fq} onInput={(e) => setFq(e.currentTarget.value)} /></>}
      path={{ items: [{ id: "project", label: PROJECT_NAME }, { id: "objects", label: w.Many }] }}
      inspector={null} status={<>{count(listed.length, w.one)} · {placedObjects.length} in this flow</>}
      view="cards" sections={[{ id: "all", ids: listed.map((x) => x.id) }]}
      list={{ columns: [{ key: "name", label: "Name" }] }} row={(id) => ({ name: objectOf(id)!.name })}
      card={(id) => { const ob = objectOf(id)!; return { name: ob.name, meta: on(id) ? "In this flow" : count(ob.lights.length, "light"), art: <ObjectPicture o={ob} />, picture: true, badge: <AppIcon {...w.slate} size={28} />, className: cx(on(id) && "fob-card--on") }; }}
      empty={<EmptyState icon="light-fixture" title={`No ${w.many}`} />}
      selected={fsel} onSelect={setFsel} cursor={fcur} onCursor={setFcur} onOpen={(id) => open(id)}
      item={(id) => ({ onPointerDown: dragObject(id) }) as JSX.HTMLAttributes<HTMLElement>} />
  );
  const placePanel = <>
    <PlacePalette flow={ownFlow} stage={stage} editing at={draw.at} onPlace={(track, at) => { changeStage((s) => placeLight(s, track, at)); setStageOn(true); setSel({ kind: "light", track }); }} onLocate={(track) => setSel({ kind: "light", track })} />
    {from === "panel" && <>
      <h4 className="fob-palhead">{w.Many}</h4>
      <ul className="fl-pal fob-pal">
        {objects.map((ob) => (
          <li key={ob.id} className={cx(on(ob.id) ? "is-placed" : "can-drag")} onPointerDown={dragObject(ob.id)} title={on(ob.id) ? undefined : "Drag onto the stage"}>
            <span className="fob-pal__art"><ObjectPicture o={ob} /></span>
            <span className="fl-pal__txt"><b>{ob.name}</b><small>{on(ob.id) ? "On Stage 1" : count(ob.lights.length, "light")}</small></span>
            {on(ob.id) ? <Button size="sm" variant="quiet" icon="crosshair" label="Show it on the stage" onClick={() => setSel({ kind: "obj", ids: [placedId(ob.id)] })} /> : <Button size="sm" onClick={() => place(ob.id)}>Place</Button>}
          </li>
        ))}
      </ul>
    </>}
  </>;
  const panels: DockPanel[] = [
    ...(from === "files" ? [{ id: "files", title: "Files", icon: "folder" as const, body: files }] : []),
    { id: "place", title: from === "panel" ? "Place" : "Place a light", icon: "light-fixture", actions: <small className="fl-st__count">{stage.lights.length} lights{from === "panel" && <> · {count(placedObjects.length, "object")}</>} placed</small>, body: placePanel },
    { id: "layers", title: "Layers", icon: "layers", body: <PropertyList><DrawLayers draw={draw} /></PropertyList> },
    { id: "props", title: "Properties", icon: "info", body: props },
  ];

  const names = doc.solo.map((id) => doc.tracks.find((t) => t.id === id)?.name).filter(Boolean);
  const drivePill = runs ? <span className="fob-drive"><i />“{other}” runs on the tablet</span>
    : drives ? <span className="fob-drive is-on" title="Live, Play, Passive and Run on device of this flow reach the lights"><i />Drives the lights</span>
      : <><span className="fob-drive"><i />“{other}” drives the lights</span><Button size="sm" icon="antenna" onClick={() => (o.playing || o.driving === "ask" ? setAsk("drive") : o.onDrive ? o.onDrive() : setOwn("this"))}>Drive from here</Button></>;
  return (
    <div className="fob-win" onKeyDown={keys} onPointerDownCapture={(e) => { shift.current = e.shiftKey; }}>
      <AppFrame slate={FLOW_SLATE} name={def.name} onRename={() => {}}
        lock={<LockControl what="flow" editing by={null} onStop={() => {}} />} saved={<SavedMark state="saved" />}
        tools={drivePill}
        menu={[{ id: "dup", label: "Duplicate", icon: "copy", run: () => {} }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => {} }]}
        second={<>
          <Segmented label="Click on a lane" value="select" options={[{ value: "select", icon: "cursor", title: tip("Select", "flows", "selectMode") }, { value: "insert", icon: "plus", title: tip("Insert", "flows", "insertMode") }]} />
          <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "flows", "undo")} disabled={!history.canUndo} onClick={undo} />
          <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "flows", "redo")} disabled={!history.canRedo} onClick={redo} />
          <Switch checked={drives} disabled={!drives}>Live</Switch>
          <Button size="sm" variant="quiet" icon="moon" disabled={!drives} label="Passive: put this flow's lights to 0" />
          <Button size="sm" variant={stageOn ? "secondary" : "quiet"} selected={stageOn} icon="frame" label={tip(stageOn ? "Hide the stage" : "Show the stage", "flows", "stageToggle")} onClick={() => setStageOn(!stageOn)} />
          <Button size="sm" variant={tags ? "secondary" : "quiet"} selected={tags} icon="tag" label="Light labels on the stage" onClick={() => setTags(!tags)} />
          <ToolbarSpacer />
          <span className="fl-time">{fmtClock(playhead)} / {fmtSeconds(def.durationMs)}</span>
          <Button size="sm" variant="quiet" icon="skip-back" label="To the start" onClick={() => { setPlaying(false); setPlayhead(0); }} />
          <Button size="sm" variant="secondary" icon="mobile" disabled={!drives} title={drives ? "Run on the device from the start" : `“${other}” drives the lights`}>Run on device</Button>
          <Button size="sm" variant={playing ? "secondary" : "primary"} icon={playing ? "stop" : "play"} title={drives ? tip("Play from the playhead", "flows", "play") : `${tip("Play from the playhead", "flows", "play")}: on the stage only`} onClick={() => setPlaying(!playing)}>{playing ? "Stop" : drives ? "Play" : "Play on the stage"}</Button>
        </>}
        dock={{ panels, layout, onLayoutChange: setLayout, oneSide: 620, zoneSizes: { left: from === "files" ? 380 : 300, right: 300 }, onReset: () => setLayout(panels0) }}
        status={<>{count(doc.tracks.length, "track")} · {count(placedObjects.length, w.one)} · {count(doc.tracks.reduce((n, t) => n + t.keyframes.length, 0), "keyframe")}{soloOn && <> · {doc.solo.length} soloed</>}{playing && <> · playing{!drives && " on the stage"}</>}</>}>
        <div className="fl-stage fob-mid">
          {runs && <div className="fl-running"><Banner tone="info" icon="mobile" title={`Running on the tablet: ${other}`} action={<Button size="sm" icon="stop" onClick={() => setOwn("other")}>Stop</Button>}>Play and Live are off while the tablet runs a flow.</Banner></div>}
          {soloOn && <div className="fl-running"><Banner tone="warning" icon="focus" title="Solo is on" action={<Button size="sm" onClick={() => change((d) => ({ ...d, solo: [] }))}>Clear solo</Button>}>
            {names.length <= 3 ? `Only ${names.map((n) => `“${n}”`).join(names.length === 2 ? " and " : ", ")} ${names.length === 1 ? "is" : "are"} driven.` : `Only ${names.length} of ${doc.tracks.length} tracks are driven.`} The other lights of this flow are dark.
          </Banner></div>}
          {stageOn && <>
            <div className={cx("fob-stagewrap", drops.over === "stage" && "is-drop", !tags && "is-untagged")} {...drops.target("stage", { accepts: (d) => !!OBJ.in(d), onDrop: (d, e) => place(OBJ.in(d)!, draw.at(e)) })}>
              <StagePane tags={tags} deviceName={(id) => deviceName(id)} flow={flow} stage={stage} picker={<span className="fl-st__pick"><b className="fl-st__title">Stage 1</b></span>} t={playhead} editing draw={draw} view={view} sel={sel} onSel={pickOnStage}
                marked={pick} flash={null} height={o.stageH ?? 400} photos={[]} onChange={changeStage} />
            </div>
            <div className="fl-split" role="separator" aria-orientation="horizontal" />
          </>}
          <div className="fl-scroll">
            <Lanes tracks={doc.tracks} placed={placedObjects} durationMs={def.durationMs} playhead={playhead} onSeek={(t) => { setPlaying(false); setPlayhead(t); }}
              solo={doc.solo} folded={folded} waits={waits} words={w} waitsSays={o.clash === "neither" ? (device, other) => `${device} is also on “${other}”: neither is driven` : undefined} fresh={fresh} buttons={o.buttons ?? "letters"} groupMute={o.groupMute ?? true} graph={!!o.graph}
              kept={doc.kept} keptAs={o.kept ?? "line"} keptOpen={keptOpen} onKeptOpen={(id) => setKeptOpen((k) => (k.includes(id) ? k.filter((x) => x !== id) : [...k, id]))} onForget={(k) => setAsk({ forget: k })}
              picked={pick} marked={chosen?.id ?? null}
              onPick={(id) => { setSel(null); setAlso([]); setPick(id); }} onPickObject={(id) => { setPick(null); setStageOn(true); setSel({ kind: "obj", ids: [placedId(id)] }); }} onOpen={open}
              onMute={mute} onSolo={solo} onFold={(id) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))}
              onTrack={(id, fn) => change((d) => ({ ...d, tracks: d.tracks.map((t) => (t.id === id ? fn(t) : t)) }))} onRemoveTrack={(id) => change((d) => ({ ...d, tracks: d.tracks.filter((t) => t.id !== id), lights: d.lights.filter((l) => l.track !== id), solo: d.solo.filter((x) => x !== id) }))} />
            <div className="fl-add"><Select size="sm" aria-label="Add a track" value="" options={[{ value: "", label: "Add a track…" }, ...Object.entries(MODEL_NAMES).map(([value, label]) => ({ value, label }))]} /></div>
          </div>
          {said && <div className="fob-toast"><Toast tone={said.undo ? "success" : "info"} action={said.undo ? { label: "Undo", onClick: () => { undo(); setSaid(null); setSel(null); } } : undefined} onDismiss={() => setSaid(null)}>{said.text}</Toast></div>}
        </div>
      </AppFrame>
      {/* The lights that go into the object with the selected drawings: ringed like a selected light. */}
      {also.length > 0 && <style>{also.map((id) => `.fob-win [data-light="${id}"] > circle:last-child { stroke: ${"#82A4FF"}; stroke-width: 1.5; stroke-dasharray: 5 4; }`).join("\n")}</style>}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} onSelect={(id) => { setMenu(null); menu.items.forEach((i) => { if ("id" in i && i.id === id) i.run(); }); }} style={{ position: "fixed", left: menu.x, top: menu.y }} />}
      {ask === "make" && sel?.kind === "obj" && (
        <Dialog title="Make an object of it" onClose={() => setAsk(null)} footer={<><Button variant="quiet" onClick={() => setAsk(null)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={make}>Make</Button></>}>
          <div className="fob-dlg">
            <label className="hw-ctl"><small>Name</small><TextInput value={name} maxLength={120} onInput={(e) => setName(e.currentTarget.value)} /></label>
            <p className="fl-note">{count(drawnSel.length, "drawing")}{also.length > 0 && <> and {count(also.length, "light")}</>} leave this stage and become a flow object, which takes their place here. {also.length > 0 ? `The ${also.length === 1 ? "light’s track keeps its" : "lights’ tracks keep their"} keyframes in this flow. ` : ""}From then on the drawing, the lights and their devices are changed in the object.</p>
          </div>
        </Dialog>
      )}
      {ask === "remove" && chosen && <Confirm title={`Remove “${chosen.name}” from this flow?`} message={`Its ${count(doc.tracks.filter((t) => t.obj === chosen.id).length, "track")} and their keyframes go with it. The object itself stays.`} confirmLabel="Remove" danger onConfirm={removeChosen} onCancel={() => setAsk(null)} />}
      {ask === "drive" && <Confirm title={`Drive the lights from “${def.name}”?`} message={`“${other}” is playing and stops. The lights go to what “${def.name}” says at its playhead.`} confirmLabel="Drive from here" onConfirm={() => { setAsk(null); if (o.onDrive) o.onDrive(); else setOwn("this"); }} onCancel={() => setAsk(null)} />}
      {ask && typeof ask === "object" && <Confirm title={`Delete the keyframes of “${ask.forget.name}”?`} message={`${count(ask.forget.keyframes.length, "keyframe")} this flow kept for a light that “${objectOf(ask.forget.obj)?.name}” no longer has. Putting the light back then starts with an empty track.`} confirmLabel="Delete" danger
        onConfirm={() => { const k = ask.forget; change((d) => ({ ...d, kept: d.kept.filter((x) => x !== k && !(x.obj === k.obj && x.light === k.light)) })); setAsk(null); }} onCancel={() => setAsk(null)} />}
    </div>
  );
}

/** A frame's component for a flow window with these options. */
export const flowWindow = (o: FlowOpts = {}) => () => <FlowWindow {...o} />;
