import { useEffect, useMemo, useState } from "react";
import { Animated, PixelRatio, Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { allClips, BOARD_UNIT, coverTime, edgeFrom, emptyTracks, hasClips, lengthOf, markingOf, pictureBox, pictureIn, shapeAt, stageTheme, throughFrame, tracksOf, type Clip } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import { roomOf } from "../drawing/box";
import { CompositionArt } from "../drawing/CompositionArt";
import { clipRoom, compositionsIn, marksOn, unitOn, type NameTag } from "../drawing/compositions";
import { inkOn, Shapes, Stencil, type Ink } from "../drawing/Drawing";
import { fetchAhead, useSource } from "../media/cache";
import { usePresets } from "../media/library";
import { FIXED, IconButton, makeStyles, num, RADIUS, type } from "../ui";
import { StageClock, useHeard } from "./clock";
import { clipsNear, motionOf, stepsOf, type Line, type Motion } from "./motion";
import { AWAY, NoPicture, Picture, seenOf, useSeen } from "./picture";

/**
 * A shot's progression played back on the phone (docs/features/shots.md, "On the phone"): its stage with every photo,
 * sketch and drawn object where its keyframes have it (packages/model, tracks.ts), as the Studio's player shows it. Used
 * by the shot's form in Shots and by the shot sheet of the Shot list; each keeps what is shown when no progression is.
 */

/** A stage is this many units wide for what is drawn on it, as in the Studio. */
const UNITS = 1000;
/** The longest side a clip is laid out in, in device pixels: a preview has no more, and a view's bitmap has limits. */
const MOST_PX = 2048;
/** Play waits this long for pictures; then it runs with those that are there. */
const WAIT_MS = 5000;

/** The playback of one progression file (none: nothing to play); it starts anew when another file is given. */
export function useProgression(file: FileRec | undefined, files: ReadonlyMap<string, FileRec>) {
  const version = file ? `${file.id}${file.updated_at}` : "";
  // By version: the library reads the same body again and again, and a stage that runs is not built anew for it.
  const body = useMemo(() => (file ? tracksOf(file.body) : emptyTracks()), [version]);
  const total = lengthOf(body), steps = useMemo(() => stepsOf(body), [body]);
  const [clock] = useState(() => new StageClock());
  // As its picture shows it until it is played or stepped through.
  useEffect(() => clock.set(total, coverTime(body)), [body]);
  useEffect(() => () => clock.stop(), []);
  const ready = async () => {
    const pictures = allClips({ tracks: body.tracks.filter((t) => !t.hidden) }).flatMap((c) => (c.mid ? [] : seenOf(c.file ?? null, files)?.src ?? []));
    await Promise.race([fetchAhead(pictures), new Promise((r) => setTimeout(r, WAIT_MS))]);
  };
  /** The step the playhead is in; -1 without any. */
  const step = useHeard(clock, () => Math.max(steps.length ? 0 : -1, steps.findLastIndex((c) => c.at <= clock.now)));
  return {
    file, files, body, steps, total, clock, step,
    toggle: () => { if (clock.playing || clock.waiting) clock.pause(); else void clock.play(ready); },
    toEdge: (way: 1 | -1) => { const to = edgeFrom(body, clock.now, way); if (to !== undefined) clock.seek(to); },
  };
}
export type Playback = ReturnType<typeof useProgression>;

/** A line of a motion as the driver reads it; one that never changes is a plain value. */
const run = (value: Animated.Value, l: Line) => (l.v.every((v) => v === l.v[0]) ? l.v[0] : value.interpolate({ inputRange: l.at, outputRange: l.v, extrapolate: "clamp" }));
const turn = (value: Animated.Value, l: Line) => (l.v.every((v) => v === l.v[0]) ? `${l.v[0]}deg` : value.interpolate({ inputRange: l.at, outputRange: l.v.map((v) => `${v.toFixed(3)}deg`), extrapolate: "clamp" }));

/** A clip on a stage of `w` × `h` dp, unseen while it is not its time; `bw` × `bh`: how large it is at size 1. `draw` fills a view as many times as large as it says. */
function Moving({ c, value, w, h, bw, bh, off = 0, open, draw }: { c: Clip; value: Animated.Value; w: number; h: number; bw: number; bh: number; /** How far below the clip's middle what it shows has its own, at size 1. */ off?: number; /** What it shows may reach beyond its box. */ open?: boolean; draw: (laid: number, w: number, h: number, m: Motion) => React.ReactNode }) {
  const most = MOST_PX / PixelRatio.get() / Math.max(bw, bh, 1);
  const { m, style } = useMemo(() => {
    const m = motionOf(c, w, h, most), y = off * m.laid;
    return { m, style: { opacity: run(value, m.opacity), transform: [{ translateX: run(value, m.x) }, { translateY: run(value, m.y) }, { scale: run(value, m.scale) }, ...(y ? [{ translateY: y }] : []), { rotate: turn(value, m.rot) }] } };
  }, [c, value, w, h, most, off]);
  const vw = bw * m.laid, vh = bh * m.laid;
  return <Animated.View pointerEvents="none" style={[{ position: "absolute", left: -vw / 2, top: -vh / 2, width: vw, height: vh, overflow: open ? "visible" : "hidden" }, style]}>{draw(m.laid, vw, vh, m)}</Animated.View>;
}

interface ClipProps { c: Clip; value: Animated.Value; w: number; h: number }
/** A photo or a sketch, whole or cut to a frame; what cannot be shown says why in its place. */
function FileClip({ c, value, w, h, files }: ClipProps & { files: ReadonlyMap<string, FileRec> }) {
  const seen = useSeen(c.file ?? null, files), presets = usePresets(), { source, away, onError } = useSource(seen?.src ?? null);
  const photo = seen?.file.photo, cut = c.frame && photo ? throughFrame(photo, c.frame, presets) : null;
  const box = pictureBox({ x: 0, y: 0, size: 1 }, cut?.aspect ?? seen?.aspect ?? w / h, w / h), p = cut ? pictureIn(cut.crop) : { x: 0, y: 0, w: 1, h: 1 };
  const none = !seen ? { icon: "alert", says: "Missing file" } as const : away ? AWAY : !seen.src ? { icon: kindOf(seen.file.type).glyph, says: "No picture yet" } : null;
  return (
    <Moving c={c} value={value} w={w} h={h} bw={box.w * w} bh={box.h * h} draw={(_laid, vw, vh) => (none ? <NoPicture {...none} width={vw} height={vh} />
      : source && <Image source={source} contentFit="cover" cachePolicy="disk" transition={0} onError={onError} style={{ position: "absolute", left: p.x * vw, top: p.y * vh, width: p.w * vw, height: p.h * vh }} />)} />
  );
}
/** A composition, drawn natively from the bodies the library keeps, so it plays offline and as it is now (docs/features/compositions.md). It stands and turns by a point of its own. */
function CompositionClip({ c, value, w, h, ink, files }: ClipProps & { ink: Ink; files: ReadonlyMap<string, FileRec> }) {
  const d = compositionsIn(files).of(c.file), room = clipRoom(c, d), unit = unitOn(w), how = markingOf(c), marks = d && how ? marksOn(d, how.letters) : null;
  return (
    <Moving c={c} value={value} w={w} h={h} bw={room.w * unit} bh={room.h * unit} open
      draw={(laid, vw, vh, m) => (d ? <>
        <CompositionArt objects={marks ? [...d.objects, ...marks.bodies] : d.objects} room={room} w={vw} h={vh} ink={ink} />
        {marks?.names.map((n) => <Name key={n.text.id} n={n} size={c.size} value={value} m={m} unit={unit * laid} x={(n.x - room.x) * unit * laid} y={(n.y - room.y) * unit * laid} ink={ink} />)}
      </> : <NoPicture icon="alert" says="Missing file" width={vw} height={vh} />)} />
  );
}
/** The name of a light under it: upright and as large as it is, however the composition turns and grows while it plays. `unit`: dp to a unit of the plane, as laid out. */
function Name({ n, size, value, m, unit, x, y, ink }: { n: NameTag; size: number; value: Animated.Value; m: Motion; unit: number; x: number; y: number; ink: Ink }) {
  const { text: o } = n, w = o.w * unit, h = o.h * unit, back = { at: m.rot.at, v: m.rot.v.map((v) => -v) }, keep = { at: m.scale.at, v: m.scale.v.map((v) => size / Math.max(0.001, v * m.laid)) };
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: x - w / 2, top: y - h / 2, width: w, height: h, transform: [{ rotate: turn(value, back) }, { translateY: n.reach * unit }, { scale: run(value, keep) }, { translateY: n.down * unit }] }}>
      <Shapes shapes={[o]} w={w} h={h} W={BOARD_UNIT} H={BOARD_UNIT} ink={ink} part={{ x: o.x * BOARD_UNIT, y: o.y * BOARD_UNIT, w: o.w * BOARD_UNIT, h: o.h * BOARD_UNIT }} />
    </Animated.View>
  );
}
/** An object drawn on a track: its text, shape, stroke or stencil. */
function DrawnClip({ c, value, w, h, ink }: ClipProps & { ink: Ink }) {
  const H = (UNITS * h) / w, unit = w / UNITS, at = (size: number) => shapeAt(c, { x: 0.5, y: 0.5, size, rot: 0, opacity: 1 }), room = roomOf(at(1), UNITS, H);
  return (
    <Moving c={c} value={value} w={w} h={h} bw={room.w * unit} bh={room.h * unit} off={(room.y + room.h / 2 - H / 2) * unit} draw={(laid, vw, vh) => {
      const o = at(laid);
      if (o.kind === "stencil") { const fw = (o.w * w) / vw, fh = (o.h * h) / vh; return <Stencil o={{ ...o, x: (1 - fw) / 2, y: (1 - fh) / 2, w: fw, h: fh }} w={vw} h={vh} ink={ink} />; }
      const mid = { x: room.x + room.w / 2, y: H / 2 + (room.y + room.h / 2 - H / 2) * laid };
      return <Shapes shapes={[o]} w={vw} h={vh} W={UNITS} H={H} ink={ink} part={{ x: mid.x - (room.w * laid) / 2, y: mid.y - (room.h * laid) / 2, w: room.w * laid, h: room.h * laid }} />;
    }} />
  );
}

