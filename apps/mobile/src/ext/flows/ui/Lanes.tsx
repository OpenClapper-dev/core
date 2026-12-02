import { useRef, useState } from "react";
import { PanResponder, Pressable, ScrollView, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Polygon, Polyline } from "react-native-svg";
import { effectName, modelOf, type LinkGlance, type PowerGlance } from "@openclapper/ext-hardware";
import { fmtSeconds, graphLine, groupLinks, keyframeLevel, lightColour, playedKeyframes, runShapes, sampleTrack, shortLabel, snap, snapLevel, START_KEYFRAME, type FlowBody, type FlowGroup, type FlowMarker, type FlowTrack, type FlowView, type Keyframe, type KeyframeSize } from "@openclapper/ext-flows";
import { catColor, Icon, makeStyles, num, type, useTheme } from "../../../ui";

/** What is chosen in the lanes: one keyframe, the fade into one, a marker, or a track. */
/** A keyframe drag held to one axis (#426): "time" keeps its time, "level" its intensity. */
/** A keyframe drag kept to one axis (a pen on set): "time" moves only its time, "level" only its intensity. */
export type AxisFocus = "time" | "level";
/** What a tap does (#426): Select chooses and drags, Insert adds, Edit opens what is tapped (no drags). */
export type Mode = "select" | "insert" | "edit";
export type Pick = { kind: "kf" | "fade"; track: string; id: string } | { kind: "marker"; id: string } | { kind: "track"; id: string } | null;

