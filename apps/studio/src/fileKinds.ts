import type { IconName, MenuEntry, Slate } from "@openclapper/design";
import { fileType, isBreakdownType, placementError, BREAKDOWN_TYPES, type BreakdownType } from "@openclapper/model";
import type { FileRec } from "./api";
import { appDef, appSlate, extensionOn } from "./apps/registry";


/**
 * How each file type looks in the Studio: its glyph and its colour (the app icon colours: 0 light grey, 1 to 8 categorical, 9 to 13 the extra ones).
 * A type has the colour of the app that opens it (#536, docs/design.md "Icons"); one that no app of its own opens (a collection, a filter, a progression) has its own.
 * Names come from the shared model; a type without an entry here still shows, as a plain file.
 */
const LOOK: Record<string, { glyph: IconName; color: number }> = {
  folder: { glyph: "folder", color: 5 },
  shortcut: { glyph: "shortcut", color: 0 },
  preferences: { glyph: "settings", color: 0 },
  settings: { glyph: "settings", color: 0 },
  device: { glyph: "mobile", color: 9 },
  layout: { glyph: "camera-layout", color: 10 },
  photo: { glyph: "image", color: 4 },
  collection: { glyph: "layers", color: 4 },
  shot: { glyph: "slate", color: 1 },
  filter: { glyph: "filter", color: 8 },
  property: { glyph: "tag", color: 0 },
  naming: { glyph: "edit", color: 0 },
  // Types of later steps, named already by properties and naming patterns.
  sketch: { glyph: "brush", color: 7 },
  // One app opens both; they share Sketch's colour, since every app colour is taken, and are told apart by the glyph.
  composition: { glyph: "composition", color: 7 },
  template: { glyph: "template", color: 7 },
  board: { glyph: "board", color: 13 },
  preset: { glyph: "lens", color: 8 },
  set: { glyph: "home", color: 2 },
  location: { glyph: "location", color: 3 },
  timeline: { glyph: "timeline", color: 6 },
  progression: { glyph: "slideshow", color: 10 },
  shotlist: { glyph: "list", color: 11 },
};
/** The Script app's colour: what a script's breakdown makes has it too, told apart by the glyph. */
const SCRIPT = 14;
const BREAKDOWN_GLYPH: Record<BreakdownType, IconName> = { scene: "scene", character: "character", extra: "crowd", prop: "key", vehicle: "car", costume: "shirt", makeup: "perfume", animal: "paw", sound: "volume", effect: "wand", dressing: "armchair" };
Object.assign(LOOK, { script: { glyph: "script", color: SCRIPT } }, Object.fromEntries(Object.entries(BREAKDOWN_GLYPH).map(([t, glyph]) => [t, { glyph, color: SCRIPT }])));
/** How an extension's file type looks (from its extensions.ts entry). */
export function registerFileLook(type: string, look: { glyph: IconName; color: number }) { LOOK[type] = look; }
/** Something a type's files say of themselves, read from their bodies: a column in lists of that type, a line of its properties. */
export interface TypeFact {
  key: string; label: string; width?: number; numeric?: boolean;
  text: (f: FileRec, files: ReadonlyMap<string, FileRec>) => string;
  /** More of it where there is room (the properties). */
  more?: (f: FileRec) => string;
  /** A search looks at it. */
  found?: boolean;
  sort: (f: FileRec) => string | number | null;
}
const FACTS: Record<string, readonly TypeFact[]> = {};
export function registerTypeFacts(type: string, facts: readonly TypeFact[]) { FACTS[type] = facts; }
export const typeFacts = (type: string): readonly TypeFact[] => FACTS[type] ?? [];
/** What a new file of a type has from the start, read from the files there are: a shot list its location. */
export type Start = (files: readonly FileRec[]) => { refs?: { kind: string; to: string }[] };
const STARTS: Record<string, Start> = {};
export function registerStart(type: string, start: Start) { STARTS[type] = start; }
export const startOf = (type: string): Start | undefined => STARTS[type];
/** Labels of types later steps register, so a property can be attached to them before they exist. */
const LATER: Record<string, [string, string]> = { timeline: ["Timeline", "Timelines"] };

export interface Kind { label: string; plural: string; glyph: IconName; color: number; holds: boolean }

export function kindOf(type: string): Kind {
  const t = fileType(type);
  return { label: t?.label ?? LATER[type]?.[0] ?? type, plural: t?.plural ?? LATER[type]?.[1] ?? type, holds: !!t?.holds, ...(LOOK[type] ?? { glyph: "file" as IconName, color: 0 }) };
}

