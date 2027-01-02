// Small parts every frame of the board "talking" uses (#744): the glyphs the set lacks (drawn by the board), a person's
// face and a file's icon, a Studio window that fills its frame, the place where the browser or Android draws its own
// box, a page of text and the marks of a default.
import type { ComponentChildren, ComponentType } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { AppIcon, AppWindow, Avatar, Badge, Icon, Link, Menu, cx, typeColor, typeGlyph, type IconName, type MenuItemData } from "@openclapper/design";
import { account, picture, portrait, type Thing } from "./data";
import "./talking.css";

/**
 * Glyphs the set does not have yet, on the 24 grid like the set (Tabler's outlines). Design-system parts take a glyph by
 * its name only, so the board asks for a stand-in among the set's names and `scope` redraws it (by the name the set keeps for the drawing). None of the stand-ins is
 * used for itself on this board.
 */
const DRAW: Record<string, string> = {
  heart: '<path d="M21 14l-3 -3h-7a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1h9a1 1 0 0 1 1 1v10"/><path d="M14 15v2a1 1 0 0 1 -1 1h-7l-3 3v-10a1 1 0 0 1 1 -1h2"/>',
  bookmark: '<path d="M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"/><path d="M16 12v1.5a2.5 2.5 0 0 0 5 0v-1.5a9 9 0 1 0 -5.5 8.28"/>',
  flag: '<path d="M5 9h14"/><path d="M5 15h14"/><path d="M11 4l-4 16"/><path d="M17 4l-4 16"/>',
  pinned: '<path d="M15 7l-6.5 6.5a1.5 1.5 0 0 0 3 3l6.5 -6.5a3 3 0 0 0 -6 -6l-6.5 6.5a4.5 4.5 0 0 0 9 9l6.5 -6.5"/>',
  "color-swatch": '<path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"/><path d="M9 10h.01"/><path d="M15 10h.01"/><path d="M9.5 15a3.5 3.5 0 0 0 5 0"/>',
  crosshair: '<path d="M9 14l-4 -4l4 -4"/><path d="M5 10h11a4 4 0 1 1 0 8h-1"/>',
  "ruler-measure": '<path d="M7 5h6a3.5 3.5 0 0 1 0 7h-6z"/><path d="M13 12h1a3.5 3.5 0 0 1 0 7h-7v-7"/>',
  "focus-centered": '<path d="M11 5h6"/><path d="M7 19h6"/><path d="M14 5l-4 14"/>',
  "grid-3x3": '<path d="M5 12h14"/><path d="M16 6.5a4 2 0 0 0 -4 -1.5h-1a3.5 3.5 0 0 0 0 7h2a3.5 3.5 0 0 1 0 7h-1.5a4 2 0 0 1 -4 -1.5"/>',
  umbrella: '<path d="M7 8l-4 4l4 4"/><path d="M17 8l4 4l-4 4"/><path d="M14 4l-4 16"/>',
  "chart-histogram": '<path d="M6 15h15"/><path d="M21 19h-15"/><path d="M15 11h6"/><path d="M21 7h-6"/><path d="M9 9h1a1 1 0 1 1 -1 1v-2.5a2 2 0 0 1 2 -2"/><path d="M3 9h1a1 1 0 1 1 -1 1v-2.5a2 2 0 0 1 2 -2"/>',
  exposure: '<path d="M11 6h9"/><path d="M11 12h9"/><path d="M12 18h8"/><path d="M4 16a2 2 0 1 1 4 0c0 .591 -.5 1 -1 1.5l-3 2.5h4"/><path d="M6 10v-6l-2 2"/>',
  snowflake: '<path d="M3.5 5.5l1.5 1.5l2.5 -2.5"/><path d="M3.5 11.5l1.5 1.5l2.5 -2.5"/><path d="M3.5 17.5l1.5 1.5l2.5 -2.5"/><path d="M11 6h9"/><path d="M11 12h9"/><path d="M11 18h9"/>',
};
/** The stand-ins by what they are drawn as. `CHAT` is the proposed glyph of the Chat app and of a conversation. */
export const CHAT: IconName = "heart", AT: IconName = "bookmark", HASH: IconName = "flag", CLIP: IconName = "pinned", SMILE: IconName = "swatch", REPLY: IconName = "crosshair";
export const BOLD: IconName = "ruler", ITALIC: IconName = "focus", STRIKE: IconName = "thirds", CODE: IconName = "umbrella", QUOTE: IconName = "histogram", NUMBERS: IconName = "exposure", TICKS: IconName = "snowflake";
/** The glyph of a file's threads: the set's speech bubble, which the sketch's comments have today. */
export const THREADS: IconName = "comment";
/** The colour of Chat: every one of the fifteen is taken, so it shares the shot lists' violet (a default to veto). */
export const CHAT_COLOR = 11;

