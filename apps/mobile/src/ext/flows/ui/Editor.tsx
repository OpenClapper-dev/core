import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, ScrollView, Text, View, useWindowDimensions, type DimensionValue } from "react-native";
import { persisted } from "../../../store";
import { randomUUID } from "expo-crypto";
import { CATALOGUE, groupsGlance, linkGlance, modelOf, powerGlance } from "@openclapper/ext-hardware";
import {
  groupPlace, ownGroups, changeLive, liveBody, addGroup, addKeyframe, addMarker, addTrack, flowClaim, muteAll, ownLevel, setTrackFlag, silences, widgetState, groupTracks, removeGroup, renameGroup, setTrackGroup, fmtClock, fmtSeconds, FlowPlayer, LEVEL_STEPS, patchMarker, patchTrack, removeKeys, removeTrack, setDuration, setKeyframe, setLock as lockParam, setRun,
  DEFAULT_VIEW, stageOf, START_KEYFRAME, VIEW_LABELS, type Flow, type FlowBody, type FlowTrack, type FlowView, type Keyframe, type KeyframeSize, type LevelStep,
} from "@openclapper/ext-flows";
import { ApiError, canCall, lockFile, socket, unlockFile, useCanCall } from "../../../api";
import { signedInUserId } from "../../../auth";
import { editorOf } from "../../../places/editing";
import { compositionsIn } from "../../../drawing/compositions";
import { rereadFile, useProjectFiles } from "../../../media/library";
import { log } from "../../../log";
import { useBack } from "../../../shell/back";
import { Banner, Block, Button, Chip, Header, Hint, IconButton, Input, ListRow, makeStyles, Seg, Sheet, SheetList, Slider, confirm, toast, Toggle, type, useTheme } from "../../../ui";
import { hub } from "../../hardware/hub";
import { useDevices } from "../../hardware/library";
import { claim, proxyRunning, reconnectAll, request, startProxy, useHardware } from "../../hardware/proxy";
import { loadRemotes, useRemotes } from "../../hardware/remotes";
import { linkOf } from "../../hardware/ui/parts";
import { RemoteView } from "../../hardware/ui/Remote";
import { RemoteFile } from "../../hardware/ui/RemoteFile";
import { keepNow, saveFlow, useUnsent, type LocalFlow } from "../store";
import { CameraKeyframe, FadeInspect, LightKeyframe, MarkerInspect, TrackInspect } from "./Inspect";
import { LightParams } from "../../hardware/ui/LightParams";
import { Customize, usePanelHides } from "./Customize";
import { INSPECT, inSlot, NO_PANES, paneOf, placeOf, remoteOver, remotesOf, reshare, resizeSlot, setOpen as showPane, setPlace, sharesIn, showRemotes, sizesIn, type Pane, type Panes, type Place, type Side } from "./panes";
import { NO_ZOOM } from "./zoom";
import { Lanes, MARKS_H, RULER_H, type AxisFocus, type Mode, type Pick } from "./Lanes";
import { useNames } from "../../../media/values";
import { sendUnder } from "../../../outbox/outbox";
import { MiniScrubber, StageView } from "./Stage";

const RENEW_MS = 30_000;
/** Less than this, in dp, and the flow shows its bar and its tracks only. */
const TIGHT = 480;
const ZOOM_MAX = 32, HEIGHT_MIN = 48, HEIGHT_MAX = 240;
/** What the lanes show and how large, on this device (#426): the Studio's View options, keyframe size, width and height. */
interface DeviceView {
  view: FlowView; kfSize: KeyframeSize; zoom: number; height: number;
  /** Intensity drags snap to this many percent; absent (kept before it existed): 1. */ levelStep?: LevelStep;
  /** A keyframe drag kept to one axis (#426): "time" moves only its time, "level" only its intensity. (axisLock, the inverse, is left behind.) */ axisFocus?: AxisFocus;
  /** Track view (the lanes) or Stage view (#426, read only), kept on the device. */ pane?: "track" | "stage";
  /** The stage shown per flow (flow id → stage id; #426), when a flow has several. */ stages?: Record<string, string>;
  /** Compositions folded to their head in the lanes, per flow (the 50 most recent). */ folded?: Record<string, readonly string[]>;
  /** How this device turns a stage on screen, per flow and stage ("flow/stage" → degrees; #426): its own, not the Studio's. */ turns?: Record<string, number>;
}
const deviceView = persisted<DeviceView>("flows.view.v1", { view: DEFAULT_VIEW, kfSize: "m", zoom: 1, height: 64 },
  (v) => typeof v === "object" && v !== null && typeof (v as DeviceView).zoom === "number" && typeof (v as DeviceView).height === "number");
