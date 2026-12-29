import { useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, PixelRatio, Pressable, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import { Image } from "expo-image";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";
import { modelOf } from "@openclapper/ext-hardware";
import {
  beamOpacity, beamPath, ceilingShape, drawnLayers, effectOpacity, emptyStage, fmtClock, fmtSeconds, glowRadius, isCeiling, placedLights, poolRadius, silences, START_KEYFRAME, STAGE_INK, STAGE_TRACK_COLOURS, STAGE_W, stageScale, tagAt, tagDevice, tagLayout, tagWidth, widgetShape, widgetState,
  type FlowBody, type FlowStage, type FlowTrack, type Reader, type StageLight, type WidgetPart, type WidgetState,
} from "@openclapper/ext-flows";
import { roomOf, seated, type DrawObject } from "@openclapper/model";
import { CompositionArt } from "../../../drawing/CompositionArt";
import { Shapes, Stencil, type Ink } from "../../../drawing/Drawing";
import { NoPicture } from "../../../places/picture";
import { drawnAt, kept, NO_ZOOM, pinched, type Zoom } from "./zoom";
import { imageSource } from "../../../media/cache";
import { Button, catColor, IconButton, makeStyles, type, useTheme } from "../../../ui";

type P2 = [number, number];
/** What a flow without stages shows: an empty paper. */
const NONE = emptyStage("none", "Stage 1");

/**
 * A flow's stage on the device (docs/features/flows.md, "The stage"; #426): read only; one of its stages, picked above it. The drawing made in the
 * Studio and a widget per placed light showing what its track plays at the playhead, drawn from the same shared
 * shapes, beams and motions as the Studio's. Nothing is drawn, placed or moved here; a widget tapped shows its state.
 */
export function StageView({ body, called, read, stage: shown, t, tags = true, tagsSelected = false, deviceName, turn = 0, zoom, onZoom, onShowTrack }: { body: FlowBody; /** A track by name, with the nested composition its light is on. */ called: (t: FlowTrack) => string; /** Reads the compositions on it. */ read: Reader; stage: FlowStage | null; t: number; /** The lights' name tags (the View's switch). */ tags?: boolean; /** Those of a composition's lights only once one of them is tapped. */ tagsSelected?: boolean; /** A device's name by its id, undefined when it is gone: the tags' second line (#627). */ deviceName: (id: string) => string | undefined; /** How this device turns the stage (its own, not the Studio's). */ turn?: number; /** How large it is seen, and where: pinched, and moved with one finger while it is larger. */ zoom: Zoom; onZoom: (z: Zoom) => void; onShowTrack: (track: string) => void }) {
  const s = useStyles();
  const stage = shown ?? NONE;
  const [room, setRoom] = useState({ w: 0, h: 0 });
  const [chosen, setChosen] = useState<string | null>(null);
  // A larger paper (#426: its size in squares) runs to more units, so widgets, tags and strokes keep their size in squares.
  const W = STAGE_W * stageScale(stage), H = W / stage.aspect;
  // The paper keeps its aspect inside the room it has, turned as this device turns it (#426: the whole sheet, drawing,
  // lights and underlay together; the Studio's turn is the Studio's); its box on screen is the turned paper's bounds.
  const rad = (turn * Math.PI) / 180, cs = Math.abs(Math.cos(rad)), sn = Math.abs(Math.sin(rad));
  const w1 = Math.max(0, Math.min(room.w / (cs + sn / stage.aspect), room.h / (sn + cs / stage.aspect)));
  // Pinched larger, the paper is laid out larger once the fingers rest, so its letters and lines are drawn anew and not only blown up (`k`).
  const [k, setK] = useState(1), fine = drawnAt(zoom.z, Math.max(w1, w1 / stage.aspect) * PixelRatio.get());
  useEffect(() => { const h = setTimeout(() => setK(fine), 200); return () => clearTimeout(h); }, [fine]);
  const w = w1 * k, h = w / stage.aspect;
  const bw = w * cs + h * sn, bh = w * sn + h * cs;
  // The lights of placed compositions, as large as the composition stands there, and the flow's own.
  const placed = [...placedLights(stage, body.tracks, read), ...stage.lights].map((l: Shown) => ({ l, tr: body.tracks.find((x) => x.id === l.track), key: `${l.object ?? ""}${l.track}` })).filter((x): x is { l: Shown; tr: FlowTrack; key: string } => !!x.tr);
  const size = (l: Shown) => (l.k && l.k !== 1 ? ` scale(${l.k})` : "");
  const quiet = silences(body.tracks), states = placed.map(({ tr }) => widgetState(tr, t, quiet.get(tr.id) ?? null));
  const now = useClock(states.some((x) => x.effect));
  const pick = placed.find((x) => x.key === chosen);
  // Its card stands at the other side of the stage, so it does not lie over the light it is about.
  const atRight = !!pick && zoom.x + zoom.z * w1 * ((pick.l.x - 0.5) * Math.cos(rad) - ((pick.l.y - 0.5) / stage.aspect) * Math.sin(rad)) < 0;
  const box = useRef<View>(null), middle = useRef<[number, number]>([0, 0]);
  const measure = () => box.current?.measureInWindow((x, y, mw, mh) => { middle.current = [x + mw / 2, y + mh / 2]; });
  const onRoom = (e: LayoutChangeEvent) => { setRoom({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }); measure(); };
  // Two fingers make it larger around what lies between them; one moves it while it is. A tap stays a tap.
  const live = useRef({ zoom, onZoom, bw: bw / k, bh: bh / k, room });
  live.current = { zoom, onZoom, bw: bw / k, bh: bh / k, room };
  const pan = useMemo(() => {
    let from = NO_ZOOM, two: [P2, P2] | null = null, one: P2 = [0, 0];
    const touches = (e: GestureResponderEvent) => e.nativeEvent.touches.map((t): P2 => [t.pageX - middle.current[0], t.pageY - middle.current[1]]);
    const begin = (ts: P2[]) => { from = live.current.zoom; two = ts.length > 1 ? [ts[0], ts[1]] : null; one = ts[0] ?? [0, 0]; };
    const takes = (e: GestureResponderEvent, g: { dx: number; dy: number }) => e.nativeEvent.touches.length > 1 || (live.current.zoom.z > 1 && Math.abs(g.dx) + Math.abs(g.dy) > 8);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: takes, onMoveShouldSetPanResponder: takes, onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => { measure(); begin(touches(e)); },
      onPanResponderMove: (e) => {
        const ts = touches(e), v = live.current;
        // A finger came down or went up: on from here.
        if (ts.length > 1 !== !!two) { begin(ts); return; }
        if (!ts.length) return;
        const next = two ? pinched(from, two[0], two[1], ts[0], ts[1]) : { ...from, x: from.x + ts[0][0] - one[0], y: from.y + ts[0][1] - one[1] };
        v.onZoom(kept(next, { w: v.bw, h: v.bh }, v.room));
      },
    }).panHandlers;
  }, []);
  // A tap: the widget nearest to it, within reach of a finger; elsewhere lets go.
  const tap = (e: GestureResponderEvent) => {
    // The touch in the box, turned back onto the paper.
    const dx = e.nativeEvent.locationX - bw / 2, dy = e.nativeEvent.locationY - bh / 2, c = Math.cos(-rad), si = Math.sin(-rad);
    const px = dx * c - dy * si + w / 2, py = dx * si + dy * c + h / 2;
    const x = (px / w) * W, y = (py / h) * H, reach = (40 / (w1 * zoom.z)) * W;
    const near = placed.map(({ l, key }) => ({ id: key, d: Math.hypot(l.x * W - x, l.y * H - y) })).sort((a, b) => a.d - b.d)[0];
    setChosen(near && near.d < reach ? near.id : null);
  };

  return (
    <View ref={box} style={s.room} onLayout={onRoom} {...pan}>
      {w > 0 && (
        <Pressable onPress={tap} style={{ width: bw, height: bh, transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.z / k }] }} accessibilityLabel="The flow's stage">
        <View pointerEvents="none" style={[s.paper, { position: "absolute", left: (bw - w) / 2, top: (bh - h) / 2, width: w, height: h, backgroundColor: STAGE_INK.paper }, turn ? { transform: [{ rotate: `${turn}deg` }] } : null]}>
          {stage.underlay && <Image source={imageSource(stage.underlay.photo, "preview")} style={[s.fill, { opacity: stage.underlay.opacity }]} contentFit="contain" />}
          {/* The drawing in the stack's order, under the lights as in the Studio. A stencil brings its drawing with it (#553). */}
          {drawnLayers(stage.objects).map((l) => ("shapes" in l
            ? <Shapes key={l.shapes[0].id} shapes={l.shapes} w={w} h={h} W={W} H={H} ink={ink} />
            : "stencil" in l ? <Stencil key={l.stencil.id} o={l.stencil} w={w} h={h} ink={ink} />
            : <Placed key={l.composition.id} o={l.composition} read={read} aspect={stage.aspect} w={w} h={h} />))}
          <Svg width={w} height={h} viewBox={`0 0 ${W} ${H}`} style={s.fill}>
            {placed.map(({ l, tr, key }, i) => {
              const st = states[i], c = st.colour ?? "#ffffff", id = `w${i}`;
              if (!st.on) return null;
              const fade = beamOpacity(st.level) * (st.effect ? effectOpacity(st.effect.family, now) : 1);
              // A top-down light: a pool of light around it, no direction (as the Studio draws it).
              if (isCeiling(l)) return (
                <G key={`b${key}`} transform={`translate(${l.x * W} ${l.y * H})${size(l)}`} opacity={fade}>
                  <Defs><RadialGradient id={`${id}p`}><Stop offset="0" stopColor={c} stopOpacity={0.8} /><Stop offset="0.4" stopColor={c} stopOpacity={0.4} /><Stop offset="1" stopColor={c} stopOpacity={0} /></RadialGradient></Defs>
                  <Circle cx={0} cy={0} r={poolRadius(ceilingShape(tr.model), st.level)} fill={`url(#${id}p)`} />
                </G>
              );
              const g = widgetShape(tr.model);
              return (
                <G key={`b${key}`} transform={`translate(${l.x * W} ${l.y * H})${size(l)} rotate(${l.rot})`} opacity={fade}>
                  <Defs>
                    <RadialGradient id={`${id}g`}><Stop offset="0" stopColor={c} stopOpacity={0.95} /><Stop offset="0.45" stopColor={c} stopOpacity={0.45} /><Stop offset="1" stopColor={c} stopOpacity={0} /></RadialGradient>
                    <LinearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={c} stopOpacity={0.7} /><Stop offset="1" stopColor={c} stopOpacity={0} /></LinearGradient>
                  </Defs>
                  <Path d={beamPath(g, st.level, l.angle)} fill={`url(#${id}b)`} />
                  <Circle cx={g.front} cy={0} r={glowRadius(g, st.level)} fill={`url(#${id}g)`} />
                </G>
              );
            })}
            {placed.map(({ l, tr, key }, i) => (
              <G key={`w${key}`} transform={`translate(${l.x * W} ${l.y * H})${size(l)}${isCeiling(l) ? "" : ` rotate(${l.rot})`}`}>
                <Body shape={isCeiling(l) ? ceilingShape(tr.model) : widgetShape(tr.model)} face={states[i].on ? states[i].colour ?? "#ffffff" : STAGE_INK.unlit} muted={states[i].muted} />
              </G>
            ))}
            {tags && placed.map(({ l, tr, key }, i) => {
              if (l.object && tagsSelected && l.object !== pick?.l.object) return null;
              // The device's name under the track's (#627), laid out by the shared rules as in the Studio.
              const st = states[i], dev = tagDevice(tr.device, deviceName), lay = tagLayout(dev !== null), tw = tagWidth(tr.name, st.line, dev), [tx, ty] = tagAt(l, stage.aspect, tw, stageScale(stage), lay.h), ink = tr.color !== undefined ? STAGE_TRACK_COLOURS[tr.color] : STAGE_INK.rim;
              return (
                <G key={`t${key}`} transform={`translate(${tx} ${ty})`}>
                  <Rect x={-tw / 2} y={-lay.h / 2} width={tw} height={lay.h} rx={6} fill={STAGE_INK.tag} stroke={ink} strokeWidth={1.5} />
                  <Rect x={-tw / 2 + 4} y={-lay.h / 2 + 5} width={5} height={lay.h - 10} rx={2} fill={ink} />
                  <SvgText x={-tw / 2 + 16} y={lay.name} fontSize={18} fontWeight="700" fill={STAGE_INK.name}>{tr.name}</SvgText>
                  {dev !== null && lay.device !== null && <SvgText x={-tw / 2 + 16} y={lay.device} fontSize={14} fontWeight="500" fill={STAGE_INK.device}>{dev}</SvgText>}
                  <SvgText x={-tw / 2 + 16} y={lay.line} fontSize={14} fill={STAGE_INK.line}>{st.line}</SvgText>
                </G>
              );
            })}
            {pick && <Circle cx={pick.l.x * W} cy={pick.l.y * H} r={42} fill="none" stroke={STAGE_INK.select} strokeWidth={2} strokeDasharray="5 4" />}
          </Svg>
          {!placed.length && !stage.objects.length && <Text style={s.empty}>Nothing on the stage yet: it is drawn and lights are placed in the Studio.</Text>}
        </View>
        </Pressable>
      )}
      {pick && <Card right={atRight} st={states[placed.indexOf(pick)]} name={called(pick.tr)} tr={pick.tr} l={pick.l} t={t} onShowTrack={() => onShowTrack(pick.tr.id)} onClose={() => setChosen(null)} />}
    </View>
  );
}

