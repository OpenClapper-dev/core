// The Flows app (docs/features/flows.md, docs/rewrite/ux-6-devices.md): the project's flows in a panel, the chosen
// one's tracks in the middle, what is chosen in them in the other panel (the Dock: move, size, collapse, stack as
// tabs). One person edits a flow at a time (the edit lock); the others watch. It plays through the phone that holds
// the connections, or runs on that phone itself. The same editor runs in the phone and tablet app's web view.
import "../hardware/hardware.css";
import "./flows.css";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Badge, Banner, Button, Dock, DropdownMenu, EmptyState, Icon, ListRow, List, NumberInput, Popover, Segmented, Select, Slider, Spinner, StatusBar, Switch, TextInput, Toolbar, ToolbarSpacer,
  cx, dockMove, dockShow, useDockLayout, type DockPanel,
} from "@openclapper/design";
import { CATALOGUE, fixtureKind, groupsGlance, modelOf, type HardwareBody } from "@openclapper/ext-hardware";
import { addKeyframe as addKeyframeTo, batchOffer, shiftIntensity, copyStage, resizeStage, emptyStage, flowBodyOf, nextStageName, setLock, stageOf, STAGES_MAX, STAGE_NAME_MAX, withoutLight, FlowPlayer, FLOW_MAX_MS, fmtClock, fmtSeconds, inFade, LEVEL_STEPS, moveKeyframes, setKeyframe, setMargin, setRun, snap, SNAP_MS, START_KEYFRAME, startKeyframe, TRACK_COLORS, addGroup, groupDevices, groupsWithout, groupTracks, moveTracks, removeGroup, renameGroup, setTrackGroup, type Flow, type FlowBody, type FlowMarker, type FlowTrack, type FlowStage, type Keyframe, type LevelStep, type SendLight } from "@openclapper/ext-flows";
import * as api from "../../api";
import type { FileRec } from "../../api";
import type { AppProps } from "../../apps/registry";
import * as store from "../../files";
import { confirm, openDialog, prompt, toast, toastError } from "../../hosts";
import { bind, useKeys } from "../../keys";
import { useEditLock } from "../../lock";
import { usePeople } from "../../people";
import { useProjects } from "../../projects";
import { useUser } from "../../user";
import { claim as claimDevices, command as sendCommand, request as askProxy, setBusyDevices, useHardware } from "../hardware/link";
import { LightGroups, CameraKeyframe, FadeInspect, LightKeyframe, MarkerInspect, NothingChosen, SelectionInspect, TrackInspect } from "./inspect";
import { keyOf, Lanes, markKey, markOf, splitKey } from "./lanes";
import { requestRun, useRun } from "./run";
import { keepShown, useFlowView, useKeyframeSize, useAxisFocus, useLevelStep, useStageLayout, useTrackHeight, useZoom, VIEW_LABELS, ZOOM_MAX, ZOOM_MIN, type FlowView } from "./view";
import { Customize, usePanelHides } from "./customize";
import { LightInspect, ObjectInspect, ObjectsInspect, PaperDialog, PlacePalette, placeLight, StagePane, type StageDrawing, type StagePhoto, type StageSel, type StageTool } from "./stage";
import { imageUrl } from "../../media";
import { toEdit, toStore } from "../../canvas/geometry";

const SAVE_AFTER_MS = 400;
const TRACK_MODELS = CATALOGUE.filter((m) => m.type === "light" || m.type === "camera");
/** The flow as this code reads it, upgraded from the version it was saved at (a stored body is upgraded on its next save). */
const bodyOf = (f: FileRec): FlowBody => flowBodyOf(f.body, f.body_version);

export function FlowsApp({ projectId, setTitle, setRoute, resource, focused }: AppProps) {
  const { files } = store.useRoot({ project: projectId });
  const flows = (files ?? []).filter((f) => f.type === "flow").sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const [chosen, setChosen] = useState<string | null>(resource?.id ?? null);
  useEffect(() => { if (resource?.id) setChosen(resource.id); }, [resource?.id]);
  useEffect(() => { if (files && !flows.some((f) => f.id === chosen)) setChosen(flows[0]?.id ?? null); }, [files, flows.map((f) => f.id).join(",")]);
  const f = flows.find((x) => x.id === chosen) ?? null;
  useEffect(() => { setTitle(f ? `Flows · ${f.name}` : "Flows"); setRoute(f ? f.id : ""); }, [f?.id, f?.name]);
  const create = async () => {
    try { const made = await store.create({ project: projectId }, "flow"); setChosen((made as FileRec).id); } catch (e) { toastError(e); }
  };
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  const list = (
    <List className="fl-list">
      {flows.map((x) => <ListRow key={x.id} icon="timeline" selected={x.id === chosen} onClick={() => setChosen(x.id)} meta={fmtSeconds(bodyOf(x).durationMs)}>{x.name}</ListRow>)}
      {!flows.length && <EmptyState icon="timeline" title="No flows yet">Tracks of lights and cameras, keyframes on them, played through a device.</EmptyState>}
    </List>
  );
  return f ? <FlowEditor key={f.id} f={f} projectId={projectId} active={focused} list={list} onNew={() => void create()} onGone={() => setChosen(null)} />
    : <Empty list={list} onNew={() => void create()} />;
}

function Empty({ list, onNew }: { list: preact.ComponentChildren; onNew: () => void }) {
  const [panels, setPanels] = useDockLayout("flows", { left: { tabs: ["flows"] }, right: { tabs: ["chosen"] } });
  const dock: DockPanel[] = [{ id: "flows", title: "Flows", icon: "timeline", actions: <Button size="sm" variant="quiet" icon="plus" onClick={onNew}>New flow</Button>, body: list }, { id: "chosen", title: "Chosen", icon: "cursor", body: <NothingChosen /> }];
  return <div className="oc-app"><Dock panels={dock} layout={panels} onLayoutChange={setPanels} zoneSizes={{ left: 280, right: 340 }}><div className="fl-stage st-center"><EmptyState icon="timeline" title="No flow chosen"><Button variant="primary" icon="plus" onClick={onNew}>New flow</Button></EmptyState></div></Dock></div>;
}

