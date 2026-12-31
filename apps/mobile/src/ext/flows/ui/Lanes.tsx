import { useRef, useState } from "react";
import { PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Polygon, Polyline } from "react-native-svg";
import { effectName, modelOf, type LinkGlance, type PowerGlance } from "@openclapper/ext-hardware";
import { ownDevice, clashes, fmtOffset, fmtSeconds, mutedOf, silences, graphLine, groupLinks, keyframeLevel, lightColour, playedKeyframes, runShapes, sampleTrack, shortLabel, snap, snapLevel, START_KEYFRAME, type FlowBody, type FlowGroup, type FlowMarker, type FlowTrack, type FlowView, type Keyframe, type KeyframeSize, type Silence } from "@openclapper/ext-flows";
import { catColor, Icon, IconButton, makeStyles, num, type, useTheme } from "../../../ui";
import { GROUP_H, laneRows, type Row } from "./rows";

/** A keyframe drag kept to one axis (a pen on set): "time" moves only its time, "level" only its intensity. */
export type AxisFocus = "time" | "level";
/** What a tap does (#426): Select chooses and drags, Insert adds, Edit opens what is tapped (no drags). */
export type Mode = "select" | "insert" | "edit";
/** What is chosen in the lanes: one keyframe, the fade into one, a marker, or a track. */
export type Pick = { kind: "kf" | "fade"; track: string; id: string } | { kind: "marker"; id: string } | { kind: "track"; id: string } | null;

export const RULER_H = 32, MARKS_H = 28;
/** The labels' width: on a tablet with Mute and Solo beside the name, on a phone without (they are in the track's sheet). */
const WIDE = 560, LABEL_WIDE = 288, LABEL_NARROW = 124, LETTERS = 108;
/** How high a lane is that has room for a name of two lines and its device under it, at a letter size of 1. */
const TWO_LINES = 60;
/** Keyframe sizes (#426): small for a pen, large for a finger. */
export const DOT_SIZES: Record<KeyframeSize, number> = { s: 22, m: 30, l: 40 };
/** The strip between two keyframes (the fade): thick enough to see and to tap with a finger. */
const GAP_H = 14;
/** The room above and below a keyframe in a lane with the graph: the dot's half, so it never leaves the lane. */
const pad = (dot: number) => dot / 2 + 4;

/**
 * A flow's lanes on the device (docs/features/flows.md, "On the device"): the ruler (tap: the playhead), the marker
 * strip and one lane per track, `zoom` times the screen's width and scrolling sideways, the track labels beside them.
 * In Insert mode a tap on a lane adds a keyframe and a tap on the strip a marker; keyframes and markers are dragged
 * in Select and Insert, never in Edit, where a tap is for opening what it hits.
 */
