// Small parts every frame of the Home board uses: the glyph of Home (the board's one switch), the mark "from your
// Home", a page of text, a recommended variant's frame, something drawn over a frame at one moment.
import type { ComponentChildren, ComponentType } from "preact";
import { AppIcon, Badge, Icon, Menu, cx, type IconName, type MenuItemData } from "@openclapper/design";
import { useParam } from "../../board";
import type { Def } from "../folders-tasks/data";
import { FolderIcon } from "../folders-tasks/FolderIcon";
import { FILE_LOOK, type AppInfo } from "./data";
import "./home.css";

/**
 * Home's glyph, kept in the link (`?glyph=person`): the house, or the person Files draws the home's tree with today.
 * The house is the Set's glyph today (`TYPE_GLYPHS.set`): while Home has it, the board draws a set with the building.
 */
export function useGlyph(): { home: IconName; set: IconName; value: string; pick: (v: string) => void } {
  const [v, pick] = useParam("glyph", "house");
  return v === "person" ? { home: "user", set: "home", value: "person", pick } : { home: "home", set: "building", value: "house", pick };
}
/** An app's or type's glyph as the board draws it: the set's gives way while Home has the house. */
export function useGlyphOf(): (g: IconName, id?: string) => IconName {
  const { set } = useGlyph();
  return (g, id) => (id === "set" ? set : g);
}
export function HomeGlyph({ size = 16 }: { size?: number }) { return <Icon name={useGlyph().home} size={size} />; }
/** The mark of what is the account's while one is in a project: Home's glyph in a round badge. */
export function HomeMark({ size = 14, className }: { size?: number; className?: string }) {
  const { home } = useGlyph();
  return <span className={cx("hm-mark", className)} style={{ width: size, height: size }} title="From your Home"><Icon name={home} size={Math.max(8, size - 5)} stroke={2.5} /></span>;
}
/** "From your Home", as the chip a window or a row carries. */
export function FromHome({ children = "From your Home" }: { children?: ComponentChildren }) { return <span className="hm-from"><HomeMark />{children}</span>; }

/** An app's icon, with the mark when a project offers it from Home. */
export function AppArt({ a, size = 32, from, off }: { a: Pick<AppInfo, "id" | "glyph" | "color">; size?: number; from?: boolean; off?: boolean }) {
  const glyph = useGlyphOf();
  return <span className="hm-art"><AppIcon kind="app" glyph={glyph(a.glyph, a.id)} color={a.color} size={size} off={off} />{from && <HomeMark size={Math.max(12, Math.round(size * 0.44))} className="hm-art__mark" />}</span>;
}
/** A file's icon by its type. */
export function FileArt({ type, size = 20 }: { type: string; size?: number }) {
  const glyph = useGlyphOf(), [g, c] = FILE_LOOK[type] ?? ["file", 0];
  return <AppIcon kind="file" glyph={glyph(g, type)} color={c} size={size} />;
}
/** A default folder's icon: candidate B of #746 as the stand-in (the design is not chosen yet). */
export function DefFolder({ def, size = 20 }: { def: Pick<Def, "glyph" | "color" | "type">; size?: number }) {
  const glyph = useGlyphOf();
  return <FolderIcon design="b" glyph={glyph(def.glyph, def.type)} color={def.color} size={size} />;
}
/** A folder one made. */
export const OwnFolder = ({ size = 20 }: { size?: number }) => <FolderIcon design="b" color={5} size={size} />;

export const Rec = () => <Badge tone="accent" icon="star">Recommended</Badge>;
export const Later = ({ children = "Later" }: { children?: ComponentChildren }) => <Badge icon="clock">{children}</Badge>;
/** A page of text and tables. */
export const Page = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("hm-page", className)}>{children}</div>;
/** One of several variants side by side; the recommended one has the accent's frame. */
export function Variant({ title, pick, small, children, says }: { title: ComponentChildren; pick?: boolean; small?: boolean; children: ComponentChildren; says?: ComponentChildren }) {
  return <section className={cx("hm-variant", pick && "is-pick", small && "hm-variant--small")}><h4>{title}{pick && <Rec />}</h4>{says && <p>{says}</p>}<div className="hm-variant__body">{children}</div></section>;
}
/** A menu drawn where it would open, as it would be at one moment. */
export function Over({ x, y, right, bottom, items, cursor, children }: { x?: number; y?: number; right?: number; bottom?: number; items?: MenuItemData[]; cursor?: string; children?: ComponentChildren }) {
  return <div className="hm-over" style={{ left: x, top: y, right, bottom }}>{items && <Menu items={items} cursor={cursor} />}{children}</div>;
}
/** The same frame in the other theme, whatever the board's switch says. */
export const themed = (Inner: ComponentType, theme: "light" | "dark") => function Themed() { return <div className="hm-themed" data-theme={theme}><Inner /></div>; };
/** Sun and Set side by side. */
export const both = (Inner: ComponentType) => function Both() { return <div className="hm-halves"><div data-theme="light"><Inner /></div><div data-theme="dark"><Inner /></div></div>; };
export const sep = { separator: true } as MenuItemData;
export const head = (heading: string) => ({ heading }) as MenuItemData;
