import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Text, View, useWindowDimensions } from "react-native";
import { persisted } from "../../../store";
import { randomUUID } from "expo-crypto";
import { CATALOGUE, groupsGlance, linkGlance, modelOf, powerGlance } from "@openclapper/ext-hardware";
import {
  changeLive, liveBody, addGroup, addKeyframe, addMarker, addTrack, flowClaim, ownLevel, groupTracks, removeGroup, renameGroup, setTrackGroup, fmtClock, fmtSeconds, FlowPlayer, LEVEL_STEPS, patchMarker, patchTrack, removeKeys, removeTrack, setDuration, setKeyframe, setLock as lockParam, setRun,
  DEFAULT_VIEW, stageOf, START_KEYFRAME, VIEW_LABELS, type Flow, type FlowBody, type FlowView, type Keyframe, type KeyframeSize, type LevelStep,
} from "@openclapper/ext-flows";
import { ApiError, authHeaders, canCall, lockFile, unlockFile } from "../../../api";
import { signedInUserId } from "../../../auth";
import { editorOf } from "../../../places/editing";
import { API_URL } from "../../../config";
import { compositionsIn } from "../../../drawing/compositions";
import { useProjectFiles } from "../../../media/library";
import { log } from "../../../log";
import { useBack } from "../../../shell/back";
import { Banner, Block, Button, Chip, Header, Hint, IconButton, Input, ListRow, makeStyles, Seg, Sheet, SheetList, Slider, toast, Toggle, type, useTheme } from "../../../ui";
import { hub } from "../../hardware/hub";
import { useDevices } from "../../hardware/library";
import { claim, proxyRunning, reconnectAll, request, startProxy, useHardware } from "../../hardware/proxy";
import { loadRemotes, useRemotes } from "../../hardware/remotes";
import { linkOf } from "../../hardware/ui/parts";
import { RemoteView } from "../../hardware/ui/Remote";
import { RemoteFile } from "../../hardware/ui/RemoteFile";
import { loadFlows, saveFlow, usePendingOf, type LocalFlow } from "../store";
import { CameraKeyframe, FadeInspect, LightKeyframe, MarkerInspect, TrackInspect } from "./Inspect";
import { Customize, usePanelHides } from "./Customize";
import { Lanes, MARKS_H, RULER_H, type AxisFocus, type Mode, type Pick } from "./Lanes";
import { MiniScrubber, StageView } from "./Stage";

const RENEW_MS = 30_000;
const ZOOM_MAX = 32, HEIGHT_MIN = 48, HEIGHT_MAX = 240;
/** What the lanes show and how large, on this device (#426): the Studio's View options, keyframe size, width and height. */
interface DeviceView {
  view: FlowView; kfSize: KeyframeSize; zoom: number; height: number;
  /** Intensity drags snap to this many percent; absent (kept before it existed): 1. */ levelStep?: LevelStep;
  /** A keyframe drag kept to one axis (#426): "time" moves only its time, "level" only its intensity. (axisLock, the inverse, is left behind.) */ axisFocus?: AxisFocus;
  /** Track view (the lanes) or Stage view (#426, read only), kept on the device. */ pane?: "track" | "stage";
  /** The stage shown per flow (flow id → stage id; #426), when a flow has several. */ stages?: Record<string, string>;
  /**
   * The remote beside or over the flow (#426, Hardware's remotes): which one, beside the flow (split, a share of the
   * room, before or after it) or over it (float), and whether it shows.
   */
  remote?: { id: string | null; mode: "split" | "float"; first: boolean; size: number; open: boolean };
  /** How this device turns a stage on screen, per flow and stage ("flow/stage" → degrees; #426): its own, not the Studio's. */ turns?: Record<string, number>;
}
const deviceView = persisted<DeviceView>("flows.view.v1", { view: DEFAULT_VIEW, kfSize: "m", zoom: 1, height: 64 },
  (v) => typeof v === "object" && v !== null && typeof (v as DeviceView).zoom === "number" && typeof (v as DeviceView).height === "number");
type Lock = { state: "mine"; holder: string } | { state: "offline" } | { state: "theirs"; by: string } | { state: "asking" };

/**
 * A flow edited on the device itself (docs/features/flows.md, "On the device"; #426): the same tracks, keyframes,
 * fades and markers as in the Studio, played on this device's own connections, without a connection to the server
 * if need be. Online it holds the edit lock like the Studio (one editor at a time); offline it edits freely and the
 * store sends the result later (saved beside the server's version when that changed meanwhile).
 */