/** A type a person makes with New. */
export interface Makeable {
  type: string;
  /** Offered only while the project has this extension on. */
  extension?: string;
  /** "named": Enter, once a new one is named, opens it: a sketch is made to be drawn on, a board to be filled. "made": it opens at once and is named in its window, where its day is set too (a shot list). */
  opens?: "named" | "made";
}
const MAKEABLE: Makeable[] = [{ type: "folder" }, { type: "shot" }, { type: "set" }, { type: "location" }, { type: "sketch", opens: "named" }, { type: "composition", opens: "named" }, { type: "template", opens: "named" }, { type: "board", opens: "named" }, { type: "shotlist", opens: "made" }, { type: "timeline" }, { type: "script", opens: "named" }, ...BREAKDOWN_TYPES.map((type) => ({ type }))];
/** An extension's type offered under New (from its extensions.ts entry). */
export function registerMakeable(m: Makeable) { MAKEABLE.push(m); }
/** What can be made in a container (null: the top level): the one list behind every New button and menu (#586), by the server's own rules of place. */
export const makeableIn = (container: FileRec | null, home: boolean): Makeable[] => MAKEABLE.filter((m) => {
  const t = fileType(m.type);
  return !!t && extensionOn(m.extension) && !placementError(t, container && { type: container.type, fixed: container.fixed }, home ? "home" : "project");
});
/** What a New menu holds: the types one makes, those of a script's breakdown one step further in, so the list stays short (docs/design.md, "Menus"). `folderKey`: the key that makes a folder there. */
export function newEntries(list: readonly Makeable[], make: (type: string) => void, folderKey?: string): MenuEntry[] {
  const entry = ({ type }: Makeable): MenuEntry => { const k = kindOf(type), folder = type === "folder"; return { id: `new-${type}`, label: k.label, icon: folder ? "folder-plus" : k.glyph, kbd: folder ? folderKey : undefined, run: () => make(type) }; };
  const own = list.filter((m) => !isBreakdownType(m.type)), made = list.filter((m) => isBreakdownType(m.type));
  return [...own.map(entry), ...(own.length && made.length > 1 ? [{ id: "new-breakdown", label: "Breakdown", icon: "script" as const, items: made.map(entry) }] : made.map(entry))];
}
/** The same in a context menu: "New ›", or "New shot" where there is one type only. */
export const newSubmenu = (entries: MenuEntry[]): MenuEntry[] => (entries.length > 1 ? [{ id: "new", label: "New", icon: "plus", items: entries }]
  : entries.map((e) => (e.separator || e.heading != null ? e : { ...e, label: `New ${e.label.toLowerCase()}` })));
/** Whether a file has a window of its own; one that has none is looked at in Files, by its properties. */
export const hasWindow = (type: string): boolean => !isBreakdownType(type);
/** When a new file of a type opens by itself; undefined: not. */
export const opensWhen = (type: string): Makeable["opens"] => MAKEABLE.find((m) => m.type === type)?.opens;

/** What a shortcut opens: an app, a file of the same root, or nothing any more. */
export type Target = { app: string } | { file: FileRec } | null;
export function targetOf(f: FileRec, files: ReadonlyMap<string, FileRec>): Target {
  if (f.type !== "shortcut") return { file: f };
  const app = f.body?.app;
  if (typeof app === "string") return appDef(app) ? { app } : null;
  const to = f.refs?.find((r) => r.kind === "target")?.to;
  const file = to ? files.get(to) : undefined;
  return file ? { file } : null;
}

const PAGE_GLYPH: Record<string, IconName> = { general: "slate", properties: "tag", naming: "edit", customizations: "sliders", extensions: "extension", appearance: "palette", account: "user", shortcuts: "keyboard" };
/** The fixed folders' own glyphs: a first-class folder like an OS's Desktop, not a padlock; in the system's grey, not a folder's blue (#426). */
const FIXED_GLYPH: Record<string, IconName> = { desktop: "desktop", settings: "settings" };
export const fixedGlyph = (fixed: string): IconName => FIXED_GLYPH[fixed] ?? "folder";

/** A file's icon: plain, in its type's glyph and colour; a fixed folder and a settings page have glyphs of their own. A collection has its type's colour like any file: its own is a dot beside it (#709). */
export function fileSlate(f: FileRec): Slate {
  if (f.fixed && f.type === "folder") return { kind: "file", glyph: fixedGlyph(f.fixed), color: 0 };
  const { glyph, color } = kindOf(f.type);
  if (f.type === "settings") return { kind: "file", glyph: PAGE_GLYPH[(f.body as { page?: string } | undefined)?.page ?? ""] ?? glyph, color };

  return { kind: "file", glyph, color };
}

/** How a file shows as an icon or a row: a shortcut takes the icon of what it opens, an app's striped. */
export function lookOf(f: FileRec, files: ReadonlyMap<string, FileRec>): { slate: Slate; shortcut: boolean; broken: boolean } {
  if (f.type !== "shortcut") return { slate: fileSlate(f), shortcut: false, broken: false };
  const t = targetOf(f, files);
  if (!t) return { slate: fileSlate(f), shortcut: true, broken: true };
  return { slate: "app" in t ? appSlate(t.app) : fileSlate(t.file), shortcut: true, broken: false };
}