export function Lanes({ body, zoom, mode, playhead, pick, locked, view, kfSize, laneHeight, levelStep, axisFocus, folded, onFold, nameOf, onMuteAll, onForget, onFlag, onPick, onSeek, onAddKeyframe, onAddMarker, onMoveMarker, onMoveKeyframe, onRun, onAddTrack, deviceName, deviceGlance }: {
  body: FlowBody; zoom: number; mode: Mode; playhead: number; pick: Pick; locked: boolean; view: FlowView; kfSize: KeyframeSize; laneHeight: number; /** Intensity drags snap to this many percent. */ levelStep: number; axisFocus?: AxisFocus;
  /** Compositions (#616): those folded to their head, what one is called, the mute of all its tracks, and what is kept of a light that is gone, deleted. */
  folded: readonly string[]; onFold: (composition: string) => void; nameOf: (composition: string) => string; onMuteAll: (composition: string, on: boolean) => void; onForget: (track: FlowTrack) => void;
  /** Mute or Solo of a track (#631). */ onFlag: (track: string, flag: "muted" | "solo", on: boolean) => void;
  onPick: (p: Pick) => void; onSeek: (t: number) => void; onAddKeyframe: (track: string, t: number) => void; onAddMarker: (t: number) => void; /** A marker dragged to a time (snapped). */ onMoveMarker: (id: string, t: number) => void;
  /** A keyframe dragged: to a time, and with the graph to a level (0..1; undefined: unchanged). */ onMoveKeyframe: (track: string, kf: Keyframe, t: number, level?: number) => void;
  /** A Fade in's child keyframe dragged (#426): its times in seconds and the level it rises to. */ onRun: (track: string, runId: string, patch: { fadeIn?: number; hold?: number; fadeOut?: number; level?: number }) => void; onAddTrack: () => void; deviceName: (id: string | null) => string; /** The track's device at a glance (#426): its connection and what it runs on; null: none assigned, or gone. */ deviceGlance: (id: string | null) => { link: LinkGlance; power: PowerGlance } | null;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const [all, setAll] = useState(0), wide = all >= WIDE, { fontScale } = useWindowDimensions();
  // What is text of a label grows with the device's letters, so a name stays whole at a large font too.
  const labelW = wide ? LETTERS + (LABEL_WIDE - LETTERS) * Math.min(1.4, Math.max(1, fontScale)) : LABEL_NARROW;
  const [opened, setOpened] = useState<readonly string[]>([]);
  const dot = DOT_SIZES[kfSize], lead = dot / 2 + 8;
  // Time 0 lies a keyframe's width into the lanes, so the start keyframes are whole and a finger reaches them.
  const width = Math.max(lead + 1, (all - labelW) * zoom);
  const x = (t: number) => lead + (t / body.durationMs) * (width - lead);
  const at = (px: number) => Math.min(body.durationMs, Math.max(0, snap(((px - lead) / (width - lead)) * body.durationMs)));
  const onRoom = (e: LayoutChangeEvent) => setAll(e.nativeEvent.layout.width);
  const seconds = ticks(body.durationMs, width - lead);
  const markers = (body.markers ?? []).filter((m) => !m.trackId);
  const press = (e: GestureResponderEvent) => e.nativeEvent.locationX;
  const insert = mode === "insert" && !locked, drags = mode !== "edit" && !locked;
  // The rows of both columns: heads over the tracks of a light group (#518) and of a composition (#616).
  const rows = laneRows(body, { folded, opened, h: Math.max(laneHeight, wide ? 56 : 48) });
  const links = groupLinks(body), linksOf = (g: FlowGroup | null) => (g ? links.filter((l) => l.group === g.id).map((l) => l.at) : []);
  const quiet = silences(body.tracks), clash = clashes(body.tracks);
  const bracket = (last: boolean, inner = false) => <View pointerEvents="none" style={[s.bracket, inner && s.bracketInner, { borderColor: c.accent }, last && s.bracketLast]} />;

  const label = (r: Row) => {
    if (r.kind === "group") return <GroupHead key={r.key} g={r.g} inner={!!r.inner} place={r.inner?.place ? nameOf(r.inner.place) : null} />;
    if (r.kind === "composition") {
      const muted = mutedOf(r.tracks), name = nameOf(r.id);
      return (
        <View key={r.key} style={[s.labelCell, s.head, { height: r.h }]}>
          <Pressable onPress={() => onFold(r.id)} accessibilityRole="button" accessibilityLabel={r.shut ? `Show the tracks of ${name}` : `Fold ${name}`} accessibilityState={{ expanded: !r.shut }} style={({ pressed }) => [s.headFold, pressed && { backgroundColor: c.surfaceSunken }]}>
            <Icon name={r.shut ? "chevron-right" : "chevron-down"} size={20} color={c.text} />
            {wide && <Icon name="composition" size={20} color={c.text} />}
            <Text style={s.headName} numberOfLines={wide ? 1 : 2}>{name}</Text>
          </Pressable>
          {wide && r.tracks.length > 0 && <Letter is="M" label={`Mute all of ${name}`} on={muted === "all"} some={muted === "some"} disabled={locked} onPress={() => onMuteAll(r.id, muted !== "all")} />}
          {/* It has no solo: its M stands over the M of its tracks. */}
          {wide && r.tracks.length > 0 && <View style={s.noLetter} />}
        </View>
      );
    }
    if (r.kind === "lost") return (
      <Pressable key={r.key} onPress={() => setOpened(r.open ? opened.filter((x) => x !== r.id) : [...opened, r.id])} accessibilityRole="button" accessibilityState={{ expanded: r.open }} style={({ pressed }) => [s.labelCell, s.inGroup, s.lost, { height: r.h }, pressed && { backgroundColor: c.surfaceSunken }]}>
        {bracket(!r.open)}
        <Icon name={r.open ? "chevron-down" : "chevron-right"} size={16} color={c.textDim} />
        <Text style={[s.dim, s.devName]} numberOfLines={2}>{r.tracks.length === 1 ? "1 track without its light" : `${r.tracks.length} tracks without their lights`}</Text>
      </Pressable>
    );
    if (r.kind === "gone") return (
      <View key={r.key} style={[s.labelCell, s.inGroup, s.lost, { height: r.h }]}>
        {bracket(r.last)}
        <Text style={[s.dim, s.devName, { textDecorationLine: "line-through" }]} numberOfLines={1}>{r.t.name}{r.t.on ? ` · ${nameOf(r.t.on)}` : ""}</Text>
        <IconButton icon="trash" label={`Delete the keyframes of ${r.t.name}`} disabled={locked} plain onPress={() => onForget(r.t)} />
      </View>
    );
    const t = r.t, on = pick?.kind === "track" && pick.id === t.id, no = quiet.get(t.id), other = clash.get(t.id)?.[0];
    // The device at a glance (#426): a dot for the connection, then the battery's charge or the socket.
    const g = deviceGlance(t.device), tone = g ? (g.link.tone === "ok" ? c.ok : g.link.tone === "warn" ? c.warn : g.link.tone === "danger" ? c.danger : c.textDisabled) : null;
    const charge = g?.power.kind === "battery" ? g.power.charge : undefined, batCol = charge === undefined ? c.textDim : charge <= 15 ? c.danger : charge <= 30 ? c.warn : c.ok;
    // On a phone the letters are signs only: they are switched in the track's sheet.
    const signs = wide ? "" : [t.muted && "M", t.solo && "S"].filter(Boolean).join(" ");
    // On a phone the name has two lines where the lane is high enough, and what is said of the track follows it as words:
    // boxes beside a name left "Hea…" of both headlights.
    const after = [t.fresh && "New", signs, t.offset && fmtOffset(t.offset)].filter(Boolean).join(" ");
    return (
      <View key={r.key} style={[s.labelCell, s.trackLabel, { height: r.h, borderLeftColor: catColor(c, (t.color ?? 0) + 1) }, r.bracket && s.inGroup, r.inner && s.inInner, on && s.labelOn, t.solo && { borderRightColor: c.accent }]}>
        {r.bracket && bracket(r.bracket.last)}
        {r.inner && bracket(r.inner.last, true)}
        <Pressable onPress={() => onPick({ kind: "track", id: t.id })} accessibilityRole="button" accessibilityLabel={`${t.name}: open the track`} style={({ pressed }) => [s.labelText, pressed && { backgroundColor: c.surfaceSunken }]}>
          <View style={s.devRow}>
            <Text style={[s.name, { flexShrink: 1 }]} numberOfLines={wide || r.h < TWO_LINES * fontScale ? 1 : 2}>{t.name}{!wide && !!after && <Text style={s.after}>{` ${after}`}</Text>}</Text>
            {wide && t.fresh && <Text style={s.new}>New</Text>}
            {wide && !!t.offset && <Text style={[s.dim, s.devNum]}>{fmtOffset(t.offset)}</Text>}
          </View>
          {other ? <View style={s.devRow}><Icon name="warning" size={14} color={c.warn} /><Text style={[s.dim, s.devName, { color: c.text }]} numberOfLines={wide ? 2 : 1}>{!wide ? `${deviceName(t.device)} · conflict` : `${deviceName(t.device)} is also on ${other.name}${other.on && other.on !== t.on ? ` (${nameOf(other.on)})` : ""}`}</Text></View>
          : (
            <View style={s.devRow} accessibilityLabel={g ? `${deviceName(t.device)}: ${g.link.label}${g.power.kind === "battery" ? `, battery ${charge === undefined ? "not known" : `${Math.round(charge)} %`}` : g.power.kind === "socket" ? ", on a socket" : ""}` : undefined}>
              {tone && <View style={[s.devDot, { backgroundColor: tone }]} />}
              <Text style={[s.dim, s.devName]} numberOfLines={1}>{t.on ? `${nameOf(t.on)} · ` : ""}{no === "muted" && wide && t.device ? "Muted · " : ""}{deviceName(t.device)}{ownDevice(t) ? " · set here" : ""}</Text>
              {g?.power.kind === "battery" && (wide || charge !== undefined) && <><Icon name={g.power.plugged ? "battery-charging" : "battery"} size={14} color={batCol} /><Text style={[s.dim, s.devNum, { color: batCol }]}>{charge === undefined ? "–" : `${Math.round(charge)}`}</Text></>}
              {g?.power.kind === "socket" && <Icon name="plug" size={14} color={c.textDim} />}
            </View>
          )}
        </Pressable>
        {wide && <>
          <Letter is="M" label={`Mute ${t.name}`} on={!!t.muted} disabled={locked} onPress={() => onFlag(t.id, "muted", !t.muted)} />
          <Letter is="S" label={`Solo ${t.name}`} on={!!t.solo} disabled={locked} onPress={() => onFlag(t.id, "solo", !t.solo)} />
        </>}
      </View>
    );
  };
  const lane = (r: Row) => {
    if (r.kind === "group") return <View key={r.key} style={[s.groupLane, { height: r.h }]}>{linksOf(r.g).map((time) => <View key={time} pointerEvents="none" style={[s.linkHead, { left: x(time) - 4, backgroundColor: c.accent }]} />)}</View>;
    if (r.kind === "composition") {
      const muted = r.tracks.filter((t) => t.muted).length, solo = r.tracks.filter((t) => t.solo).length, inClash = r.shut ? r.tracks.filter((t) => clash.has(t.id)).length : 0;
      return (
        <View key={r.key} style={[s.groupLane, s.headLane, { height: r.h, paddingLeft: lead + 8 }, r.shut && s.shutLane]}>
          <Text style={s.dim}>{[`${r.tracks.length} ${r.tracks.length === 1 ? "light" : "lights"}`, muted && `${muted} muted`, solo && `${solo} soloed`, inClash && `${inClash} not driven`].filter(Boolean).join(" · ")}</Text>
          {/* Folded: every keyframe as a line, in its track's colour. */}
          {r.shut && r.tracks.flatMap((t) => t.keyframes.filter((k) => k.id !== START_KEYFRAME).map((k) => <View key={t.id + k.id} pointerEvents="none" style={[s.foldTick, { left: x(k.at) - 1, backgroundColor: catColor(c, (t.color ?? 0) + 1) }]} />))}
        </View>
      );
    }
    if (r.kind === "lost") return <View key={r.key} style={[s.groupLane, { height: r.h }]} />;
    if (r.kind === "gone") return <View key={r.key} style={[s.groupLane, s.goneLane, { height: r.h }]}>{r.t.keyframes.map((k) => <View key={k.id} pointerEvents="none" style={[s.dot, s.goneDot, { width: 18, height: 18, borderRadius: 9, left: x(k.at) - 9, top: r.h / 2 - 9 }]} />)}</View>;
    return <Lane key={r.key} links={r.g ? { at: linksOf(r.g), last: !!(r.inner ?? r.bracket)?.last } : null} t={r.t} silent={quiet.get(r.t.id) ?? null} x={x} at={at} width={width} h={r.h} dot={dot} view={view} levelStep={levelStep} axisFocus={axisFocus} duration={body.durationMs} insert={insert} drags={drags} pick={pick} onPick={onPick} onAdd={(time) => onAddKeyframe(r.t.id, time)} onMove={(kf, time, level) => onMoveKeyframe(r.t.id, kf, time, level)} onRun={(id, patch) => onRun(r.t.id, id, patch)} />;
  };

  return (
    <ScrollView style={s.wrap} contentContainerStyle={s.content}>
      <View style={s.row} onLayout={onRoom}>
        <View style={[s.labels, { width: labelW }]}>
          <View style={[s.labelCell, { height: RULER_H }]} />
          <View style={[s.labelCell, { height: MARKS_H }]}><Text style={s.dim}>Markers</Text></View>
          {rows.map(label)}
        </View>
        <ScrollView horizontal style={s.scroll} contentContainerStyle={{ width }}>
          <View style={{ width }}>
            <Pressable style={[s.ruler, { height: RULER_H }]} onPress={(e) => onSeek(at(press(e)))}>
              {seconds.map((t) => <View key={t} style={[s.tick, { left: x(t) }]}><Text style={s.tickText}>{t / 1000}</Text></View>)}
            </Pressable>
            <Pressable style={[s.marks, { height: MARKS_H }]} onPress={(e) => { if (insert) onAddMarker(at(press(e))); }}>
              {markers.map((m) => <MarkerChip key={m.id} m={m} x={x} drags={drags} onDrop={(dx) => onMoveMarker(m.id, at(x(m.at) + dx))} on={pick?.kind === "marker" && pick.id === m.id} onPress={() => onPick({ kind: "marker", id: m.id })} />)}
            </Pressable>
            {rows.map(lane)}
            <View pointerEvents="none" style={[s.playhead, { left: x(playhead) }]} />
          </View>
        </ScrollView>
      </View>
      <Pressable style={s.add} onPress={onAddTrack} disabled={locked} accessibilityRole="button">
        <Icon name="plus" size={18} color={locked ? c.textDisabled : c.accent} />
        <Text style={[s.addText, locked && { color: c.textDisabled }]}>Add a track</Text>
      </Pressable>
    </ScrollView>
  );
}

/** Mute or Solo as a letter of finger size (#631): filled when on, dashed when only some of a composition's tracks are. */
function Letter({ is, label, on, some, disabled, onPress }: { is: "M" | "S"; label: string; on: boolean; some?: boolean; disabled: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const fill = !on ? undefined : is === "S" ? c.accent : c.text;
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="togglebutton" accessibilityLabel={label} accessibilityState={{ checked: some ? "mixed" : on, disabled }}
      style={({ pressed }) => [s.letter, { borderColor: fill ?? (some ? c.text : c.border), backgroundColor: fill ?? c.surface }, some && { borderStyle: "dashed", borderWidth: 3 }, pressed && { opacity: 0.6 }, disabled && { opacity: 0.5 }]}>
      <Text style={[s.letterText, { color: !on ? c.text : is === "S" ? c.onAccent : c.surface }]}>{is}</Text>
    </Pressable>
  );
}

/** A group's head (#518) in the labels: the top of its bracket and its name; a composition's (#709) within the composition's bracket, with the nested composition it is on. */
function GroupHead({ g, inner, place }: { g: FlowGroup; inner: boolean; place: string | null }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={[s.labelCell, s.groupHead, inner && s.inInner, { height: GROUP_H }]} accessibilityLabel={`Group ${g.name}${place ? ` of ${place}` : ""}`}>
      {inner && <View pointerEvents="none" style={[s.bracket, { borderColor: c.accent }]} />}
      <View pointerEvents="none" style={[s.bracket, inner && s.bracketInner, s.bracketHead, { borderColor: c.accent }]} />
      <Icon name="group" size={12} color={c.accent} />
      <Text style={s.groupName} numberOfLines={1}>{g.name}{place ? ` · ${place}` : ""}</Text>
    </View>
  );
}

