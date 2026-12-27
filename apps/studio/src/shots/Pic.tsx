// A picture as the shot window shows it (docs/features/shots.md), always whole. Fills the nearest box with
// `container-type: size` (.sh-box); every thumbnail uses it, so a picture looks the same everywhere.
import { AppIcon, Icon, cx } from "@openclapper/design";
import { fileSlate } from "../fileKinds";
import type { Seen } from "./picture";

export function Pic({ seen, lazy }: { seen: Seen; /** Loaded when it comes into view (rows of a list). */ lazy?: boolean }) {
  const { file, src } = seen;
  if (seen.missing) return <span className="sh-pic sh-pic--none"><Icon name="warning" size={20} /></span>;
  if (!src) return <span className="sh-pic sh-pic--none">{file && <AppIcon {...fileSlate(file)} size={40} />}</span>;
  return <span className={cx("sh-pic", seen.clear && "is-clear")} style={{ "--a": seen.aspect }}><img src={src} alt="" draggable={false} loading={lazy ? "lazy" : undefined} /></span>;
}