export const LABEL_W = 112, RULER_H = 32, MARKS_H = 28;
/** A group's head above its tracks (#518): its name, the top of its bracket. */
const GROUP_H = 22;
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
export function Lanes({ body, zoom, mode, playhead, pick, locked, view, kfSize, laneHeight, levelStep, axisFocus, onPick, onSeek, onAddKeyframe, onAddMarker, onMoveMarker, onMoveKeyframe, onRun, onAddTrack, deviceName, deviceGlance }: {
  body: FlowBody; zoom: number; mode: Mode; playhead: number; pick: Pick; locked: boolean; view: FlowView; kfSize: KeyframeSize; laneHeight: number; /** Intensity drags snap to this many percent. */ levelStep: number; axisFocus?: AxisFocus;
  onPick: (p: Pick) => void; onSeek: (t: number) => void; onAddKeyframe: (track: string, t: number) => void; onAddMarker: (t: number) => void; /** A marker dragged to a time (snapped). */ onMoveMarker: (id: string, t: number) => void;
  /** A keyframe dragged: to a time, and with the graph to a level (0..1; undefined: unchanged). */ onMoveKeyframe: (track: string, kf: Keyframe, t: number, level?: number) => void;
  /** A Fade in's child keyframe dragged (#426): its times in seconds and the level it rises to. */ onRun: (track: string, runId: string, patch: { fadeIn?: number; hold?: number; fadeOut?: number; level?: number }) => void; onAddTrack: () => void; deviceName: (id: string | null) => string; /** The track's device at a glance (#426): its connection and what it runs on; null: none assigned, or gone. */ deviceGlance: (id: string | null) => { link: LinkGlance; power: PowerGlance } | null;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const [room, setRoom] = useState(0);
  const width = Math.max(1, room * zoom);
  const x = (t: number) => (t / body.durationMs) * width;
  const at = (px: number) => Math.min(body.durationMs, Math.max(0, snap((px / width) * body.durationMs)));
  const onRoom = (e: LayoutChangeEvent) => setRoom(e.nativeEvent.layout.width - LABEL_W);
  const seconds = ticks(body.durationMs, width);
  const markers = (body.markers ?? []).filter((m) => !m.trackId);
  const press = (e: GestureResponderEvent) => e.nativeEvent.locationX;
  const insert = mode === "insert" && !locked, drags = mode !== "edit" && !locked;
  // Groups (#518): the group's tracks stand together (the edits keep them so), under a head with its name; a bracket
  // beside their labels, and a link across their lanes where the group's lights go out as one message.
  const links = groupLinks(body);
  const placeOf = (i: number) => {
    const t = body.tracks[i], g = body.groups?.find((x) => x.tracks.includes(t.id));
    const inG = (o?: { id: string }) => !!o && !!g && g.tracks.includes(o.id);
    return g ? { g, first: !inG(body.tracks[i - 1]), last: !inG(body.tracks[i + 1]), at: links.filter((l) => l.group === g.id).map((l) => l.at) } : null;
  };

  return (
    <ScrollView style={s.wrap} contentContainerStyle={s.content}>
      <View style={s.row} onLayout={onRoom}>
        <View style={s.labels}>
          <View style={[s.labelCell, { height: RULER_H }]} />
          <View style={[s.labelCell, { height: MARKS_H }]}><Text style={s.dim}>Markers</Text></View>
          {body.tracks.map((t, i) => {
            const on = pick?.kind === "track" && pick.id === t.id;
            const place = placeOf(i);
            const head = place?.first ? <GroupHead key={`g${place.g.id}`} g={place.g} /> : null;
            return [head, (
              <Pressable key={t.id} onPress={() => onPick({ kind: "track", id: t.id })} style={[s.labelCell, s.trackLabel, { height: laneHeight, borderLeftColor: catColor(c, (t.color ?? 0) + 1) }, place && s.inGroup, on && s.labelOn]}>
                {place && <View pointerEvents="none" style={[s.bracket, { borderColor: c.accent }, place.last && s.bracketLast]} />}
                <Text style={s.name} numberOfLines={1}>{t.name}</Text>
                {(() => {
                  // The device at a glance (#426): a dot for the connection, then the battery's charge or the socket.
                  const g = deviceGlance(t.device);
                  const tone = g ? (g.link.tone === "ok" ? c.ok : g.link.tone === "warn" ? c.warn : g.link.tone === "danger" ? c.danger : c.textDisabled) : null;
                  const charge = g?.power.kind === "battery" ? g.power.charge : undefined;
                  const batCol = charge === undefined ? c.textDim : charge <= 15 ? c.danger : charge <= 30 ? c.warn : c.ok;
                  return (
                    <View style={s.devRow} accessibilityLabel={g ? `${deviceName(t.device)}: ${g.link.label}${g.power.kind === "battery" ? `, battery ${charge === undefined ? "not known" : `${Math.round(charge)} %`}` : g.power.kind === "socket" ? ", on a socket" : ""}` : undefined}>
                      {tone && <View style={[s.devDot, { backgroundColor: tone }]} />}
                      <Text style={[s.dim, s.devName]} numberOfLines={1}>{t.muted ? "Muted · " : ""}{deviceName(t.device)}</Text>
                      {g?.power.kind === "battery" && <><Icon name={g.power.plugged ? "battery-charging" : "battery"} size={14} color={batCol} /><Text style={[s.dim, s.devNum, { color: batCol }]}>{charge === undefined ? "—" : `${Math.round(charge)}`}</Text></>}
                      {g?.power.kind === "socket" && <Icon name="plug" size={14} color={c.textDim} />}
                    </View>
                  );
                })()}
              </Pressable>
            )];
          })}
        </View>
        <ScrollView horizontal style={s.scroll} contentContainerStyle={{ width }}>
          <View style={{ width }}>
            <Pressable style={[s.ruler, { height: RULER_H }]} onPress={(e) => onSeek(at(press(e)))}>
              {seconds.map((t) => <View key={t} style={[s.tick, { left: x(t) }]}><Text style={s.tickText}>{t / 1000}</Text></View>)}
            </Pressable>
            <Pressable style={[s.marks, { height: MARKS_H }]} onPress={(e) => { if (insert) onAddMarker(at(press(e))); }}>
              {markers.map((m) => <MarkerChip key={m.id} m={m} x={x} drags={drags} onDrop={(dx) => onMoveMarker(m.id, at(x(m.at) + dx))} on={pick?.kind === "marker" && pick.id === m.id} onPress={() => onPick({ kind: "marker", id: m.id })} />)}
            </Pressable>
            {body.tracks.map((t, i) => {
              const place = placeOf(i);
              return [place?.first ? <View key={`g${place.g.id}`} style={[s.groupLane, { height: GROUP_H }]}>{place.at.map((at) => <View key={at} pointerEvents="none" style={[s.linkHead, { left: x(at) - 4, backgroundColor: c.accent }]} />)}</View> : null, (
              <Lane key={t.id} links={place ? { at: place.at, last: place.last } : null} t={t} x={x} at={at} width={width} h={laneHeight} dot={DOT_SIZES[kfSize]} view={view} levelStep={levelStep} axisFocus={axisFocus} duration={body.durationMs} insert={insert} drags={drags} pick={pick} onPick={onPick} onAdd={(time) => onAddKeyframe(t.id, time)} onMove={(kf, time, level) => onMoveKeyframe(t.id, kf, time, level)} onRun={(id, patch) => onRun(t.id, id, patch)} />
              )];
            })}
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

/** A group's head (#518) in the labels: the top of its bracket and its name. */
function GroupHead({ g }: { g: FlowGroup }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={[s.labelCell, s.groupHead, { height: GROUP_H }]} accessibilityLabel={`Group ${g.name}`}>
      <View pointerEvents="none" style={[s.bracket, s.bracketHead, { borderColor: c.accent }]} />
      <Icon name="group" size={12} color={c.accent} />
      <Text style={s.groupName} numberOfLines={1}>{g.name}</Text>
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
function Lane({ links, t, x, at, width, h, dot, view, levelStep, axisFocus, duration, insert, drags, pick, onPick, onAdd, onMove, onRun }: {
  /** Where its group goes out as one message (#518); `last`: the group's last track. */ links: { at: number[]; last: boolean } | null;
  t: FlowTrack; x: (t: number) => number; at: (px: number) => number; width: number; h: number; dot: number; view: FlowView; levelStep: number; axisFocus?: AxisFocus; duration: number; insert: boolean; /** Keyframes may be dragged (not in Edit mode, not read-only). */ drags: boolean; pick: Pick;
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
    <Pressable style={[s.lane, { height: h, backgroundColor: c.surfaceSunken }, t.muted && { opacity: 0.4 }]} onPress={(e) => { if (insert) onAdd(at(e.nativeEvent.locationX)); else onPick(null); }}>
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
  labels: { width: LABEL_W, borderRightWidth: 1, borderRightColor: c.borderSubtle },
  labelCell: { justifyContent: "center", paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  trackLabel: { borderLeftWidth: 4 },
  inGroup: { paddingLeft: 18 },
  groupHead: { flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 18 },
  groupName: { ...type("caption", "semibold"), color: c.text, flex: 1, minWidth: 0 },
  // The bracket beside a group's labels: its top at the head, its foot at the last track.
  bracket: { position: "absolute", left: 6, top: -1, bottom: -1, width: 6, borderLeftWidth: 2 },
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
  dot: { position: "absolute", borderWidth: 3 },
  dotOff: { borderStyle: "dashed", opacity: 0.6 },
  value: { position: "absolute", ...type("caption", "semibold"), color: c.text, backgroundColor: c.surface, paddingHorizontal: 4, borderRadius: 3 },
  kfLabel: { position: "absolute", ...type("caption"), fontSize: 11, color: c.textDim, maxWidth: 140 },
  badge: { position: "absolute", ...type("caption", "semibold"), fontSize: 10, color: c.text, backgroundColor: c.borderSubtle, paddingHorizontal: 4, borderRadius: 3, overflow: "hidden" },
  playhead: { position: "absolute", top: 0, bottom: 0, width: 2, backgroundColor: c.danger },
  add: { flexDirection: "row", alignItems: "center", gap: 8, padding: 16 },
  addText: { ...type("label", "semibold"), color: c.accent },
}));
