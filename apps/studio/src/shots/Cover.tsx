// The picture that stands for a shot, a set or a location in lists (docs/features/shots.md, "The thumbnail"): the
// first photo, canvas or progression of its content; a progression through its first item and its default frame.
import { cx } from "@openclapper/design";
import type { PresetBody } from "@openclapper/model";
import { renderUrl, type FileRec } from "../api";
import { Pic } from "./Pic";
import { see, type Seen } from "./picture";
import { coverOf as cover } from "./progression";

/** The file and frame a shot, set or location is shown by; null when it has no picture. */
export function coverOf(f: FileRec, files: ReadonlyMap<string, FileRec>) {
  const c = cover(f, files);
  return c && { to: c.ref.to, ref: c.ref, def: c.def, progression: c.progression };
}

/** The same picture from its thumbnail, for a list of many small ones; a canvas seen through another frame than its picture has none. */
function small(s: Seen): Seen {
  const f = s.file;
  // A photo, or a canvas never saved, which shows its base photo; the thumbnail is the first image that arrives.
  if (s.src?.endsWith("size=preview")) return { ...s, src: s.src.replace("size=preview", "size=thumbnail") };
  if (f?.type !== "canvas" || !f.updated_at || f.updated_at === f.created_at || s.source === "own" || s.source === "default") return s;
  // A canvas's thumbnail is cut to its picture already.
  return { ...s, src: renderUrl(f, "thumbnail"), aspect: s.rect ? (s.rect.w * s.aspect) / s.rect.h : s.aspect, rect: undefined, inner: null };
}

interface Drawn { files: ReadonlyMap<string, FileRec>; presets: ReadonlyMap<string, PresetBody>; /** Fills its box, cut at the sides, instead of fitting into it (a row's slate). */ fill?: boolean }
const Art = ({ seen, fill }: { seen: Seen; fill?: boolean }) => <span className={cx("sh-box sh-cover", fill && "sh-cover--fill")}><Pic seen={fill ? small(seen) : seen} lazy={fill} /></span>;

/** The cover of a shot, set or location, through its frame. */
export function CoverArt({ f, fill, ...ctx }: Drawn & { f: FileRec }) {
  const c = coverOf(f, ctx.files);
  return c && <Art seen={see(c.ref, ctx, c.def)} fill={fill} />;
}

/** One frame of a canvas. */
export function FrameArt({ to, frame, fill, ...ctx }: Drawn & { to: string; frame: string }) {
  return <Art seen={see({ to, frame }, ctx)} fill={fill} />;
}
