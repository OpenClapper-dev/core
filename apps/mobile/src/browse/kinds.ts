import { fileType } from "@openclapper/model";
import { typeGlyph } from "@openclapper/design/glyphs";
import type { IconName } from "../ui";

/** How a file type shows: the glyph both clients have for it, and its names from the shared model. */
export const kindOf = (type: string): { glyph: IconName; label: string; plural: string } => { const t = fileType(type); return { glyph: typeGlyph(type), label: t?.label ?? type, plural: t?.plural ?? type }; };
/** "1 shot", "12 shots". */
export const countOf = (n: number, type: string) => `${n} ${(n === 1 ? kindOf(type).label : kindOf(type).plural).toLowerCase()}`;