/** A light on the stage: the flow's own, or one of a placed composition. */
type Shown = StageLight & { object?: string; k?: number };

/** A composition placed on the stage, drawn from its body as it is now, without its lights: those are drawn live over it. */
function Placed({ o, read, aspect, w, h }: { o: DrawObject; read: Reader; aspect: number; w: number; h: number }) {
  const d = read.of(o.file), view = d && roomOf(d), at = view ? seated(o, view, aspect) : o, bw = at.w * w, bh = at.h * h;
  return (
    <View style={{ position: "absolute", left: at.x * w, top: at.y * h, width: bw, height: bh, opacity: o.opacity, transform: at.rot ? [{ rotate: `${at.rot}deg` }] : undefined }}>
      {d && view ? <CompositionArt objects={d.objects} room={{ x: view[0], y: view[1], w: view[2], h: view[3] }} w={bw} h={bh} ink={ink} /> : <NoPicture icon="alert" says="Missing file" width={bw} height={bh} />}
    </View>
  );
}

/** A colour of the drawing: its own, or a categorical one (1–8) as the dark paper shows it. */
const ink: Ink = (c) => (typeof c === "string" ? c : c ? STAGE_TRACK_COLOURS[c - 1] ?? STAGE_INK.rim : STAGE_INK.rim);

