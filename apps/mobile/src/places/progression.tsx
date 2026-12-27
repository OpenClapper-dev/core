import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { allClips, emptyTracks, lengthOf, pictureBox, pictureIn, stageAt, throughFrame, tracksOf, type OnStage } from "@openclapper/model";
import type { FileRec } from "../api";
import { usePresets } from "../media/library";
import { FIXED, IconButton, makeStyles, RADIUS, type } from "../ui";
import { Picture, useSeen } from "./picture";

/**
 * A shot's progression played back on the phone (docs/features/shots.md, "On the phone"): its stage on the clock, each photo
 * and sketch where its keyframes have it (packages/model, tracks.ts). What is drawn on the tracks themselves (a text, a
 * rectangle) is not shown yet; the controls say so. Used by the shot's form in Shots and by the shot sheet of the Shot
 * list; each keeps what is shown when nothing plays.
 */

/** The playback of one progression file (none: nothing to play); stops when another file is given. */
export function useProgression(file: FileRec | undefined, files: ReadonlyMap<string, FileRec>) {
  const body = useMemo(() => (file ? tracksOf(file.body) : emptyTracks()), [file?.id, file?.body]);
  const total = lengthOf(body);
  // To step through it: the clips of the track at the back that shows files.
  const steps = (body.tracks.find((t) => !t.hidden && t.clips.some((c) => c.kind === "file"))?.clips ?? []).filter((c) => c.kind === "file");
  const drawn = allClips(body).filter((c) => c.kind === "drawn").length;
  const [t, setT] = useState<number | null>(null);
  useEffect(() => setT(null), [file?.id]);
  // Playback on the clock.
  const raf = useRef(0);
  useEffect(() => {
    if (t === null) return;
    const t0 = Date.now() - t;
    const tick = () => { const now = Date.now() - t0; if (now >= total) setT(null); else { setT(now); raf.current = requestAnimationFrame(tick); } };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [t === null, total]);
  /** The step playing now, or null. */
  const playing = t !== null ? Math.max(0, steps.findLastIndex((c) => c.at <= t)) : null;
  return { file, files, body, steps, drawn, total, t, setT, playing };
}
export type Playback = ReturnType<typeof useProgression>;

/** One photo or sketch on the stage, `w` × `h` large. */
function ClipPicture({ s, files, w, h, stage }: { s: OnStage; files: ReadonlyMap<string, FileRec>; w: number; h: number; stage: number }) {
  const { clip: c, at } = s, seen = useSeen(c.file ?? null, files), presets = usePresets();
  const photo = seen?.file.photo, cut = c.frame && photo ? throughFrame(photo, c.frame, presets) : null;
  // A file that is gone, or has no picture yet: its place stays empty.
  if (!seen?.src) return null;
  const box = pictureBox(at, cut?.aspect ?? seen.aspect, stage), bw = box.w * w, bh = box.h * h, p = cut ? pictureIn(cut.crop) : { x: 0, y: 0, w: 1, h: 1 };
  return (
    <View style={{ position: "absolute", left: box.x * w, top: box.y * h, width: bw, height: bh, overflow: "hidden", opacity: at.opacity, transform: [{ rotate: `${at.rot}deg` }] }}>
      <Image source={seen.src} contentFit="fill" transition={0} style={{ position: "absolute", left: p.x * bw, top: p.y * bh, width: p.w * bw, height: p.h * bh }} />
    </View>
  );
}

/** The progression's stage at step `pick` (or where it plays), fitted into `width` × `height`. */
export function ProgressionPicture({ p, pick, width, height }: { p: Playback; pick: number; width: number; height: number }) {
  const { aspect, color } = p.body.stage, t = p.t ?? p.steps[Math.min(pick, p.steps.length - 1)]?.at ?? 0;
  const w = Math.min(width, height * aspect), h = w / aspect;
  return (
    <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg }}>
      <View style={{ width: w, height: h, overflow: "hidden", backgroundColor: typeof color === "string" ? color : FIXED.photoBg }}>
        {stageAt(p.body, t).filter((s) => s.clip.kind === "file").map((s) => <ClipPicture key={s.clip.id} s={s} files={p.files} w={w} h={h} stage={aspect} />)}
      </View>
    </View>
  );
}

/** Play or pause, what plays and its length, and its pictures as steps to pick (`on`: the one shown). */
export function ProgressionControls({ p, title, on, onPick, thumbW = 96, inset = 16 }: { p: Playback; title: string; on: number | null; onPick: (i: number) => void; thumbW?: number; inset?: number }) {
  const s = useStyles();
  const { file, steps, drawn, total, t, setT } = p;
  if (!file) return null;
  return (
    <>
      <View style={[s.row, { paddingHorizontal: inset, paddingTop: 8, paddingBottom: 12 }]}>
        <IconButton icon={t !== null ? "pause" : "play"} label={t !== null ? "Pause" : "Play the progression"} disabled={!total} onPress={() => setT(t !== null ? null : 0)} />
        <Text style={s.meta}>{title} · {total ? `${(total / 1000).toFixed(1)} s` : "empty"}{t !== null ? ` · ${(t / 1000).toFixed(1)} s` : ""}{drawn ? ` · without what is drawn on it (${drawn}), see the Studio` : ""}</Text>
      </View>
      {/* Not grown (a scroll view grows by default): in a taller column its steps would stretch. */}
      <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 4, paddingHorizontal: Math.max(0, inset - 8) }}>
        {steps.map((c, i) => <PictureThumb key={c.id} id={c.file!} files={p.files} w={thumbW} on={(p.playing ?? on) === i} label={`${(c.ms / 1000).toFixed(1)} s`} onPress={() => { setT(null); onPick(i); }} />)}
      </ScrollView>
    </>
  );
}

/** A small picture with a label under it, to pick (`on`: picked). */
export function PictureThumb({ id, files, w, on, label, onPress, onLongPress }: { id: string; files: ReadonlyMap<string, FileRec>; w: number; on: boolean; label: string; onPress: () => void; onLongPress?: () => void }) {
  const s = useStyles();
  const seen = useSeen(id, files);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" accessibilityLabel={label} style={[s.thumb, on && s.thumbOn, { width: w }]}>
      <Picture seen={seen} width={w - 4} height={((w - 4) * 3) / 4} />
      <Text style={s.thumbText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  meta: { ...type("small"), color: c.textDim, flexShrink: 1 },
  thumb: { padding: 2, borderRadius: RADIUS.sm, borderWidth: 2, borderColor: "transparent" },
  thumbOn: { borderColor: c.accent },
  thumbText: { ...type("small"), fontSize: 12, color: c.text, marginTop: 2 },
}));
