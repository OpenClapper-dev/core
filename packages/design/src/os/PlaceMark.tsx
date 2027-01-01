import type { IconName } from "../core/glyphs";
import { Icon } from "../core/Icon";
import { cx } from "../util";

/** A small round mark that says where something comes from: the house on what is from one's Home while one is in a project. */
export interface PlaceMarkProps { icon: IconName; label?: string; size?: number; className?: string }
export const PlaceMark = ({ icon, label, size = 14, className }: PlaceMarkProps) => (
  <span className={cx("oc-placemark", className)} style={{ width: size, height: size }} role={label ? "img" : undefined} aria-label={label} title={label}><Icon name={icon} size={Math.max(8, size - 5)} stroke={2.5} /></span>
);
