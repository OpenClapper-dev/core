import { useState } from "react";
import { PixelRatio, View } from "react-native";
import { Image } from "expo-image";
import { sizeText } from "@openclapper/fov-math";
import { describePhotoFrame, framesOf, pictureIn, TAKEN, throughFrame, type FramedPhoto, type FrameRect, type PhotoFrame, type PhotoThrough } from "@openclapper/model";
import { useCanCall } from "../api";
import { useLibraryMap, usePresets } from "../media/library";
import { Block, Button, catColor, FIXED, Hint, Icon, ListRow, makeStyles, SectionLabel, Seg, useTheme } from "../ui";

/**
 * A photo through its frames on the phone (docs/features/media.md, "Framing"): the shown frames of the photo, the one it
 * was taken with first, looked at as a crop, a mask or an outline. They are changed in the Studio's framing mode, in a
 * web view (EditorWeb). Which frame and how is the screen's choice, never stored.
 */
export type FrameMode = "full" | "crop" | "mask" | "outline";
const pct = (r: FrameRect) => ({ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }) as const;

/** The frames that can be drawn on a photo now, and the one looked at. */
export function usePhotoThrough(photo: FramedPhoto | null) {
  const presets = usePresets();
  const [mode, setMode] = useState<FrameMode>("full");
  const [id, setId] = useState<string | null>(null);
  const all = photo ? framesOf(photo).filter((f) => f.visible).map((f) => throughFrame(photo, f, presets)).filter((t): t is PhotoThrough => !!t) : [];
  const through = all.find((t) => t.frame.id === id) ?? all[0] ?? null;
  return {
    all, through, mode: through ? mode : "full" as FrameMode, setMode,
    /** Another frame; from the whole picture it shows where it is. */
    pick: (next: string) => { setId(next); if (mode === "full") setMode("outline"); },
  };
}

/** The photo in the box around it, cropped to the frame or with it drawn on; what a frame sees beyond the photo stays dark. */
export function FramedPicture({ src, aspect, through, mode }: { src: { uri: string; headers?: Record<string, string> }; aspect: number; through: PhotoThrough; mode: Exclude<FrameMode, "full"> }) {
  const s = useStyles();
  const { c } = useTheme();
  const [room, setRoom] = useState({ w: 0, h: 0 });
  // A frame that sees more than the photo needs room around it.
  const crop = mode === "crop", k = crop ? 1 : 1 / Math.max(1, through.outer.w, through.outer.h);
  const pic = crop ? pictureIn(through.crop) : { x: (1 - k) / 2, y: (1 - k) / 2, w: k, h: k }, shape = crop ? through.aspect : aspect;
  const w = Math.min(room.w, room.h * shape), r = through.crop;
  // Everything around the frame is one view's border: four views beside each other leave a line of the picture where their edges are rounded.
  const pw = w * k, ph = (w / shape) * k, px = (v: number) => PixelRatio.roundToNearestPixel(Math.max(0, v));
  const around = { borderTopWidth: px(r.y * ph), borderBottomWidth: px((1 - r.y - r.h) * ph), borderLeftWidth: px(r.x * pw), borderRightWidth: px((1 - r.x - r.w) * pw) };
  return (
    <View style={s.fill} onLayout={(e) => setRoom({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {w > 0 && (
        <View style={{ width: w, height: w / shape, overflow: "hidden", backgroundColor: FIXED.photoBg }}>
          <View style={[{ position: "absolute" }, pct(pic)]}>
            <Image source={src} contentFit="cover" cachePolicy="disk" style={{ width: "100%", height: "100%" }} />
            {mode === "mask" && <View style={[s.dim, around]} />}
            {!crop && <View style={[s.frame, { borderColor: through.frame.color === 0 ? FIXED.white : catColor(c, through.frame.color) }, pct(r)]} />}
          </View>
        </View>
      )}
    </View>
  );
}

/** What a frame is, below its name; where the name says that already, what kind of frame. */
function metaOf(f: PhotoFrame, photo: FramedPhoto, presetName: (id: string) => string | undefined): string | undefined {
  if (f.id === TAKEN) return "When taken";
  const what = describePhotoFrame(f, photo, presetName);
  if (!f.name.includes(what)) return what;
  return f.kind === "aspect" ? "Aspect ratio" : f.kind === "free" ? `Free-form${f.format ? ` · ${sizeText(f.format)}` : ""}` : undefined;
}

/** The section of a photo's page: how it is looked at, its frames to pick from, and the way to change them. */
export function PhotoFrames({ photo, look, onEdit }: { photo: FramedPhoto; look: ReturnType<typeof usePhotoThrough>; onEdit?: () => void }) {
  const files = useLibraryMap(), { c } = useTheme(), online = useCanCall();
  return (
    <>
      <Block><SectionLabel>Frames</SectionLabel></Block>
      {look.all.length > 0 && <Block><Seg block options={[{ id: "crop", label: "Crop" }, { id: "mask", label: "Mask" }, { id: "outline", label: "Outline" }, { id: "full", label: "Full" }]} value={look.mode} onChange={look.setMode} accessibilityLabel="View mode" /></Block>}
      {look.all.map(({ frame: f }) => (
        <ListRow key={f.id} title={f.name} meta={metaOf(f, photo, (id) => files.get(id)?.name)} selected={look.mode !== "full" && look.through?.frame.id === f.id} onPress={() => look.pick(f.id)}
          trailing={f.id === TAKEN ? <Icon name="camera" /> : <View style={{ width: 16, height: 16, borderRadius: 4, backgroundColor: catColor(c, f.color) }} />} />
      ))}
      {onEdit && <Block><Button kind="secondary" icon="frame" label={look.all.length ? "Edit the frames" : "Try cameras and lenses"} disabled={!online} onPress={onEdit} />{!online && <Hint>Framing needs a connection.</Hint>}</Block>}
    </>
  );
}

const useStyles = makeStyles(() => ({
  fill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  dim: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0, borderColor: FIXED.mask },
  frame: { position: "absolute", borderWidth: 2 },
}));