/** The progression's stage at its playhead, fitted into `width` × `height`. */
export function ProgressionPicture({ p, width, height }: { p: Playback; width: number; height: number }) {
  const { aspect, color } = p.body.stage, w = Math.min(width, height * aspect), h = w / aspect, ink = inkOn(stageTheme(color));
  // Only the clips around the playhead are there; which they are changes seldom.
  const near = useHeard(p.clock, () => clipsNear(p.body, p.clock.now).map((c) => c.id).join()), on = new Set(near.split(","));
  if (!hasClips(p.body)) return <NoPicture icon="slideshow" says="Nothing on it yet" width={width} height={height} />;
  return (
    <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg }}>
      <View style={{ width: w, height: h, overflow: "hidden", backgroundColor: ink(color) }}>
        {p.body.tracks.flatMap((t) => (t.hidden ? [] : t.clips.filter((c) => on.has(c.id)))).map((c) => (c.kind === "drawn" ? <DrawnClip key={c.id} c={c} value={p.clock.value} w={w} h={h} ink={ink} /> : c.mid || p.files.get(c.file ?? "")?.type === "composition" ? <CompositionClip key={c.id} c={c} value={p.clock.value} w={w} h={h} ink={ink} files={p.files} /> : <FileClip key={c.id} c={c} value={p.clock.value} w={w} h={h} files={p.files} />))}
      </View>
    </View>
  );
}

