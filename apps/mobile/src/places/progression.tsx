import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { itemAt, itemTimes, itemUnits, newProgression, type FrameValues, type ItemData, type Progression } from "@openclapper/model";
import { authHeaders, canvasImageUrl, type FileRec } from "../api";
import { usePresets } from "../media/library";
import { IconButton, makeStyles, RADIUS, type } from "../ui";
import { Picture, useSeen, type PicRef } from "./picture";

/**
 * A shot's progression played back on the phone (docs/features/shots.md): its pictures on the clock, a smooth
 * move taking the time it says, with its overlay drawn over them. Used by the shot's form in Shots and by the
 * shot sheet of the Shot list; each keeps what is shown when nothing plays.
 */
export const progressionOf = (f: FileRec | undefined): Progression => ({ ...newProgression(), ...(f?.body as Partial<Progression> | undefined) });

/** The playback of one progression file (none: nothing to play); stops when another file is given. */
export function useProgression(file: FileRec | undefined, files: ReadonlyMap<string, FileRec>, frameIds: (id: string) => string[]) {
  const prog = file ? progressionOf(file) : null;
  const items = file ? (file.refs ?? []).filter((r) => r.kind === "item").map((r) => ({ to: r.to, data: r.data as unknown as ItemData })) : [];
  const overlayId = file?.refs?.find((r) => r.kind === "overlay")?.to;
  const overlay = overlayId ? files.get(overlayId) : undefined;
  const overlaySrc = prog?.overlayShown && overlay && overlay.updated_at && overlay.updated_at !== overlay.created_at ? { uri: canvasImageUrl(overlay, "render"), headers: authHeaders() } : null;
  const times = prog ? itemTimes(prog.timing, items.map((i) => ({ ms: i.data.ms, units: itemUnits(i.data, frameIds(i.to).length) }))) : [];
  const total = times.reduce((a, b) => a + b, 0);
  const starts = times.map((_, i) => times.slice(0, i).reduce((a, b) => a + b, 0));
  const [t, setT] = useState<number | null>(null);
  useEffect(() => setT(null), [file?.id]);
  // Playback on the clock: a smooth move takes the time it says.
  const raf = useRef(0);
  useEffect(() => {
    if (t === null) return;
    const t0 = Date.now() - t;
    const tick = () => { const now = Date.now() - t0; if (now >= total) setT(null); else { setT(now); raf.current = requestAnimationFrame(tick); } };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [t === null, total]);
  /** The item playing now, or null. */
  const playing = t !== null ? Math.max(0, starts.findIndex((st, i) => t < st + times[i])) : null;
  /** How far the playing item is (0 to 1). */
  const raw = playing !== null && t !== null ? Math.min(1, (t - starts[playing]) / times[playing]) : 0;
  /** What an item shows at `u`: a zoom block runs through its canvas's frames. */
  const itemRef = (it: { to: string; data: ItemData }, u: number) => { const a = itemAt(it.data, frameIds(it.to), u); return { ref: { to: it.to, frame: a.frame, move: a.move } as PicRef, u: a.u }; };
  return { file, prog, items, overlaySrc, times, total, t, setT, playing, raw, itemRef };
}
export type Playback = ReturnType<typeof useProgression>;

/** The progression's picture at item `pick` (or the one playing), fitted into `width` × `height`. */
export function ProgressionPicture({ p, files, pick, width, height }: { p: Playback; files: ReadonlyMap<string, FileRec>; pick: number; width: number; height: number }) {
  const presets = usePresets();
  const i = p.playing ?? Math.min(pick, p.items.length - 1);
  const at = i >= 0 && p.items[i] ? p.itemRef(p.items[i], p.playing !== null ? p.raw : 0) : null;
  const seen = useSeen(at?.ref ?? null, files, presets, p.prog?.frame ?? null, at?.u ?? 0);
  return <Picture seen={seen} width={width} height={height} overlay={p.overlaySrc} />;
}

/** Play or pause, what plays and its length, and its pictures as steps to pick (`on`: the one shown). */
export function ProgressionControls({ p, title, files, on, onPick, thumbW = 96, inset = 16 }: { p: Playback; title: string; files: ReadonlyMap<string, FileRec>; on: number | null; onPick: (i: number) => void; thumbW?: number; inset?: number }) {
  const s = useStyles();
  const { items, times, total, t, setT, prog } = p;
  if (!prog) return null;
  return (
    <>
      <View style={[s.row, { paddingHorizontal: inset, paddingTop: 8, paddingBottom: 12 }]}>
        <IconButton icon={t !== null ? "pause" : "play"} label={t !== null ? "Pause" : "Play the progression"} disabled={!items.length} onPress={() => setT(t !== null ? null : 0)} />
        <Text style={s.meta}>{title} · {items.length} {items.length === 1 ? "picture" : "pictures"} · {(total / 1000).toFixed(1)} s{t !== null ? ` · ${(t / 1000).toFixed(1)} s` : ""}</Text>
      </View>
      {/* Not grown (a scroll view grows by default): in a taller column its steps would stretch. */}
      <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 4, paddingHorizontal: Math.max(0, inset - 8) }}>
        {items.map((it, i) => <FrameThumb key={i} r={p.itemRef(it, 0).ref} def={prog.frame} files={files} w={thumbW} on={(p.playing ?? on) === i} label={`${(times[i] / 1000).toFixed(1)} s`} onPress={() => { setT(null); onPick(i); }} />)}
      </ScrollView>
    </>
  );
}

/** A small picture with a label under it, to pick (`on`: picked). */
export function FrameThumb({ r, def, files, w, on, label, onPress, onLongPress }: { r: PicRef; def: FrameValues | null; files: ReadonlyMap<string, FileRec>; w: number; on: boolean; label: string; onPress: () => void; onLongPress?: () => void }) {
  const s = useStyles();
  const presets = usePresets();
  const seen = useSeen(r, files, presets, def);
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
