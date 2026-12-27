// The picture that stands for a shot, a set or a location in lists (docs/features/shots.md, "The thumbnail"), and for a
// progression or a timeline: the stage at its start.
import { cx } from "@openclapper/design";
import type { FileRec } from "../api";
import { Pic } from "./Pic";
import { see, small } from "./picture";
import { coverOf } from "./progression";

/** The cover of a shot, set or location. `fill`: it fills its box, cut at the sides, instead of fitting into it (a row's slate). */
export function CoverArt({ f, files, fill }: { f: FileRec; files: ReadonlyMap<string, FileRec>; fill?: boolean }) {
  const c = coverOf(f, files);
  if (!c) return null;
  const seen = see(c.to, files);
  return <span className={cx("sh-box sh-cover", fill && "sh-cover--fill")}><Pic seen={fill ? small(seen) : seen} lazy={fill} /></span>;
}
