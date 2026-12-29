// Today's glyph of every app and file type on both clients, written out for the boards: the Studio's tables reach its
// store on import (`fileKinds.ts`, `apps/registry.ts`), and the phone's are React Native. Copied on 2026-12-29 from
// `apps/studio/src/fileKinds.ts` (LOOK, BREAKDOWN_GLYPH), `apps/studio/src/apps/registry.ts`, `apps/studio/src/ext/*/index.ts`,
// `apps/mobile/src/browse/kinds.ts` (GLYPHS) and the `registerApp` calls under `apps/mobile/src`.
import type { IconName } from "@openclapper/design";
import { fileType } from "@openclapper/model";

export interface AppLook { id: string; name: string; studio: IconName | null; phone: IconName | null; /** The phone app's own name, where it differs. */ phoneName?: string; color: number; opens: string[] }

/** The apps: the Studio's registry, beside the phone app's tab of the same thing. null: the client has no such app. */
export const APP_LOOKS: AppLook[] = [
  { id: "photo", name: "Photo", studio: "image", phone: "image", phoneName: "Media", color: 4, opens: ["photo"] },
  { id: "files", name: "Files", studio: "folder", phone: "folder", color: 5, opens: ["folder", "collection", "filter"] },
  { id: "shot", name: "Shot", studio: "slate", phone: "slate", phoneName: "Shots", color: 1, opens: ["shot"] },
  { id: "set", name: "Set", studio: "home", phone: "home", phoneName: "Sets", color: 2, opens: ["set"] },
  { id: "location", name: "Location", studio: "location", phone: "location", phoneName: "Locations", color: 3, opens: ["location"] },
  { id: "timeline", name: "Timeline", studio: "timeline", phone: null, color: 6, opens: ["timeline"] },
  { id: "layouts", name: "Camera layouts", studio: "camera-layout", phone: null, color: 10, opens: ["layout"] },
  { id: "devices", name: "Devices", studio: "mobile", phone: null, color: 9, opens: ["device"] },
  { id: "sketch", name: "Sketch", studio: "brush", phone: "brush", color: 7, opens: ["sketch"] },
  { id: "composition", name: "Compositions", studio: "composition", phone: null, color: 7, opens: ["composition", "template"] },
  { id: "board", name: "Board", studio: "board", phone: "board", color: 13, opens: ["board"] },
  { id: "script", name: "Script", studio: "script", phone: null, color: 14, opens: ["script"] },
  { id: "presets", name: "Optics presets", studio: "lens", phone: null, color: 8, opens: ["preset"] },
  { id: "shotlist", name: "Shot list", studio: "list", phone: "list", color: 11, opens: ["shotlist"] },
  { id: "bin", name: "Recycle bin", studio: "trash", phone: null, color: 12, opens: [] },
  { id: "settings", name: "Settings", studio: "settings", phone: "settings", color: 0, opens: ["settings", "preferences", "property", "naming"] },
  { id: "flows", name: "Flows", studio: "bulb", phone: "timeline", color: 11, opens: ["flow"] },
  { id: "remotes", name: "Remotes", studio: "sliders", phone: "sliders", color: 9, opens: ["remote"] },
  { id: "camera", name: "Camera", studio: null, phone: "camera", color: 4, opens: [] },
  { id: "hardware", name: "Hardware", studio: null, phone: "light-fixture", color: 9, opens: [] },
];

export interface TypeLook { type: string; studio: IconName; /** null: the phone has no entry and shows the plain `file` glyph. */ phone: IconName | null; color: number; /** What a script's breakdown makes. */ breakdown?: boolean }

const t = (type: string, studio: IconName, phone: IconName | null, color: number, breakdown?: boolean): TypeLook => ({ type, studio, phone, color, breakdown });
/** The file types. */
export const TYPE_LOOKS: TypeLook[] = [
  t("folder", "folder", "folder", 5), t("shortcut", "shortcut", "shortcut", 0), t("photo", "image", "image", 4), t("collection", "layers", "layers", 4),
  t("shot", "slate", "slate", 1), t("progression", "slideshow", "slideshow", 10), t("set", "home", "home", 2), t("location", "location", "location", 3),
  t("sketch", "brush", "brush", 7), t("composition", "composition", "composition", 7), t("template", "template", "template", 7), t("board", "board", "board", 13),
  t("timeline", "timeline", "film", 6), t("flow", "bulb", "timeline", 11), t("shotlist", "list", "list", 11), t("filter", "filter", "filter", 8), t("preset", "lens", "lens", 8),
  t("remote", "sliders", null, 9), t("layout", "camera-layout", null, 10), t("device", "mobile", null, 9),
  t("property", "tag", null, 0), t("naming", "edit", null, 0), t("settings", "settings", null, 0), t("preferences", "settings", null, 0),
  t("script", "script", "script", 14), t("scene", "scene", "scene", 14, true), t("character", "character", "character", 14, true), t("extra", "crowd", "crowd", 14, true),
  t("prop", "key", "key", 14, true), t("vehicle", "car", "car", 14, true), t("costume", "shirt", "shirt", 14, true), t("makeup", "perfume", "perfume", 14, true),
  t("animal", "paw", "paw", 14, true), t("sound", "volume", "volume", 14, true), t("effect", "wand", "wand", 14, true), t("dressing", "armchair", "armchair", 14, true),
];

const OWN: Record<string, string> = { flow: "Flow", remote: "Remote", timeline: "Timeline" };
/** A type's name: the model's, as everywhere. */
export const typeLabel = (type: string): string => fileType(type)?.label ?? OWN[type] ?? type[0].toUpperCase() + type.slice(1);
export const typeLook = (type: string): TypeLook => TYPE_LOOKS.find((l) => l.type === type)!;
