// Small parts every frame of the board uses: the icons of the fake files and of a content folder, a Studio window
// filling its frame, a page of text, what follows the pointer in a drag, and the marks of a default.
import type { ComponentChildren, ComponentType } from "preact";
import { AppIcon, AppWindow, Badge, DragCard, DragLabel, Icon, TYPE_GLYPHS, cx, folderLook, typeColor } from "@openclapper/design";
import { useParam } from "../../board";
import { pic, type Fake } from "./data";
import "@studio/board/board.css";
import "./content-folders.css";

/** How a content folder is drawn, kept in the link (`?folder=blue`): in its file's colour, or in the blue of one's own folders. */
export const LOOKS = { owner: "Its file's colour, plain", blue: "The folders' blue, like one's own" } as const;
export type Look = keyof typeof LOOKS;
export function useLook(): { value: Look; pick: (v: string) => void } {
  const [v, pick] = useParam("folder", "owner");
  return { value: v in LOOKS ? (v as Look) : "owner", pick };
}
/** A folder in a file's content: the folder's shape without a glyph, in the colour of the file it belongs to. */
export function ContentFolder({ owner = "prop", size = 20, look }: { owner?: string; size?: number; look?: Look }) {
  const chosen = useLook().value;
  return <AppIcon kind="folder" glyph="folder" color={(look ?? chosen) === "owner" ? typeColor(owner) : typeColor("folder")} size={size} />;
}
/** A folder of the project: one's own (plain blue), or a default one by the type whose files start in it. */
export const ProjectFolder = ({ fixed, size = 20 }: { fixed?: string; size?: number }) => { const { glyph, color } = folderLook(fixed); return <AppIcon kind="folder" glyph={glyph} color={color} size={size} />; };
/** A fake file's icon: the slate of its type, with its picture where it has one. */
export const FileArt = ({ f, size = 24 }: { f: Pick<Fake, "type" | "hue">; size?: number }) => <AppIcon kind="file" glyph={TYPE_GLYPHS[f.type]} color={typeColor(f.type)} size={size} picture={f.hue === undefined ? undefined : <img src={pic(f.hue)} alt="" />} />;
/** The same with the arrow of a shortcut at its lower left. */
export const ShortcutArt = ({ f, size = 24 }: { f: Pick<Fake, "type" | "hue">; size?: number }) => <span className="cf-shortcut"><FileArt f={f} size={size} /><Icon name="shortcut" size={Math.round(size / 2)} /></span>;

export const Rec = () => <Badge tone="accent" icon="star">Recommended</Badge>;
/** Marks something nobody was asked about: it stands unless the owner says no. */
export const Veto = () => <Badge icon="undo">Default · veto</Badge>;
/** A window of the Studio filling its frame. */
export const Win = ({ title, children }: { title: string; children: ComponentChildren }) => <div className="cf-fill"><AppWindow title={title} resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ left: 0, top: 0, right: 0, bottom: 0, minWidth: 0 }}>{children}</AppWindow></div>;
/** A page of text and tables. */
export const Page = ({ children, className }: { children: ComponentChildren; className?: string }) => <div className={cx("cf-page", className)}>{children}</div>;
/** The same frame in the other theme, whatever the board's switch says. */
export const themed = (Inner: ComponentType, theme: "light" | "dark") => function Themed() { return <div className="cf-themed" data-theme={theme}><Inner /></div>; };
/** What follows the pointer in a drag, standing still: the card and under it what a drop here does (null: "Not here"). */
export const Carried = ({ icon, name, count, says, x, y }: { icon: ComponentChildren; name: string; count?: number; says: string | null; x?: number; y?: number }) => (
  <span className={cx("cf-carried", x !== undefined && "is-placed")} style={x === undefined ? undefined : { left: x, top: y }}>{x !== undefined && <Icon className="cf-carried__pointer" name="cursor" size={16} />}<DragCard icon={icon} name={name} count={count} /><DragLabel says={says} /></span>
);
/** Toasts at the lower right of what they stand in. */
export const Toasts = ({ children }: { children: ComponentChildren }) => <div className="oc-toast-stack cf-toasts">{children}</div>;