/** Whole seconds to label on the ruler, at least about 56 dp apart. */
function ticks(durationMs: number, width: number): number[] {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300];
  const perSec = width / (durationMs / 1000);
  const step = steps.find((x) => x * perSec >= 56) ?? 600;
  const out: number[] = [];
  for (let t = 0; t <= durationMs; t += step * 1000) out.push(t);
  return out;
}

/** A marker: tap to choose it; dragged sideways (when `drags`) to move it, a range with its length. */
function MarkerChip({ m, x, on, drags, onPress, onDrop }: { m: FlowMarker; x: (t: number) => number; on: boolean; drags: boolean; onPress: () => void; onDrop: (dx: number) => void }) {
  const s = useStyles();
  const [dx, setDx] = useState(0);
  const r = useRef({ onPress, onDrop, drags });
  r.current = { onPress, onDrop, drags };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_e, g) => r.current.drags && Math.abs(g.dx) > 6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => { if (r.current.drags) setDx(g.dx); },
    onPanResponderRelease: (_e, g) => {
      setDx(0);
      if (!r.current.drags || Math.abs(g.dx) <= 6) r.current.onPress(); else r.current.onDrop(g.dx);
    },
    onPanResponderTerminate: () => setDx(0),
  })).current;
  const left = x(m.at), w = m.end !== undefined ? Math.max(12, x(m.end) - left) : undefined;
  return (
    <View {...pan.panHandlers} hitSlop={8} accessibilityRole="button" accessibilityLabel={m.name || "Marker"} style={[s.marker, { left: left + dx }, w !== undefined && { width: w }, on && s.markerOn]}>
      <Text style={s.markerText} numberOfLines={1}>{m.name || "Marker"}</Text>
    </View>
  );
}