/** Where remotes and the panel of what is selected stand on this device, in every flow (panes.ts). */
const devicePanes = persisted<Panes>("flows.panes.v1", NO_PANES, (v) => typeof v === "object" && v !== null && Array.isArray((v as Panes).list) && typeof (v as Panes).size?.first === "number");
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
  // A phone held upright: the bar shows icons without words, or half of it would lie beyond the edge.
  const narrow = upright && win.width < 600;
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
  // How high the flow itself is: with little of it, what is not the bar or the tracks makes room for them.
  const [flowRoom, setFlowRoom] = useState(0), tight = flowRoom > 0 && flowRoom < TIGHT;
  // What Fit height would set, computed once: its button is off while the height already is that, like Fit width at 1×.
  const fitH = Math.round(Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, (room - RULER_H - MARKS_H - 56) / Math.max(1, body.tracks.length))));
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [live, setLive] = useState(true);
  const [sheet, setSheet] = useState<"flow" | "track" | "view" | "customize" | "params" | "stages" | "remote" | "groups" | null>(null);
  const [lock, setLock] = useState<Lock>({ state: "asking" });
  const devices = useDevices(), names = useNames();
  const hw = useHardware();
  const hidesOf = usePanelHides();
  const unsent = useUnsent(flow.id), online = useCanCall(), onServer = flow.updatedAt !== null;
  useBack(back, true);

  // ---------- The edit lock: held while online, renewed; someone else holding it makes this read-only ----------
  const holderRef = useRef<string | null>(null);
  useEffect(() => {
    let stop = false;
    const holder = randomUUID();
    const take = async () => {
      if (!onServer || !canCall()) { if (!stop) setLock({ state: "offline" }); return; }
      try {
        const l = await lockFile(flow.id, holder);
        // Closed while it was asked for: let go again, or nobody could edit it for a minute.
        if (stop) { void unlockFile(flow.id, holder).catch(() => undefined); return; }
        if (holderRef.current !== holder) sendUnder(flow.id, holder);
        holderRef.current = holder;
        void l;
        setLock({ state: "mine", holder });
      } catch (e) {
        if (stop) return;
        // Someone else edits it: watch their saves (read again with each renewal).
        if (e instanceof ApiError && e.status === 423) { holderRef.current = null; setLock({ state: "theirs", by: editorOf((e.body as { lock?: { by?: string } } | null)?.lock?.by, signedInUserId()) }); void rereadFile(flow.id); }
        else setLock({ state: "offline" });
      }
    };
    void take();
    const h = setInterval(() => void take(), RENEW_MS);
    // The file's live room (#426): who edits is never stale. Freed: take it at once; saved elsewhere: read it again.
    let ws: WebSocket | null = null, retry: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      if (stop || !onServer || !canCall()) return;
      const s = socket(`/api/files/${flow.id}/live?holder=${holder}`);
      ws = s;
      s.onmessage = (e) => {
        let m: { type?: string; by?: string | null };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        if (m.type === "editor" && !m.by && !holderRef.current) void take();
        else if (m.type === "saved" && !holderRef.current) void rereadFile(flow.id);
      };
      s.onclose = () => { if (ws === s) ws = null; if (!stop) retry = setTimeout(open, 5000); };
    };
    open();
    return () => { stop = true; keepNow(); clearInterval(h); clearTimeout(retry); ws?.close(); if (holderRef.current) void unlockFile(flow.id, holderRef.current).catch(() => undefined); holderRef.current = null; };
    // Again when the connection is back and once a flow made here is on the server.
  }, [flow.id, onServer, online]);
  const locked = lock.state === "theirs" || lock.state === "asking";
  const stageOn = dv.pane === "stage";
  // The stage shown (#426): one of the flow's perspectives, kept on the device per flow (the 50 most recent).
  const stages = body.stages ?? [], shownStage = stageOf(stages, dv.stages?.[flow.id]);
  const turnKey = `${flow.id}/${shownStage?.id ?? "none"}`, turn = dv.turns?.[turnKey] ?? 0;
  const turnBy = (d: number) => { setStageZoom(NO_ZOOM); setDv({ turns: { ...dv.turns, [turnKey]: (((turn + d) % 360) + 360) % 360 } }); };
  // Remotes at hand (#426) and the panel of what is selected (#616): each beside the flow in one of two slots, or over it.
  const remotes = useRemotes(), panes = devicePanes.use(), setPanes = (fn: (p: Panes) => Panes) => devicePanes.set(fn);
  const known = remotesOf(panes).filter((x) => remotes.some((r) => r.id === x.id)), anyRemote = known.some((x) => x.open);
  const over = remoteOver(panes), overRemote = over && remotes.find((x) => x.id === over.id), inspectAt = placeOf(panes, INSPECT);
  const splitRoom = useRef({ all: 0, first: 0, last: 0 });
  const remoteStatus = (x: (typeof remotes)[number]) => x.body.panes.map((pn) => { const d = devices.find((y) => y.id === pn.device); return d ? `${d.name}: ${linkOf(d, hw.state?.devices.find((y) => y.id === d.id), !!hw.state?.proxy).label}` : "no device"; }).join(" · ") || "Nothing on it yet";
  const folded = dv.folded?.[flow.id] ?? [];
  const setFolded = (ids: readonly string[]) => setDv({ folded: Object.fromEntries([...Object.entries(dv.folded ?? {}).filter(([k]) => k !== flow.id).slice(-49), [flow.id, ids]]) });
  // The stage pinched larger: for this visit, and back at 100 % on another stage or once it is turned.
  const [stageZoom, setStageZoom] = useState(NO_ZOOM);
  const showStage = (id: string) => setDv({ stages: Object.fromEntries([...Object.entries(dv.stages ?? {}).filter(([k]) => k !== flow.id).slice(-49), [flow.id, id]]) });
  useEffect(() => setStageZoom(NO_ZOOM), [shownStage?.id, upright]);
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
    saveFlow({ id: flow.id, name: latest.current.name, body: next }, holderRef.current ?? undefined);
  };
  const rename = (n: string) => {
    setName(n);
    if (n.trim()) saveFlow({ id: flow.id, name: n.trim(), body: latest.current.body }, holderRef.current ?? undefined);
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
  const track = pick && (pick.kind === "kf" || pick.kind === "fade" || pick.kind === "track") ? body.tracks.find((t) => !t.gone && t.id === (pick.kind === "track" ? pick.id : pick.track)) : undefined;
  const kf = pick && (pick.kind === "kf" || pick.kind === "fade") ? track?.keyframes.find((k) => k.id === pick.id) : undefined;
  const marker = pick?.kind === "marker" ? body.markers?.find((m) => m.id === pick.id) : undefined;
  const choose = (p: Pick, show = false) => {
    setPick(p);
    // Read-only there is nothing to open, and it would come up by itself once the lock is free.
    setOpen(show && !!p && !locked);
    if (playing) return;
    if (p?.kind === "kf") { const k = body.tracks.find((t) => t.id === p.track)?.keyframes.find((x) => x.id === p.id); if (k) setPlayhead(k.at); }
    if (p?.kind === "marker") { const m = body.markers?.find((x) => x.id === p.id); if (m) setPlayhead(m.at); }
  };
  const setKf = (k: Keyframe) => track && change((b) => setKeyframe(b, track.id, k));
  const fileName = (id: string) => { const x = files.find((f) => f.id === id); return x ? names.label(x) : "Missing file"; };
  /** A track by name; one of a nested composition's light says which it is on, since two cars have a "Headlight left" each. */
  const called = (t: FlowTrack) => (t.on ? `${t.name} · ${fileName(t.on)}` : t.name);
  const deviceName = (id: string | null) => (id ? devices.find((d) => d.id === id)?.name ?? "Gone" : "No device");
  const liveOf = (id: string) => hw.state?.devices.find((x) => x.id === id);
  const deviceGlance = (id: string | null) => { const d = id ? devices.find((x) => x.id === id) : undefined; return d ? { link: linkGlance(d, liveOf(d.id), !!hw.state), power: powerGlance(d, devices, liveOf) } : null; };
  const camera = track ? modelOf(track.model)?.type === "camera" : false;

  const quiet = silences(body.tracks), readout = (t: FlowTrack) => widgetState(t, playhead, quiet.get(t.id) ?? null).line;
  const inspector = locked ? null
    : kf && track && pick?.kind === "kf" ? (camera
      ? <CameraKeyframe kf={kf} durationMs={body.durationMs} hide={hidesOf(track.model)} onChange={setKf} onDelete={() => { change((b) => removeKeys(b, new Set([`${track.id}/${kf.id}`]))); unpick(); }} />
      : <LightKeyframe kf={kf} track={track} durationMs={body.durationMs} hide={hidesOf(track.model)} readout={readout(track)} onChange={setKf} onDelete={() => { change((b) => removeKeys(b, new Set([`${track.id}/${kf.id}`]))); unpick(); }} onLock={(p, on) => change((b) => lockParam(b, track.id, p, on))} />)
    : kf && track && pick?.kind === "fade" ? <FadeInspect kf={kf} track={track} onChange={(curve) => { const n = { ...kf }; if (curve) n.fadeIn = curve; else delete n.fadeIn; setKf(n); }} onStepped={(st) => setKf({ ...kf, fadeStepped: st || undefined })} />
    : marker ? <MarkerInspect m={marker} durationMs={body.durationMs} onChange={(fn) => change((b) => patchMarker(b, marker.id, fn))} onDelete={() => { change((b) => removeKeys(b, new Set([`@m/${marker.id}`]))); unpick(); }} />
    : track && pick?.kind === "track" ? <TrackInspect t={track} called={called} tracks={body.tracks} readout={readout(track)} devices={devices} onChange={(fn) => change((b) => patchTrack(b, track.id, fn))} onDelete={() => { change((b) => removeTrack(b, track.id)); unpick(); }}
        group={{ groups: ownGroups(body), theirs: body.groups?.find((g) => g.from && g.tracks.includes(track.id))?.name, onGroup: (id) => change((b) => (id === "new" ? addGroup(b, randomUUID(), [track.id]) : setTrackGroup(b, track.id, id))), onRename: (id, name) => change((b) => renameGroup(b, id, name)), onRemoveGroup: (id) => change((b) => removeGroup(b, id)) }} />
    : null;
  /** What the flow keeps of a light that is gone, deleted for good. */
  const forget = async (t: FlowTrack) => { if (await confirm({ title: `Delete the keyframes of “${called(t)}”?`, body: "Its light is not on the composition any more. Put back later, it comes without programming.", confirmLabel: "Delete", danger: true })) change((b) => ({ ...b, tracks: b.tracks.filter((x) => x.id !== t.id) })); };
  function unpick() { setPick(null); setOpen(false); }
  const pickTitle = pick?.kind === "kf" ? `${kf?.id === START_KEYFRAME ? "Start" : "Keyframe"} · ${track ? called(track) : ""}` : pick?.kind === "fade" ? `Into ${fmtSeconds(kf?.at ?? 0)} · ${track ? called(track) : ""}` : pick?.kind === "marker" ? "Marker" : pick?.kind === "track" ? "Track" : "";

  const onRemoteSheet = () => { void loadRemotes(); setSheet("remote"); };
  /** One pane of a slot: its head and what it holds, which has this room to itself. */
  const paneView = (p: Pane) => {
    const remote = p.id === INSPECT ? null : remotes.find((x) => x.id === p.id);
    return (
      <View style={s.fill}>
        <View style={s.remoteHead}>
          <Text style={s.remoteName} numberOfLines={1}>{p.id === INSPECT ? pickTitle || "Selected" : remote?.name ?? "A remote that is gone"}</Text>
          <IconButton icon="settings" label="Where this shows, and other remotes" plain onPress={onRemoteSheet} />
          <IconButton icon="close" label={p.id === INSPECT ? "Back to a dialog over the flow" : "Hide this remote"} plain onPress={() => { if (p.id === INSPECT) setOpen(false); setPanes((x) => (p.id === INSPECT ? setPlace(x, INSPECT, "over") : showPane(x, p.id, false))); }} />
        </View>
        {p.id !== INSPECT ? remote && <RemoteView remote={remote} side={upright} source={`remote:${remote.id}`} />
          : <ScrollView style={s.fill} contentContainerStyle={s.inspectPane} keyboardShouldPersistTaps="handled">{inspector ?? <Hint>{locked ? "Read-only: someone else edits this flow." : "Tap a keyframe, the strip between two, a marker or a track's label."}</Hint>}</ScrollView>}
      </View>
    );
  };
  // The panes of a slot stand side by side above or below the flow, but on a phone, and beside it, one over the other.
  const across = upright && win.width >= 600;
  /** A slot: its panes, a border between each two and one to the flow. */
  const slotView = (side: Side) => {
    const ps = inSlot(panes, side), shares = sharesIn(panes, side);
    if (!ps.length) return null;
    const share: DimensionValue = `${sizesIn(panes)[side] * 100}%`;
    const toFlow = <Divider key="flow" along={upright ? "y" : "x"} label="Drag to share the room with the flow" start={() => sizesIn(devicePanes.get())[side]} move={(from, d) => { const all = splitRoom.current.all; if (all) setPanes((x) => resizeSlot(x, side, from + (side === "first" ? d : -d) / all)); }} />;
    return (
      <View style={[s.slot, upright ? { height: share } : { width: share, flexDirection: "row" }]}>
        {side === "last" && toFlow}
        <View style={[s.fill, { flexDirection: across ? "row" : "column" }]} onLayout={(ev) => { splitRoom.current[side] = across ? ev.nativeEvent.layout.width : ev.nativeEvent.layout.height; }}>
          {ps.map((p, k) => [
            k > 0 && <Divider key={`${p.id}-border`} along={across ? "x" : "y"} label="Drag to share the room between the panes" start={() => sharesIn(devicePanes.get(), side)} move={(from, d) => { const all = splitRoom.current[side]; if (all) setPanes((x) => reshare(x, side, k - 1, d / all, from)); }} />,
            <View key={p.id} style={{ flexGrow: shares[k], flexShrink: 1, flexBasis: 0, minWidth: 0, minHeight: 0 }}>{paneView(p)}</View>,
          ])}
        </View>
        {side === "first" && toFlow}
      </View>
    );
  };
  const placeSeg = (id: string, at: Place, onPlace: (at: Place) => void) => (
    <Seg accessibilityLabel={`Where ${id === INSPECT ? "the selected keyframe" : "the remote"} shows`} block value={at} onChange={onPlace} options={[{ id: "over", label: "Dialog" }, { id: "first", label: upright ? "Above" : "Left" }, { id: "last", label: upright ? "Below" : "Right" }]} />
  );
  const status = lock.state === "theirs" ? `${lock.by} editing it elsewhere: read-only here` : lock.state === "offline" ? (unsent ? "Offline · changes kept here" : "Offline · editing here") : unsent ? "Saving…" : "Saved";
  /** Size (#426): two grouped boxes, each a slider and its Fit. In View on a phone and while slots leave the flow little height, so its tracks keep it. */
  const sizes = (stacked = false) => (
    <View style={[s.sizes, stacked && s.sizesIn]}>
      <View style={[s.box, stacked && s.boxIn]}>
        <View style={{ flex: 1 }}><Slider label="Width" value={zoom} min={1} max={ZOOM_MAX} step={0.25} format={(z) => (z === 1 ? "fit" : `${z.toFixed(1)}×`)} onChange={(z) => setDv({ zoom: z })} /></View>
        <Button kind="ghost" label="Fit" disabled={zoom === 1} onPress={() => setDv({ zoom: 1 })} />
      </View>
      <View style={[s.box, stacked && s.boxIn]}>
        <View style={{ flex: 1 }}><Slider label="Height" value={dv.height} min={HEIGHT_MIN} max={HEIGHT_MAX} step={4} format={(h) => `${h}`} onChange={(h) => setDv({ height: h })} /></View>
        <Button kind="ghost" label="Fit" disabled={dv.height === fitH} onPress={() => setDv({ height: fitH })} />
      </View>
    </View>
  );
  const remotesButton = (
    <IconButton icon="device-remote" label={anyRemote ? "Hide the remotes" : known.length ? "Show the remotes" : "Open a remote"} on={anyRemote}
      onPress={() => { if (!known.length) onRemoteSheet(); else if (!anyRemote && known.every((x) => x.at === "over")) setPanes((x) => showPane(x, known[0].id, true)); else setPanes((x) => showRemotes(x, !anyRemote)); }} />
  );
  return (
    <View style={s.screen}>
      <Header title={name || "Flow"} sub={`${fmtSeconds(body.durationMs)} · ${status}`} onBack={back}
        actions={[{ icon: "settings", label: "Flow settings", onPress: () => setSheet("flow") }]} />
      {/* The flow and, beside it, two slots for remotes and what is selected: above and below it held upright, left and right in landscape. */}
      <View style={[s.split, !upright && s.splitRow]} onLayout={(e) => { splitRoom.current.all = upright ? e.nativeEvent.layout.height : e.nativeEvent.layout.width; }}>
      {slotView("first")}
      <View style={s.flowSide} onLayout={(e) => setFlowRoom(e.nativeEvent.layout.height)}>
      {/* The bar (#426): in landscape one row; upright two: Track/Stage, the modes and View spread over the first,
          the axis focus at the left and playing at the right of the second. */}
      <View style={[s.bar, upright && s.barUpright]}>
        <View style={[s.barRow, upright && s.spread, narrow && s.wrapping]}>
          {/* Track or Stage (#426): the stage is read only here; it is drawn and lights are placed in the Studio. */}
          <Seg icons={narrow} accessibilityLabel="View" value={stageOn ? "stage" : "track"} onChange={(v) => setDv({ pane: v as "track" | "stage" })}
            options={[{ id: "track", icon: "keyframes", label: "Track" }, { id: "stage", icon: "frame", label: "Stage" }]} />
          {!stageOn && <>
          {/* Modes (#426): Select moves, Insert adds, Edit opens what is tapped; only Edit opens a sheet. */}
          <Seg icons={narrow} accessibilityLabel="Mode" value={mode} onChange={setMode} disabled={locked}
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
            {/* Pinched larger (#616): how large it is seen; tapped, back to all of it. */}
            <Chip label={`${Math.round(stageZoom.z * 100)} %`} check={false} selected={stageZoom.z !== 1} disabled={stageZoom.z === 1} onPress={() => setStageZoom(NO_ZOOM)} />
          </View>}
          {/* Remotes (#426): a tap shows or hides those chosen; none chosen yet, it asks which. */}
          {!(narrow && stageOn) && remotesButton}
        </View>
        <View style={[s.barRow, s.spread, !upright && s.grow, narrow && s.wrapping]}>
          {/* Axis focus for dragging a keyframe (#426): Time on, a drag moves only the time; Intensity on, only the intensity; one at a time. */}
          {!stageOn ? narrow ? <View style={s.barRow}>
            <IconButton icon="arrows-horizontal" label="Drag only the time" on={dv.axisFocus === "time"} disabled={locked} onPress={() => setDv({ axisFocus: dv.axisFocus === "time" ? undefined : "time" })} />
            <IconButton icon="arrows-vertical" label="Drag only the intensity" on={dv.axisFocus === "level"} disabled={locked} onPress={() => setDv({ axisFocus: dv.axisFocus === "level" ? undefined : "level" })} />
          </View> : <View style={s.barRow}>
            <Chip label="Time" icon="arrows-horizontal" check={false} selected={dv.axisFocus === "time"} disabled={locked} onPress={() => setDv({ axisFocus: dv.axisFocus === "time" ? undefined : "time" })} />
            <Chip label="Intensity" icon="arrows-vertical" check={false} selected={dv.axisFocus === "level"} disabled={locked} onPress={() => setDv({ axisFocus: dv.axisFocus === "level" ? undefined : "level" })} />
          </View> : <View />}
          <View style={[s.barRow, !upright && s.center]}>
            <Text style={s.time}>{fmtClock(playhead)}</Text>
            <IconButton icon="skip-back" label="To the start" onPress={() => { player.current?.stop(); setPlaying(false); setPlayhead(0); }} />
            <IconButton icon="repeat" label={body.loop ? "Loop: on" : "Loop: off"} on={body.loop} disabled={locked} onPress={() => change((b) => ({ ...b, loop: !b.loop }))} />
            <IconButton icon={playing ? "pause" : "play"} label={playing ? "Pause" : holds ? "Play" : "Play on the stage"} onPress={play} color={playing ? c.danger : c.accent} />
          </View>
          {narrow && stageOn && remotesButton}
          {/* Passive (#426): on its own at the very right, apart from the playing controls. */}
          <IconButton icon="moon" label={passive ? "Passive: the flow's lights are at 0. Tap to let the flow drive them again" : "Passive: put the flow's lights to 0"} on={passive} onPress={() => setPassive(!passive)} />
          {/* The connections from here (#514): the lights' groups, with Reconnect all. */}
          <IconButton icon="group" label="Light groups and Reconnect all" onPress={() => setSheet("groups")} />
        </View>
      </View>
      {!stageOn && !tight && !narrow && sizes()}
      {lock.state === "theirs" && !tight && <Block><Banner kind="info" icon="lock" title="Read-only" meta={`${lock.by} editing this flow elsewhere. You can still play it.`} /></Block>}
      {unsent?.error && <Block><Banner kind="warn" icon="warning" title="Not saved to the server" meta={`${unsent.error}. It stays on this device; change it to try again, or see Settings › Changes.`} /></Block>}
      {!holds && !tight && <Block><Hint>Play drives the stage only until this device is the proxy.</Hint><Button kind="secondary" icon="bluetooth" label="Make this device the proxy" onPress={() => { startProxy(); }} /></Block>}
      {stageOn ? <>
        {/* A few stages as a switch, more as a list in a sheet. */}
        {stages.length > 1 && <View style={s.stages}>{stages.length <= 3
          ? <Seg accessibilityLabel="Stage shown" value={shownStage?.id ?? null} onChange={showStage} options={stages.map((x) => ({ id: x.id, label: x.name }))} />
          : <Chip icon="frame" label={`${shownStage?.name ?? "Stage"} · ${stages.length} stages`} selected onPress={() => setSheet("stages")} />}</View>}
        <StageView called={called} body={body} read={read} stage={shownStage} t={playhead} tags={view.tags} tagsSelected={view.tagsSelected} deviceName={(id) => devices.find((d) => d.id === id)?.name} turn={turn} zoom={stageZoom} onZoom={setStageZoom} onShowTrack={(id) => { setDv({ pane: "track" }); choose({ kind: "track", id }, true); }} />
        <MiniScrubber body={body} t={playhead} onSeek={(t) => { setPlayhead(t); if (playing) player.current?.play(t); }} />
      </> : (
      <View style={{ flex: 1 }} onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      <Lanes body={body} zoom={zoom} view={view} kfSize={dv.kfSize} levelStep={dv.levelStep ?? 1} axisFocus={dv.axisFocus} laneHeight={dv.height} mode={mode} playhead={playhead} pick={pick} locked={locked} deviceName={deviceName} deviceGlance={deviceGlance}
        folded={folded} onFold={(id) => setFolded(folded.includes(id) ? folded.filter((x) => x !== id) : [...folded, id])} nameOf={fileName}
        onMuteAll={(id, on) => change((b) => muteAll(b, id, on))} onFlag={(id, flag, on) => change((b) => patchTrack(b, id, (t) => setTrackFlag(t, flag, on)))} onForget={(t) => void forget(t)}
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
      {slotView("last")}
      </View>
      <Sheet visible={open && !!inspector && inspectAt === "over"} title={pickTitle} onClose={() => setOpen(false)} height={0.6} keep="flows.inspect">{inspector}</Sheet>
      {/* A remote over the flow: opened for a change, closed again. */}
      <Sheet visible={!!overRemote} title={overRemote?.name ?? "Remote"} onClose={() => { if (over) setPanes((x) => showPane(x, over.id, false)); }} leadLabel="Change" onLead={() => { if (over) setPanes((x) => showPane(x, over.id, false)); onRemoteSheet(); }} height={0.62} keep="flows.remote" scroll={false}>
        {overRemote && <RemoteView remote={overRemote} side={!upright} source={`remote:${overRemote.id}`} />}
      </Sheet>
      <Sheet visible={sheet === "remote"} title="Remotes and keyframes" sub="Where they show on this device, with every flow" onClose={() => setSheet(null)} height={0.7} keep="flows.remotes">
        <View style={s.form}>
          <Text style={s.label}>What is selected (a keyframe, a track)</Text>
          {placeSeg(INSPECT, inspectAt, (at) => { setOpen(false); setPanes((x) => setPlace(x, INSPECT, at)); })}
          {remotes.map((x) => { const p = paneOf(panes, x.id); return (
            <View key={x.id} style={s.paneRow}>
              <Toggle label={x.name} meta={remoteStatus(x)} value={!!p?.open} onChange={(on) => setPanes((n) => (on ? setPlace(n, x.id, p?.at ?? "last") : showPane(n, x.id, false)))} />
              {p?.open && placeSeg(x.id, p.at, (at) => setPanes((n) => setPlace(n, x.id, at)))}
            </View>
          ); })}
        </View>
        {!remotes.length && <Hint>No remotes yet: make one in the Studio (Remotes), from the controls of your devices, or import one below.</Hint>}
        <RemoteFile remote={remotes.find((x) => x.id === known.find((y) => y.open)?.id) ?? null} imported={(r) => { setPanes((x) => setPlace(x, r.id, "last")); setSheet(null); }} />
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
          {!hw.state && <Hint>No proxy now.</Hint>}
          {hw.state?.groupsOn === false ? null : (() => {
            const gs = groupsGlance(hw.state?.groups, (body.groups ?? []).map((g) => ({ name: g.from ? `${g.name} · ${fileName(groupPlace(body, g)!)}` : g.name, devices: [...new Set(groupTracks(body, g).flatMap((t) => (t.device && !t.muted ? [t.device] : [])))] })), (id) => devices.find((d) => d.id === id)?.name);
            if (!gs.length) return <Hint>No groups yet. Put light tracks into a group in a track's sheet; a composition's lights are grouped in its window in the Studio.</Hint>;
            return gs.map((g, i) => (
              <SheetList key={i}>
                <ListRow icon="group" title={g.name} meta={g.lights.length < 2 ? "Needs two assigned lights" : !hw.state ? g.lights.map((x) => x.name).join(", ") : !g.made ? "Not made yet: Live, Play or Run makes it" : g.all ? `All listening · ${g.address}` : `${g.lights.filter((x) => x.listening).length} of ${g.lights.length} listening · ${g.address}`} />
                {hw.state && g.lights.map((x) => <ListRow key={x.id} icon={x.listening ? "check" : "hourglass"} title={x.name} meta={x.listening ? undefined : "Not confirmed: changes on its own"} />)}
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
          {(tight || narrow) && !stageOn && sizes(true)}
          {(Object.keys(VIEW_LABELS) as (keyof FlowView)[]).map((k) => <Toggle key={k} label={VIEW_LABELS[k]} meta={k === "graph" ? "Drag a keyframe up or down to set its intensity" : undefined} value={view[k]} disabled={k === "tagsSelected" && !view.tags} onChange={(on) => setDv({ view: { ...view, [k]: on } })} />)}
          <Button kind="secondary" icon="device-remote" label="Remotes and keyframes: where they show" onPress={onRemoteSheet} />
          <Text style={s.label}>Keyframes</Text>
          <Seg accessibilityLabel="Keyframe size" block value={dv.kfSize} onChange={(v) => setDv({ kfSize: v })} options={[{ id: "s", label: "Small · pen" }, { id: "m", label: "Medium" }, { id: "l", label: "Large · finger" }]} />
          <Text style={s.label}>Intensity snap while dragging</Text>
          <Seg accessibilityLabel="Intensity snap while dragging" block value={String(dv.levelStep ?? 1)} onChange={(v) => setDv({ levelStep: Number(v) as LevelStep })} options={LEVEL_STEPS.map((n) => ({ id: String(n), label: `${n} %` }))} />
          {/* What the account shows of a keyframe (#426): with the account, so the Studio follows. */}
          <Button kind="secondary" icon="sliders" label="Customize the keyframe sheet" onPress={() => setSheet("customize")} />
        </View>
      </Sheet>
      <Sheet visible={sheet === "customize"} title="Customize the keyframe sheet" onClose={() => setSheet(null)} height={0.8} keep="flows.customize">
        <Customize onLightParams={() => setSheet("params")} />
      </Sheet>
      <Sheet visible={sheet === "params"} title="Light parameters" onClose={() => setSheet(null)} height={0.8} keep="flows.params">
        <LightParams first={body.tracks.map((t) => t.model)} />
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

/** A border that is dragged: it hands over what was as the drag began, and how far it went since, in dp. */
function Divider<T>({ along, label, start, move }: { along: "x" | "y"; label: string; start: () => T; move: (from: T, d: number) => void }) {
  const s = useStyles(), r = useRef({ start, move, along, from: null as T | null });
  r.current = { ...r.current, start, move, along };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { r.current.from = r.current.start(); },
    onPanResponderMove: (_e, g) => { if (r.current.from !== null) r.current.move(r.current.from, r.current.along === "y" ? g.dy : g.dx); },
  }).panHandlers, []);
  return <View {...pan} hitSlop={8} style={[s.divider, along === "y" ? s.dividerH : s.dividerV]} accessibilityLabel={label}><View style={along === "y" ? s.gripH : s.gripV} /></View>;
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  // The flow and a remote beside it (#426): a column held upright, a row in landscape; the remote keeps its share.
  split: { flex: 1, flexDirection: "column" },
  splitRow: { flexDirection: "row" },
  flowSide: { flex: 1, minWidth: 0, minHeight: 0 },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  slot: { flexDirection: "column", backgroundColor: c.surfaceSunken },
  inspectPane: { padding: 12, gap: 12 },
  paneRow: { gap: 8 },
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
  wrapping: { flexWrap: "wrap" },
  spread: { justifyContent: "space-between" },
  grow: { flex: 1 },
  center: { flex: 1, justifyContent: "center" },
  time: { ...type("label", "semibold"), color: c.text, fontVariant: ["tabular-nums"], marginRight: 4 },
  form: { gap: 14 },
  sizes: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  sizesIn: { paddingHorizontal: 0, borderBottomWidth: 0 },
  boxIn: { flexBasis: "100%" },
  box: { flex: 1, minWidth: 220, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: c.borderSubtle, borderRadius: 8, backgroundColor: c.surfaceSunken },
  label: { ...type("label", "semibold"), color: c.text },
  stages: { flexDirection: "row", paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
}));
