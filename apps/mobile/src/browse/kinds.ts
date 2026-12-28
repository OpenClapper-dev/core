import { fileType } from "@openclapper/model";
import type { IconName } from "../ui";

/** The glyph of each file type, as in the Studio (`fileKinds.ts` there); a type without one shows as a plain file. */
const GLYPHS: Record<string, IconName> = {
  folder: "folder", shortcut: "shortcut", photo: "image", collection: "layers", shot: "slate", set: "home", location: "location", sketch: "brush", composition: "composition", template: "template", board: "board",
  timeline: "film", flow: "timeline", filter: "filter", preset: "lens", shotlist: "list", progression: "slideshow",
  // A script and what its breakdown makes (#619).
  script: "script", scene: "scene", character: "character", extra: "crowd", prop: "key", vehicle: "car", costume: "shirt", makeup: "perfume", animal: "paw", sound: "volume", effect: "wand", dressing: "armchair",
};

export const kindOf = (type: string): { glyph: IconName; label: string; plural: string } => { const t = fileType(type); return { glyph: GLYPHS[type] ?? "file", label: t?.label ?? type, plural: t?.plural ?? type }; };
/** "1 shot", "12 shots". */
export const countOf = (n: number, type: string) => `${n} ${(n === 1 ? kindOf(type).label : kindOf(type).plural).toLowerCase()}`;
