// The picture that stands for a shot, a set or a location in lists (docs/features/shots.md, "The thumbnail"): the
// first photo, sketch or progression of its content; a progression through its first item.
import { cx } from "@openclapper/design";
import { renderUrl, type FileRec } from "../api";
import { Pic } from "./Pic";
import { see, type Seen } from "./picture";
import { coverOf } from "./progression";

/** The same picture from its thumbnail, for a list of many small ones. */
function small(s: Seen): Seen {
  // A photo, or a sketch never saved, which shows its base photo; the thumbnail is the first image that arrives.
  if (s.src?.endsWith("size=preview")) return { ...s, src: s.src.replace("size=preview", "size=thumbnail") };
  return s.file?.type === "sketch" && s.file.rendered ? { ...s, src: renderUrl(s.file, "thumbnail") } : s;
}

/** The cover of a shot, set or location. `fill`: it fills its box, cut at the sides, instead of fitting into it (a row's slate). */
export function CoverArt({ f, files, fill }: { f: FileRec; files: ReadonlyMap<string, FileRec>; fill?: boolean }) {
  const c = coverOf(f, files);
  if (!c) return null;
  const seen = see(c.to, files);
  return <span className={cx("sh-box sh-cover", fill && "sh-cover--fill")}><Pic seen={fill ? small(seen) : seen} lazy={fill} /></span>;
}