/**
 * One track's lane: its fades as strips, its keyframes as dots to tap or drag. With the intensity graph on, a light's
 * keyframes sit at their level on the line and dragging up or down sets it; light colour fills a dot with what the
 * light shows there; value labels and badges say what a keyframe sets.
 */
function Lane({ links, t, silent, x, at, width, h, dot, view, levelStep, axisFocus, duration, insert, drags, pick, onPick, onAdd, onMove, onRun }: {
  /** Where its group goes out as one message (#518); `last`: the group's last track. */ links: { at: number[]; last: boolean } | null;
  t: FlowTrack; /** Why it drives nothing now. */ silent: Silence | null; x: (t: number) => number; at: (px: number) => number; width: number; h: number; dot: number; view: FlowView; levelStep: number; axisFocus?: AxisFocus; duration: number; insert: boolean; /** Keyframes may be dragged (not in Edit mode, not read-only). */ drags: boolean; pick: Pick;
  onPick: (p: Pick) => void; onAdd: (t: number) => void; onMove: (kf: Keyframe, t: number, level?: number) => void;
  onRun: (runId: string, patch: { fadeIn?: number; hold?: number; fadeOut?: number; level?: number }) => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const col = catColor(c, (t.color ?? 0) + 1);
  const kfs = [...t.keyframes].sort((a, b) => a.at - b.at);
  // What plays (#426): locked parameters at the start keyframe's value; the graph, the fill and the labels show it.
  const played = [...playedKeyframes(t)].sort((a, b) => a.at - b.at);
  const levelLocked = !!t.locked?.includes("intensity");
  const camera = modelOf(t.model)?.type === "camera";
  const graph = view.graph && !camera;
  const room = Math.max(1, h - 2 * pad(dot));
  const yOf = (level: number) => (graph ? pad(dot) + (1 - level) * room : h / 2);
  // A Fade in's parent, curve and children always have heights (#426), with the graph on or off.
  const shapes = camera ? [] : runShapes(played, duration);
  const yRun = (level: number) => pad(dot) + (1 - level) * room;
  const line = graph ? graphLine(played, duration).map(([time, y]) => `${x(time).toFixed(1)},${(pad(dot) + y * room).toFixed(1)}`).join(" ") : "";
  return (
    <Pressable style={[s.lane, { height: h, backgroundColor: c.surfaceSunken }, silent && { opacity: silent === "clash" ? 0.6 : 0.4 }]} onPress={(e) => { if (insert) onAdd(at(e.nativeEvent.locationX)); else onPick(null); }}>
      {silent === "clash" && <View pointerEvents="none" style={s.clash} />}
      {links?.at.map((time) => <View key={`link${time}`} pointerEvents="none" style={[s.link, { left: x(time) - 1, backgroundColor: c.accent }, links.last && { bottom: 6 }]} />)}
      {/* Margins (#426): a band before and after a keyframe that has one, stronger on the chosen keyframe. */}
      {kfs.flatMap((k) => {
        const on = pick?.kind === "kf" && pick.track === t.id && pick.id === k.id;
        const band = (key: string, from: number, to: number) => <View key={key} pointerEvents="none" style={[s.margin, { left: x(from), width: Math.max(0, x(to) - x(from)), borderColor: col }, on ? { backgroundColor: col, opacity: 0.3 } : { backgroundColor: col, opacity: 0.12 }]} />;
        return [
          k.marginBeforeMs ? band(`mb${k.id}`, Math.max(0, k.at - k.marginBeforeMs), k.at) : null,
          k.marginAfterMs ? band(`ma${k.id}`, k.at, Math.min(duration, k.at + k.marginAfterMs)) : null,
        ];
      })}
      {/* Fade in (#426): the stretch it keeps free, its curve as the light runs it, and its child keyframes. */}
      {shapes.map((r) => <View key={`run${r.id}`} pointerEvents="none" style={[s.run, { left: x(r.from), width: Math.max(0, x(Math.min(duration, r.until)) - x(r.from)), backgroundColor: col }]}><Text style={s.runLabel} numberOfLines={1}>{r.label}</Text></View>)}
      {shapes.length > 0 && (
        <Svg pointerEvents="none" width={width} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
          {shapes.map((r) => {
            const pts = r.curve.map(([tt, y]) => `${x(tt).toFixed(1)},${(pad(dot) + y * room).toFixed(1)}`).join(" ");
            const rc = r.colour ?? col, base = (pad(dot) + room).toFixed(1);
            return [
              <Polygon key={`f${r.id}`} points={`${x(r.from).toFixed(1)},${base} ${pts} ${x(r.curve[r.curve.length - 1][0]).toFixed(1)},${base}`} fill={rc} fillOpacity={0.22} />,
              <Polyline key={`l${r.id}`} points={pts} fill="none" stroke={rc} strokeWidth={2} />,
            ];
          })}
        </Svg>
      )}
      {drags && shapes.flatMap((r) => {
        const time = (px: number) => at(px);
        return [
          <Child key={`cp${r.id}`} left={x(r.peak)} top={yRun(r.level)} color={col} kind="peak"
            onDrop={(dx, dy) => onRun(r.id, { ...(dx ? { fadeIn: Math.max(0.5, (time(x(r.peak) + dx) - r.from) / 1000) } : {}), ...(dy ? { level: snapLevel(r.level, r.level - dy / room, levelStep) } : {}) })} />,
          r.holdEnd !== null ? <Child key={`ch${r.id}`} left={x(r.holdEnd) + (r.holdEnd === r.peak ? 12 : 0)} top={yRun(r.level)} color={col} kind="time"
            onDrop={(dx) => onRun(r.id, { hold: Math.max(0, (time(x(r.holdEnd!) + dx) - r.peak) / 1000) })} /> : null,
          <Child key={`co${r.id}`} left={x(r.outEnd) + (r.open ? 12 : 0)} top={yRun(0)} color={col} kind={r.open ? "ghost" : "time"}
            onDrop={(dx) => onRun(r.id, { fadeOut: Math.max(0, (time(x(r.outEnd) + dx) - (r.holdEnd ?? r.peak)) / 1000), ...(r.holdEnd === null ? { hold: 0 } : {}) })} />,
        ];
      })}
      {graph && <Svg pointerEvents="none" width={width} height={h} style={{ position: "absolute", left: 0, top: 0 }}><Polyline points={line} fill="none" stroke={col} strokeWidth={2} /></Svg>}
      {kfs.map((k, i) => {
        if (i === 0 || camera) return null;
        const from = kfs[i - 1], on = pick?.kind === "fade" && pick.track === t.id && pick.id === k.id;
        // Out of a Fade in it jumps (#426): a fade would start the effect again every 0.1 s.
        if (sampleTrack(played, from.at).effect?.id === "fade_in") return null;
        return (
          <Pressable key={`f${k.id}`} onPress={() => onPick({ kind: "fade", track: t.id, id: k.id })} hitSlop={{ top: 8, bottom: 8 }}
            style={[s.gap, { top: h - GAP_H - 4, left: x(from.at) + dot / 2, width: Math.max(0, x(k.at) - x(from.at) - dot) }, k.fadeIn ? { backgroundColor: col, opacity: 0.55 } : { borderColor: col }, on && s.gapOn]} />
        );
      })}
      {kfs.map((k) => {
        const level = camera ? 0.5 : keyframeLevel(played, k);
        const runStart = shapes.some((r) => r.id === k.id);
        const fill = view.fill && !camera ? lightColour(sampleTrack(played, k.at)) : null;
        const label = view.labels || camera ? shortLabel(t.model, played.find((x) => x.id === k.id) ?? k, !view.badges) : "";
        return (
          <Dot key={k.id} k={k} left={x(k.at)} top={runStart ? yRun(level) : yOf(level)} size={dot} color={col} fill={fill} camera={camera} graph={graph} room={room} level={level} levelStep={levelStep}
            fixTime={k.id === START_KEYFRAME || axisFocus === "level"} fixLevel={axisFocus === "time" || runStart || (levelLocked && k.id !== START_KEYFRAME)}
            label={label} badge={view.badges && k.effect?.id ? effectName(k.effect.id) : null} off={view.badges && k.power === false}
            on={pick?.kind === "kf" && pick.track === t.id && pick.id === k.id} locked={!drags}
            onPress={() => onPick({ kind: "kf", track: t.id, id: k.id })} onDrop={(dx, dl) => onMove(k, dx === 0 ? k.at : at(x(k.at) + dx), dl === null ? undefined : snapLevel(level, level + dl, levelStep))} />
        );
      })}
    </Pressable>
  );
}

/** A Fade in's child keyframe (#426): the peak moves in time and level, the others in time; applied on release. */
function Child({ left, top, color, kind, onDrop }: { left: number; top: number; color: string; kind: "peak" | "time" | "ghost"; onDrop: (dx: number, dy: number) => void }) {
  const { c } = useTheme();
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const r = useRef({ onDrop, kind });
  r.current = { onDrop, kind };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => setDrag({ dx: g.dx, dy: r.current.kind === "peak" ? g.dy : 0 }),
    onPanResponderRelease: (_e, g) => { setDrag({ dx: 0, dy: 0 }); if (Math.abs(g.dx) + Math.abs(g.dy) > 4) r.current.onDrop(g.dx, r.current.kind === "peak" ? g.dy : 0); },
    onPanResponderTerminate: () => setDrag({ dx: 0, dy: 0 }),
  })).current;
  const size = 18;
  return (
    <View {...pan.panHandlers} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      style={{ position: "absolute", left: left + drag.dx - size / 2, top: top + drag.dy - size / 2, width: size, height: size, borderRadius: kind === "peak" ? size / 2 : 3, borderWidth: 2, borderColor: color, borderStyle: kind === "ghost" ? "dashed" : "solid", backgroundColor: c.surface, zIndex: 3 }} />
  );
}

