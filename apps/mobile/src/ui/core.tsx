/** Base pieces every other component uses: layout measuring, the glyphs, the mark, labels and hints. */
import { useEffect, useMemo, useState, type ReactNode, type RefObject } from "react";
import { Image, Keyboard, Text, type LayoutChangeEvent, type TextStyle, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { FOLDER_SHAPE, contentFolderLook, folderLook, GLYPHS, type IconName } from "@openclapper/design/glyphs";
import { TOKENS } from "@openclapper/design/tokens";
import { matchRanges } from "@openclapper/model";
import { FONT, SIZE, useTheme } from "./theme";
import { useStyles } from "./styles";

/** Made with the app icons (#249): a white silhouette that Mark tints. */
const MARK = require("../../assets/mark.png");

/** Measured size of a view: `const [box, onLayout] = useLayoutSize()`; zero until the first layout. */
export function useLayoutSize(): [{ width: number; height: number }, (e: LayoutChangeEvent) => void] {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((b) => (Math.abs(b.width - width) < 0.5 && Math.abs(b.height - height) < 0.5 ? b : { width, height }));
  };
  return [box, onLayout];
}

/**
 * How much of a view the keyboard covers, in dp, for a padding at its foot. The app draws edge to edge, so Android
 * does not make the window smaller for the keyboard; what a view covers itself (the tab bar) is not counted twice.
 */
export function useKeyboardOver(ref: RefObject<View | null>): number {
  const [over, setOver] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => ref.current?.measureInWindow((_x, y, _w, h) => setOver(h ? Math.max(0, y + h - e.endCoordinates.screenY) : 0)));
    const hide = Keyboard.addListener("keyboardDidHide", () => setOver(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return over;
}

export type { IconName };

/**
 * A glyph of the design system (Tabler outline plus the film glyphs, packages/design glyphs.ts), the
 * same set and names as the Studio. The stroke follows the size as there: about 1.75 at 24 dp.
 */
export function Icon({ name, size = SIZE.icon, color }: { name: IconName; size?: number; color?: string }) {
  const { c } = useTheme();
  const sw = size <= 16 ? 2 : size <= 24 ? 1.75 : 1.5;
  const xml = useMemo(() => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[name][1]}</svg>`, [name, sw]);
  return <SvgXml xml={xml} width={size} height={size} color={color ?? c.text} />;
}

/** A colour with so much of it over another (both #rrggbb), as CSS's color-mix in srgb. */
const mixed = (a: string, b: string, share: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * share + parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
/**
 * A folder's icon, the Studio's (docs/design.md, "Icons"; #746): a fixed one in its type's colour with the type's glyph, a
 * folder of one's own plain and blue. `fixed` is the file's. `of`: the type of the file whose content it is a folder of (#774): plain, in that type's colour.
 */
export function FolderIcon({ fixed = null, of, size = 32 }: { fixed?: string | null; of?: string; size?: number }) {
  const xml = useMemo(() => {
    const { glyph, color } = of ? contentFolderLook(of) : folderLook(fixed), tint = (TOKENS.FIXED as Record<string, string>)[`app${color}`], dark = TOKENS.FIXED.appBody;
    const drawn = glyph === "folder" ? "" : `<g transform="translate(8 ${(FOLDER_SHAPE.top + FOLDER_SHAPE.bottom) / 2 - 8}) scale(${16 / 24})" fill="none" stroke="${dark}" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[glyph][1]}</g>`;
    return `<svg viewBox="0 0 32 32"><path d="${FOLDER_SHAPE.back}" fill="${mixed(tint, dark, FOLDER_SHAPE.shade)}"/><path d="${FOLDER_SHAPE.front}" fill="${tint}"/>${drawn}</svg>`;
  }, [fixed, of]);
  return <SvgXml xml={xml} width={size} height={size} />;
}

/**
 * The mark (same geometry as the phone app icon, #249): the slate corner with the phone glyph cut
 * out, as a white silhouette (assets/mark.png, made with the icons) tinted with the text colour, so
 * the background shows through the glyph in both themes. An image because Views cannot draw the
 * slanted stripes or punch the glyph out.
 */
export function Mark({ size = 28 }: { size?: number }) {
  const { c } = useTheme();
  return <Image source={MARK} style={{ width: size, height: size, tintColor: c.text }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />;
}

/**
 * A text with what a search found in it marked, inside a `Text`: the Studio's Highlight, by the same rule and in the
 * look the account chose there. Every list filtered by typing draws its names with it (docs/design.md, "Search").
 */
export function Highlight({ text, query = "" }: { text: string; query?: string }) {
  const { c, searchMark } = useTheme();
  const found = matchRanges(text, query);
  if (!found.length) return <>{text}</>;
  // The line keeps the match visible on a chosen row, whose ground is the tint itself. Android draws it in the text's colour.
  const look: TextStyle = searchMark === "amber" ? { backgroundColor: c.match, color: c.onMatch }
    : { backgroundColor: c.accentTint, color: c.text, fontFamily: FONT.bold, textDecorationLine: "underline", textDecorationColor: c.accent };
  const out: ReactNode[] = [];
  let at = 0;
  for (const [a, b] of found) {
    if (a > at) out.push(text.slice(at, a));
    out.push(<Text key={a} style={look}>{text.slice(a, b)}</Text>);
    at = b;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

/** Uppercase section label (13 dp caps). */
export function SectionLabel({ children, color }: { children: ReactNode; color?: string }) {
  const s = useStyles();
  return <Text style={[s.section, color ? { color } : null]}>{children}</Text>;
}

export function Hint({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.hint}>{children}</Text>;
}

/** A word on a file or a row: what state it is in, always with an icon. */
export function Tag({ icon, label, tone = "neutral" }: { icon: IconName; label: string; tone?: "neutral" | "accent" | "ok" | "warn" }) {
  const s = useStyles(), { c } = useTheme();
  const look = { neutral: [c.surface, c.border, c.text], accent: [c.accentTint, c.accent, c.text], ok: [c.okTint, c.ok, c.text], warn: [c.warnTint, c.warn, c.text] }[tone];
  return <View style={[s.tag, { backgroundColor: look[0], borderColor: look[1] }]}><Icon name={icon} size={14} color={look[2]} /><Text style={[s.tagText, { color: look[2] }]}>{label}</Text></View>;
}

/** Overline heading above a group of rows, padded to sit between full-width rows (16 / 20 / 8). */
export function SectionHeading({ children }: { children: ReactNode }) {
  const s = useStyles();
  return <Text style={s.sectionHeading}>{children}</Text>;
}
