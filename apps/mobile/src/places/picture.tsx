import { useEffect } from "react";
import { Text, View } from "react-native";
import { Image } from "expo-image";
import { coverTime, hasClips, isCompositionType, pictureView, stageAt, tracksOf } from "@openclapper/model";
import type { FileRec } from "../api";
import { kindOf } from "../browse/kinds";
import { compositionsIn } from "../drawing/compositions";
import { imageSource, renderSource, useSource, type Source } from "../media/cache";
import { learnPaper, paperOf, usePapers } from "../media/papers";
import { FIXED, Icon, makeStyles, type, useTheme, type IconName } from "../ui";

/** A picture of a shot, a set or a location on the phone (docs/features/shots.md): a photo or a sketch, always whole, or a progression by the stage at its start, as the Studio shows them. */

const aspectOf = (p: FileRec | undefined) => (p?.photo && p.photo.height ? p.photo.width / p.photo.height : 4 / 3);

/** What a file is seen as: its image (null: it has none yet), its aspect, and whether it is a sketch on transparent paper (`clear`). */
export interface Seen { file: FileRec; src: Source | null; aspect: number; clear: boolean }
/** Null when the file is missing. */
export function seenOf(id: string | null, files: ReadonlyMap<string, FileRec>): Seen | null {
  const f = id ? files.get(id) : undefined;
  if (!f || f.deleted_at) return null;
  if (f.type === "progression") {
    const body = tracksOf(f.body), first = f.rendered || !hasClips(body) ? undefined : files.get(stageAt(body, coverTime(body)).find((s) => s.clip.file)?.clip.file ?? "");
    // The Studio draws its picture a moment after a change; until then the first photo on its stage stands in.
    if (first?.type === "photo") return { file: f, src: imageSource(first.id, "preview"), aspect: aspectOf(first), clear: false };
    return { file: f, src: f.rendered && hasClips(body) ? renderSource(f, "render") : null, aspect: body.stage.aspect, clear: false };
  }
  if (f.type === "photo") return { file: f, src: imageSource(f.id, "preview"), aspect: aspectOf(f), clear: false };
  if (isCompositionType(f.type)) { const d = compositionsIn(files).of(f.id), box = d && pictureView(d); return { file: f, src: box && f.rendered ? renderSource(f, "render") : null, aspect: box ? box[2] / box[3] : 4 / 3, clear: true }; }
  if (f.type !== "sketch") return { file: f, src: null, aspect: 4 / 3, clear: false };
  const on = f.refs?.find((r) => r.kind === "base")?.to, paper = on ? undefined : paperOf(f);
  // Never saved in an editor, it has no picture yet: the photo it is drawn on stands in.
  const src = f.rendered ? renderSource(f, "render") : on ? imageSource(on, "preview") : null;
  return { file: f, src, aspect: on ? aspectOf(files.get(on)) : paper?.aspect ?? 16 / 9, clear: !on && paper?.clear !== false };
}
/** The same for a component: a sketch's paper is read when it is not known, and it is drawn again then. */
export function useSeen(id: string | null, files: ReadonlyMap<string, FileRec>): Seen | null {
  usePapers();
  const f = id ? files.get(id) : undefined;
  useEffect(() => { if (f?.type === "sketch" && !f.deleted_at) void learnPaper(f); }, [f?.id, f?.updated_at]);
  return seenOf(id, files);
}

/** In place of a picture that cannot be shown: a glyph, and why where there is room for words. */
export function NoPicture({ icon, says, width, height }: { icon: IconName; says?: string; width: number; height: number }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View accessibilityLabel={says} style={[s.none, { width, height }]}>
      <Icon name={icon} size={Math.min(28, height * 0.6)} color={c.textDim} />
      {says && width >= 150 && height >= 84 && <Text style={s.says} numberOfLines={2}>{says}</Text>}
    </View>
  );
}
/** What is said of a picture that is not on the phone while the server cannot be asked. */
export const AWAY = { icon: "cloud-off", says: "Not kept on this device" } as const;

/** The picture fitted into `width` × `height` (letterboxed). */
export function Picture({ seen, width, height }: { seen: Seen | null; width: number; height: number }) {
  const { c } = useTheme();
  const { source, away, onError } = useSource(seen?.src ?? null);
  if (!seen) return <NoPicture icon="alert" width={width} height={height} />;
  if (away) return <NoPicture {...AWAY} width={width} height={height} />;
  if (!seen.src) return <NoPicture icon={kindOf(seen.file.type).glyph} width={width} height={height} />;
  const bw = Math.min(width, height * seen.aspect), bh = bw / seen.aspect;
  return (
    <View style={{ width, height, alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg }}>
      {/* A drawing on transparent paper needs a ground to be seen on. */}
      <View style={{ width: bw, height: bh, overflow: "hidden", backgroundColor: seen.clear ? c.surface : FIXED.photoBg }}>
        {/* The view has the picture's own aspect, so "cover" shows the same as "fill" but lets expo-image decode at the view's size: with "fill" it never downscales, and full 2048 px bitmaps made long lists stutter. */}
        {source && <Image source={source} contentFit="cover" onError={onError} style={{ width: bw, height: bh }} />}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  none: { alignItems: "center", justifyContent: "center", gap: 6, padding: 4, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  says: { ...type("small"), color: c.textDim, textAlign: "center" },
}));