/** A widget's body after its fixture (aimed: facing +x; ceiling: seen from below); the face takes the light's colour. */
function Body({ shape, face, muted }: { shape: { parts: WidgetPart[] }; face: string; muted?: boolean }) {
  return <G opacity={muted ? 0.45 : 1}>{shape.parts.map((p, i) => p.kind === "rect"
    ? <Rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.r} fill={p.face ? face : STAGE_INK.body} stroke={p.face ? "none" : STAGE_INK.rim} strokeWidth={1.5} strokeDasharray={muted ? [3, 2] : undefined} />
    : <Path key={i} d={p.d} fill={p.face ? face : STAGE_INK.body} stroke={STAGE_INK.rim} strokeWidth={1.5} strokeDasharray={muted ? [3, 2] : undefined} />)}</G>;
}

/** The time for an effect's motion, ticking only while an effect runs (a few frames a second is enough for a sketch). */
function useClock(on: boolean): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!on) return;
    const h = setInterval(() => setNow(Date.now()), 50);
    return () => clearInterval(h);
  }, [on]);
  return now;
}

/** A tapped widget's state at the playhead (read only). */
function Card({ right, st, name, tr, l, t, onShowTrack, onClose }: { right: boolean; st: WidgetState; name: string; tr: FlowTrack; l: StageLight; t: number; onShowTrack: () => void; onClose: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const m = modelOf(tr.model);
  const rows: [string, string][] = [["Power", st.silent ? { muted: "Muted", clash: "Not driven: another track has its device", solo: "Dark: other tracks are soloed" }[st.silent] : st.line === "off" ? "Off" : "On"], ["Intensity", `${Math.round(st.level * 100)} %`], ["Light", st.tint ?? "Not set"], ["Effect", st.effect ? `${st.effect.name} (${st.effect.family})` : "None"]];
  return (
    <View style={[s.card, right ? s.cardRight : s.cardLeft]}>
      <View style={s.cardHead}>
        <View style={[s.dot, { backgroundColor: catColor(c, (tr.color ?? 0) + 1) }]} />
        <Text style={s.cardTitle} numberOfLines={1}>{name}</Text>
        <IconButton icon="close" label="Close" onPress={onClose} />
      </View>
      <Text style={s.dim}>{m ? `${m.brand} ${m.model}` : tr.model} · {isCeiling(l) ? "top-down" : "aimed"} · {tr.device ? "assigned" : "no device"} · at {fmtClock(t)}</Text>
      {rows.map(([k, v]) => (
        <View key={k} style={s.kv}>
          <Text style={s.dim}>{k}</Text>
          <View style={s.kvValue}>{k === "Light" && st.colour && <View style={[s.swatch, { backgroundColor: st.colour }]} />}<Text style={s.value}>{v}</Text></View>
        </View>
      ))}
      <Button kind="secondary" icon="keyframes" label="Show track" onPress={onShowTrack} />
    </View>
  );
}

/**
 * The mini timeline under the stage: where the playhead is, the light tracks' keyframes as dots in their colours,
 * a tap or drag moves the playhead (to see where the lights are at 5 s, say).
 */
export function MiniScrubber({ body, t, onSeek }: { body: FlowBody; t: number; onSeek: (t: number) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const [w, setW] = useState(0);
  const D = body.durationMs;
  const lights = useMemo(() => body.tracks.filter((x) => !x.gone && modelOf(x.model)?.type === "light"), [body.tracks]);
  const seek = (e: GestureResponderEvent) => { if (w > 0) onSeek(Math.min(D, Math.max(0, (e.nativeEvent.locationX / w) * D))); };
  const marks: number[] = [];
  const step = D <= 30_000 ? 5000 : D <= 120_000 ? 15_000 : 60_000;
  for (let x = 0; x <= D; x += step) marks.push(x);
  const p = D ? Math.min(1, t / D) : 0;
  return (
    <View style={s.mini}>
      <View style={s.miniBar} onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderGrant={seek} onResponderMove={seek}
        accessibilityRole="adjustable" accessibilityLabel="Playhead" accessibilityValue={{ text: fmtClock(t) }}>
        {lights.map((tr, i) => tr.keyframes.filter((k) => k.id !== START_KEYFRAME).map((k) => (
          <View key={`${tr.id}${k.id}`} pointerEvents="none" style={[s.miniDot, { left: (k.at / D) * w - 4, top: 2 + (i % 4) * 5, backgroundColor: catColor(c, (tr.color ?? 0) + 1) }]} />
        )))}
        <View pointerEvents="none" style={s.miniLine} />
        <View pointerEvents="none" style={[s.miniDone, { width: p * w }]} />
        <View pointerEvents="none" style={[s.miniThumb, { left: p * w - 14 }]} />
      </View>
      <View style={s.miniLabels} pointerEvents="none">
        {marks.map((x) => <Text key={x} style={[s.miniLabel, { left: (x / D) * w - 20 }]}>{fmtSeconds(x)}</Text>)}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  room: { flex: 1, overflow: "hidden", alignItems: "center", justifyContent: "center", padding: 8, backgroundColor: c.surfaceSunken },
  paper: { overflow: "hidden", borderRadius: 4 },
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  empty: { position: "absolute", left: 12, bottom: 10, right: 12, ...type("caption"), color: STAGE_INK.line },
  cardLeft: { left: 16 },
  cardRight: { right: 16 },
  card: { position: "absolute", bottom: 16, width: 360, maxWidth: "72%", gap: 8, padding: 14, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, ...type("label", "semibold"), color: c.text },
  dot: { width: 12, height: 12, borderRadius: 6 },
  kv: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  kvValue: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 3, borderWidth: 1, borderColor: c.border },
  dim: { ...type("caption"), color: c.textDim },
  value: { flexShrink: 1, textAlign: "right", ...type("body"), color: c.text, fontVariant: ["tabular-nums"] },
  mini: { paddingHorizontal: 28, paddingTop: 10, paddingBottom: 8, borderTopWidth: 1, borderTopColor: c.borderSubtle, backgroundColor: c.surface },
  miniBar: { height: 44 },
  miniLine: { position: "absolute", left: 0, right: 0, top: 26, height: 6, borderRadius: 3, backgroundColor: c.surfaceSunken },
  miniDone: { position: "absolute", left: 0, top: 26, height: 6, borderRadius: 3, backgroundColor: c.accent },
  miniDot: { position: "absolute", width: 8, height: 8, borderRadius: 4 },
  miniThumb: { position: "absolute", top: 15, width: 28, height: 28, borderRadius: 14, backgroundColor: c.surface, borderWidth: 3, borderColor: c.accent },
  miniLabels: { height: 16 },
  miniLabel: { position: "absolute", width: 40, textAlign: "center", ...type("caption"), color: c.textDim, fontVariant: ["tabular-nums"] },
}));