export function FlowEditor({ flow, back }: { flow: LocalFlow; back: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  // Upright (portrait) the bar takes two rows; on its side one (#426).
  const win = useWindowDimensions();
  const upright = win.height > win.width;
  const uprightRef = useRef(upright); uprightRef.current = upright;
  // What is stored of it, and the flow as it is live with its compositions now (placed.ts): everything here works on that.
  const [kept, setKept] = useState<FlowBody>(flow.body), files = useProjectFiles(), read = useMemo(() => compositionsIn(new Map(files.map((f) => [f.id, f]))), [files]);
  const body = useMemo(() => liveBody(kept, read), [kept, read]);
  const [name, setName] = useState(flow.name);
  const [pick, setPick] = useState<Pick>(null);
  // Whether what is chosen shows its sheet: only a tap in Edit mode or on a track label opens it (#426).
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("select");
  const dv = deviceView.use();
  const setDv = (p: Partial<DeviceView>) => deviceView.set((x) => ({ ...x, ...p }));
  // A switch added later (the stage's labels) starts at its default.
  const view: FlowView = { ...DEFAULT_VIEW, ...dv.view };
  const zoom = dv.zoom;
  const [room, setRoom] = useState(0);
  // What Fit height would set, computed once: its button is off while the height already is that, like Fit width at 1×.
  const fitH = Math.round(Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, (room - RULER_H - MARKS_H - 56) / Math.max(1, body.tracks.length))));
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [live, setLive] = useState(true);
  const [sheet, setSheet] = useState<"flow" | "track" | "view" | "customize" | "stages" | "remote" | "groups" | null>(null);
  const [lock, setLock] = useState<Lock>({ state: "asking" });
  const devices = useDevices();
  const hw = useHardware();
  const hidesOf = usePanelHides();
  const unsent = usePendingOf(flow.id);
  useBack(back, true);

  // ---------- The edit lock: held while online, renewed; someone else holding it makes this read-only ----------
  const holderRef = useRef<string | null>(null);
  useEffect(() => {
    let stop = false;
    const holder = randomUUID();
    const take = async () => {
      if (flow.updatedAt === null || !canCall()) { if (!stop) setLock({ state: "offline" }); return; }
      try {
        const l = await lockFile(flow.id, holder);
        // Closed while it was asked for: let go again, or nobody could edit it for a minute.
        if (stop) { void unlockFile(flow.id, holder).catch(() => undefined); return; }
        holderRef.current = holder;
        void l;
        setLock({ state: "mine", holder });
      } catch (e) {
        if (stop) return;
        // Someone else edits it: watch their saves (read again with each renewal).
        if (e instanceof ApiError && e.status === 423) { holderRef.current = null; setLock({ state: "theirs", by: editorOf((e.body as { lock?: { by?: string } } | null)?.lock?.by, signedInUserId()) }); void loadFlows(flow.projectId); }
        else setLock({ state: "offline" });
      }
    };
    void take();
    const h = setInterval(() => void take(), RENEW_MS);
    // The file's live room (#426): who edits is never stale. Freed: take it at once; saved elsewhere: read it again.
    let ws: WebSocket | null = null, retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      if (stop || flow.updatedAt === null || !canCall()) return;
      // React Native's WebSocket takes headers: the session goes as it does for every call (link.ts).
      const s = new (WebSocket as unknown as new (url: string, protocols: string[] | null, opts: { headers: Record<string, string> }) => WebSocket)(`${API_URL.replace(/^http/, "ws")}/api/files/${flow.id}/live?holder=${holder}`, null, { headers: authHeaders() });
      ws = s;
      s.onmessage = (e) => {
        let m: { type?: string; by?: string | null };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        if (m.type === "editor" && !m.by && !holderRef.current) void take();
        else if (m.type === "saved" && !holderRef.current) void loadFlows(flow.projectId);
      };
      s.onclose = () => { if (ws === s) ws = null; if (!stop) retry = setTimeout(open, 5000); };
    };
    open();
    return () => { stop = true; clearInterval(h); clearTimeout(retry); ws?.close(); if (holderRef.current) void unlockFile(flow.id, holderRef.current).catch(() => undefined); };
  }, [flow.id]);
  const locked = lock.state === "theirs" || lock.state === "asking";
  const stageOn = dv.pane === "stage";
  // The stage shown (#426): one of the flow's perspectives, kept on the device per flow (the 50 most recent).
  const stages = body.stages ?? [], shownStage = stageOf(stages, dv.stages?.[flow.id]);
  const turnKey = `${flow.id}/${shownStage?.id ?? "none"}`, turn = dv.turns?.[turnKey] ?? 0;
  const turnBy = (d: number) => setDv({ turns: { ...dv.turns, [turnKey]: (((turn + d) % 360) + 360) % 360 } });
  // A remote at hand (#426): the camera's or a light's chosen controls beside the flow, or over it for a moment.
  const remotes = useRemotes();
  const rv = dv.remote ?? { id: null, mode: "split" as const, first: false, size: 0.36, open: false };
  const setRv = (patch: Partial<typeof rv>) => setDv({ remote: { ...rv, ...patch } });
  const remote = remotes.find((x) => x.id === rv.id) ?? null;
  const splitOn = !!remote && rv.open && rv.mode === "split", floatOn = !!remote && rv.open && rv.mode === "float";
  const splitRoom = useRef(0), sizeAt = useRef(rv.size), rvRef = useRef(rv);
  rvRef.current = rv;
  // The border between the flow and the remote, dragged: the remote's share of the room, a fifth to seven tenths.
  const divider = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { sizeAt.current = rvRef.current.size; },
    onPanResponderMove: (_e, g) => {
      const along = uprightRef.current ? g.dy : g.dx, d = splitRoom.current ? along / splitRoom.current : 0;
      const size = Math.min(0.7, Math.max(0.2, sizeAt.current + (rvRef.current.first ? d : -d)));
      deviceView.set((x) => ({ ...x, remote: { ...rvRef.current, size: Math.round(size * 100) / 100 } }));
    },
  }).panHandlers, []);
  const remoteStatus = (x: (typeof remotes)[number]) => x.body.panes.map((pn) => { const d = devices.find((y) => y.id === pn.device); return d ? `${d.name}: ${linkOf(d, hw.state?.devices.find((y) => y.id === d.id), !!hw.state?.proxy).label}` : "no device"; }).join(" · ") || "Nothing on it yet";
  const showStage = (id: string) => setDv({ stages: Object.fromEntries([...Object.entries(dv.stages ?? {}).filter(([k]) => k !== flow.id).slice(-49), [flow.id, id]]) });
  // Read-only, it shows the flow as its editor last saved it.
  useEffect(() => { if (lock.state === "theirs") { setKept(flow.body); setName(flow.name); } }, [flow.body, flow.name, lock.state]);

  // ---------- Changes: kept at once, sent by the store ----------
  const latest = useRef({ body: kept, name }), reader = useRef(read);
  latest.current = { body: kept, name }; reader.current = read;
  const now = () => liveBody(latest.current.body, reader.current);
  /** The flow as it was when a drag of the length began (null: no drag). */
  const lengthFrom = useRef<FlowBody | null>(null);
  const change = (fn: (b: FlowBody) => FlowBody) => {
    if (locked) return;
    const next = changeLive(latest.current.body, reader.current, fn);
    if (next === latest.current.body) return;
    latest.current = { ...latest.current, body: next };
    setKept(next);
    saveFlow({ id: flow.id, projectId: flow.projectId, name: latest.current.name, body: next }, holderRef.current ?? undefined);
  };
  const rename = (n: string) => {
    setName(n);
    if (n.trim()) saveFlow({ id: flow.id, projectId: flow.projectId, name: n.trim(), body: latest.current.body }, holderRef.current ?? undefined);
  };

  // ---------- Playing and Live on this device's own connections ----------
  const seq = useMemo<Flow>(() => ({ id: flow.id, name, updatedAt: flow.updatedAt ?? "", ...body }), [body, name]);
  const seqRef = useRef(seq);
  seqRef.current = seq;
  // Passive (#426): the flow's lights go to 0 and stay there, whatever else holds them, until switched off again.
  const [passive, setPassive] = useState(false);
  const passiveRef = useRef(passive); passiveRef.current = passive;
  const send = (id: string, cmd: Parameters<typeof hub.send>[1], together?: readonly string[]) => { if (!proxyRunning() || passiveRef.current) return; hub.send(id, cmd, together).catch((e) => log("debug", "flow edit: not sent", { device: id, error: e })); };
  const player = useRef<FlowPlayer | null>(null);
  if (!player.current) {
    player.current = new FlowPlayer(() => seqRef.current, send,
      { now: () => Date.now(), setInterval: (fn, ms) => setInterval(fn, ms), clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>) },
      { tick: (t) => setPlayhead(t), end: (t) => { setPlaying(false); setPlayhead(t); } });
  }
  useEffect(() => () => player.current?.stop(), []);
  const holds = hw.running;
  const play = () => {
    if (!player.current) return;
    if (playing) { player.current.stop(); setPlaying(false); return; }
    // Without the connections held here, Play drives the stage alone (#426): the player runs, nothing is sent.
    player.current.play(playhead >= body.durationMs ? 0 : playhead);
    setPlaying(true);
  };
  // Live: while stopped, the lights show the flow at the playhead and follow every edit.
  useEffect(() => { if (live && !playing && holds && !passive) player.current?.emitter.emit(seq, playhead, false, send); }, [live, playing, holds, seq, playhead, passive]);
  // What the flow holds of its lights while Live or playing here (drive.ts), with its groups (#518); Passive puts them to 0.
  const claimKey = JSON.stringify(flowClaim(body, passive));
  useEffect(() => {
    // Passive goes to the proxy from any phone; driving the lights only from the one that holds them.
    claim(`flow:${flow.id}`, claimKey !== "[]" && (passive || (holds && (live || playing))) ? { flows: flowClaim(body, passive) } : null);
    if (!passive) player.current?.emitter.reset();
  }, [holds, live, playing, passive, claimKey]);
  useEffect(() => () => claim(`flow:${flow.id}`, null), []);
  useEffect(() => { player.current?.emitter.reset(); }, [holds]);

  // ---------- What is chosen ----------
  const track = pick && (pick.kind === "kf" || pick.kind === "fade" || pick.kind === "track") ? body.tracks.find((t) => t.id === (pick.kind === "track" ? pick.id : pick.track)) : undefined;
  const kf = pick && (pick.kind === "kf" || pick.kind === "fade") ? track?.keyframes.find((k) => k.id === pick.id) : undefined;
  const marker = pick?.kind === "marker" ? body.markers?.find((m) => m.id === pick.id) : undefined;
  const choose = (p: Pick, show = false) => {
    setPick(p);
    setOpen(show && !!p);
    if (playing) return;
    if (p?.kind === "kf") { const k = body.tracks.find((t) => t.id === p.track)?.keyframes.find((x) => x.id === p.id); if (k) setPlayhead(k.at); }
    if (p?.kind === "marker") { const m = body.markers?.find((x) => x.id === p.id); if (m) setPlayhead(m.at); }
  };
  const setKf = (k: Keyframe) => track && change((b) => setKeyframe(b, track.id, k));
  const deviceName = (id: string | null) => (id ? devices.find((d) => d.id === id)?.name ?? "Gone" : "No device");
  const liveOf = (id: string) => hw.state?.devices.find((x) => x.id === id);
  const deviceGlance = (id: string | null) => { const d = id ? devices.find((x) => x.id === id) : undefined; return d ? { link: linkGlance(d, liveOf(d.id), !!hw.state), power: powerGlance(d, devices, liveOf) } : null; };
  const camera = track ? modelOf(track.model)?.type === "camera" : false;

  const inspector = locked ? null
    : kf && track && pick?.kind === "kf" ? (camera
      ? <CameraKeyframe kf={kf} durationMs={body.durationMs} hide={hidesOf(track.model)} onChange={setKf} onDelete={() => { change((b) => removeKeys(b, new Set([`${track.id}/${kf.id}`]))); unpick(); }} />
      : <LightKeyframe kf={kf} track={track} durationMs={body.durationMs} hide={hidesOf(track.model)} onChange={setKf} onDelete={() => { change((b) => removeKeys(b, new Set([`${track.id}/${kf.id}`]))); unpick(); }} onLock={(p, on) => change((b) => lockParam(b, track.id, p, on))} />)
    : kf && track && pick?.kind === "fade" ? <FadeInspect kf={kf} track={track} onChange={(curve) => { const n = { ...kf }; if (curve) n.fadeIn = curve; else delete n.fadeIn; setKf(n); }} onStepped={(st) => setKf({ ...kf, fadeStepped: st || undefined })} />
    : marker ? <MarkerInspect m={marker} durationMs={body.durationMs} onChange={(fn) => change((b) => patchMarker(b, marker.id, fn))} onDelete={() => { change((b) => removeKeys(b, new Set([`@m/${marker.id}`]))); unpick(); }} />
    : track && pick?.kind === "track" ? <TrackInspect t={track} devices={devices} onChange={(fn) => change((b) => patchTrack(b, track.id, fn))} onDelete={() => { change((b) => removeTrack(b, track.id)); unpick(); }}
        group={{ groups: body.groups ?? [], onGroup: (id) => change((b) => (id === "new" ? addGroup(b, randomUUID(), [track.id]) : setTrackGroup(b, track.id, id))), onRename: (id, name) => change((b) => renameGroup(b, id, name)), onRemoveGroup: (id) => change((b) => removeGroup(b, id)) }} />
    : null;
  function unpick() { setPick(null); setOpen(false); }
  const pickTitle = pick?.kind === "kf" ? `${kf?.id === START_KEYFRAME ? "Start" : "Keyframe"} · ${track?.name ?? ""}` : pick?.kind === "fade" ? `Into ${fmtSeconds(kf?.at ?? 0)} · ${track?.name ?? ""}` : pick?.kind === "marker" ? "Marker" : pick?.kind === "track" ? "Track" : "";

  const remotePane = remote && (
    <View style={[s.remoteSide, upright ? { height: `${rv.size * 100}%` } : { width: `${rv.size * 100}%` }, !upright && s.remoteRow, rv.first && (upright ? s.remoteFirstCol : s.remoteFirstRow)]}>
      <View {...divider} style={[s.divider, upright ? s.dividerH : s.dividerV]} accessibilityLabel="Drag to share the room between the flow and the remote"><View style={upright ? s.gripH : s.gripV} /></View>
      <View style={s.fill}>
        <View style={s.remoteHead}>
          <Text style={s.remoteName} numberOfLines={1}>{remote.name}</Text>
          <IconButton icon="settings" label="Another remote, or where it shows" onPress={() => { void loadRemotes(); setSheet("remote"); }} />
          <IconButton icon="close" label="Hide the remote" onPress={() => setRv({ open: false })} />
        </View>
        <RemoteView remote={remote} side={upright} />
      </View>
    </View>
  );
  const status = lock.state === "theirs" ? `${lock.by} editing it elsewhere: read-only here` : lock.state === "offline" ? (unsent ? "Offline · changes kept here" : "Offline · editing here") : unsent ? "Saving…" : "Saved";
  return (
    <View style={s.screen}>
      <Header title={name || "Flow"} sub={`${fmtSeconds(body.durationMs)} · ${status}`} onBack={back}
        actions={[{ icon: "settings", label: "Flow settings", onPress: () => setSheet("flow") }]} />
      {/* The flow and, beside it, a remote (#426): above or below it held upright, left or right in landscape. */}
      <View style={[s.split, !upright && s.splitRow]} onLayout={(e) => { splitRoom.current = upright ? e.nativeEvent.layout.height : e.nativeEvent.layout.width; }}>
      {splitOn && rv.first && remotePane}
      <View style={s.flowSide}>
      {/* The bar (#426): in landscape one row; upright two: Track/Stage, the modes and View spread over the first,
          the axis focus at the left and playing at the right of the second. */}
      <View style={[s.bar, upright && s.barUpright]}>
        <View style={[s.barRow, upright && s.spread]}>
          {/* Track or Stage (#426): the stage is read only here; it is drawn and lights are placed in the Studio. */}
          <Seg accessibilityLabel="View" value={stageOn ? "stage" : "track"} onChange={(v) => setDv({ pane: v as "track" | "stage" })}
            options={[{ id: "track", icon: "timeline", label: "Track" }, { id: "stage", icon: "frame", label: "Stage" }]} />
          {!stageOn && <>
          {/* Modes (#426): Select moves, Insert adds, Edit opens what is tapped; only Edit opens a sheet. */}
          <Seg accessibilityLabel="Mode" value={mode} onChange={setMode} disabled={locked}
            options={[{ id: "select", icon: "cursor", label: "Select" }, { id: "insert", icon: "plus", label: "Insert" }, { id: "edit", icon: "edit", label: "Edit" }]} />
          <IconButton icon="eye" label="View" onPress={() => setSheet("view")} />
          </>}
          {/* The stage turned on this device only (#426), 15° a tap; the degrees, tapped, turn it back. */}
          {stageOn && <View style={s.barRow}>
            {/* The lights' labels on the stage (the View's switch, #426), at hand while looking at it. */}
            <IconButton icon="tag" label={view.tags ? "Hide the lights' labels" : "Show the lights' labels"} on={view.tags} onPress={() => setDv({ view: { ...view, tags: !view.tags } })} />
            <IconButton icon="rotate" label="Turn the stage left" onPress={() => turnBy(-15)} />
            <Chip label={`${turn}°`} check={false} selected={turn !== 0} disabled={turn === 0} onPress={() => turnBy(-turn)} />
            <IconButton icon="rotate-cw" label="Turn the stage right" onPress={() => turnBy(15)} />
          </View>}
          {/* A remote (#426): a tap shows or hides the one chosen; none chosen yet, it asks which. */}
          <IconButton icon="sliders" label={remote ? (rv.open ? `Hide the remote ${remote.name}` : `Show the remote ${remote.name}`) : "Open a remote"} on={!!remote && rv.open}
            onPress={() => { if (remote) setRv({ open: !rv.open }); else { void loadRemotes(); setSheet("remote"); } }} />
        </View>
        <View style={[s.barRow, s.spread, !upright && s.grow]}>
          {/* Axis focus for dragging a keyframe (#426): Time on, a drag moves only the time; Intensity on, only the intensity; one at a time. */}
          {!stageOn ? <View style={s.barRow}>
            <Chip label="Time" icon="arrows-horizontal" check={false} selected={dv.axisFocus === "time"} disabled={locked} onPress={() => setDv({ axisFocus: dv.axisFocus === "time" ? undefined : "time" })} />
            <Chip label="Intensity" icon="arrows-vertical" check={false} selected={dv.axisFocus === "level"} disabled={locked} onPress={() => setDv({ axisFocus: dv.axisFocus === "level" ? undefined : "level" })} />
          </View> : <View />}
          <View style={[s.barRow, !upright && s.center]}>
            <Text style={s.time}>{fmtClock(playhead)}</Text>
            <IconButton icon="skip-back" label="To the start" onPress={() => { player.current?.stop(); setPlaying(false); setPlayhead(0); }} />
            <IconButton icon="repeat" label={body.loop ? "Loop: on" : "Loop: off"} on={body.loop} disabled={locked} onPress={() => change((b) => ({ ...b, loop: !b.loop }))} />
            <IconButton icon={playing ? "pause" : "play"} label={playing ? "Pause" : holds ? "Play" : "Play on the stage"} onPress={play} color={playing ? c.danger : c.accent} />
          </View>
          {/* Passive (#426): on its own at the very right, apart from the playing controls. */}
          <IconButton icon="moon" label={passive ? "Passive: the flow's lights are at 0. Tap to let the flow drive them again" : "Passive: put the flow's lights to 0"} on={passive} onPress={() => setPassive(!passive)} />
          {/* The connections from here (#514): the lights' groups, with Reconnect all. */}
          <IconButton icon="group" label="Light groups and Reconnect all" onPress={() => setSheet("groups")} />
        </View>
      </View>
      {!stageOn && <>
      {/* Size (#426): two grouped boxes, each a slider and its Fit. */}
      <View style={s.sizes}>
        <View style={s.box}>
          <View style={{ flex: 1 }}><Slider label="Width" value={zoom} min={1} max={ZOOM_MAX} step={0.25} format={(z) => (z === 1 ? "fit" : `${z.toFixed(1)}×`)} onChange={(z) => setDv({ zoom: z })} /></View>
          <Button kind="ghost" label="Fit" disabled={zoom === 1} onPress={() => setDv({ zoom: 1 })} />
        </View>
        <View style={s.box}>
          <View style={{ flex: 1 }}><Slider label="Height" value={dv.height} min={HEIGHT_MIN} max={HEIGHT_MAX} step={4} format={(h) => `${h}`} onChange={(h) => setDv({ height: h })} /></View>
          <Button kind="ghost" label="Fit" disabled={dv.height === fitH} onPress={() => setDv({ height: fitH })} />
        </View>
      </View>
      </>}
      {lock.state === "theirs" && <Block><Banner kind="info" icon="lock" title="Read-only" meta={`${lock.by} editing this flow elsewhere. You can still play it.`} /></Block>}
      {unsent?.error && <Block><Banner kind="warn" icon="warning" title="Not saved to the server" meta={`${unsent.error}. It stays on this device; change it to try again.`} /></Block>}
      {!holds && <Block><Hint>Play drives the stage only until this device is the proxy.</Hint><Button kind="secondary" icon="bluetooth" label="Make this device the proxy" onPress={() => { startProxy(); }} /></Block>}
      {stageOn ? <>
        {/* A few stages as a switch, more as a list in a sheet. */}
        {stages.length > 1 && <View style={s.stages}>{stages.length <= 3
          ? <Seg accessibilityLabel="Stage shown" value={shownStage?.id ?? null} onChange={showStage} options={stages.map((x) => ({ id: x.id, label: x.name }))} />
          : <Chip icon="frame" label={`${shownStage?.name ?? "Stage"} · ${stages.length} stages`} selected onPress={() => setSheet("stages")} />}</View>}
        <StageView body={body} read={read} stage={shownStage} t={playhead} tags={view.tags} tagsSelected={view.tagsSelected} deviceName={(id) => devices.find((d) => d.id === id)?.name} turn={turn} onShowTrack={(id) => { setDv({ pane: "track" }); choose({ kind: "track", id }, true); }} />
        <MiniScrubber body={body} t={playhead} onSeek={(t) => { setPlayhead(t); if (playing) player.current?.play(t); }} />
      </> : (
      <View style={{ flex: 1 }} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      <Lanes body={body} zoom={zoom} view={view} kfSize={dv.kfSize} levelStep={dv.levelStep ?? 1} axisFocus={dv.axisFocus} laneHeight={dv.height} mode={mode} playhead={playhead} pick={pick} locked={locked} deviceName={deviceName} deviceGlance={deviceGlance}
        onPick={(p) => choose(p, p?.kind === "track" || mode === "edit")} onSeek={(t) => { if (!playing) setPlayhead(t); }}
        onAddKeyframe={(trackId, t) => { const r = addKeyframe(now(), trackId, t, randomUUID()); if (r.keyframe) { change(() => r.body); choose({ kind: "kf", track: trackId, id: r.keyframe.id }); if (!playing) setPlayhead(r.keyframe.at); } }}
        onAddMarker={(t) => { const r = addMarker(now(), t, randomUUID()); change(() => r.body); choose({ kind: "marker", id: r.marker.id }); }}
        onMoveMarker={(id, t) => change((b) => patchMarker(b, id, (m) => {
          // A range keeps its length and stays inside the flow.
          const len = m.end !== undefined ? m.end - m.at : 0, at = Math.min(b.durationMs - len, Math.max(0, t));
          return m.end !== undefined ? { ...m, at, end: at + len } : { ...m, at };
        }))}
        onMoveKeyframe={(trackId, k, t, level) => change((b) => setKeyframe(b, trackId, { ...k, at: t, ...(level !== undefined ? { intensity: ownLevel(b.tracks.find((t) => t.id === trackId)!, level), ...(level > 0 && k.power === false ? { power: true } : {}) } : {}) }))}
        onRun={(trackId, runId, patch) => change((b) => setRun(b, trackId, runId, patch.level === undefined ? patch : { ...patch, level: ownLevel(b.tracks.find((t) => t.id === trackId)!, patch.level) }))}
        onAddTrack={() => setSheet("track")} />
      </View>
      )}
      </View>
      {splitOn && !rv.first && remotePane}
      </View>
      <Sheet visible={open && !!inspector} title={pickTitle} onClose={() => setOpen(false)} height={0.6} keep="flows.inspect">{inspector}</Sheet>
      {/* The remote over the flow: opened for a change, closed again. */}
      <Sheet visible={floatOn} title={remote?.name ?? "Remote"} onClose={() => setRv({ open: false })} leadLabel="Change" onLead={() => { setRv({ open: false }); setSheet("remote"); }} height={0.62} keep="flows.remote" scroll={false}>
        {remote && floatOn && <RemoteView remote={remote} side={!upright} />}
      </Sheet>
      <Sheet visible={sheet === "remote"} title="Remote" sub="A remote from the Studio's Remotes app, at hand with the flow" onClose={() => setSheet(null)} height={0.7} keep="flows.remotes">
        <View style={s.form}>
          <Seg accessibilityLabel="Where the remote shows" block value={rv.mode} onChange={(v) => setRv({ mode: v as "split" | "float" })} options={[{ id: "split", label: "Beside the flow" }, { id: "float", label: "Over the flow" }]} />
          {rv.mode === "split" && <Seg accessibilityLabel="Before or after the flow" block value={rv.first ? "first" : "last"} onChange={(v) => setRv({ first: v === "first" })} options={[{ id: "first", label: upright ? "Above the flow" : "Left of the flow" }, { id: "last", label: upright ? "Below the flow" : "Right of the flow" }]} />}
        </View>
        <SheetList flushTop={false}>
          {remotes.map((x) => <ListRow key={x.id} icon="sliders" title={x.name} meta={remoteStatus(x)} selected={x.id === rv.id && rv.open} onPress={() => { setRv({ id: x.id, open: true }); setSheet(null); }} />)}
          {rv.open && <ListRow icon="close" title="Close the remote" onPress={() => { setRv({ open: false }); setSheet(null); }} />}
        </SheetList>
        {!remotes.length && <Hint>No remotes yet: make one in the Studio (Remotes), from the controls of your devices, or import one below.</Hint>}
        <RemoteFile remote={remote} imported={(r) => { setRv({ id: r.id, open: true }); setSheet(null); }} />
      </Sheet>
      <Sheet visible={sheet === "track"} title="Add a track" onClose={() => setSheet(null)} height={0.7} keep="flows.track">
        <SheetList>
          {CATALOGUE.filter((m) => m.type === "light" || m.type === "camera").map((m) => (
            <ListRow key={m.id} icon={m.type === "camera" ? "video" : "light-fixture"} title={`${m.brand} ${m.model}`} meta={devices.filter((d) => d.body.model === m.id).map((d) => d.name).join(", ") || undefined}
              onPress={() => { const id = randomUUID(); change((b) => addTrack(b, m.id, id)); setSheet(null); }} />
          ))}
        </SheetList>
      </Sheet>
      <Sheet visible={sheet === "groups"} title="Light groups" onClose={() => setSheet(null)} height={0.6}>
        <View style={s.form}>
          <Hint>Lights of a group change at the same moment where they change the same way.</Hint>
          <Button kind="secondary" icon="refresh" label="Reconnect all" disabled={!hw.state} onPress={() => { if (proxyRunning()) reconnectAll(); else request({ type: "reconnect" }); toast("Reconnecting, one device at a time"); }} />
          <Toggle label="Move lights together through groups" meta={hw.state?.groupsOn === false ? "Off: lights change one after the other" : "Switching reconnects the devices"} value={hw.state?.groupsOn !== false} disabled={!hw.state}
            onChange={(on) => { request({ type: "groups", on }); toast(on ? "Groups on: reconnecting" : "Groups off: reconnecting"); }} />
          {!hw.state ? <Hint>No proxy now.</Hint> : hw.state.groupsOn === false ? null : (() => {
            const gs = groupsGlance(hw.state.groups, (body.groups ?? []).map((g) => ({ name: g.name, devices: [...new Set(groupTracks(body, g).flatMap((t) => (t.device && !t.muted ? [t.device] : [])))] })), (id) => devices.find((d) => d.id === id)?.name);
            if (!gs.length) return <Hint>No groups yet. Put light tracks into a group in a track's sheet.</Hint>;
            return gs.map((g, i) => (
              <SheetList key={i}>
                <ListRow icon="group" title={g.name} meta={g.lights.length < 2 ? "Needs two assigned lights" : !g.made ? "Not made yet: Live, Play or Run makes it" : g.all ? `All listening · ${g.address}` : `${g.lights.filter((x) => x.listening).length} of ${g.lights.length} listening · ${g.address}`} />
                {g.lights.map((x) => <ListRow key={x.id} icon={x.listening ? "check" : "hourglass"} title={x.name} meta={x.listening ? undefined : "Not confirmed: changes on its own"} />)}
              </SheetList>
            ));
          })()}
        </View>
      </Sheet>
      <Sheet visible={sheet === "stages"} title="Stages" onClose={() => setSheet(null)} height={0.6} keep="flows.stages">
        <SheetList>
          {stages.map((x) => <ListRow key={x.id} icon="frame" title={x.name} meta={`${x.lights.length} ${x.lights.length === 1 ? "light" : "lights"} placed`} selected={x.id === shownStage?.id} onPress={() => { showStage(x.id); setSheet(null); }} />)}
        </SheetList>
      </Sheet>
      <Sheet visible={sheet === "view"} title="View" onClose={() => setSheet(null)}>
        <View style={s.form}>
          {(Object.keys(VIEW_LABELS) as (keyof FlowView)[]).map((k) => <Toggle key={k} label={VIEW_LABELS[k]} meta={k === "graph" ? "Drag a keyframe up or down to set its intensity" : undefined} value={view[k]} onChange={(on) => setDv({ view: { ...view, [k]: on } })} />)}
          <Text style={s.label}>Keyframes</Text>
          <Seg accessibilityLabel="Keyframe size" block value={dv.kfSize} onChange={(v) => setDv({ kfSize: v })} options={[{ id: "s", label: "Small · pen" }, { id: "m", label: "Medium" }, { id: "l", label: "Large · finger" }]} />
          <Text style={s.label}>Intensity snap while dragging</Text>
          <Seg accessibilityLabel="Intensity snap while dragging" block value={String(dv.levelStep ?? 1)} onChange={(v) => setDv({ levelStep: Number(v) as LevelStep })} options={LEVEL_STEPS.map((n) => ({ id: String(n), label: `${n} %` }))} />
          {/* What the account shows of keyframes and lights (#426): with the account, so the Studio follows. */}
          <Button kind="secondary" icon="sliders" label="Customize keyframes and lights" onPress={() => setSheet("customize")} />
        </View>
      </Sheet>
      <Sheet visible={sheet === "customize"} title="Customize" onClose={() => setSheet(null)} height={0.8} keep="flows.customize">
        <Customize models={[...new Set(body.tracks.map((t) => t.model))]} />
      </Sheet>
      <Sheet visible={sheet === "flow"} title="Flow" onClose={() => setSheet(null)}>
        <View style={s.form}>
          <Text style={s.label}>Name</Text>
          <Input value={name} maxLength={120} editable={!locked} onChangeText={rename} />
          {/* While the thumb is dragged the length is cut from the flow as it was when the drag began: passing a shorter length on the way takes nothing for good. */}
          <Slider label="Length" value={body.durationMs} min={1000} max={600_000} step={1000} format={fmtSeconds} disabled={locked}
            onDragStart={() => { lengthFrom.current = now(); }} onDragEnd={() => { lengthFrom.current = null; }}
            onChange={(ms) => change((b) => setDuration(lengthFrom.current ?? b, ms))} />
          <Toggle label="Loop" meta="Starts again at the end" value={body.loop} disabled={locked} onChange={(loop) => change((b) => ({ ...b, loop }))} />
          <Toggle label="Live" meta="While stopped, the lights show the flow at the playhead" value={live} onChange={setLive} />
        </View>
      </Sheet>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  // The flow and a remote beside it (#426): a column held upright, a row in landscape; the remote keeps its share.
  split: { flex: 1, flexDirection: "column" },
  splitRow: { flexDirection: "row" },
  flowSide: { flex: 1, minWidth: 0, minHeight: 0 },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  remoteSide: { flexDirection: "column", backgroundColor: c.surfaceSunken },
  remoteRow: { flexDirection: "row" },
  remoteFirstCol: { flexDirection: "column-reverse" },
  remoteFirstRow: { flexDirection: "row-reverse" },
  divider: { alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderColor: c.borderSubtle },
  dividerH: { height: 22, borderTopWidth: 1, borderBottomWidth: 1 },
  dividerV: { width: 22, borderLeftWidth: 1, borderRightWidth: 1 },
  gripH: { width: 44, height: 4, borderRadius: 2, backgroundColor: c.border },
  gripV: { width: 4, height: 44, borderRadius: 2, backgroundColor: c.border },
  remoteHead: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 12, paddingRight: 4, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  remoteName: { ...type("label", "semibold"), color: c.text, flex: 1 },
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  barUpright: { flexDirection: "column", alignItems: "stretch", flexWrap: "nowrap" },
  barRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  spread: { justifyContent: "space-between" },
  grow: { flex: 1 },
  center: { flex: 1, justifyContent: "center" },
  time: { ...type("label", "semibold"), color: c.text, fontVariant: ["tabular-nums"], marginRight: 4 },
  form: { gap: 14 },
  sizes: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  box: { flex: 1, minWidth: 220, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: c.borderSubtle, borderRadius: 8, backgroundColor: c.surfaceSunken },
  label: { ...type("label", "semibold"), color: c.text },
  stages: { flexDirection: "row", paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
}));
