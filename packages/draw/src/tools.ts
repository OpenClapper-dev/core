// The drawing tools every surface has, in the order they are offered, and what the module's keys do. The keys
// themselves are the app's (its shortcut table): a surface binds `draw.keys` to them and says what they are called.
import type { IconName } from "@openclapper/design";
import type { ObjKind } from "@openclapper/model";
import { LABELS } from "./make.ts";
import type { MenuKey } from "./menu.ts";
import { firstLine } from "./text.ts";

export type DrawTool = "select" | "scale" | "pen" | "eraser" | "line" | "arrow" | "rect" | "ellipse" | "text" | "stencil";
export interface ToolDef { id: string; icon: IconName; label: string }
export const TOOLS: readonly (ToolDef & { id: DrawTool })[] = [
  { id: "select", icon: "cursor", label: "Move" }, { id: "scale", icon: "expand", label: "Scale" }, { id: "pen", icon: "pencil", label: "Pen" }, { id: "eraser", icon: "eraser", label: "Eraser" }, { id: "line", icon: "line-tool", label: "Line" }, { id: "arrow", icon: "arrow-up-right", label: "Arrow" },
  { id: "rect", icon: "square", label: "Rectangle" }, { id: "ellipse", icon: "circle", label: "Ellipse" }, { id: "text", icon: "text", label: "Text" }, { id: "stencil", icon: "stencil", label: "Stencil" },
];
export const ICONS: Record<ObjKind, IconName> = { pen: "pencil", line: "line-tool", arrow: "arrow-up-right", rect: "square", ellipse: "circle", text: "text", stencil: "stencil", picture: "image", group: "group" };
/** An object's icon: a stencil shows itself. */
export const iconOf = (o: { kind: ObjKind; icon?: string }): IconName => (o.kind === "stencil" && o.icon ? (o.icon as IconName) : ICONS[o.kind]);
export const labelOf = (o: { kind: ObjKind }) => LABELS[o.kind];
/** What an object is called in Layers and in a hint: a text by its first line (#588), anything else by its name. */
export const nameOf = (o: { kind: ObjKind; name: string; text?: string }) => (o.kind === "text" ? firstLine(o.text ?? "") : o.name) || labelOf(o);
export const STENCILS: readonly IconName[] = ["camera", "video", "light-fixture", "bulb", "sun", "moon", "user", "users", "flag", "microphone", "drone", "slate", "practical", "battery", "plug", "antenna", "pin", "building", "trees", "mountain", "wind", "cloud", "umbrella", "star", "lock", "eye"];

/** What the module does on a key. */
export type DrawCommand = MenuKey | "clear" | "type" | "nudge";
/** What a hint names the key of: a command, or something held during a drag. */
export type DrawHint = MenuKey | "noSnap" | "turnSteps";