/**
 * One flow: the document under the edit lock (saved a moment after each change), the player shared with the device,
 * Live (the devices follow the playhead and every edit while stopped), running on the device, and the editing.
 */
function FlowEditor({ f, projectId, active, list, onNew, onGone }: { f: FileRec; projectId: string; active: boolean; list?: preact.ComponentChildren; onNew?: () => void; onGone?: () => void }) {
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
  const [body, setBody] = useState<FlowBody>(() => bodyOf(f));
  const latest = useRef(body);
  latest.current = body;
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const past = useRef<FlowBody[]>([]), future = useRef<FlowBody[]>([]), lastStep = useRef(0);
  const [status, setStatus] = useState<"saved" | "waiting" | "saving" | "failed">("saved");
  const lock = useEditLock(f, nameOf, (x) => { const b = bodyOf(x); latest.current = b; setBody(b); past.current = []; future.current = []; }, () => { if (pending.current) { clearTimeout(pending.current); void save(); } },
    { realtime: project?.canvas_live === "realtime", onRemote: (d) => { const b = { ...bodyOf(f), ...(d.body as Partial<FlowBody>) }; latest.current = b; setBody(b); } });
  // The name as typed (#426): saved once typing settles, on Enter or on leaving the field, not on every key; the field
  // shows the draft until the server has the name, so a reload in between does not put old text back.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const nameWait = useRef<{ timer: ReturnType<typeof setTimeout> | null; draft: string | null }>({ timer: null, draft: null });
  const saveName = () => {
    const w = nameWait.current, v = w.draft;
    if (w.timer) clearTimeout(w.timer);
    w.timer = null; w.draft = null;
    if (v === null) return;
    const n = v.trim();
    if (!n || n === f.name) { setNameDraft((d) => (d === v ? null : d)); return; }
    void store.rename(f, n, lock.editing ? lock.holder : undefined).catch(toastError).finally(() => setNameDraft((d) => (d === v ? null : d)));
  };
  const typeName = (v: string) => {
    setNameDraft(v);
    const w = nameWait.current;
    w.draft = v;
    if (w.timer) clearTimeout(w.timer);
    w.timer = setTimeout(saveName, 700);
  };
  const saveNameRef = useRef(saveName);
  saveNameRef.current = saveName;
  useEffect(() => () => saveNameRef.current(), []);
  async function save(): Promise<string | null> {
    pending.current = null;
    if (!lock.held()) return null;
    setStatus("saving");
    try {
      const rec = await api.putFileLocked(f.id, { body: latest.current as unknown as Record<string, unknown> }, lock.holder);
      setStatus(pending.current ? "waiting" : "saved");
      void store.loadFiles({ project: projectId }, [f.id]);
      return rec.updated_at ?? null;
    } catch (e) {
      setStatus("failed");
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
    latest.current = b; setBody(b);
    setStatus("waiting");
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_AFTER_MS);
    lock.send(() => ({ body: latest.current as unknown as Record<string, unknown> }));
  };
  const change = (fn: (b: FlowBody) => FlowBody) => {
    if (readonly) return;
    const before = latest.current, b = fn(before);
    if (b === before) return;
    const now = Date.now();
    if (now - lastStep.current > 700) { past.current = [...past.current.slice(-99), before]; future.current = []; }
    lastStep.current = now;
    apply(b);
  };
  /** A new length; what a shorter one cuts off is said, with the way back. */
  const setLength = (seconds: number) => {
    if (!(seconds > 0)) return;
    const before = latest.current, d = Math.min(FLOW_MAX_MS, Math.max(1000, snap(seconds * 1000)));
    if (d === before.durationMs) return;
    const keys = before.tracks.reduce((n, t) => n + t.keyframes.filter((k) => k.at > d).length, 0), marks = (before.markers ?? []).filter((m) => m.at > d).length;
    // A step of its own, so Undo brings back exactly what the cut took.
    lastStep.current = 0;
    change((b) => ({ ...b, durationMs: d, tracks: b.tracks.map((t) => ({ ...t, keyframes: t.keyframes.filter((k) => k.at <= d) })), markers: (b.markers ?? []).filter((m) => m.at <= d).map((m) => (m.end !== undefined && m.end > d ? { ...m, end: d } : m)) }));
    lastStep.current = 0;
    const cut = [keys && `${keys} keyframe${keys === 1 ? "" : "s"}`, marks && `${marks} marker${marks === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
    if (cut) toast(`${cut} after ${fmtSeconds(d)} removed with the shorter length`, { tone: "info", action: { label: "Undo", onClick: () => { undo(); } } });
  };
  const undo = () => { if (readonly) return false; const b = past.current.pop(); if (!b) return false; future.current.push(latest.current); lastStep.current = 0; apply(b); };
  const redo = () => { if (readonly) return false; const b = future.current.pop(); if (!b) return false; past.current.push(latest.current); lastStep.current = 0; apply(b); };
  useEffect(() => { past.current = []; future.current = []; }, [lock.editing]);
  // ---------- The stages (#426): which one is shown is kept per browser, per flow ----------
  const [stageLayout, setStageLayout] = useStageLayout();
  // A flow without stages shows an empty first one; the first change made on it (drawn, placed) stores it.
  const blank = useMemo(() => emptyStage(crypto.randomUUID(), "Stage 1"), [f.id]);
  const stages = body.stages?.length ? body.stages : [blank];
  const stage = stageOf(stages, stageLayout.shown?.[f.id])!;
  const showStageId = (id: string) => setStageLayout({ ...stageLayout, shown: keepShown(stageLayout.shown, f.id, id) });
  /** A change of the stage shown; on the empty first one, that stage is stored with it. */
  const changeStage = (fn: (s: FlowStage) => FlowStage) => change((b) => {
    const list = b.stages?.length ? b.stages : [blank], cur = stageOf(list, stage.id)!, n = fn(cur);
    return n === cur ? b : { ...b, stages: list.map((s) => (s.id === cur.id ? n : s)) };
  });
  /** A change of the list of stages (new, rename, duplicate, delete): one undo step like any other. */
  const changeStages = (fn: (list: FlowStage[]) => FlowStage[]) => change((b) => ({ ...b, stages: fn(b.stages?.length ? b.stages : [blank]) }));
  const patchTrack = (id: string, fn: (t: FlowTrack) => FlowTrack) => change((b) => ({ ...b, tracks: b.tracks.map((t) => (t.id === id ? fn(t) : t)) }));
  const flow: Flow = { id: f.id, name: f.name, updatedAt: f.updated_at ?? "", ...body };

  // ---------- Playing through the proxy, Live ----------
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
  const send: SendLight = (id, cmd, together) => { if (proxyRef.current && !passiveRef.current) sendCommand(id, cmd, together); };
  const player = useRef<FlowPlayer | null>(null);
  player.current ??= new FlowPlayer(() => flowRef.current, send, { now: () => performance.now(), setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>) },
    { tick: (t) => setPlayhead(t), end: (t) => { setPlayhead(t); setPlaying(false); } });
  useEffect(() => {
    if (!playing) return;
    // The devices it drives are locked in Devices while it plays.
    if (proxyRef.current) setBusyDevices(flowRef.current.tracks.flatMap((t) => (t.device && !t.muted ? [t.device] : [])));
    player.current!.play(playhead);
    return () => { player.current!.stop(); setBusyDevices([]); };
  }, [playing]);
  useEffect(() => () => player.current?.stop(), []);
  // After a run on the device, Live sends everything again: the devices show what the phone left them at.
  useEffect(() => { if (!runActive) player.current?.emitter.reset(); else setPlaying(false); }, [runActive]);
  // A proxy that (re)appears knows nothing of what was sent before: Live sends everything again.
  useEffect(() => { if (proxy) player.current?.emitter.reset(); }, [proxy, hw.state?.phone.id]);
  const tracksKey = JSON.stringify([body.tracks, body.groups]);
  useEffect(() => { if (!playing && live && !runActive && proxy && !passive) player.current!.emitter.emit(flowRef.current, playhead, false, send); }, [playhead, tracksKey, live, playing, proxy, runActive, passive]);
  // The flow holds the lights of its tracks while Live or playing (passive mode, #426); Passive puts them to 0.
  const devicesKey = body.tracks.flatMap((t) => (t.device && !t.muted ? [t.device] : [])).join(",");
  // The declared groups (#518): the proxy makes them while the flow holds its lights.
  const groupsKey = JSON.stringify(groupDevices(body));
  useEffect(() => {
    claimDevices(`flow:${f.id}`, devicesKey && (passive || (proxy && (live || playing))) ? { flows: [{ devices: devicesKey.split(","), passive, groups: JSON.parse(groupsKey) as string[][] }] } : null);
    if (!passive) player.current?.emitter.reset();
  }, [devicesKey, groupsKey, passive, proxy, live, playing]);
  useEffect(() => () => claimDevices(`flow:${f.id}`, null), []);
  // The phone's position, carried on between its reports.
  const [, tickRun] = useState(0);
  useEffect(() => { if (!runsThis) return; const h = setInterval(() => tickRun((n) => n + 1), 100); return () => clearInterval(h); }, [runsThis]);
  const runAt = (() => {
    if (!runsThis || !run || run.phase !== "playing" || !run.durationMs) return run?.atMs ?? 0;
    const t = run.atMs + (performance.now() - run.receivedAt);
    return run.loop ? t % run.durationMs : Math.min(run.durationMs, t);
  })();

  const play = () => {
    if (runActive) { requestRun({ type: "stop" }); return; }
    if (playing) { setPlaying(false); setPlayhead(playFrom.current); return; }
    // Without a proxy, Play drives the stage alone (#426): the player runs, nothing is sent.
    const from = playhead >= flow.durationMs ? 0 : playhead;
    playFrom.current = from; setPlayhead(from); setPlaying(true);
  };
  const runOnPhone = async (from: number) => {
    if (!proxy) return;
    const fading = flow.tracks.filter((t) => t.device && !t.muted && inFade(t.keyframes, from)).length;
    if (from > 0 && fading) toast(`${fading} track${fading === 1 ? " starts" : "s start"} inside a fade: ${fading === 1 ? "its light jumps" : "their lights jump"} to the value there, then ${fading === 1 ? "fades" : "fade"} the rest`, { tone: "info" });
    // The phone plays exactly what was saved: save first (as the editor), else what the server has.
    const revision = lock.editing ? await flush() : f.updated_at;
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
  const [zoom, setZoom] = useZoom();
  const [heights, setHeights] = useState<Record<string, number>>({});
  const rangeIn = useRef<number | null>(null);
  useEffect(() => { if (readonly) { setSel(new Set()); setTile(null); } }, [readonly]);
  const select = (keys: Iterable<string>, add = false) => { setTile(null); setTrackPick(null); setSel(new Set([...(add ? sel : []), ...keys])); };
  const selMarker = sel.size === 1 ? markOf([...sel][0]) : null;
  const newId = () => crypto.randomUUID();

  // ---------- The stage (#426) ----------
  const [drawing, setDrawing] = useState<StageDrawing>({ tool: "select", colour: "#ECECEA", stencil: "user", snap: true });
  const [stageSel, setStageSel] = useState<StageSel>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const { files: projectFiles } = store.useRoot({ project: projectId });
  const photos = useMemo<StagePhoto[]>(() => (projectFiles ?? []).filter((x) => x.type === "photo" && x.photo?.stored.preview)
    .map((x) => ({ id: x.id, name: x.name, thumb: imageUrl(x.id, "thumbnail"), src: imageUrl(x.id, "preview") })), [projectFiles]);
  // One selection: choosing in the lanes lets go of what was chosen on the stage, and the other way round (pickOnStage).
  useEffect(() => { if (sel.size || tile || trackPick) setStageSel(null); }, [sel, tile, trackPick]);
  // What is chosen on the stage must still be there (an undo, someone else's save).
  useEffect(() => {
    if (stageSel?.kind === "light" && !stage.lights.some((l) => l.track === stageSel.track)) setStageSel(null);
    if (stageSel?.kind === "obj") {
      const left = stageSel.ids.filter((id) => stage.objects.some((o) => o.id === id));
      if (left.length !== stageSel.ids.length) setStageSel(left.length ? { kind: "obj", ids: left } : null);
    }
  }, [stage, stageSel]);
  const pickOnStage = (s: StageSel) => { if (s) { setSel(new Set()); setTile(null); setTrackPick(null); } setStageSel(s); };
  const pointAt = (track: string) => { setFlash(track); setTimeout(() => setFlash((x) => (x === track ? null : x)), 2300); };
  const showStage = () => { if (!stageLayout.on) setStageLayout({ ...stageLayout, on: true }); };
  const place = (track: string, at?: [number, number]) => {
    if (readonly) return;
    showStage();
    changeStage((s) => placeLight(s, track, at));
    setDrawing((d) => ({ ...d, tool: "select" }));
    pickOnStage({ kind: "light", track }); pointAt(track);
  };
  const locate = (track: string) => { showStage(); pickOnStage({ kind: "light", track }); pointAt(track); };
  const showTrack = (track: string) => {
    setStageSel(null); setSel(new Set()); setTile(null); setTrackPick(track);
    requestAnimationFrame(() => stageRef.current?.querySelector(`[data-row="${CSS.escape(track)}"]`)?.scrollIntoView({ block: "nearest" }));
  };
  const removeStageSel = () => {
    if (readonly || !stageSel) return false;
    if (stageSel.kind === "light") changeStage((s) => withoutLight(s, stageSel.track));
    else changeStage((s) => ({ ...s, objects: s.objects.filter((o) => !stageSel.ids.includes(o.id)) }));
    setStageSel(null);
  };
  const stageTool = (tool: StageTool) => () => { if (!stageLayout.on || readonly) return false; setDrawing((d) => ({ ...d, tool })); };
  /** The divider under the stage: dragged, the stage takes more or less of the room; the lanes keep at least some. */
  const splitDrag = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement, y0 = e.clientY, h0 = stageLayout.h, max = Math.max(160, (stageRef.current?.clientHeight ?? 800) - 180);
    el.setPointerCapture(e.pointerId); el.classList.add("is-drag");
    el.onpointermove = (ev) => setStageLayout({ ...stageLayout, on: true, h: Math.round(Math.min(max, Math.max(140, h0 + ev.clientY - y0))) });
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; el.onpointerup = null; el.onpointercancel = null; el.classList.remove("is-drag"); };
  };
  /** Asked first (#426): a track goes with all its keyframes; undo brings it back. */
  const askRemoveTrack = async (id: string) => {
    const t = latest.current.tracks.find((x) => x.id === id);
    if (!t || readonly) return;
    const n = t.keyframes.length;
    if (!(await confirm({ danger: true, title: `Remove “${t.name}”?`, message: `Its ${n} keyframe${n === 1 ? "" : "s"} go with it; its markers stay as the flow's. Undo brings it back.`, confirmLabel: "Remove" }))) return;
    removeTrackAll(id);
    setTrackPick((x) => (x === id ? null : x));
  };
  const removeTrackAll = (id: string) => change((b) => groupsWithout({ ...b, tracks: b.tracks.filter((t) => t.id !== id), markers: (b.markers ?? []).map((m) => (m.trackId === id ? { id: m.id, at: m.at, name: m.name, ...(m.end !== undefined ? { end: m.end } : {}) } : m)), ...(b.stages ? { stages: b.stages.map((s) => withoutLight(s, id)) } : {}) }, id));
  // Groups (#518): a track's panel puts it into one; the group's head in the lanes renames or removes it.
  const groupActions = (trackId: string) => ({
    groups: body.groups ?? [],
    onGroup: (id: string | null) => change((b) => (id === "new" ? addGroup(b, newId(), [trackId]) : setTrackGroup(b, trackId, id))),
    onRename: (id: string, name: string) => change((b) => renameGroup(b, id, name)),
    onRemoveGroup: (id: string) => change((b) => removeGroup(b, id)),
  });

  // The stage picker and its menu (#426): perspectives on the same tracks; the shown one is this browser's.
  const pickStage = (id: string) => { setStageSel(null); showStageId(id); };
  const newStage = () => { const id = newId(); changeStages((l) => [...l, emptyStage(id, nextStageName(l))]); pickStage(id); };
  const duplicateStage = () => { const id = newId(); changeStages((l) => { const i = l.findIndex((s) => s.id === stage.id); return [...l.slice(0, i + 1), copyStage(l[i] ?? stage, id), ...l.slice(i + 1)]; }); pickStage(id); };
  const renameStage = async () => {
    const name = await prompt({ title: "Rename the stage", label: "Name", value: stage.name, confirmLabel: "Rename", check: (v) => (!v.trim() ? "A stage needs a name" : v.trim().length > STAGE_NAME_MAX ? `At most ${STAGE_NAME_MAX} characters` : null) });
    if (name?.trim() && name.trim() !== stage.name) changeStages((l) => l.map((s) => (s.id === stage.id ? { ...s, name: name.trim() } : s)));
  };
  const deleteStage = async () => {
    const what = [stage.objects.length && `${stage.objects.length} drawn`, stage.lights.length && `${stage.lights.length} ${stage.lights.length === 1 ? "light" : "lights"} placed`, stage.underlay && "an underlay"].filter(Boolean).join(", ");
    if (!(await confirm({ title: `Delete “${stage.name}”?`, message: `${what ? `Its drawing and placements go with it (${what}). ` : ""}The tracks stay. Undo brings it back.`, confirmLabel: "Delete", danger: true }))) return;
    const i = stages.findIndex((s) => s.id === stage.id), next = stages[i + 1] ?? stages[i - 1];
    changeStages((l) => l.filter((s) => s.id !== stage.id));
    if (next) pickStage(next.id); else setStageSel(null);
  };
  const full = stages.length >= STAGES_MAX;
  const stageOps: Record<string, () => void> = { paper: () => openDialog((close) => <PaperDialog stage={stage} close={close} onApply={(c, rws, a) => changeStage((s) => resizeStage(s, c, rws, a))} />), new: newStage, rename: () => void renameStage(), duplicate: duplicateStage, delete: () => void deleteStage() };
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
    const { body: next, keyframe: k } = addKeyframeTo(latest.current, trackId, at, newId());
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
    if (rangeIn.current === null) { rangeIn.current = playhead; toast(`In at ${fmtSeconds(playhead)}: move the playhead, Shift+M again for the out point`, { tone: "info" }); return; }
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
  useKeys(bind("flows", {
    stageToggle: () => toggleStage(),
    play: () => play(),
    stopHere: () => { if (!playing) return false; setPlaying(false); },
    selectMode: () => { setMode("select"); setDrawing((d) => ({ ...d, tool: "select" })); },
    insertMode: () => setMode("insert"),
    marker: () => addMarker(playhead),
    markerRange: () => markRange(),
    remove: () => (stageSel ? removeStageSel() : deleteSelected()),
    undo: () => undo(), redo: () => redo(),
    stagePen: stageTool("pen"), stageLine: stageTool("line"), stageArrow: stageTool("arrow"), stageRect: stageTool("rect"), stageEllipse: stageTool("ellipse"), stageText: stageTool("text"), stageStencil: stageTool("stencil"), stageEraser: stageTool("eraser"),
    all: () => select([...body.tracks.flatMap((t) => t.keyframes.map((k) => keyOf(t.id, k.id))), ...(body.markers ?? []).map((m) => markKey(m.id))]),
    clear: () => { if (!sel.size && !tile && !trackPick && !stageSel) return false; setSel(new Set()); setTile(null); setTrackPick(null); setStageSel(null); },
  }), active);

  const remove = async () => {
    if (!(await confirm({ danger: true, title: `Delete “${f.name}”?`, message: "It goes to the recycle bin of the project.", confirmLabel: "Delete" }))) return;
    try { await store.bin({ project: projectId }, [f.id]); onGone?.(); } catch (e) { toastError(e); }
  };
  const duplicate = async () => { try { await store.duplicate(f, { name: `${f.name}, copy`.slice(0, 120) }); } catch (e) { toastError(e); } };
  /**
   * Fit height: every track shares the room there is. Measured, not guessed: what is not a track (ruler, markers,
   * padding, the add row) and what a row has beyond the track height (the graph's strip, borders) come off first.
   */
  const stageRef = useRef<HTMLDivElement>(null);
  // Alt with the wheel over the tracks (#426): the timeline wider or narrower, the time under the pointer kept in place.
  const zoomNow = useRef(zoom); zoomNow.current = zoom;
  useEffect(() => {
    const scroll = stageRef.current?.querySelector<HTMLElement>(".fl-scroll"); if (!scroll) return;
    const wheel = (e: WheelEvent) => {
      if (!e.altKey) return;
      e.preventDefault();
      const z0 = zoomNow.current, z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z0 * Math.exp(-(e.deltaY || e.deltaX) * 0.0025) * 100) / 100));
      if (z === z0) return;
      const ruler = scroll.querySelector<HTMLElement>(".fl-ruler");
      const r0 = ruler?.getBoundingClientRect();
      // The pointer's place in the ruler, as a share of it, stays under the pointer once the ruler is wider.
      const frac = r0 ? (e.clientX - r0.left) / r0.width : 0;
      setZoom(z);
      requestAnimationFrame(() => { const r1 = ruler?.getBoundingClientRect(); if (r1) scroll.scrollLeft += r1.left + frac * r1.width - e.clientX; });
    };
    scroll.addEventListener("wheel", wheel, { passive: false });
    return () => scroll.removeEventListener("wheel", wheel);
  }, [stageLayout.on]);
  // A light chosen on the stage (#426): its track is brought into view in the lanes.
  useEffect(() => {
    if (stageSel?.kind !== "light") return;
    stageRef.current?.querySelector<HTMLElement>(`.fl-scroll .fl-row[data-row="${stageSel.track}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [stageSel?.kind === "light" ? stageSel.track : null]);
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
  const one = sel.size === 1 && !selMarker ? splitKey([...sel][0]) : null;
  const selTrack = one ? body.tracks.find((t) => t.id === one[0]) : undefined;
  const selKf = one && selTrack ? selTrack.keyframes.find((k) => k.id === one[1]) ?? null : null;
  const tileTrack = tile ? body.tracks.find((t) => t.id === tile.trackId) : undefined;
  const tileKf = tile && tileTrack ? tileTrack.keyframes.find((k) => k.id === tile.toId) ?? null : null;
  const pickedTrack = trackPick ? body.tracks.find((t) => t.id === trackPick) : undefined;
  const marker = selMarker ? body.markers?.find((m) => m.id === selMarker) : undefined;
  // Through the shared rule, so a new time or margin pushes the neighbours as a drag does (#426).
  const setKf = (tr: FlowTrack, _k: Keyframe) => (next: Keyframe) => change((b) => setKeyframe(b, tr.id, next));
  const chosen = stageSel?.kind === "light"
    ? <LightInspect flow={flow} stage={stage} track={stageSel.track} t={runsThis ? runAt : playhead} editing={!readonly} onLight={(fn) => changeStage((s) => ({ ...s, lights: s.lights.map((l) => (l.track === stageSel.track ? fn(l) : l)) }))} onShowTrack={() => showTrack(stageSel.track)} onRemove={() => removeStageSel()} />
    : stageSel?.kind === "obj" && stageSel.ids.length === 1
    ? <ObjectInspect stage={stage} id={stageSel.ids[0]} editing={!readonly} onChange={(fn) => changeStage((s) => ({ ...s, objects: s.objects.map((o) => (o.id === stageSel.ids[0] ? toStore(fn(toEdit(o))) : o)) }))} onDelete={() => removeStageSel()} />
    : stageSel?.kind === "obj"
    ? <ObjectsInspect stage={stage} ids={stageSel.ids} editing={!readonly} onChange={(fn) => changeStage((s) => ({ ...s, objects: s.objects.map((o) => (stageSel.ids.includes(o.id) ? toStore(fn(toEdit(o))) : o)) }))} onDelete={() => removeStageSel()} />
    : readonly && (selKf || tileKf || marker || pickedTrack)
    ? <div className="fl-inspect"><p className="fl-note">{runsThis ? "Running on the device: locked until it stops." : "Read-only: Edit to change it."}</p></div>
    : selKf && selTrack ? (modelOf(selTrack.model)?.type === "camera"
      ? <CameraKeyframe key={selKf.id} kf={selKf} durationMs={body.durationMs} hide={hidesOf(selTrack.model)} onChange={setKf(selTrack, selKf)} onDelete={() => deleteSelected()} />
      : <LightKeyframe key={selKf.id} kf={selKf} track={selTrack} durationMs={body.durationMs} hide={hidesOf(selTrack.model)} onChange={setKf(selTrack, selKf)} onDelete={() => deleteSelected()}
        onLock={(p, on) => change((b) => setLock(b, selTrack.id, p, on))} />)
    : tileKf && tileTrack ? <FadeInspect kf={tileKf} track={tileTrack}
      onChange={(curve) => patchTrack(tileTrack.id, (t) => ({ ...t, keyframes: t.keyframes.map((k) => { if (k.id !== tileKf.id) return k; const n = { ...k }; if (curve) n.fadeIn = curve; else { delete n.fadeIn; delete n.fadeStepped; } return n; }) }))}
      onStepped={(st) => patchTrack(tileTrack.id, (t) => ({ ...t, keyframes: t.keyframes.map((k) => { if (k.id !== tileKf.id) return k; const n = { ...k }; if (st) n.fadeStepped = true; else delete n.fadeStepped; return n; }) }))} />
    : marker ? <MarkerInspect key={marker.id} m={marker} flow={flow} onChange={(fn) => patchMarker(marker.id, fn)} onDelete={() => { change((b) => ({ ...b, markers: (b.markers ?? []).filter((m) => m.id !== marker.id) })); setSel(new Set()); }} />
    : pickedTrack ? <TrackInspect tr={pickedTrack} custom={heights[pickedTrack.id] !== undefined} onChange={(fn) => patchTrack(pickedTrack.id, fn)} onHeight={() => setHeights((h) => { const n = { ...h }; delete n[pickedTrack.id]; return n; })}
      onRemove={() => void askRemoveTrack(pickedTrack.id)} group={groupActions(pickedTrack.id)} />
    : sel.size > 1 ? <SelectionInspect n={sel.size} offer={batchOffer(body, sel, hidesOf)} levelStep={levelStep} durationMs={body.durationMs} onChange={change} onDelete={() => deleteSelected()} />
    : <NothingChosen />;

  // ---------- The stage ----------
  const lanes = (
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
      onMarkerAdd={addMarker} onMarkerPick={(id) => pickMarker(id)} onMarkerResize={(id, edge, at) => patchMarker(id, (m) => ({ ...m, [edge]: at }))} marked={stageSel?.kind === "light" ? stageSel.track : null} />
  );
  const centre = (
    <div className="fl-stage" ref={stageRef}>
      <div className="fl-bar">
        <Segmented label="Click on a lane" value={mode} onChange={(v: string) => setMode(v as "select" | "insert")} options={[{ value: "select", icon: "cursor", title: "Select (V): clicks select, never add" }, { value: "insert", icon: "plus", title: "Insert (I): a click on a lane adds a keyframe; Alt+click adds in Select too" }]} />
        <Button size="sm" variant="quiet" icon="undo" label="Undo (Mod+Z): tracks and stage" disabled={readonly || !past.current.length} onClick={() => undo()} />
        <Button size="sm" variant="quiet" icon="redo" label="Redo (Mod+Shift+Z)" disabled={readonly || !future.current.length} onClick={() => redo()} />
        <Switch checked={live} onChange={setLive}>Live</Switch>
        <Button size="sm" variant={passive ? "secondary" : "quiet"} selected={passive} icon="moon" label={passive ? "Passive: this flow's lights are at 0. Click to let the flow drive them again" : "Passive: put this flow's lights to 0 (Keep on or not)"} onClick={() => setPassive(!passive)} />
        {/* The connections from here (#514): Reconnect all as in Devices, and the groups the lights move through at once. */}
        <Button size="sm" variant="quiet" icon="refresh" disabled={!proxy} label="Reconnect all devices: drops every connection and connects again, one by one; the lights' groups are made afresh" onClick={() => { askProxy({ type: "reconnect" }); toast("Reconnecting, one device at a time"); }} />
        <Popover align="end" trigger={<Button size="sm" variant="quiet" icon="group" label="The groups this flow's lights move through at once" />}>
          <LightGroups groups={groupsGlance(hw.state?.groups, (body.groups ?? []).map((g) => ({ name: g.name, devices: [...new Set(groupTracks(body, g).flatMap((t) => (t.device && !t.muted ? [t.device] : [])))] })), (id) => devices.find((d) => d.id === id)?.name)} proxy={proxy} on={hw.state?.groupsOn !== false}
            onSwitch={(on) => { askProxy({ type: "groups", on }); toast(on ? "Groups on: reconnecting" : "One message per light: reconnecting"); }} />
        </Popover>
        <Button size="sm" variant={stageLayout.on ? "secondary" : "quiet"} selected={stageLayout.on} icon="frame" label={stageLayout.on ? "Hide the stage (Shift+S)" : "Show the stage (Shift+S)"} onClick={toggleStage} />
        <ToolbarSpacer />
        <span className="fl-time">{fmtClock(runsThis ? runAt : playhead)} / {fmtSeconds(flow.durationMs)}</span>
        <Button size="sm" variant="quiet" icon="skip-back" label="To the start" disabled={runsThis} onClick={() => { setPlaying(false); setPlayhead(0); }} />
        <Button size="sm" variant="secondary" icon="mobile" disabled={!proxy || runActive} title="Run on the device from the start: it plays on its own, without the relay, as on set" onClick={() => void runOnPhone(0)}>Run on device</Button>
        <Button size="sm" variant="quiet" icon="skip-forward" label="Run on the device from the playhead" disabled={!proxy || runActive} onClick={() => void runOnPhone(playhead)} />
        <Button size="sm" variant={playing ? "secondary" : "primary"} icon={playing ? "stop" : "play"} disabled={runActive && !runsThis} title={playing ? "Stop and go back (Space); K stops here" : proxy ? "Play from the playhead (Space)" : "Play from the playhead (Space): without a proxy, on the stage only"} onClick={play}>{runsThis ? "Stop" : playing ? "Stop" : "Play"}</Button>
      </div>
      {runActive && run && (
        <div className="fl-running"><Banner tone="info" icon="mobile" title={run.phase === "loading" ? "Starting on the device…" : `Running on the device: ${run.name ?? "a flow"}`} action={<Button size="sm" icon="stop" onClick={() => requestRun({ type: "stop" })}>Stop</Button>}>
          {runsThis ? "The device plays it on its own; this flow is locked until it stops (Space). The playhead follows the device." : "Play and Live are off while the device runs a flow."}
        </Banner></div>
      )}
      {run?.phase === "error" && run.flow === f.id && <div className="fl-running"><Banner tone="danger" title={run.error ?? "Not started on the device"} /></div>}
      {stageLayout.on && <>
        <StagePane tags={view.tags} deviceName={(id) => devices.find((d) => d.id === id)?.name} flow={flow} stage={stage} picker={stagePicker} t={runsThis ? runAt : playhead} editing={!readonly} drawing={drawing} onDrawing={setDrawing} sel={stageSel} onSel={pickOnStage}
          marked={selTrack?.id ?? tileTrack?.id ?? pickedTrack?.id ?? null} flash={flash} height={stageLayout.h} photos={photos} onChange={changeStage} />
        <div className="fl-split" role="separator" aria-orientation="horizontal" title="Drag: share the room between the stage and the tracks" onPointerDown={splitDrag} />
      </>}
      <div className="fl-scroll">
        {lanes}
        <div className="fl-add" data-row="end">
          <Select size="sm" aria-label="Add a track" value="" disabled={readonly} onChange={(id: string) => id && addTrack(id)}
            options={[{ value: "", label: "Add a track…" }, ...TRACK_MODELS.map((m) => ({ value: m.id, label: `${m.brand} ${m.model}` }))]} />
        </div>
      </div>
    </div>
  );

  // How the tracks are shown (#426): a dock panel of its own, so it can stand at a side (stacked) or below (in a row)
  // instead of taking the width of the bar; the bar keeps only editing and playing.
  const viewPanel = (
    <div className="fl-view">
      <div className="fl-view__row">
        <Popover trigger={<Button size="sm" variant="quiet" icon="eye" iconAfter="chevron-down">View</Button>}>
          <div className="fl-menu">
            {(Object.keys(VIEW_LABELS) as (keyof FlowView)[]).map((k) => <Switch key={k} checked={view[k]} onChange={(on: boolean) => setView({ ...view, [k]: on })}>{VIEW_LABELS[k]}</Switch>)}
            <label className="hw-ctl"><small>Keyframes</small><Segmented label="Keyframe size" value={kfSize} onChange={(v: string) => setKfSize(v as "s" | "m" | "l")} options={[{ value: "s", label: "S" }, { value: "m", label: "M" }, { value: "l", label: "L" }]} /></label>
          </div>
        </Popover>
        {/* What the account shows (#426): a light model's parameters, a keyframe panel's fields; kept with the account. */}
        <Popover maxWidth={460} trigger={<Button size="sm" variant="quiet" icon="sliders" iconAfter="chevron-down">Customize</Button>}>
          <Customize models={[...new Set(body.tracks.map((t) => t.model))]} />
        </Popover>
        <Button size="sm" variant={stageLayout.on ? "secondary" : "quiet"} selected={stageLayout.on} icon="frame" title="Show the flow's stage above the tracks (Shift+S)" onClick={toggleStage}>Stage</Button>
      </div>
      {/* Size (#426): two grouped boxes, each a slider and its Fit. */}
      <div className="fl-size" role="group" aria-label="Timeline width">
        <Button size="sm" variant="quiet" icon="minus" label="Narrower" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom(Math.max(ZOOM_MIN, Math.round((zoom / 1.25) * 4) / 4))} />
        <label className="hw-ctl hw-ctl--range"><small>Width<b>{zoom === 1 ? "fit" : `${zoom.toFixed(1)}×`}</b></small><Slider value={zoom} min={ZOOM_MIN} max={ZOOM_MAX} step={0.25} onChange={(v: number) => setZoom(v)} aria-label="Timeline width" /></label>
        <Button size="sm" variant="quiet" icon="plus" label="Wider (Alt + wheel over the tracks)" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom(Math.min(ZOOM_MAX, Math.round(zoom * 1.25 * 4) / 4))} />
        <Button size="sm" variant="quiet" disabled={zoom === 1} onClick={() => setZoom(1)}>Fit width</Button>
      </div>
      <div className="fl-size" role="group" aria-label="Track height">
        <Button size="sm" variant="quiet" icon="minus" label="Lower tracks" disabled={trackHeight <= 40} onClick={() => { setHeights({}); setTrackHeight(Math.max(40, trackHeight - 8)); }} />
        <label className="hw-ctl hw-ctl--range"><small>Height<b>{trackHeight} px</b></small><Slider value={trackHeight} min={40} max={240} step={4} onChange={(v: number) => { setHeights({}); setTrackHeight(v); }} aria-label="Track height" /></label>
        <Button size="sm" variant="quiet" icon="plus" label="Taller tracks" disabled={trackHeight >= 240} onClick={() => { setHeights({}); setTrackHeight(Math.min(240, trackHeight + 8)); }} />
        <Button size="sm" variant="quiet" onClick={fitHeight}>Fit height</Button>
      </div>
      {/* The intensity snap of a drag, where it is seen (#426; it was in the View popover, where nobody found it). */}
      <div className="fl-size" role="group" aria-label="Intensity snap while dragging" title="An intensity drag stops on this grid">
        <small className="fl-size__label">Snap</small>
        <Segmented label="Intensity snap while dragging" value={String(levelStep)} onChange={(v: string) => setLevelStep(Number(v) as LevelStep)} options={LEVEL_STEPS.map((n) => ({ value: String(n), label: `${n} %` }))} />
      </div>
      {/* A keyframe drag kept to one axis (#426), as the two buttons on the device do. */}
      <div className="fl-size" role="group" aria-label="Keep a keyframe drag to one axis" title="A keyframe drag changes only this; none chosen: time and intensity">
        <small className="fl-size__label">Drag</small>
        <Button size="sm" variant={axisFocus === "time" ? "secondary" : "quiet"} selected={axisFocus === "time"} icon="arrows-horizontal" onClick={() => setAxisFocus(axisFocus === "time" ? null : "time")}>Time</Button>
        <Button size="sm" variant={axisFocus === "level" ? "secondary" : "quiet"} selected={axisFocus === "level"} icon="arrows-vertical" onClick={() => setAxisFocus(axisFocus === "level" ? null : "level")}>Intensity</Button>
      </div>
    </div>
  );

  const props = (
    <div className="fl-props">
      <label className="hw-ctl"><small>Name</small><TextInput size="sm" value={nameDraft ?? f.name} disabled={readonly} maxLength={120} onInput={(e) => typeName(e.currentTarget.value)} onBlur={() => saveName()} onKeyDown={(e) => { if (e.key === "Enter") saveName(); }} /></label>
      <label className="hw-ctl"><small>Length (s)</small>{/* Taken on Enter or on leaving the field, never while typing: a shorter length cuts what lies past it, and "20" typed over "30" passes through 2 seconds. */}
        <NumberInput size="sm" commitOnBlur value={body.durationMs / 1000} step={1} min={1} max={FLOW_MAX_MS / 1000} disabled={readonly} onChange={setLength} /></label>
      <Switch checked={body.loop} disabled={readonly} onChange={(on: boolean) => change((b) => ({ ...b, loop: on }))}>Loop</Switch>
      <div className="hw-row">
        <Button size="sm" variant="secondary" icon="copy" onClick={() => void duplicate()}>Duplicate</Button>
        <Button size="sm" variant="danger" icon="trash" disabled={!lock.editing} onClick={() => void remove()}>Delete…</Button>
      </div>
    </div>
  );

  const [panels, setPanels] = useDockLayout("flows", { left: { tabs: ["flows"] }, right: { dir: "col", kids: [{ tabs: ["view"] }, { tabs: ["place"] }, { tabs: ["chosen"] }] } });
  // Layouts kept from before: "Place a light" goes above Chosen, the View panel above that, once each.
  useEffect(() => {
    let l = panels;
    if (!JSON.stringify(l).includes('"place"')) l = dockMove(l, "place", { panel: "chosen", side: "top" });
    if (!JSON.stringify(l).includes('"view"')) l = dockMove(l, "view", { panel: "place", side: "top" });
    if (l !== panels) setPanels(l);
  }, []);
  // What is chosen on the stage shows its panel.
  useEffect(() => { if (stageSel) setPanels(dockShow(panels, "chosen", false)); }, [stageSel?.kind, stageSel && (stageSel.kind === "light" ? stageSel.track : stageSel.ids.join(","))]);
  const lightsPlaced = stage.lights.length;
  const dock: DockPanel[] = [
    { id: "flows", title: "Flows", icon: "timeline", actions: onNew ? <Button size="sm" variant="quiet" icon="plus" onClick={onNew}>New flow</Button> : undefined, body: <>{list}{props}</> },
    { id: "view", title: "View", icon: "eye", fit: true, body: viewPanel },
    { id: "place", title: "Place a light", icon: "light-fixture", actions: <small className="fl-st__count">{lightsPlaced} placed</small>, body: <PlacePalette flow={flow} stage={stage} editing={!readonly} onPlace={place} onLocate={locate} /> },
    { id: "chosen", title: "Chosen", icon: "cursor", body: chosen },
  ];
  return (
    <div className="oc-app">
      <Toolbar>
        <Icon name="timeline" size={20} /><strong className="st-title">{f.name}</strong>
        <Badge>{body.tracks.length} tracks</Badge>
        <ToolbarSpacer />
        <span className={cx("lay-pill", proxy ? "is-preview" : "is-none")}><i />{proxy ? `Proxy: ${hw.state!.phone.name || "a device"}` : "No proxy"}</span>
        {lock.editing
          ? <Button size="sm" variant="quiet" icon="eye" title="Save, let the flow go and keep watching it: someone else can edit it now" onClick={() => void lock.stop(async () => { await flush(); })}>Stop editing</Button>
          : <span className="tl-viewing"><Icon name="eye" size={14} /><span>{lock.by === "You" ? "Editing in another window of yours" : lock.by ? `${lock.by} is editing` : "Nobody is editing"}</span>{lock.by === "You" ? <Button size="sm" variant="primary" icon="edit" title="Edit here: the other window stops editing and loses what it has not saved yet" onClick={() => void lock.takeOver()}>Take over</Button> : <Button size="sm" variant="primary" icon="edit" disabled={!!lock.by} onClick={() => void lock.edit()}>Edit</Button>}</span>}
      </Toolbar>
      <Dock panels={dock} layout={panels} onLayoutChange={setPanels} zoneSizes={{ left: 280, right: 340, bottom: 280 }}>{centre}</Dock>
      <StatusBar>{body.tracks.length} tracks · {body.tracks.reduce((n, t) => n + t.keyframes.length, 0)} keyframes · {(body.markers ?? []).length} markers{body.loop ? " · loops" : ""}{playing ? " · playing" : ""} · {!lock.editing ? (lock.live ? "Read-only, live" : "Read-only, read again every 5 s") : status === "saving" ? "Saving…" : status === "waiting" ? "Changed" : status === "failed" ? <strong>Not saved</strong> : "Saved"}</StatusBar>
    </div>
  );
}