/** A keyframe: tap to choose it; drag sideways to move it in time (not the start keyframe), up or down for its level (graph on). */
function Dot({ k, left, top, size, color, fill, camera, graph, room, level, levelStep, fixTime, fixLevel, label, badge, off, on, locked, onPress, onDrop }: {
  k: Keyframe; left: number; top: number; size: number; color: string; fill: string | null; camera: boolean; graph: boolean; room: number; level: number; levelStep: number; /** Held in time (the start keyframe, or Lock time). */ fixTime: boolean; /** Held in intensity (Lock intensity). */ fixLevel: boolean;
  label: string; badge: string | null; off: boolean; on: boolean; locked: boolean; onPress: () => void; onDrop: (dx: number, dLevel: number | null) => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const r = useRef({ onDrop, onPress, locked, fixTime, levels: graph && !fixLevel, room });
  r.current = { onDrop, onPress, locked, fixTime, levels: graph && !fixLevel, room };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_e, g) => !r.current.locked && Math.abs(g.dx) + Math.abs(g.dy) > 6,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => { if (!r.current.locked) setDrag({ dx: r.current.fixTime ? 0 : g.dx, dy: r.current.levels ? g.dy : 0 }); },
    onPanResponderRelease: (_e, g) => {
      setDrag({ dx: 0, dy: 0 });
      const moved = Math.abs(g.dx) + Math.abs(g.dy) > 6;
      if (!moved || r.current.locked) { r.current.onPress(); return; }
      const dx = r.current.fixTime ? 0 : g.dx, dl = r.current.levels ? -g.dy / r.current.room : null;
      if (dx !== 0 || dl !== null) r.current.onDrop(dx, dl);
    },
    onPanResponderTerminate: () => setDrag({ dx: 0, dy: 0 }),
  })).current;
  const shown = graph ? snapLevel(level, level - drag.dy / room, levelStep) : null;
  // While dragging up or down the dot sits on the snapped level it will take.
  const y = shown !== null && drag.dy !== 0 ? top - (shown - level) * room : top;
  return (
    <>
      <View {...pan.panHandlers} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Keyframe at ${fmtSeconds(k.at)}`}
        style={[s.dot, { width: size, height: size, borderRadius: camera ? 4 : size / 2, left: left - size / 2 + drag.dx, top: y - size / 2, borderColor: on ? c.text : color, backgroundColor: fill ?? (on ? color : c.surface) }, off && s.dotOff]} />
      {shown !== null && (drag.dy !== 0) && <Text pointerEvents="none" style={[s.value, { left: left + size / 2 + 4 + drag.dx, top: y - 9 }]}>{`${Math.round(shown * 100)} %`}</Text>}
      {!!label && <Text pointerEvents="none" numberOfLines={1} style={[s.kfLabel, { left: left + size / 2 + 3 + drag.dx, top: y - 8 }]}>{label}</Text>}
      {!!badge && <Text pointerEvents="none" numberOfLines={1} style={[s.badge, { left: left - size / 2 + drag.dx, top: y + size / 2 + 2 }]}>{badge}</Text>}
    </>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { flex: 1 },
  content: { paddingBottom: 24 },
  row: { flexDirection: "row" },
  labels: { borderRightWidth: 1, borderRightColor: c.borderSubtle },
  labelCell: { justifyContent: "center", paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  trackLabel: { borderLeftWidth: 4, borderRightWidth: 3, borderRightColor: "transparent", flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 0 },
  labelText: { flex: 1, minWidth: 0, alignSelf: "stretch", justifyContent: "center", paddingLeft: 8, gap: 2 },
  letter: { borderStyle: "solid", width: 48, height: 48, alignItems: "center", justifyContent: "center", borderWidth: 2, borderRadius: 12 },
  noLetter: { width: 48 },
  letterText: { ...type("body", "bold") },
  after: { ...type("caption", "semibold"), color: c.accent },
  new: { ...type("caption", "semibold"), color: c.text, paddingHorizontal: 5, borderWidth: 1, borderColor: c.accent, borderRadius: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 0, paddingRight: 11, backgroundColor: c.surfaceSunken },
  headFold: { flex: 1, minWidth: 0, alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 6 },
  headName: { ...type("label", "bold"), color: c.text, flex: 1, minWidth: 0 },
  headLane: { justifyContent: "center", backgroundColor: c.surfaceSunken },
  // Folded, the words stand over the lines of the keyframes.
  shutLane: { justifyContent: "flex-start", paddingTop: 4 },
  foldTick: { position: "absolute", top: 32, bottom: 6, width: 3, borderRadius: 1 },
  lost: { flexDirection: "row", alignItems: "center", gap: 6 },
  goneLane: { backgroundColor: c.surfaceSunken, opacity: 0.7 },
  goneDot: { borderStyle: "dashed", borderColor: c.textDim },
  clash: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, borderWidth: 2, borderStyle: "dashed", borderColor: c.warn },
  inGroup: { paddingLeft: 18 },
  inInner: { paddingLeft: 26 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 18 },
  groupName: { ...type("caption", "semibold"), color: c.text, flex: 1, minWidth: 0 },
  // The bracket beside a group's labels: its top at the head, its foot at the last track.
  bracket: { position: "absolute", left: 6, top: -1, bottom: -1, width: 6, borderLeftWidth: 2 },
  bracketInner: { left: 14 },
  bracketHead: { top: GROUP_H / 2, borderTopWidth: 2, borderTopLeftRadius: 3 },
  bracketLast: { bottom: 6, borderBottomWidth: 2, borderBottomLeftRadius: 3 },
  groupLane: { borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  linkHead: { position: "absolute", bottom: 4, width: 8, height: 8, borderRadius: 4 },
  link: { position: "absolute", top: 0, bottom: 0, width: 2 },
  labelOn: { backgroundColor: c.surfaceSunken },
  name: { ...type("small", "semibold"), color: c.text },
  dim: { ...type("caption"), color: c.textDim },
  devRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  devDot: { width: 8, height: 8, borderRadius: 4 },
  devName: { flex: 1, minWidth: 0 },
  devNum: { ...num },
  scroll: { flex: 1 },
  ruler: { borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  tick: { position: "absolute", top: 0, bottom: 0, borderLeftWidth: 1, borderLeftColor: c.border, paddingLeft: 3 },
  tickText: { ...type("caption"), color: c.textDim, ...num },
  marks: { borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  marker: { position: "absolute", top: 3, height: 22, minWidth: 12, paddingHorizontal: 5, justifyContent: "center", borderLeftWidth: 2, borderLeftColor: c.accent, backgroundColor: c.surfaceSunken, borderRadius: 3 },
  markerOn: { backgroundColor: c.accent },
  markerText: { ...type("caption", "semibold"), color: c.text },
  lane: { borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  margin: { position: "absolute", top: 0, bottom: 0, borderLeftWidth: 1, borderRightWidth: 1, borderStyle: "dashed" },
  run: { position: "absolute", top: 0, bottom: 0, opacity: 0.12 },
  runLabel: { position: "absolute", ...type("caption"), fontSize: 10, left: 4, bottom: 2, right: 4, color: c.text },
  gap: { position: "absolute", height: GAP_H, borderRadius: GAP_H / 2, borderWidth: 1, borderStyle: "dashed" },
  gapOn: { borderWidth: 2, borderStyle: "solid", borderColor: c.text },
  dot: { position: "absolute", borderStyle: "solid", borderWidth: 3 },
  dotOff: { borderStyle: "dashed", opacity: 0.6 },
  value: { position: "absolute", ...type("caption", "semibold"), color: c.text, backgroundColor: c.surface, paddingHorizontal: 4, borderRadius: 3 },
  kfLabel: { position: "absolute", ...type("caption"), fontSize: 11, color: c.textDim, maxWidth: 140 },
  badge: { position: "absolute", ...type("caption", "semibold"), fontSize: 10, color: c.text, backgroundColor: c.borderSubtle, paddingHorizontal: 4, borderRadius: 3, overflow: "hidden" },
  playhead: { position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: c.danger },
  add: { flexDirection: "row", alignItems: "center", gap: 8, padding: 16 },
  addText: { ...type("label", "semibold"), color: c.accent },
}));
