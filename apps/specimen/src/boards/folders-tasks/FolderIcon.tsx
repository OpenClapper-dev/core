// Candidates for a default folder's icon (#746): a folder that carries its type's glyph and colour, in the language of
// the slates (`AppIcon`: a dark board, the colour on top, the glyph on the board). B was chosen and is drawn by the design
// system (`AppIcon` with `kind="folder"`); the others stay for as long as the board does.
import { AppIcon, Icon, cx, type IconName } from "@openclapper/design";
import "./folders-tasks.css";

/** a: the slate as a folder, its stick the tab · b: a folder in the type's colour · c: an ordinary folder with a badge · d: the type's sheet in a folder. */
export type Design = "a" | "b" | "c" | "d";
export const DESIGNS: Design[] = ["a", "b", "c", "d"];
export const ABOUT: Record<Design, { name: string; why: string }> = {
  a: { name: "A · The slate as a folder", why: "The board of every icon, cut as a folder: the colour is the tab and the band behind, the glyph stands on the front as on a slate. One family with apps and files; at 16 px only the notch tells it from a file of the type." },
  b: { name: "B · A folder in the type’s colour", why: "The whole folder has the colour, the glyph is dark on it. No other icon in a list is coloured all over, so it is told from a file, an app and an ordinary folder at 16 px too. Nearest to the folders of an OS." },
  c: { name: "C · An ordinary folder with a badge", why: "Today's folder and the type on a round badge at its corner. Says folder first; the badge is 8 px in a tree and the blue is the same on every row." },
  d: { name: "D · The type's sheet in a folder", why: "A grey folder with a sheet in the type's colour in it, the glyph on the front. Says “holds these”; two colours more on each icon." },
};

// The folder on the 32 grid of the slates: a tab and the back behind it, the front over both.
const BACK = "M0 6a4 4 0 0 1 4-4h7.6a3 3 0 0 1 2.3 1.1L16.3 6H28a4 4 0 0 1 4 4v6H0z";
const FRONT = "M0 12.5A3.5 3.5 0 0 1 3.5 9h25a3.5 3.5 0 0 1 3.5 3.5V26a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5z";
const SHEET = "M5 7.5A2.5 2.5 0 0 1 7.5 5h17A2.5 2.5 0 0 1 27 7.5V16H5z";

export interface FolderIconProps { design: Design; glyph?: IconName; color?: number; size?: number; className?: string; shortcut?: boolean }

/** A default folder's icon in one of the candidate designs. Without a glyph: the plain folder of that design. */
export function FolderIcon({ design, glyph, color = 5, size = 32, className, shortcut }: FolderIconProps) {
  const arrow = shortcut && <span className="ft-link" style={{ width: Math.max(8, Math.round(size * 0.34)), height: Math.max(8, Math.round(size * 0.34)) }}><Icon name="shortcut" size={Math.max(6, Math.round(size * 0.26))} /></span>;
  if (design === "b") return <span className={cx("ft-folder", className)} style={{ width: size, height: size }}><AppIcon kind="folder" glyph={glyph ?? "folder"} color={color} size={size} />{arrow}</span>;
  if (design === "c") {
    const b = Math.max(9, 2 * Math.round(size * 0.25)), g = Math.max(7, b - (size >= 32 ? 6 : size >= 24 ? 4 : 2));
    return (
      <span className={cx("ft-folder", className)} style={{ width: size, height: size }}>
        <AppIcon kind="file" glyph="folder" color={5} size={size} />
        {glyph && <span className="ft-folder__badge" style={{ width: b, height: b, "--oc-stick": `var(--app-${color})` }}><Icon name={glyph} size={g} stroke={g <= 8 ? 3 : 2.5} /></span>}
        {arrow}
      </span>
    );
  }
  // The glyph as on a slate: about half the icon, in the middle of the front, on whole pixels.
  const g = size <= 16 ? 10 : size <= 20 ? 12 : (() => { const e = 2 * Math.round((size * 0.5) / 2); return (size - e) % 2 === 0 ? e : e - 1; })();
  const frontTop = (size * 9) / 32, frontEnd = (size * 31) / 32;
  const top = Math.round(frontTop + (frontEnd - frontTop - g) / 2);
  return (
    <span className={cx("ft-folder", `ft-folder--${design}`, className)} style={{ width: size, height: size, "--oc-stick": `var(--app-${color})` }}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path className="ft-folder__back" d={BACK} />
        {design === "d" && <path className="ft-folder__sheet" d={SHEET} />}
        <path className="ft-folder__front" d={FRONT} />
        <path d={FRONT} fill="none" stroke="var(--app-rim)" stroke-width={32 / size} />
      </svg>
      {glyph && <Icon className="ft-folder__glyph" name={glyph} size={g} style={{ left: (size - g) / 2, top }} />}
      {arrow}
    </span>
  );
}
