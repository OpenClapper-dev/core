// The Flows app (docs/features/flows.md, docs/rewrite/ux-6-devices.md): one window per flow, and without one the start
// screen (#615). Its stage and its tracks are in the middle, what is chosen in them in Properties. One person edits a
// flow at a time (the edit lock); the others watch. One flow of the page drives the lights (driving.ts): it plays through
// the phone that holds the connections, or runs on that phone itself.
import "../hardware/hardware.css";
import "./flows.css";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  BAR_GAP, Banner, Button, Dialog, DropdownMenu, EmptyState, Icon, LockControl, NumberInput, PropertyLine, PropertyList, PropertyRow, PropertySection, SavedMark, Select, Spinner, Switch,
  cx, dockShow, useDropTargets, type Command, type CommandMenu, type Dragged, type IconName, type DockLayout, type DockPanel, type SavedState,
} from "@openclapper/design";
import { DrawInspector, DrawLayers, freeOf, History, newId as newDrawId, toEdit, toStore, useDraw, useDrawView, type Steps } from "@openclapper/draw";
import { detached, roomOf, seated } from "@openclapper/model";
import { CATALOGUE, fixtureKind, groupsGlance, modelOf, type HardwareBody } from "@openclapper/ext-hardware";
import { groupPlace, groupsForComposition, ownGroups, type CompGroup, adopt, changeLive, detachPlaced, driven, flowClaim, flowRefs, FLOW_TRACKS_MAX, handOver, isLit, LIGHTS_PART, lightsForComposition, liveBody, muteAll, placedIn, placedLights, programmed, tracksFrom, type CompLight, addKeyframe as addKeyframeTo, batchOffer, shiftIntensity, silences, widgetState, copyStage, resizeStage, emptyStage, nextStageName, setLock, stageOf, STAGES_MAX, STAGE_DRAW_COLOUR, STAGE_NAME_MAX, stageScale, withoutLight, FlowPlayer, FLOW_MAX_MS, fmtClock, fmtSeconds, inFade, LEVEL_STEPS, moveKeyframes, setKeyframe, setMargin, setRun, snap, SNAP_MS, START_KEYFRAME, revisionOf, startKeyframe, TRACK_COLORS, addGroup, groupsWithout, groupTracks, moveTracks, removeGroup, renameGroup, setTrackGroup, type Flow, type FlowBody, type FlowMarker, type FlowTrack, type FlowStage, type Keyframe, type LevelStep, type SendLight } from "@openclapper/ext-flows";
import * as api from "../../api";
import type { FileRec } from "../../api";
import type { AppProps } from "../../apps/registry";
import { StartScreen } from "../../apps/StartScreen";
import { fileSlate } from "../../fileKinds";
import { binFiles, duplicateFile, openFile } from "../../fileOps";
import * as store from "../../files";
import { fileCommands, Frame, historyCommands } from "../../Frame";
import { confirm, contextMenu, openDialog, prompt, toast, toastError } from "../../hosts";
import { bind, useKeys } from "../../keys";
import { keyFor, tip } from "../../shortcuts";
import { count } from "../../count";
import { useEditLock } from "../../lock";
import { usePanels } from "../../panels";
import { usePeople } from "../../people";
import { setPrefs, usePrefs } from "../../prefs";
import { useProjects } from "../../projects";
import { useUser } from "../../user";
import { claim as claimDevices, command as sendCommand, dropCommands, request as askProxy, setBusyDevices, useHardware } from "../hardware/link";
import { drive, driveIfFree, getDriver, letGo, sourceOf, tellDriver, useDriver } from "./driving";
import { bodyOf } from "./facts";
import { LightGroups, CameraKeyframe, FadeInspect, LightKeyframe, MarkerInspect, SelectionInspect, TrackInspect } from "./inspect";
import { keyOf, Lanes, leadOf, markKey, markOf, splitKey } from "./lanes";
import { requestRun, useRun } from "./run";
import { useFlowView, useFolded, useKeyframeSize, useAxisFocus, useLevelStep, useStageLayout, useTrackHeight, useZoom, HEIGHT_MAX, HEIGHT_MIN, VIEW_LABELS, ZOOM_MAX, ZOOM_MIN, type FlowView } from "./view";
import { Customize, usePanelHides } from "./customize";
import { clamp01, LIGHT, LightInspect, moveTogether, NO_SEL, PaperDialog, PlacePalette, placeLight, STAGE_CELL, STAGE_HINTS, STAGE_UNIT, StagePane, stagePaper, type StagePhoto, type StageSel } from "./stage";
import type { BrowserSession } from "../../browser";
import { placing, widened } from "../../composition/placing";
import { fitted, PLACES, readerIn } from "../../composition/read";
import { FilesPanel, type FilesTarget } from "../../FilesPanel";
import { picksIn } from "../../picking";
import { imageUrl } from "../../media";
import { PropertySections } from "../../propertyEditors";
import { labelOf, readerOf } from "../../props";
import * as wm from "../../wm/wm";

const SAVE_AFTER_MS = 400;
const TRACK_MODELS = CATALOGUE.filter((m) => m.type === "light" || m.type === "camera");
/** `#/flows/<id>`. */
export const flowFromRoute = (rest: string) => ({ resource: rest ? { type: "flow", id: rest } : null });

export function FlowsApp(p: AppProps) {
  return p.win.resource ? <FlowView {...p} /> : <StartScreen winId={p.win.id} projectId={p.projectId} type="flow" setTitle={p.setTitle} setRoute={p.setRoute} />;
}

function FlowView({ win, projectId, setTitle, setRoute, focused, close }: AppProps) {
  const id = win.resource?.id ?? "", { files, bin } = store.useRoot({ project: projectId });
  const f = files?.find((x) => x.id === id);
  useEffect(() => { setTitle(f?.name ?? "Flow"); setRoute(id); }, [f?.name, id]);
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  if (!f || f.type !== "flow") return <div className="oc-app"><EmptyState icon="keyframes" title="This flow is gone">It was deleted or moved to the recycle bin.</EmptyState></div>;
  return <FlowEditor key={f.id} f={f} files={files} bin={bin ?? []} projectId={projectId} winId={win.id} active={focused} close={close} />;
}

const compositionSlate = fileSlate({ type: "composition" } as FileRec);
const PANELS: DockLayout = { left: { tabs: ["files", "place", "layers"], collapsed: true }, right: { tabs: ["properties"] } };

/**
 * One flow: the document under the edit lock (saved a moment after each change), the player shared with the device,
 * Live (the devices follow the playhead and every edit while stopped), running on the device, and the editing.
 */
/** The groups the lights move through at once (#518), as the devices report them while it is open. `body`: the flow as it is now. */
function GroupsDialog({ body, nameOf, fileName, close }: { body: () => FlowBody; nameOf: (device: string) => string | undefined; /** What a composition is called. */ fileName: (id: string) => string; close: () => void }) {
  const hw = useHardware(), b = body(), proxy = !!hw.state;
  return <Dialog fixed title="Light groups" onClose={close}>
    <LightGroups groups={groupsGlance(hw.state?.groups, (b.groups ?? []).map((g) => ({ name: g.from ? `${g.name} · ${fileName(groupPlace(b, g)!)}` : g.name, devices: [...new Set(groupTracks(b, g).flatMap((t) => (t.device && !t.muted ? [t.device] : [])))] })), nameOf)} proxy={proxy} on={hw.state?.groupsOn !== false}
      onSwitch={(on) => { askProxy({ type: "groups", on }); toast(on ? "Groups on: reconnecting" : "Groups off: reconnecting"); }} />
  </Dialog>;
}