/** A frame with the board's glyphs drawn wherever a stand-in was asked for, also in what is rendered later; `theme` fixes Sun or Set whatever the board's switch says. */
export const scope = (Inner: ComponentType, theme?: "light" | "dark") => function Scoped() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const redraw = () => {
      for (const svg of el.querySelectorAll<SVGElement>("svg.oc-icon")) {
        const draw = DRAW[svg.dataset.tabler ?? ""];
        if (draw && svg.dataset.tk !== "1") { svg.innerHTML = draw; svg.dataset.tk = "1"; }
      }
    };
    redraw();
    const seen = new MutationObserver(redraw);
    seen.observe(el, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, []);
  return <div ref={ref} className="tk-scope" data-theme={theme}><Inner /></div>;
};

/** An account's face. */
export const Face = ({ id, size = "md" }: { id: string; size?: "sm" | "md" | "lg" }) => { const a = account(id); return <Avatar name={a.name} size={size} src={portrait(a.hue)} />; };
/** A file's icon by its type, with its picture where it has one and there is room for it. */
export function FileArt({ t, size = 16 }: { t: Thing; size?: number }) {
  if (t.hidden) return <span className="tk-art-lock" style={{ width: size, height: size }}><Icon name="lock" size={Math.max(10, size - 6)} /></span>;
  const folder = t.type === "folder";
  return <AppIcon kind={folder ? "folder" : "file"} glyph={folder ? "folder" : typeGlyph(t.type)} color={typeColor(t.type)} size={size}
    picture={t.hue !== undefined && !t.gone && size >= 20 ? <img src={t.type === "person" ? portrait(t.hue) : picture(t.hue)} alt="" /> : undefined} />;
}
/** The Chat app's icon (striped). */
export const ChatIcon = ({ size = 20 }: { size?: number }) => <AppIcon kind="app" glyph={CHAT} color={CHAT_COLOR} size={size} />;

export const Rec = () => <Badge tone="accent" icon="star">Recommended</Badge>;
/** Marks something nobody was asked about: it stands unless the owner says no. */
export const Veto = () => <Badge icon="undo">Default · veto</Badge>;
/** Marks what a later phase of the round adds. */
export const Later = ({ children = "Phase 10" }: { children?: ComponentChildren }) => <Badge icon="clock">{children}</Badge>;
/** A link to what was read, opening beside the board. */
export const Src = ({ href, children }: { href: string; children: ComponentChildren }) => <Link href={href} external>{children}</Link>;
/** A page of text and tables. */
export const Page = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("tk-page", className)}>{children}</div>;
/** A window of the Studio filling its frame. */
export const Win = ({ title, children }: { title: string; children: ComponentChildren }) => <div className="tk-fill"><AppWindow title={title} resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ left: 0, top: 0, right: 0, bottom: 0, minWidth: 0 }}>{children}</AppWindow></div>;
/** A part by itself on the window's ground, with what it shows said above it. */
export function Stage({ children, says, narrow, className }: { children: ComponentChildren; says?: ComponentChildren; narrow?: boolean; className?: string }) {
  return <div className={cx("tk-stage", narrow && "tk-stage--narrow", className)}>{says && <p className="tk-says">{says}</p>}{children}</div>;
}
/** Several parts side by side, each with its caption. */
export const Cols = ({ children, n = 3 }: { children: ComponentChildren; n?: number }) => <div className="tk-cols" style={{ "--tk-cols": n }}>{children}</div>;
export const Col = ({ title, children, pick }: { title: ComponentChildren; children: ComponentChildren; pick?: boolean }) => <section className={cx("tk-col", pick && "is-pick")}><h4>{title}{pick && <Rec />}</h4>{children}</section>;
/** A menu drawn where it would open, as it would be at one moment. */
export function Over({ x, y, right, bottom, items, children, className }: { x?: number; y?: number; right?: number; bottom?: number; items?: MenuItemData[]; children?: ComponentChildren; className?: string }) {
  return <div className={cx("tk-over", className)} style={{ left: x, top: y, right, bottom }}>{items && <Menu items={items} />}{children}</div>;
}
export const sep = { separator: true } as MenuItemData;
export const head = (heading: string) => ({ heading }) as MenuItemData;

/**
 * Where the browser, the system or Android draws its own box. What it looks like is theirs, so the board only marks the
 * place and says what stands there.
 */
export function Platform({ by, children, icon = "bell", className }: { by: string; children: ComponentChildren; icon?: IconName; className?: string }) {
  return <div className={cx("tk-platform", className)} role="img" aria-label={by}><Icon name={icon} size={20} /><div><strong>{by}</strong>{children}<small>Drawn by it, not by OpenClapper</small></div></div>;
}
/** Android's keyboard, as the room it takes. */
export const Keyboard = () => <div className="tk-keys" role="img" aria-label="Android's keyboard"><Icon name="keyboard" size={24} /><span>Android's keyboard</span></div>;