const seconds = (ms: number) => (ms / 1000).toFixed(1);
/** The time as it runs. */
function Time({ p }: { p: Playback }) {
  const s = useStyles(), { clock } = p, now = useHeard(clock, () => seconds(clock.now)), waiting = useHeard(clock, () => clock.waiting);
  return <Text style={s.meta}>{!p.total ? "Empty" : waiting ? "Fetching the pictures…" : `${now} / ${seconds(p.total)} s`}</Text>;
}

/** Play or pause, to the previous and the next edge of a clip, what plays and where it is, and its pictures as steps to pick. `on`: the stage is what is shown; `onShow`: it is asked for. */
export function ProgressionControls({ p, title, on, onShow, thumbW = 96, inset = 16 }: { p: Playback; title: string; on: boolean; onShow?: () => void; thumbW?: number; inset?: number }) {
  const s = useStyles();
  const { file, steps, total, clock } = p, busy = useHeard(clock, () => clock.playing || clock.waiting);
  if (!file) return null;
  const edge = (way: 1 | -1) => { onShow?.(); p.toEdge(way); };
  return (
    <>
      <View style={[s.row, { paddingHorizontal: inset, paddingTop: 8, paddingBottom: 12 }]}>
        <IconButton icon={busy ? "pause" : "play"} label={busy ? "Pause" : "Play the progression"} disabled={!total} onPress={() => { onShow?.(); p.toggle(); }} />
        <IconButton icon="skip-back" label="To the previous start or end of a clip" disabled={!total} onPress={() => edge(-1)} />
        <IconButton icon="skip-forward" label="To the next start or end of a clip" disabled={!total} onPress={() => edge(1)} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.title} numberOfLines={1}>{title}</Text>
          <Time p={p} />
        </View>
      </View>
      {/* Not grown (a scroll view grows by default): in a taller column its steps would stretch. */}
      {steps.length > 0 && (
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 4, paddingHorizontal: Math.max(0, inset - 8) }}>
          {steps.map((c, i) => <PictureThumb key={c.id} id={c.file ?? ""} files={p.files} w={thumbW} on={on && p.step === i} label={`${seconds(c.ms)} s`} onPress={() => { onShow?.(); clock.seek(c.at); }} />)}
        </ScrollView>
      )}
    </>
  );
}

/** What the frame of a small picture and the room inside it take of its width, both sides. */
const EDGE = 8;
/** A small picture with a label under it, to pick (`on`: picked). */
export function PictureThumb({ id, files, w, on, label, onPress, onLongPress }: { id: string; files: ReadonlyMap<string, FileRec>; w: number; on: boolean; label: string; onPress: () => void; onLongPress?: () => void }) {
  const s = useStyles();
  const seen = useSeen(id, files);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={label} style={[s.thumb, on && s.thumbOn, { width: w }]}>
      <Picture seen={seen} width={w - EDGE} height={((w - EDGE) * 3) / 4} />
      <Text style={s.thumbText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { ...type("small", "semibold"), color: c.text },
  meta: { ...type("small"), ...num, color: c.textDim },
  thumb: { padding: 2, borderRadius: RADIUS.sm, borderWidth: 2, borderColor: "transparent" },
  thumbOn: { borderColor: c.accent },
  thumbText: { ...type("small"), fontSize: 12, color: c.text, marginTop: 2 },
}));