function FlowEditor({ f, files, bin, projectId, winId, active, close }: { f: FileRec; files: FileRec[]; bin: FileRec[]; projectId: string; winId: string; active: boolean; close: () => void }) {
  const user = useUser();
  const me = user.status === "signed-in" ? user.me.user : null;
  const project = useProjects().list?.find((p) => p.id === projectId);
  const people = usePeople(project?.workspace_id);
  const nameOf = (u: string) => (u === me?.id ? "You" : people.get(u) ?? "Someone");
  const { files: home } = store.useRoot("home");
  const devices = useMemo(() => (home ?? []).filter((d) => d.type === "device" && modelOf((d.body as Partial<HardwareBody> | undefined)?.model)), [home]);
  const hw = useHardware();
  const run = useRun();

  // ---------- The document, saved under the lock ----------
  // What is stored of it, and the flow as it is live with its compositions now (ext-flows placed.ts): everything here works on that.
  const [kept, setKept] = useState<FlowBody>(() => bodyOf(f)), map = useMemo(() => store.byId(files), [files]), read = readerIn(map);
  const body = useMemo(() => liveBody(kept, read), [kept, read]);
  const latest = useRef(kept);
  latest.current = kept;
  /** The flow, and the files, as they are at this moment, also between two draws. */
  const filesNow = useRef({ list: files, map });
  const readNow = () => { const list = store.getRoot({ project: projectId }).files ?? files; if (list !== filesNow.current.list) filesNow.current = { list, map: store.byId(list) }; return readerIn(filesNow.current.map); };
  const gone = useMemo(() => store.byId(bin), [bin]);
  const now = () => liveBody(latest.current, readNow());
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hist = useRef<History<FlowBody> | null>(null);
  const history = (hist.current ??= new History<FlowBody>());
  const [status, setStatus] = useState<SavedState>("saved");
  const lock = useEditLock(f, nameOf, (x) => { const b = bodyOf(x); latest.current = b; setKept(b); history.clear(); }, () => { if (pending.current) { clearTimeout(pending.current); return save(); } },
    { realtime: project?.live === "realtime", onRemote: (d) => { const b = { ...bodyOf(f), ...(d.body as Partial<FlowBody>) }; latest.current = b; setKept(b); } });
  async function save(): Promise<string | null> {
    pending.current = null;
    if (!lock.held()) return null;
    setStatus("saving");
    try {
      const rec = await store.saveFile(f.id, { body: latest.current, refs: flowRefs(latest.current) as { kind: string; to: string }[] }, lock.holder);
      setStatus(pending.current ? "changed" : "saved");
      void store.loadFiles({ project: projectId }, [f.id]);
      return rec.updated_at ?? null;
    } catch (e) {
      setStatus("unsaved");
      if (e instanceof api.ApiError && e.status === 423) lock.lost(); else toastError(e);
      return null;
    }
  }
  const flush = async () => { if (pending.current) clearTimeout(pending.current); return save(); };

  // A flow running on the phone is locked here (no edits, no scrubbing): the phone plays it; the playhead follows.
  const runActive = run?.phase === "playing" || run?.phase === "loading";
  const runsThis = runActive && run?.flow === f.id;
  const readonly = !lock.editing || runsThis;
  // Undo and redo (#426, with the stage): the tracks and the stage together. Changes in quick succession (a drag)
  // are one step; a body replaced from outside (someone else's save, the lock taken again) starts a new history.
  const apply = (b: FlowBody) => {
    latest.current = b; setKept(b);
    setStatus("changed");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_AFTER_MS);
    lock.send(() => ({ body: latest.current as unknown as Record<string, unknown> }));
  };
  const change = (fn: (b: FlowBody) => FlowBody) => {
    if (readonly) return;
    const before = latest.current, b = changeLive(before, readNow(), fn);
    if (b === before) return;
    history.record(before);
    apply(b);
  };
  /** A new length; what a shorter one cuts off is said, with the way back. */
  const setLength = (seconds: number) => {
    if (!(seconds > 0)) return;
    const before = now(), d = Math.min(FLOW_MAX_MS, Math.max(1000, snap(seconds * 1000)));
    if (d === before.durationMs) return;
    const keys = before.tracks.reduce((n, t) => n + t.keyframes.filter((k) => k.at > d).length, 0), marks = (before.markers ?? []).filter((m) => m.at > d).length;
    // A step of its own, so Undo brings back exactly what the cut took.
    history.begin();
    change((b) => ({ ...b, durationMs: d, tracks: b.tracks.map((t) => ({ ...t, keyframes: t.keyframes.filter((k) => k.at <= d) })), markers: (b.markers ?? []).filter((m) => m.at <= d).map((m) => (m.end !== undefined && m.end > d ? { ...m, end: d } : m)) }));
    history.end();
    const cut = [keys && `${keys} keyframe${keys === 1 ? "" : "s"}`, marks && `${marks} marker${marks === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
    if (cut) toast(`${cut} after ${fmtSeconds(d)} deleted with the shorter length`, { tone: "info", action: { label: "Undo", onClick: () => { undo(); } } });
  };
  const undo = () => { if (readonly) return false; const b = history.undo(latest.current); if (!b) return false; apply(b); };
  const redo = () => { if (readonly) return false; const b = history.redo(latest.current); if (!b) return false; apply(b); };
  /** A drag or a command on the stage: one step, taken back as a whole. */
  const steps: Steps = { begin: () => history.begin(), end: () => history.end(), cancel: () => { const b = history.cancel(); if (b) apply(b); } };
  useEffect(() => { history.clear(); }, [lock.editing]);
  // ---------- The stages (#426): which one is shown is kept per browser, per flow ----------
  const [stageLayout, setStageLayout] = useStageLayout(f.id);
  // A flow without stages shows an empty first one; the first change made on it (drawn, placed) stores it.
  const blank = useMemo(() => emptyStage(crypto.randomUUID(), "Stage 1"), [f.id]);
  const stages = body.stages?.length ? body.stages : [blank];
  const stage = stageOf(stages, stageLayout.shown)!;
  const showStageId = (id: string) => setStageLayout({ ...stageLayout, shown: id });
  /** A change of the stage shown; on the empty first one, that stage is stored with it. */
  const changeStage = (fn: (s: FlowStage) => FlowStage) => change((b) => stageIn(b, fn));
  const stageIn = (b: FlowBody, fn: (s: FlowStage) => FlowStage): FlowBody => {
    const list = b.stages?.length ? b.stages : [blank], cur = stageOf(list, stage.id)!, n = fn(cur);
    return n === cur ? b : withCame({ ...b, stages: list.map((s) => (s.id === cur.id ? n : s)) }, b);
  };
  /** The lights of a composition that was just placed are the flow's at once; only one that comes later is marked as new. */
  const withCame = (b: FlowBody, was: FlowBody): FlowBody => { const had = placedIn(was.stages), came = placedIn(b.stages).filter((id) => !had.includes(id)); return came.length ? came.reduce(adopt, liveBody(b, readNow())) : b; };
  /** A change of the list of stages (new, rename, duplicate, delete): one undo step like any other. */
  const changeStages = (fn: (list: FlowStage[]) => FlowStage[]) => change((b) => withCame({ ...b, stages: fn(b.stages?.length ? b.stages : [blank]) }, b));
  const patchTrack = (id: string, fn: (t: FlowTrack) => FlowTrack) => change((b) => ({ ...b, tracks: b.tracks.map((t) => (t.id === id ? fn(t) : t)) }));
  const flow: Flow = { id: f.id, name: f.name, updatedAt: revisionOf(f), ...body };

  // ---------- Playing through the proxy, Live; only while this flow drives (driving.ts) ----------
  const driver = useDriver(), mine = driver?.id === f.id, mineRef = useRef(mine), source = sourceOf(f.id);
  // Not while the device runs a flow: it alone drives then.
  mineRef.current = mine && !runActive;
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playFrom = useRef(0);
  const [live, setLive] = useState(true);
  const flowRef = useRef(flow);
  flowRef.current = flow;
  const proxy = !!hw.state;
  const proxyRef = useRef(proxy);
  proxyRef.current = proxy;
  // Passive (#426): the flow's lights go to 0 and stay there, Keep on or not, until switched off again.
  const [passive, setPassive] = useState(false);
  const passiveRef = useRef(passive);
  passiveRef.current = passive;
  const send: SendLight = (id, cmd, together) => { if (proxyRef.current && !passiveRef.current && mineRef.current) sendCommand(id, cmd, together, source); };
  const player = useRef<FlowPlayer | null>(null);
  player.current ??= new FlowPlayer(() => flowRef.current, send, { now: () => performance.now(), setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>) },
    { tick: (t) => setPlayhead(t), end: (t) => { setPlayhead(t); setPlaying(false); } });
  const halt = () => { player.current?.stop(); dropCommands(source); setPlaying(false); setPassive(false); };
  useEffect(() => { driveIfFree({ id: f.id, name: f.name, playing: false, stop: halt }); return () => { dropCommands(source); letGo(f.id); }; }, []);
  useEffect(() => tellDriver(f.id, { name: f.name, playing }), [mine, f.name, playing]);
  useEffect(() => {
    if (!playing) return;
    // The devices it drives are locked in Devices while it plays.
    if (proxyRef.current && mineRef.current) setBusyDevices(source, driven(flowRef.current.tracks).map((t) => t.device));
    player.current!.play(playhead);
    return () => { player.current!.stop(); setBusyDevices(source, []); };
  }, [playing]);
  useEffect(() => () => player.current?.stop(), []);
  // After a run on the device, Live sends everything again: the devices show what the phone left them at.
  useEffect(() => { if (!runActive) player.current?.emitter.reset(); else setPlaying(false); }, [runActive]);
  // A proxy that (re)appears knows nothing of what was sent before: Live sends everything again.
  useEffect(() => { if (proxy) player.current?.emitter.reset(); }, [proxy, hw.state?.phone.id]);
  const tracksKey = JSON.stringify([body.tracks, body.groups]);
  useEffect(() => { if (mine && !playing && live && !runActive && proxy && !passive) player.current!.emitter.emit(flowRef.current, playhead, false, send); }, [playhead, tracksKey, live, playing, proxy, runActive, passive, mine]);
  // What the flow holds of its lights while Live or playing (drive.ts), with its groups (#518); Passive puts them to 0.
  const claimKey = JSON.stringify(flowClaim(body, passive));
  useEffect(() => {
    claimDevices(source, mine && !runActive && claimKey !== "[]" && (passive || (proxy && (live || playing))) ? { flows: flowClaim(body, passive) } : null);
    if (!passive) player.current?.emitter.reset();
  }, [claimKey, passive, proxy, live, playing, mine, runActive]);
  useEffect(() => () => claimDevices(source, null), []);
  // The mark on the window and its task: what drives now, a run on the device before anything here.
  const drives = runActive ? runsThis : mine;
  useEffect(() => { wm.setMark(winId, drives ? "Drives the lights" : null); }, [drives]);
  useEffect(() => () => wm.setMark(winId, null), []);
  /** The lights go from the flow that drives to this one; one that plays is asked about first. */
  const driveFromHere = async () => {
    const other = getDriver();
    if (other?.playing && !(await confirm({ title: `Stop “${other.name}” and drive from here?`, message: `“${other.name}” plays now. It stops, and its lights are let go; this flow's lights follow this window from then on.`, confirmLabel: "Drive from here" }))) return;
    drive({ id: f.id, name: f.name, playing, stop: halt });
  };
  // The phone's position, carried on between its reports.
  const [, tickRun] = useState(0);
  useEffect(() => { if (!runsThis) return; const h = setInterval(() => tickRun((n) => n + 1), 100); return () => clearInterval(h); }, [runsThis]);
  const runAt = (() => {
    if (!runsThis || !run || run.phase !== "playing" || !run.durationMs) return run?.atMs ?? 0;
    const t = run.atMs + (performance.now() - run.receivedAt);
    return run.loop ? t % run.durationMs : Math.min(run.durationMs, t);
  })();

  const play = () => {
    if (runsThis) { requestRun({ type: "stop" }); return; }
    if (playing) { setPlaying(false); setPlayhead(playFrom.current); return; }
    // Without a proxy, Play drives the stage alone (#426): the player runs, nothing is sent.
    const from = playhead >= flow.durationMs ? 0 : playhead;
    playFrom.current = from; setPlayhead(from); setPlaying(true);
  };
  const runOnPhone = async (from: number) => {
    if (!proxy || !mine) return;
    const fading = driven(flow.tracks).filter((t) => inFade(t.keyframes, from)).length;
    if (from > 0 && fading) toast(`${fading} track${fading === 1 ? " starts" : "s start"} inside a fade: ${fading === 1 ? "its light jumps" : "their lights jump"} to the value there, then ${fading === 1 ? "fades" : "fade"} the rest`, { tone: "info" });
    // The phone plays exactly what was saved: save first (as the editor), else what the server has.
    const revision = lock.editing ? await flush() : revisionOf(f);
    if (!revision) { toast("Not started on the device: the flow could not be saved", { tone: "danger" }); return; }
    setPlaying(false);
    requestRun({ type: "run", flow: f.id, revision, fromMs: from });
  };

  // ---------- Selection and editing ----------
  const [sel, setSel] = useState<ReadonlySet<string>>(new Set());
  const [tile, setTile] = useState<{ trackId: string; toId: string } | null>(null);
  const [trackPick, setTrackPick] = useState<string | null>(null);
  const [mode, setMode] = useState<"select" | "insert">("select");
  const [kfSize, setKfSize] = useKeyframeSize();
  const [view, setView] = useFlowView();
  const [levelStep, setLevelStep] = useLevelStep();
  const [axisFocus, setAxisFocus] = useAxisFocus();
  const hidesOf = usePanelHides();
  const [trackHeight, setTrackHeight] = useTrackHeight();
  const [zoom, setZoom] = useZoom(f.id);
  const [heights, setHeights] = useState<Record<string, number>>({}), [folded, setFolded] = useFolded(f.id);
  const drops = useDropTargets(), dropped = (d: Dragged) => (readonly ? [] : picksIn(d, map, PLACES)), session = useRef<BrowserSession | null>(null);
  const rangeIn = useRef<number | null>(null);
  useEffect(() => { if (readonly) { setSel(new Set()); setTile(null); } }, [readonly]);
  const select = (keys: Iterable<string>, add = false) => { setTile(null); setTrackPick(null); setSel(new Set([...(add ? sel : []), ...keys])); };
  const selMarker = sel.size === 1 ? markOf([...sel][0]) : null;
  const newId = () => crypto.randomUUID();

  // ---------- The stage (#426) ----------
  const [stageSel, setStageSel] = useState<StageSel>(NO_SEL), onStageSel = stageSel.lights.length + stageSel.ids.length;
  /** The one light of the flow's own that is selected by itself. */
  const lightSel = stageSel.lights.length === 1 && !stageSel.ids.length ? stageSel.lights[0] : null;
  const [flash, setFlash] = useState<string | null>(null);
  const photos = useMemo<StagePhoto[]>(() => files.filter((x) => x.type === "photo" && x.photo?.stored.preview)
    .map((x) => ({ id: x.id, name: labelOf(x), thumb: imageUrl(x.id, "thumbnail"), src: imageUrl(x.id, "preview") })), [files]);
  // One selection: choosing in the lanes lets go of what was chosen on the stage, and the other way round (pickOnStage).
  useEffect(() => { if (sel.size || tile || trackPick) setStageSel(NO_SEL); }, [sel, tile, trackPick]);
  // What is chosen on the stage must still be there (an undo, someone else's save).
  useEffect(() => {
    const lights = stageSel.lights.filter((id) => stage.lights.some((l) => l.track === id)), ids = stageSel.ids.filter((id) => stage.objects.some((o) => o.id === id));
    if (lights.length !== stageSel.lights.length || ids.length !== stageSel.ids.length) setStageSel({ lights, ids });
  }, [stage, stageSel]);
  const pickOnStage = (s: StageSel) => { if (s.lights.length + s.ids.length) { setSel(new Set()); setTile(null); setTrackPick(null); } setStageSel(s); };
  // The drawing on the stage shown (packages/draw, as the sketch): the objects are the stage's, the history the flow's.
  const objects = useMemo(() => fitted(stage.objects, map, stage.aspect), [stage, map]), placed = useMemo(() => placedLights(stage, body.tracks, read), [stage, body.tracks, read]);
  /** Compositions on this stage (composition/placing.tsx): placed, taken apart, made of a selection. */
  const making = useRef<ReadonlyMap<string, CompLight>>(new Map());
  const fileName = (id: string) => { const x = map.get(id) ?? gone.get(id); return x ? labelOf(x) : "Missing file"; };
  const litHere = (id: string) => isLit(id, readNow()) && stageOf(now().stages, stage.id)?.objects.some((o) => o.file === id);
  const refuse = (x: FileRec) => litHere(x.id) ? `“${labelOf(x)}” stands on this stage already: one with lights stands there once`
    : x.type === "composition" && !placedIn(body.stages).includes(x.id) && body.tracks.length + (read.of(x.id)?.marks.length ?? 0) > FLOW_TRACKS_MAX ? `“${labelOf(x)}” would bring the flow over ${FLOW_TRACKS_MAX} tracks` : null;
  const put = placing({
    f, projectId, files: map, bin: gone, what: "stage", paper: stagePaper(stage), scale: stageScale(stage), locked: readonly, live: true, refuse, undo: () => { undo(); }, select: (ids) => pickOnStage({ lights: [], ids }),
    now: () => stageOf(latest.current.stages, stage.id)?.objects ?? [],
    command: (fn, _parts, made) => { steps.begin(); change((b) => stageIn(made ? handOver(b, made, making.current) : b, (s) => ({ ...s, objects: fn(s.objects) }))); steps.end(); },
    takeApart: (o) => {
      const id = o.file, d = id ? readNow().of(id) : null, room = d && roomOf(d);
      if (!id || !d || !room || !isLit(id, readNow())) return false;
      const name = labelOf(map.get(id)!), kept_ = now().tracks.filter((t) => t.gone && t.from?.composition === id && programmed(t)).length, before = JSON.stringify(latest.current);
      steps.begin();
      change((b) => detachPlaced(b, id, readNow(), (s, x) => detached(d, { ...seated(x, room, s.aspect), opacity: x.opacity, group: x.group }, s.aspect, name, newDrawId, null).map((y) => toStore(toEdit(widened(y, stageScale(s)))))));
      steps.end();
      const after = JSON.stringify(latest.current);
      if (after === before) return true;
      pickOnStage(NO_SEL);
      toast(`“${name}” detached: its lights are the flow's own${kept_ ? `; what was kept of ${count(kept_, "removed light")} went` : ""}`, { action: { label: "Undo", onClick: () => { if (JSON.stringify(latest.current) === after) undo(); else toast("The flow changed since: use its own Undo", { tone: "info" }); } } });
      return true;
    },
    extra: { count: stageSel.lights.length, parts: (toPlane) => { making.current = lightsForComposition(now(), stage, stageSel.lights, toPlane, newDrawId);       const groups: CompGroup[] = groupsForComposition(now(), making.current, newDrawId);
      return making.current.size ? { [LIGHTS_PART]: { lights: [...making.current.values()], ...(groups.length ? { groups } : {}) } } : undefined; } },
    onPlaced: () => { making.current = new Map(); },
  });
  const draw = useDraw({
    objects, onObjects: (objects) => changeStage((s) => ({ ...s, objects })), steps, paper: stagePaper(stage), scale: stageScale(stage), turned: stage.turn, unit: STAGE_UNIT, readonly,
    selection: stageSel.ids, onSelect: (ids, _from, more) => pickOnStage({ lights: more ? stageSel.lights : [], ids }),
    along: () => { const move = moveTogether(stage, { lights: stageSel.lights, ids: [] }); return (d) => { if (stageSel.lights.length) changeStage((s) => move(s, d)); }; },
    own: { view: put.view, name: put.label, icon: put.icon, open: put.open, menu: put.menu, once: (o) => isLit(o.file, read) },
    grid: stage.grid === false ? null : STAGE_CELL, lines: () => ({ xs: stage.lights.map((l) => l.x), ys: stage.lights.map((l) => l.y) }),
    colours: stage.colours, onColours: (colours) => changeStage(({ colours: _was, ...s }) => (colours?.length ? { ...s, colours } : s)),
    theme: "dark", menu: contextMenu, hint: (h) => keyFor("flows", STAGE_HINTS[h]), start: { stroke: STAGE_DRAW_COLOUR },
    textSize: usePrefs().textSize, onTextSize: (textSize) => setPrefs({ textSize }), stencils: usePrefs().stencils, onStencils: (stencils) => setPrefs({ stencils }),
  });
  const stageView = useDrawView({ abort: () => draw.abort() });
  const pointAt = (track: string) => { setFlash(track); setTimeout(() => setFlash((x) => (x === track ? null : x)), 2300); };
  const showStage = () => { if (!stageLayout.on) setStageLayout({ ...stageLayout, on: true }); };
  const place = (track: string, at?: [number, number]) => {
    if (readonly) return;
    showStage();
    changeStage((s) => placeLight(s, track, at));
    draw.setTool("select");
    pickOnStage({ lights: [track], ids: [] }); pointAt(track);
  };
  const locate = (track: string) => { showStage(); pickOnStage({ lights: [track], ids: [] }); pointAt(track); };
  const showTrack = (track: string) => {
    setStageSel(NO_SEL); setSel(new Set()); setTile(null); setTrackPick(track);
    requestAnimationFrame(() => stageRef.current?.querySelector(`[data-row="${CSS.escape(track)}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const removeStageSel = () => {
    if (readonly || !onStageSel) return false;
    // A composition that leaves its last stage takes its tracks along: said, with the way back.
    const before = placedIn(latest.current.stages), tracks = now().tracks;
    steps.begin();
    if (stageSel.lights.length) changeStage((s) => stageSel.lights.reduce(withoutLight, s));
    if (stageSel.ids.length) { const which = freeOf(draw.objs, stageSel.ids).map((o) => o.id); changeStage((s) => ({ ...s, objects: s.objects.filter((o) => !which.includes(o.id) && !(o.group && which.includes(o.group))) })); }
    steps.end();
    const left = placedIn(latest.current.stages), lost = tracks.filter((t) => t.from && before.includes(t.from.composition) && !left.includes(t.from.composition) && programmed(t));
    if (lost.length) toast(`Off the flow, with the keyframes of ${count(lost.length, "track")}`, { tone: "info", action: { label: "Undo", onClick: () => { undo(); } } });
    // What is locked stays, and stays selected.
    setStageSel((s) => ({ lights: [], ids: s.ids.filter((id) => stageOf(latest.current.stages, stage.id)?.objects.some((o) => o.id === id)) }));
  };
  /** A key of the stage's drawing: only while the stage is shown. */
  const onStage = (key: (e: KeyboardEvent) => void | boolean) => (e: KeyboardEvent) => (stageLayout.on ? key(e) : false);
  /** The divider under the stage: dragged, the stage takes more or less of the room; the lanes keep at least some. */
  const splitDrag = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement, y0 = e.clientY, h0 = (el.previousElementSibling as HTMLElement).offsetHeight, max = Math.max(160, (stageRef.current?.clientHeight ?? 800) - 180);
    el.setPointerCapture(e.pointerId); el.classList.add("is-drag");
    el.onpointermove = (ev) => setStageLayout({ ...stageLayout, on: true, h: Math.round(Math.min(max, Math.max(140, h0 + ev.clientY - y0))) });
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.onpointerup = null; el.onpointercancel = null; el.classList.remove("is-drag"); };
  };
  /** Asked first (#426): a track goes with all its keyframes; undo brings it back. */
  /** What the flow keeps of a light that is gone, deleted for good. */
  const askForget = async (id: string) => {
    const t = now().tracks.find((x) => x.id === id && x.gone);
    if (!t || readonly) return;
    if (!(await confirm({ danger: true, title: "Delete its keyframes?", message: `“${t.name}” is not on the composition${t.on ? ` “${labelOf(map.get(t.on)!)}”` : ""} any more. Put back later, it comes without programming. Undo brings them back.`, confirmLabel: "Delete" }))) return;
    change((b) => ({ ...b, tracks: b.tracks.filter((x) => x.id !== id) }));
  };
  const askRemoveTrack = async (id: string) => {
    const t = now().tracks.find((x) => x.id === id);
    if (!t || readonly) return;
    const n = t.keyframes.length;
    if (!(await confirm({ danger: true, title: `Delete “${t.name}”?`, message: `Its ${n} keyframe${n === 1 ? "" : "s"} go with it; its markers stay as the flow's. Undo brings it back.`, confirmLabel: "Delete" }))) return;
    removeTrackAll(id);
    setTrackPick((x) => (x === id ? null : x));
  };
  const removeTrackAll = (id: string) => change((b) => groupsWithout({ ...b, tracks: b.tracks.filter((t) => t.id !== id), markers: (b.markers ?? []).map((m) => (m.trackId === id ? { id: m.id, at: m.at, name: m.name, ...(m.end !== undefined ? { end: m.end } : {}) } : m)), ...(b.stages ? { stages: b.stages.map((s) => withoutLight(s, id)) } : {}) }, id));
  // Groups (#518): a track's panel puts it into one; the group's head in the lanes renames or removes it.
  const groupActions = (trackId: string) => ({
    groups: ownGroups(body),
    theirs: body.groups?.find((g) => g.from && g.tracks.includes(trackId))?.name,
    onGroup: (id: string | null) => change((b) => (id === "new" ? addGroup(b, newId(), [trackId]) : setTrackGroup(b, trackId, id))),
    onRename: (id: string, name: string) => change((b) => renameGroup(b, id, name)),
    onRemoveGroup: (id: string) => change((b) => removeGroup(b, id)),
  });

  // The stage picker and its menu (#426): perspectives on the same tracks; the shown one is this browser's.
  const pickStage = (id: string) => { setStageSel(NO_SEL); showStageId(id); };
  const newStage = () => { const id = newId(); changeStages((l) => [...l, emptyStage(id, nextStageName(l))]); pickStage(id); };
  const duplicateStage = () => { const id = newId(); changeStages((l) => { const i = l.findIndex((s) => s.id === stage.id); return [...l.slice(0, i + 1), copyStage(l[i] ?? stage, id, l), ...l.slice(i + 1)]; }); pickStage(id); };
  const renameStage = async () => {
    const name = await prompt({ title: "Rename the stage", label: "Name", value: stage.name, confirmLabel: "Rename", check: (v) => (!v.trim() ? "A stage needs a name" : v.trim().length > STAGE_NAME_MAX ? `At most ${STAGE_NAME_MAX} characters` : null) });
    if (name?.trim() && name.trim() !== stage.name) changeStages((l) => l.map((s) => (s.id === stage.id ? { ...s, name: name.trim() } : s)));
  };
  const deleteStage = async () => {
    const what = [stage.objects.length && `${stage.objects.length} drawn`, stage.lights.length && `${stage.lights.length} ${stage.lights.length === 1 ? "light" : "lights"} placed`, stage.underlay && "an underlay"].filter(Boolean).join(", ");
    if (!(await confirm({ title: `Delete “${stage.name}”?`, message: `${what ? `Its drawing and placements go with it (${what}). ` : ""}The tracks stay. Undo brings it back.`, confirmLabel: "Delete", danger: true }))) return;
    const i = stages.findIndex((s) => s.id === stage.id), next = stages[i + 1] ?? stages[i - 1];
    changeStages((l) => l.filter((s) => s.id !== stage.id));
    if (next) pickStage(next.id); else setStageSel(NO_SEL);
  };
  const full = stages.length >= STAGES_MAX;
  const stageOps: Record<string, () => void> = {
    grid: () => changeStage(({ grid, ...s }) => (grid === false ? s : { ...s, grid: false })),
    paper: () => openDialog((close) => <PaperDialog stage={stage} close={close} onApply={(c, rws, a) => changeStage((s) => resizeStage(s, c, rws, a))} />), new: newStage, rename: () => void renameStage(), duplicate: duplicateStage, delete: () => void deleteStage() };
  const stagePicker = (
    <span className="fl-st__pick">
      <Icon name="frame" size={15} />
      {stages.length > 1
        ? <Select size="sm" aria-label="Stage shown" value={stage.id} options={stages.map((s) => ({ value: s.id, label: s.name }))} onChange={pickStage} />
        : <b className="fl-st__title">{stage.name}</b>}
      <DropdownMenu size="sm" variant="quiet" icon="more" onSelect={(id) => stageOps[id]?.()} items={[
        { id: "new", label: full ? `New stage (at most ${STAGES_MAX})` : "New stage", icon: "plus", disabled: readonly || full },
        { id: "rename", label: "Rename…", icon: "edit", disabled: readonly },
        { id: "duplicate", label: "Duplicate", icon: "copy", disabled: readonly || full },
        { id: "paper", label: "Paper size…", icon: "maximize", disabled: readonly },
        { id: "grid", label: stage.grid === false ? "Show the grid" : "Hide the grid", icon: "grid", disabled: readonly },
        { separator: true },
        { id: "delete", label: "Delete…", icon: "trash", danger: true, disabled: readonly },
      ]} />
    </span>
  );

  const addTrack = (modelId: string) => {
    const m = modelOf(modelId);
    if (!m) return;
    change((b) => {
      const n = b.tracks.filter((t) => t.model === modelId).length + 1;
      const used = new Set(b.tracks.map((t) => t.color));
      const color = Array.from({ length: TRACK_COLORS }, (_, i) => i).find((i) => !used.has(i)) ?? b.tracks.length % TRACK_COLORS;
      const kind = fixtureKind(modelId);
      return { ...b, tracks: [...b.tracks, { id: newId(), name: `${m.model} ${n}`, model: modelId, device: null, color, keyframes: [startKeyframe(kind)] }] };
    });
  };
  const addKeyframe = (trackId: string, at: number) => {
    // The shared rule: snapped, never on another's time, pushing a neighbour whose margin it lands in.
    const { body: next, keyframe: k } = addKeyframeTo(now(), trackId, at, newId());
    if (!k) return;
    change(() => next);
    select([keyOf(trackId, k.id)]);
    if (!playing) setPlayhead(k.at);
  };
  const addMarker = (at: number, end?: number, trackId?: string) => {
    if (readonly) return;
    const n = (latest.current.markers ?? []).length + 1;
    const m: FlowMarker = { id: newId(), at: snap(at), name: end !== undefined ? `Section ${n}` : `Marker ${n}`, ...(end !== undefined && snap(end) > snap(at) ? { end: snap(end) } : {}), ...(trackId ? { trackId } : {}) };
    change((b) => ({ ...b, markers: [...(b.markers ?? []), m] }));
    pickMarker(m.id, m.at);
  };
  const pickMarker = (id: string, at?: number) => {
    const m = latest.current.markers?.find((x) => x.id === id);
    setTile(null); setTrackPick(null); setSel(new Set([markKey(id)]));
    if (!playing && !runsThis) setPlayhead(at ?? m?.at ?? playhead);
  };
  const patchMarker = (id: string, fn: (m: FlowMarker) => FlowMarker) => change((b) => ({ ...b, markers: (b.markers ?? []).map((m) => (m.id === id ? fn(m) : m)) }));
  const markRange = () => {
    if (rangeIn.current === null) { rangeIn.current = playhead; toast(`In at ${fmtSeconds(playhead)}: move the playhead, ${keyFor("flows", "markerRange")} again for the out point`, { tone: "info" }); return; }
    const a = Math.min(rangeIn.current, playhead), b = Math.max(rangeIn.current, playhead);
    rangeIn.current = null;
    if (b - a < SNAP_MS) { toast("A range needs an out point after its in point", { tone: "info" }); return; }
    addMarker(a, b);
  };
  const deleteSelected = () => {
    if (!sel.size || readonly) return false;
    const drop = new Set([...sel].filter((k) => splitKey(k)[1] !== START_KEYFRAME));
    if (!drop.size) return false;
    change((b) => ({ ...b, markers: (b.markers ?? []).filter((m) => !drop.has(markKey(m.id))), tracks: b.tracks.map((t) => ({ ...t, keyframes: t.keyframes.filter((k) => !drop.has(keyOf(t.id, k.id))) })) }));
    setSel(new Set());
  };
  const toggleStage = () => setStageLayout({ ...stageLayout, on: !stageLayout.on });
  const selectAll = () => select([...body.tracks.filter((t) => !t.gone).flatMap((t) => t.keyframes.map((k) => keyOf(t.id, k.id))), ...(body.markers ?? []).map((m) => markKey(m.id))]);
  useKeys(bind("flows", {
    stageToggle: () => toggleStage(),
    play: () => play(),
    stopHere: () => { if (!playing) return false; setPlaying(false); },
    selectMode: () => { setMode("select"); draw.setTool("select"); },
    insertMode: () => setMode("insert"),
    marker: () => addMarker(playhead),
    markerRange: () => markRange(),
    remove: () => (onStageSel ? removeStageSel() : deleteSelected()),
    undo: () => undo(), redo: () => redo(),
    stageScale: onStage(draw.keys.scale), stageNudge: onStage(draw.keys.nudge), stageNudgeMore: onStage(draw.keys.nudge),
    stagePen: onStage(draw.keys.pen), stageLine: onStage(draw.keys.line), stageArrow: onStage(draw.keys.arrow), stageRect: onStage(draw.keys.rect), stageEllipse: onStage(draw.keys.ellipse), stageText: onStage(draw.keys.text), stageStencil: onStage(draw.keys.stencil), stageEraser: onStage(draw.keys.eraser),
    stageDuplicate: onStage(draw.keys.duplicate), stageGroup: onStage(draw.keys.group), stageUngroup: onStage(draw.keys.ungroup), stageType: onStage(draw.keys.type),
    stageFront: onStage(draw.keys.front), stageForward: onStage(draw.keys.forward), stageBackward: onStage(draw.keys.backward), stageBack: onStage(draw.keys.back),
    stageZoomIn: onStage(stageView.zoomIn), stageZoomOut: onStage(stageView.zoomOut), stageFit: onStage(stageView.reset),
    all: () => selectAll(),
    clear: () => { if (!sel.size && !tile && !trackPick && !onStageSel && draw.tool === "select") return false; draw.setTool("select"); setSel(new Set()); setTile(null); setTrackPick(null); setStageSel(NO_SEL); },
  }), active);

  /**
   * Fit height: every track shares the room there is. Measured, not guessed: what is not a track (ruler, markers,
   * padding, the add row) and what a row has beyond the track height (the graph's strip, borders) come off first.
   */
  const stageRef = useRef<HTMLDivElement>(null);
  // Alt with the wheel over the tracks (#426): the timeline wider or narrower, the time under the pointer kept in place.
  const zoomNow = useRef(zoom), kfSizeNow = useRef(kfSize); zoomNow.current = zoom; kfSizeNow.current = kfSize;
  useEffect(() => {
    const scroll = stageRef.current?.querySelector<HTMLElement>(".fl-scroll"); if (!scroll) return;
    const wheel = (e: WheelEvent) => {
      if (!e.altKey) return;
      e.preventDefault();
      const z0 = zoomNow.current, z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z0 * Math.exp(-(e.deltaY || e.deltaX) * 0.0025) * 100) / 100));
      if (z === z0) return;
      const ruler = scroll.querySelector<HTMLElement>(".fl-ruler"), lead = leadOf(kfSizeNow.current);
      const r0 = ruler?.getBoundingClientRect();
      // The pointer's place in the ruler, as a share of it, stays under the pointer once the ruler is wider.
      const frac = r0 ? (e.clientX - r0.left - lead) / (r0.width - lead) : 0;
      setZoom(z);
      requestAnimationFrame(() => { const r1 = ruler?.getBoundingClientRect(); if (r1) scroll.scrollLeft += r1.left + lead + frac * (r1.width - lead) - e.clientX; });
    };
    scroll.addEventListener("wheel", wheel, { passive: false });
    return () => scroll.removeEventListener("wheel", wheel);
  }, [stageLayout.on]);
  // A light chosen on the stage (#426): its track is brought into view in the lanes.
  useEffect(() => {
    if (!lightSel) return;
    stageRef.current?.querySelector<HTMLElement>(`.fl-scroll .fl-row[data-row="${lightSel}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [lightSel]);
  const fitHeight = () => {
    const scroll = stageRef.current?.querySelector<HTMLElement>(".fl-scroll");
    const rows = [...(scroll?.querySelectorAll<HTMLElement>(".fl-row[data-row]") ?? [])];
    if (!scroll || !rows.length) return;
    const tracksNow = rows.reduce((n, r) => n + r.offsetHeight, 0);
    // The content's own height (scrollHeight is the visible height while the content is shorter).
    const content = [...scroll.children].reduce((n, c) => n + (c as HTMLElement).offsetHeight, 0);
    const other = content - tracksNow;
    // Per row: its set minimum beyond the track height (the graph's strip) and its border; not what the label column
    // forces at a small height, which goes away as the rows grow.
    const beyond = rows.reduce((n, r) => n + (parseFloat(r.style.minHeight) || 0) - (heights[r.dataset.row!] ?? trackHeight) + r.offsetHeight - r.clientHeight, 0);
    setHeights({});
    setTrackHeight(Math.min(240, Math.max(40, Math.floor((scroll.clientHeight - other - beyond) / rows.length))));
  };

  // ---------- What is chosen ----------
  const quiet = silences(body.tracks);
  const one = sel.size === 1 && !selMarker ? splitKey([...sel][0]) : null;
  const there = body.tracks.filter((t) => !t.gone), selTrack = one ? there.find((t) => t.id === one[0]) : undefined;
  const selKf = one && selTrack ? selTrack.keyframes.find((k) => k.id === one[1]) ?? null : null;
  const tileTrack = tile ? there.find((t) => t.id === tile.trackId) : undefined;
  const tileKf = tile && tileTrack ? tileTrack.keyframes.find((k) => k.id === tile.toId) ?? null : null;
  const pickedTrack = trackPick ? there.find((t) => t.id === trackPick) : undefined;
  const marker = selMarker ? body.markers?.find((m) => m.id === selMarker) : undefined;
  // Through the shared rule, so a new time or margin pushes the neighbours as a drag does (#426).
  const setKf = (tr: FlowTrack, _k: Keyframe) => (next: Keyframe) => change((b) => setKeyframe(b, tr.id, next));
  const readout = (tr: FlowTrack) => widgetState(tr, runsThis ? runAt : playhead, quiet.get(tr.id) ?? null).line;
  const compSel = draw.one?.kind === "file" && !stageSel.lights.length ? draw.one : null;
  const chosen = lightSel
    ? <LightInspect flow={flow} stage={stage} track={lightSel} t={runsThis ? runAt : playhead} editing={!readonly} onLight={(fn) => changeStage((s) => ({ ...s, lights: s.lights.map((l) => (l.track === lightSel ? fn(l) : l)) }))} onShowTrack={() => showTrack(lightSel)} onRemove={() => removeStageSel()} />
    : onStageSel ? (
      <PropertyList>
        {stageSel.lights.length > 0 && <PropertySection title={`${count(stageSel.lights.length, "light")}${stageSel.ids.length ? ` and ${count(stageSel.ids.length, "drawing")}` : ""}`} icon="light-fixture"><p className="dr-note">{body.tracks.filter((t) => stageSel.lights.includes(t.id)).map((t) => t.name).join(", ")}</p>{!stageSel.ids.length && <p className="dr-note">{keyFor("flows", "pickStage")} adds drawings: together they can become a composition.</p>}</PropertySection>}
        {compSel && put.section(compSel)}
        {compSel && isLit(compSel.file, read) && <PropertySection title="In this flow" icon="light-fixture"><PropertyRow label="Tracks" value={String(tracksFrom(body.tracks, compSel.file!).filter((t) => !t.gone).length)} /><p className="dr-note">Its drawing, its lights and their groups are set in the composition. Here they are programmed and muted, and a track can get another device.</p></PropertySection>}
        <DrawInspector draw={draw} />
        {stageSel.ids.length > 0 && put.makeBar(stageSel.ids)}
      </PropertyList>
    )
    : readonly && (selKf || tileKf || marker || pickedTrack)
    ? <div className="fl-inspect"><p className="fl-note">{runsThis ? "Running on the device: locked until it stops." : "Read-only: Edit to change it."}</p></div>
    : selKf && selTrack ? (modelOf(selTrack.model)?.type === "camera"
      ? <CameraKeyframe key={selKf.id} kf={selKf} durationMs={body.durationMs} hide={hidesOf(selTrack.model)} onChange={setKf(selTrack, selKf)} onDelete={() => deleteSelected()} />
      : <LightKeyframe key={selKf.id} readout={readout(selTrack)} kf={selKf} track={selTrack} durationMs={body.durationMs} hide={hidesOf(selTrack.model)} onChange={setKf(selTrack, selKf)} onDelete={() => deleteSelected()}
        onLock={(p, on) => change((b) => setLock(b, selTrack.id, p, on))} />)
    : tileKf && tileTrack ? <FadeInspect kf={tileKf} track={tileTrack}
      onChange={(curve) => patchTrack(tileTrack.id, (t) => ({ ...t, keyframes: t.keyframes.map((k) => { if (k.id !== tileKf.id) return k; const n = { ...k }; if (curve) n.fadeIn = curve; else { delete n.fadeIn; delete n.fadeStepped; } return n; }) }))}
      onStepped={(st) => patchTrack(tileTrack.id, (t) => ({ ...t, keyframes: t.keyframes.map((k) => { if (k.id !== tileKf.id) return k; const n = { ...k }; if (st) n.fadeStepped = true; else delete n.fadeStepped; return n; }) }))} />
    : marker ? <MarkerInspect key={marker.id} m={marker} flow={flow} onChange={(fn) => patchMarker(marker.id, fn)} onDelete={() => { change((b) => ({ ...b, markers: (b.markers ?? []).filter((m) => m.id !== marker.id) })); setSel(new Set()); }} />
    : pickedTrack ? <TrackInspect tr={pickedTrack} readout={readout(pickedTrack)} custom={heights[pickedTrack.id] !== undefined} onChange={(fn) => patchTrack(pickedTrack.id, fn)} onHeight={() => setHeights((h) => { const n = { ...h }; delete n[pickedTrack.id]; return n; })}
      onRemove={() => void askRemoveTrack(pickedTrack.id)} group={groupActions(pickedTrack.id)} />
    : sel.size > 1 ? <SelectionInspect n={sel.size} offer={batchOffer(body, sel, hidesOf)} levelStep={levelStep} durationMs={body.durationMs} onChange={change} onDelete={() => deleteSelected()} />
    : (
      <PropertyList>
        <PropertySection title="Flow" icon="keyframes">
          {/* Taken on Enter or on leaving the field, never while typing: a shorter length cuts what lies past it, and "20" typed over "30" passes through 2 seconds. */}
          <PropertyLine label="Length (s)"><NumberInput size="sm" commitOnBlur value={body.durationMs / 1000} step={1} min={1} max={FLOW_MAX_MS / 1000} disabled={readonly} onChange={setLength} /></PropertyLine>
          <PropertyLine label="Loop"><Switch checked={body.loop} disabled={readonly} aria-label="Loop" onChange={(on: boolean) => change((b) => ({ ...b, loop: on }))} /></PropertyLine>
          <PropertyRow label="Tracks" value={String(there.length)} />
        </PropertySection>
        <PropertySections projectId={projectId} targets={[f]} defs={readerOf(files).defs} files={files} />
      </PropertyList>
    );

  // ---------- The stage ----------
  const lanes = (below: preact.ComponentChildren) => (
    <Lanes flow={flow} zoom={zoom} mode={mode} kfSize={kfSize} view={view} levelStep={levelStep} axisFocus={axisFocus} trackHeight={trackHeight} heights={heights} devices={devices} proxy={proxy} liveOf={(id) => hw.state?.devices.find((d) => d.id === id)}
      playhead={runsThis ? runAt : playhead} playing={playing || runsThis} locked={readonly} sel={sel} tile={tile}
      onSeek={(t) => { if (!playing && !runsThis) setPlayhead(t); }} onAdd={addKeyframe}
      onSelect={(keys, add) => select(keys, add)} onToggle={(key) => { const n = new Set(sel); if (n.has(key)) n.delete(key); else n.add(key); setTile(null); setSel(n); }}
      onMoveAll={(moves, base) => change((b) => {
        // Keyframes from where the drag began, so a neighbour pushed along comes back when the drag does (#426).
        const kfs = [...moves].filter(([k]) => !markOf(k)).map(([k, at]) => { const [trackId, id] = splitKey(k); return { trackId, id, at }; });
        const involved = new Set(kfs.map((m) => m.trackId));
        const from = { ...b, tracks: b.tracks.map((t) => (involved.has(t.id) ? { ...t, keyframes: base.find((x) => x.id === t.id)?.keyframes ?? t.keyframes } : t)) };
        return {
          ...b,
          markers: (b.markers ?? []).map((m) => { const at = moves.get(markKey(m.id)); return at === undefined ? m : { ...m, at, ...(m.end !== undefined ? { end: m.end + at - m.at } : {}) }; }),
          tracks: kfs.length ? (moveKeyframes(from, kfs) ?? b).tracks : b.tracks,
        };
      })}
      onMargin={(trackId, id, side, ms, base) => change((b) => setMargin({ ...b, tracks: b.tracks.map((t) => (t.id === trackId ? base.find((x) => x.id === t.id) ?? t : t)) }, trackId, id, side, ms))}
      onRun={(trackId, runId, patch, base) => change((b) => setRun({ ...b, tracks: b.tracks.map((t) => (t.id === trackId ? base.find((x) => x.id === t.id) ?? t : t)) }, trackId, runId, patch))}
      onLevel={(trackId, kfId, level) => patchTrack(trackId, (t) => ({ ...t, keyframes: t.keyframes.map((k) => (k.id === kfId ? { ...k, intensity: level } : k)) }))}
      onShift={(keys, delta, base) => change((b) => shiftIntensity(b, keys.filter((k) => !markOf(k)).map((k) => { const [trackId, id] = splitKey(k); return { trackId, id }; }), delta, base))}
      onTile={(trackId, toId) => {
        const k = latest.current.tracks.find((t) => t.id === trackId)?.keyframes.find((x) => x.id === toId);
        if (k && !k.fadeIn) patchTrack(trackId, (t) => ({ ...t, keyframes: t.keyframes.map((x) => (x.id === toId ? { ...x, fadeIn: "linear" } : x)) }));
        setSel(new Set()); setTrackPick(null); setTile({ trackId, toId });
      }}
      onPickTrack={(id) => { setSel(new Set()); setTile(null); setTrackPick(id); }}
      onTrack={patchTrack} onRemoveTrack={(id) => void askRemoveTrack(id)}
      onMove={(m) => change((b) => moveTracks(b, m))}
      onRenameGroup={(id, name) => change((b) => renameGroup(b, id, name))} onRemoveGroup={(id) => change((b) => removeGroup(b, id))}
      onHeight={(id, h) => setHeights((x) => ({ ...x, [id]: h }))}
      onMarkerAdd={addMarker} onMarkerPick={(id) => pickMarker(id)} onMarkerResize={(id, edge, at) => patchMarker(id, (m) => ({ ...m, [edge]: at }))} marked={lightSel}
      nameOf={fileName} slate={compositionSlate} chosen={stage.objects.flatMap((o) => (stageSel.ids.includes(o.id) && o.file ? [o.file] : []))} folded={folded} onFold={(id) => setFolded(folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id])}
      onPickComposition={(id) => { const at = stage.objects.find((o) => o.file === id); if (at) { showStage(); pickOnStage({ lights: [], ids: [at.id] }); } }} onOpenComposition={(id) => { const x = map.get(id); if (x) openFile(x, map); }}
      onMuteAll={(id, on) => change((b) => muteAll(b, id, on))} onForget={(id) => void askForget(id)}>{below}</Lanes>
  );
  const centre = (
    <div className="fl-stage" ref={stageRef}>
      {runActive && run && (
        <div className="fl-running"><Banner tone="info" icon="mobile" title={run.phase === "loading" ? "Starting on the device…" : `Running on the device: ${run.name ?? "a flow"}`} action={<Button size="sm" icon="stop" onClick={() => requestRun({ type: "stop" })}>Stop</Button>}>
          {runsThis ? `The device plays it on its own; this flow is locked until it stops (${keyFor("flows", "play")}). The playhead follows the device.` : "It drives the lights until it is stopped: Live and Passive are off here meanwhile, and Play moves the stage only."}
        </Banner></div>
      )}
      {run?.phase === "error" && run.flow === f.id && <div className="fl-running"><Banner tone="danger" title={run.error ?? "Not started on the device"} /></div>}
      {stageLayout.on && <>
        <StagePane tags={view.tags} tagsSelected={view.tagsSelected} placed={placed} drop={drops.target("stage", { takes: (d) => (dropped(d).length || (!readonly && LIGHT.in(d) !== null) ? "Place on the stage" : null), onDrop: (d, e) => { const at = draw.at(e), light = LIGHT.in(d); if (light) place(light, [clamp01(at[0]), clamp01(at[1])]); else void put.place(dropped(d), at); } })} dropping={drops.over === "stage"} deviceName={(id) => devices.find((d) => d.id === id)?.name} flow={flow} stage={stage} picker={stagePicker} t={runsThis ? runAt : playhead} editing={!readonly} draw={draw} view={stageView} sel={stageSel} onSel={pickOnStage}
          marked={selTrack?.id ?? tileTrack?.id ?? pickedTrack?.id ?? null} flash={flash} height={stageLayout.h} photos={photos} onChange={changeStage} />
        <div className="fl-split" role="separator" aria-orientation="horizontal" onPointerDown={splitDrag} />
      </>}
      {lanes(
        <div className="fl-add" data-row="end">
          <Select size="sm" aria-label="Add a track" value="" disabled={readonly} onChange={(id: string) => id && addTrack(id)}
            options={[{ value: "", label: "Add a track…" }, ...TRACK_MODELS.map((m) => ({ value: m.id, label: `${m.brand} ${m.model}` }))]} />
        </div>,
      )}
    </div>
  );

  const [panels, setPanels, resetPanels] = usePanels("flow", PANELS);
  // What is chosen on the stage shows its panel.
  useEffect(() => { if (onStageSel) setPanels(dockShow(panels, "properties", false)); }, [[...stageSel.lights, "", ...stageSel.ids].join()]);
  const target: FilesTarget = { id: "stage", where: "the stage", at: "on the stage", takes: PLACES, again: true, refuse, used: (id) => stage.objects.filter((o) => o.file === id).length, add: (ids) => { showStage(); void put.place(ids, [0.5, 0.5]); } };
  const dock: DockPanel[] = [
    { id: "place", title: "Place a light", icon: "light-fixture", actions: <small className="fl-st__count">{stage.lights.length} placed</small>, body: <PlacePalette flow={flow} stage={stage} editing={!readonly} onPlace={place} onLocate={locate} /> },
    { id: "files", title: "Files", icon: "folder", tall: true, body: <FilesPanel about={f} files={files} projectId={projectId} targets={[target]} takes="compositions; a template makes an instance" disabled={readonly} session={session} /> },
    { id: "layers", title: "Layers", icon: "layers", body: <PropertyList inert={readonly} className={cx(readonly && "dr-readonly")}><DrawLayers draw={draw} /></PropertyList> },
    { id: "properties", title: "Properties", icon: "info", body: chosen },
  ];
  /** Live and Passive belong to the flow that drives, and to nothing while the device runs one. */
  const off = !mine || runActive;
  const key = (a: Parameters<typeof keyFor<"flows">>[1]) => keyFor("flows", a), stops = playing || runsThis, noRun = !proxy || off, hint = (h: keyof typeof STAGE_HINTS) => key(STAGE_HINTS[h]);
  const drawing = stageLayout.on && !readonly, wide = (z: number) => setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))), tall = (h: number) => { setHeights({}); setTrackHeight(Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, h))); };
  const onDrawing = (id: "front" | "forward" | "backward" | "back" | "duplicate" | "group" | "ungroup", label: string, icon: IconName | undefined, run: () => void): Command => ({ id: `stage-${id}`, label, icon, kbd: hint(id), disabled: !drawing || !draw.can(id), run });
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: fileCommands({ duplicate: () => void flush().then(() => duplicateFile(f)), bin: () => void flush().then(() => binFiles({ project: projectId }, [f])).then((gone) => { if (gone) close(); }) }) },
    { id: "edit", label: "Edit", entries: [
      ...historyCommands({ can: history.canUndo, run: () => undo() }, { can: history.canRedo, run: () => redo() }, { undo: key("undo"), redo: key("redo") }, readonly), "-",
      { id: "all", label: "Select every keyframe and marker", kbd: key("all"), run: selectAll },
      { id: "remove", label: "Delete", icon: "trash", danger: true, kbd: key("remove"), disabled: readonly || (!sel.size && !onStageSel), run: () => void (onStageSel ? removeStageSel() : deleteSelected()) }, "-",
      { id: "marker", label: "Marker at the playhead", icon: "bookmark", kbd: key("marker"), disabled: readonly, run: () => addMarker(playhead) },
      { id: "marker-range", label: "Range marker: in, then out", kbd: key("markerRange"), disabled: readonly, run: markRange },
      { id: "add-track", label: "Add a track", icon: "plus", disabled: readonly, items: TRACK_MODELS.map((m) => ({ id: `add-${m.id}`, label: `${m.brand} ${m.model}`, run: () => addTrack(m.id) })) }, "-",
      { id: "click", label: "A click on a lane", value: mode, pick: (v) => setMode(v as "select" | "insert"), options: [{ value: "select", icon: "cursor", label: "Selects", kbd: key("selectMode") }, { value: "insert", icon: "plus", label: "Adds a keyframe", kbd: key("insertMode") }] },
      { id: "drawing", label: "On the stage", disabled: !drawing, items: [
        { id: "tool", label: "Tool", button: false, value: draw.tool, pick: (t) => draw.setTool(t as Parameters<typeof draw.setTool>[0]), options: draw.tools.map((t) => ({ value: t.id, label: t.label.split(":")[0] })) },
        { id: "stage-snap", label: "Snap", icon: "crosshair", checked: draw.snap, run: () => draw.setSnap(!draw.snap) }, "-",
        onDrawing("duplicate", "Duplicate", "copy", () => void draw.duplicate()), onDrawing("group", "Group", "group", () => void draw.group()), onDrawing("ungroup", "Ungroup", undefined, () => void draw.ungroup()), "-",
        onDrawing("front", "Bring to front", undefined, () => draw.order("front")), onDrawing("forward", "Bring forward", "arrow-up", () => draw.order("forward")), onDrawing("backward", "Send backward", "arrow-down", () => draw.order("backward")), onDrawing("back", "Send to back", undefined, () => draw.order("back")),
      ] },
      { id: "stages", label: "Stage", disabled: readonly, items: [
        { id: "stage-new", label: full ? `New stage (at most ${STAGES_MAX})` : "New stage", icon: "plus", disabled: full, run: newStage }, { id: "stage-rename", label: "Rename…", icon: "edit", button: false, run: stageOps.rename },
        { id: "stage-copy", label: "Duplicate the stage", icon: "copy", disabled: full, run: duplicateStage }, { id: "stage-paper", label: "Paper size…", icon: "maximize", run: stageOps.paper }, "-",
        { id: "stage-remove", label: "Delete…", icon: "trash", danger: true, button: false, run: stageOps.delete },
      ] },
    ] },
    { id: "view", label: "View", entries: [
      { id: "stage", label: "Stage", icon: "frame", kbd: key("stageToggle"), checked: stageLayout.on, run: toggleStage },
      stages.length > 1 && { id: "stage-shown", label: "Which stage", disabled: !stageLayout.on, value: stage.id, pick: pickStage, options: stages.map((s) => ({ value: s.id, label: s.name })) },
      { id: "stage-grid", label: "Grid on the stage", icon: "grid", checked: stage.grid !== false, disabled: !drawing, run: stageOps.grid },
      { id: "stage-zoom", label: "Zoom the stage", disabled: !stageLayout.on, items: [{ id: "stage-in", label: "In", icon: "plus", kbd: key("stageZoomIn"), button: false, run: stageView.zoomIn }, { id: "stage-out", label: "Out", icon: "minus", kbd: key("stageZoomOut"), button: false, run: stageView.zoomOut }, { id: "stage-fit", label: "Fit the stage", icon: "collapse", kbd: key("stageFit"), run: stageView.reset }] }, "-",
      ...(Object.keys(VIEW_LABELS) as (keyof FlowView)[]).map((k): Command => ({ id: `show-${k}`, label: VIEW_LABELS[k], checked: view[k], disabled: k === "tagsSelected" && !view.tags, run: () => setView({ ...view, [k]: !view[k] }) })), "-",
      { id: "keyframes", label: "Keyframes", button: false, value: kfSize, pick: (x) => setKfSize(x as "s" | "m" | "l"), options: [{ value: "s", label: "Small" }, { value: "m", label: "Medium" }, { value: "l", label: "Large" }] },
      { id: "tracks", label: "Tracks", items: [
        { id: "wider", label: "Wider", icon: "zoom-in", disabled: zoom >= ZOOM_MAX, run: () => wide(Math.round(zoom * 1.25 * 4) / 4) }, { id: "narrower", label: "Narrower", icon: "zoom-out", disabled: zoom <= ZOOM_MIN, run: () => wide(Math.round((zoom / 1.25) * 4) / 4) }, { id: "fit-width", label: "Fit the width", icon: "arrows-horizontal", disabled: zoom === 1, run: () => setZoom(1) }, "-",
        { id: "taller", label: "Taller", icon: "plus", button: false, disabled: trackHeight >= HEIGHT_MAX, run: () => tall(trackHeight + 8) }, { id: "lower", label: "Lower", icon: "minus", button: false, disabled: trackHeight <= HEIGHT_MIN, run: () => tall(trackHeight - 8) }, { id: "fit-height", label: "Fit the height", icon: "arrows-vertical", run: fitHeight },
      ] },
      { id: "step", label: "Intensity snaps to", button: false, value: String(levelStep), pick: (x) => setLevelStep(Number(x) as LevelStep), options: LEVEL_STEPS.map((n) => ({ value: String(n), label: `${n} %` })) },
      { id: "axis", label: "A drag changes", value: axisFocus ?? "both", pick: (x) => setAxisFocus(x === "both" ? null : (x as "time" | "level")), options: [{ value: "both", label: "Both" }, { value: "time", label: "Time" }, { value: "level", label: "Intensity" }] },
      { id: "customize", label: "Customize the keyframe panel…", icon: "sliders", run: () => openDialog((shut) => <Dialog fixed title="Customize the keyframe panel" onClose={shut}><Customize models={[...new Set(body.tracks.map((t) => t.model))]} /></Dialog>) },
    ] },
    { id: "lights", label: "Lights", entries: [
      { id: "live", label: "Live", icon: "wifi", checked: live && !off, disabled: off, button: { draw: () => <Switch checked={live && !off} disabled={off} onChange={setLive}>Live</Switch> }, run: () => setLive(!live) },
      { id: "passive", label: "Passive: this flow's lights at 0", icon: "moon", checked: passive, disabled: off, run: () => setPassive(!passive) },
      { id: "drive", label: "Drive from here", icon: "bulb", disabled: mine || runActive, button: { draw: () => (mine ? null : <Button size="sm" disabled={runActive} title={runActive ? "The device runs a flow: stop it first" : "Live, Play, Passive and Run on device go to this flow"} onClick={() => void driveFromHere()}>Drive from here</Button>) }, run: () => void driveFromHere() }, "-",
      { id: "reconnect", label: "Reconnect all devices", icon: "refresh", disabled: !proxy, run: () => { askProxy({ type: "reconnect" }); toast("Reconnecting, one device at a time"); } },
      { id: "light-groups", label: "Light groups…", icon: "group", run: () => openDialog((shut) => <GroupsDialog body={() => liveBody(latest.current, readNow())} nameOf={(id) => devices.find((d) => d.id === id)?.name} fileName={fileName} close={shut} />) },
    ] },
    { id: "playback", label: "Playback", entries: [
      { id: "play", label: stops ? "Stop" : "Play from the playhead", icon: stops ? "stop" : "play", kbd: key("play"), run: play, button: { draw: () => <><span className="fl-time">{fmtClock(runsThis ? runAt : playhead)} / {fmtSeconds(flow.durationMs)}</span><Button size="sm" variant={stops ? "secondary" : "primary"} icon={stops ? "stop" : "play"} title={playing ? `${tip("Stop and go back", "flows", "play")}; ${key("stopHere")} stops here` : proxy && !off ? tip("Play from the playhead", "flows", "play") : `${tip("Play from the playhead", "flows", "play")}: on the stage only, no light is driven`} onClick={play}>{stops ? "Stop" : "Play"}</Button></> } },
      { id: "stop-here", label: "Stop here", kbd: key("stopHere"), disabled: !playing, run: () => setPlaying(false) },
      { id: "to-start", label: "To the start", icon: "skip-back", disabled: runsThis, run: () => { setPlaying(false); setPlayhead(0); } },
      { id: "loop", label: "Loop", icon: "repeat", checked: !!body.loop, disabled: readonly, run: () => change((b) => ({ ...b, loop: !b.loop })) }, "-",
      { id: "run", label: "Run on device", icon: "mobile", disabled: noRun, button: { text: true }, run: () => void runOnPhone(0) },
      { id: "run-here", label: "Run on the device from the playhead", icon: "skip-forward", disabled: noRun, run: () => void runOnPhone(playhead) },
    ] },
  ];
  return (
    <Frame app="flows" file={f} slate={fileSlate(f)} name={f.name} onRename={lock.editing ? (to) => store.rename(f, to, lock.holder) : undefined} menus={menus}
      lock={<LockControl what="flow" editing={lock.editing} by={lock.by} onStop={() => void lock.stop(async () => { await flush(); })} onEdit={() => void lock.edit()} onTakeOver={() => void lock.takeOver()} />}
      saved={lock.editing ? <SavedMark state={status} /> : undefined}
      bar={["undo", "redo", "click", "live", "passive", "drive", BAR_GAP, "stage", "to-start", "run", "play"]}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, oneSide: true, zoneSizes: { left: 440, right: 340, bottom: 280 }, panels: dock }}
      status={<>
        <strong className={cx("fl-drive", drives && "is-on")}><i />{drives ? (runActive ? "Runs on the device" : "Drives the lights") : runActive ? `“${run?.name ?? "A flow"}” runs on the device` : driver ? `“${driver.name}” drives the lights` : "Nothing drives the lights"}</strong>
        <span>{proxy ? `Proxy: ${hw.state!.phone.name || "a device"}` : "No proxy"}</span>
        <span>{count(there.length, "track")} · {count(there.reduce((n, t) => n + t.keyframes.length, 0), "keyframe")} · {count((body.markers ?? []).length, "marker")}{body.loop ? " · loops" : ""}{playing ? " · playing" : ""}{lock.editing ? "" : lock.live ? " · read-only, live" : " · read-only, read again every 5 s"}</span></>}>
      {centre}
    </Frame>
  );
}
