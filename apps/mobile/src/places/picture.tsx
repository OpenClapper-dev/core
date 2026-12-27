import { useEffect, useState } from "react";
import { View } from "react-native";
import { Image } from "expo-image";
import { coverTime, hasClips, stageAt, tracksOf, type SketchBody } from "@openclapper/model";
import { authHeaders, sketchImageUrl, getFile, type FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import { imageSource } from "../media/cache";
import { FIXED, Icon, useTheme } from "../ui";

/** A picture of a shot, a set or a location on the phone (docs/features/shots.md): a photo or a sketch, always whole, or a progression by the stage at its start, as the Studio shows them. */

// Sketch bodies are not in the library (they can be large): one on paper is read once, for its aspect and its ground.
const papers = new Map<string, { at: string; aspect: number; clear: boolean }>();
const waiting = new Set<string>();
const listeners = new Set<() => void>();
function want(f: FileRec) {
  const at = f.updated_at ?? f.created_at, have = papers.get(f.id);
  if ((have && have.at === at) || waiting.has(f.id)) return;
  waiting.add(f.id);
  getFile(f.id).then((x) => { const s = (x.body as unknown as SketchBody | undefined)?.surface; if (s?.kind === "blank") papers.set(f.id, { at, aspect: s.aspect, clear: s.color === null }); }, () => {})
    .finally(() => { waiting.delete(f.id); for (const cb of listeners) cb(); });
}
function usePapers() { const [, tick] = useState(0); useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []); }

const aspectOf = (p: FileRec | undefined) => (p?.photo && p.photo.height ? p.photo.width / p.photo.height : 4 / 3);

/** What a file is seen as: its image, its aspect, and whether it is a sketch on transparent paper (`clear`); null when missing. */
export function useSeen(id: string | null, files: ReadonlyMap<string, FileRec>): { file: FileRec; src: { uri: string; headers?: Record<string, string> } | null; aspect: number; clear: boolean } | null {
  usePapers();
  const f = id ? files.get(id) : undefined;
  if (!f || f.deleted_at) return null;
  if (f.type === "progression") {
    const body = tracksOf(f.body), first = f.rendered || !hasClips(body) ? undefined : files.get(stageAt(body, coverTime(body)).find((s) => s.clip.file)?.clip.file ?? "");
    // The Studio draws its picture a moment after a change; until then the first photo on its stage stands in.
    if (first?.type === "photo") return { file: f, src: imageSource(first.id, "preview"), aspect: aspectOf(first), clear: false };
    return { file: f, src: f.rendered && hasClips(body) ? { uri: sketchImageUrl(f, "render"), headers: authHeaders() } : null, aspect: body.stage.aspect, clear: false };
  }
  if (f.type === "photo") return { file: f, src: imageSource(f.id, "preview"), aspect: aspectOf(f), clear: false };
  if (f.type !== "sketch") return { file: f, src: null, aspect: 4 / 3, clear: false };
  const on = f.refs?.find((r) => r.kind === "base")?.to;
  if (!on) want(f);
  const paper = on ? undefined : papers.get(f.id);
  // Never saved in an editor, it has no picture yet: the photo it is drawn on stands in.
  const src = f.rendered ? { uri: sketchImageUrl(f, "render"), headers: authHeaders() } : on ? imageSource(on, "preview") : null;
  return { file: f, src, aspect: on ? aspectOf(files.get(on)) : paper?.aspect ?? 16 / 9, clear: !on && paper?.clear !== false };
}

/** The picture fitted into `width` × `height` (letterboxed). */
export function Picture({ seen, width, height }: { seen: ReturnType<typeof useSeen>; width: number; height: number }) {
  const { c } = useTheme();
  /** The picture that could not be loaded (a sketch never rendered): its glyph instead of black. */
  const [failed, setFailed] = useState<string | null>(null);
  if (!seen) return <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: c.surface }}><Icon name="alert" size={22} color={c.textDim} /></View>;
  if (!seen.src || seen.src.uri === failed) return <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: c.surface }}><Icon name={kindOf(seen.file.type).glyph} size={24} color={c.textDim} /></View>;
  const uri = seen.src.uri, bw = Math.min(width, height * seen.aspect), bh = bw / seen.aspect;
  return (
    <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg }}>
      {/* A drawing on transparent paper needs a ground to be seen on. */}
      <View style={{ width: bw, height: bh, overflow: "hidden", backgroundColor: seen.clear ? c.surface : FIXED.photoBg }}>
        {/* The view has the picture's own aspect, so "cover" shows the same as "fill" but lets expo-image decode at the view's size: with "fill" it never downscales, and full 2048 px bitmaps made long lists stutter. */}
        <Image source={seen.src} contentFit="cover" onError={() => setFailed(uri)} style={{ width: bw, height: bh }} />
      </View>
    </View>
  );
}
