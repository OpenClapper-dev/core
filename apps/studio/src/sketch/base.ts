// The photo a sketch is drawn on (docs/features/sketch.md): what the editor and the render need of it, and a new
// sketch on one.
import { emptySketch, isCompositionType, type BoardBody, type SketchBody } from "@openclapper/model";
import type { FileRec } from "../api";
import { imageUrl } from "../media";
import { labelOf } from "../props";

/** The base photo: its picture, its width in pixels and its aspect. */
export interface BasePhoto { id: string; name: string; src: string; width: number; aspect: number }

export const baseOf = (f: FileRec | undefined): BasePhoto | null => (f && f.type === "photo" ? {
  id: f.id, name: labelOf(f), src: imageUrl(f.id, "preview"), width: f.photo?.width || 1000, aspect: f.photo && f.photo.height ? f.photo.width / f.photo.height : 4 / 3,
} : null);

/** A sketch on transparent paper, a board without a colour, or a composition: wherever its picture is shown, its drawing needs a ground to be seen on. */
export const isClear = (f: Pick<FileRec, "type" | "body">): boolean => { if (isCompositionType(f.type)) return true; if (f.type === "board") return (f.body as unknown as BoardBody | undefined)?.surface.color === null; const s = f.type === "sketch" ? (f.body as unknown as SketchBody | undefined)?.surface : undefined; return s?.kind === "blank" && s.color === null; };

/** The body and the reference of a new sketch on a photo. */
export const sketchOn = (photo: Pick<FileRec, "id">) => ({
  body: { ...emptySketch(), surface: { kind: "photo" } } as unknown as Record<string, unknown>,
  refs: [{ kind: "base", to: photo.id }],
});
