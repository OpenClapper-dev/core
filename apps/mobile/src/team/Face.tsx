import { View } from "react-native";
import { Image } from "expo-image";
import type { FileRec } from "../api";
import { imageSource, useSource } from "../media/cache";
import { coverOf } from "../places/cover";
import { Icon, makeStyles } from "../ui";

/** A person's portrait in a circle, or the crew pass while there is none. */
export function Face({ f, files, size }: { f: FileRec; files: ReadonlyMap<string, FileRec>; size: number }) {
  const s = useStyles(), cover = coverOf(f, files);
  const { source, away, onError } = useSource(cover ? imageSource(cover.to, size > 100 ? "preview" : "thumbnail") : null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return cover && !away ? <Image source={source} onError={onError} style={round} contentFit="cover" recyclingKey={cover.to} cachePolicy="disk" /> : <View style={[s.none, round]}><Icon name="crew-pass" size={Math.round(size * 0.55)} /></View>;
}
const useStyles = makeStyles((c) => ({ none: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceSunken } }));
