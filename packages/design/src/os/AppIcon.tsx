import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { FOLDER_SHAPE, glyphOn, type IconName } from "../core/glyphs";
import { cx } from "../util";

/** What a slate shows, as one value to hand on (AppFrame's `slate`). */
export interface Slate {
  /** An app's stick is striped, a file's plain, at every size (#536, docs/design.md "Icons"); a folder is a folder in its colour (#746). Required, so every use says which it is. */
  kind: "app" | "file" | "folder";
  /** On a folder only a fixed one's shows: with `folder` it is the plain folder of one's own (`folderLook`). */
  glyph: IconName;
  color: number;
  /** A stick colour of its own, any CSS colour; wins over `color`. No file has one: a collection's colour is a dot beside its icon (#709). */
  stick?: string;
}

/** App, file and folder icon, the same in both themes. Striped clapperboard = an app, plain = a file, a folder in the type's colour with its glyph = a default folder, without one = a folder of one's own. */
export interface AppIconProps extends Omit<JSX.HTMLAttributes<HTMLSpanElement>, "color" | "size" | "label" | "style"> {
  kind: Slate["kind"];
  /** UI glyph name, drawn on the board. */
  glyph?: IconName;
  /**
   * The clapstick's colour: 0 light grey, 1 to 8 the categorical hues, 9 green, 10 cyan, 11 violet, 12 dark grey, 13 yellow,
   * so every app can have its own (#426) on one tile drawing.
   */
  color?: number;
  stick?: string;
  /**
   * The file's picture (an `<img>`, or anything that fills its box), on the board in place of the glyph (#578): the
   * tile is then the stick and the picture, nothing around it. Below 20 px it is noise, so the glyph stays.
   */
  picture?: ComponentChildren;
  /** 16 to 64 px. */
  size?: number;
  /** Extension that is not enabled. */
  off?: boolean;
  label?: string;
  style?: JSX.CSSProperties;
}

// The tile on a 32-unit grid: the board, the clapstick across its top (9 units) and the stick's stripes.
const TILE = "M7 0h18a7 7 0 0 1 7 7v18a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7V7a7 7 0 0 1 7-7z";
const STICK = "M0 9V7a7 7 0 0 1 7-7h18a7 7 0 0 1 7 7v2z";
const STRIPES = "M7 0h4.5l-3 9H4zM14.5 0H19l-3 9h-4.5zM22 0h4.5l-3 9H19z";
// Below 24 px three stripes turn to mush: two wider ones.
const STRIPES_SMALL = "M8 0h6.5l-3 9H5zM20.5 0H27l-3 9h-6.5z";

export function AppIcon({ kind, glyph = "window", color = 0, stick, size = 32, picture, off, label, className, style, ...rest }: AppIconProps) {
  // A picture that cannot be loaded (a sketch not rendered yet) leaves the plain slate; it stays mounted, so one that loads later shows.
  const [failed, setFailed] = useState(false);
  const a11y = { role: label ? ("img" as const) : undefined, "aria-label": label };
  if (off) {
    return (
      <span {...a11y} className={cx("oc-appicon", "is-off", className)} style={{ width: size, height: size, ...style }} {...rest}>
        <Icon name={glyph} size={size <= 16 ? 12 : 2 * Math.round((size * 0.55) / 2)} />
      </span>
    );
  }
  const c = color >= 0 && color <= 14 ? Math.round(color) : 0;
  const tint = { "--oc-stick": stick ?? `var(--app-${c})` };
  if (kind === "folder") {
    const g = glyphOn(size, (size * FOLDER_SHAPE.top) / 32, (size * FOLDER_SHAPE.bottom) / 32, 0.5);
    return (
      <span {...a11y} className={cx("oc-appicon", "oc-appicon--folder", className)} style={{ width: size, height: size, ...tint, ...style }} {...rest}>
        <svg className="oc-appicon__tile" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
          <path className="oc-appicon__back" d={FOLDER_SHAPE.back} />
          <path d={FOLDER_SHAPE.front} fill="var(--oc-stick)" stroke="var(--app-rim)" stroke-width={32 / size} />
        </svg>
        {glyph !== "folder" && <Icon className="oc-appicon__glyph" name={glyph} size={g.size} style={{ left: g.left, top: g.top }} />}
      </span>
    );
  }
  // The glyph takes about 53 % of the tile and sits in the middle of the board below the stick.
  const bar = (size * 9) / 32, { size: g, left, top } = glyphOn(size, bar, size, 0.53);
  // The stick ends on a whole pixel, so no line of the ground shows between it and the picture.
  const cut = Math.round(bar);
  const pictured = !!picture && size >= 20, plain = !pictured || failed;
  return (
    <span {...a11y} className={cx("oc-appicon", pictured && "oc-appicon--picture", className)} style={{ width: size, height: size, borderRadius: pictured ? (size * 7) / 32 : undefined, ...tint, ...style }} {...rest}>
      {pictured && !failed && <span className="oc-appicon__stick" style={{ height: cut }} />}
      {pictured && <span className="oc-appicon__picture" style={{ top: cut, visibility: failed ? "hidden" : undefined }} onErrorCapture={() => setFailed(true)} onLoadCapture={() => setFailed(false)}>{picture}</span>}
      {plain && <svg className="oc-appicon__tile" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path d={TILE} fill="var(--app-body)" />
        <path d={STICK} fill="var(--oc-stick)" />
        {kind === "app" && <path d={size >= 24 ? STRIPES : STRIPES_SMALL} fill="var(--app-body)" />}
        <rect x={16 / size} y={16 / size} width={32 - 32 / size} height={32 - 32 / size} rx={7 - 16 / size} fill="none" stroke="var(--app-rim)" stroke-width={32 / size} />
      </svg>}
      {plain && <Icon className="oc-appicon__glyph" name={glyph} size={g} style={{ left, top }} />}
    </span>
  );
}
