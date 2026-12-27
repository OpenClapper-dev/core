// The photo a sketch is drawn on (docs/features/sketch.md): what the editor and the render need of it, and a new
// sketch on one.
import { emptySketch } from "@openclapper/model";
import type { FileRec } from "../api";
import { imageUrl } from "../media";
import { labelOf } from "../props";

/** The base photo: its picture, its width in pixels and its aspect. */
export interface BasePhoto { id: string; name: string; src: string; width: number; aspect: number }

export const baseOf = (f: FileRec | undefined): BasePhoto | null => (f && f.type === "photo" ? {
  id: f.id, name: labelOf(f), src: imageUrl(f.id, "preview"), width: f.photo?.width || 1000, aspect: f.photo && f.photo.height ? f.photo.width / f.photo.height : 4 / 3,
} : null);

/** The body and the reference of a new sketch on a photo. */
export const sketchOn = (photo: Pick<FileRec, "id">) => ({
  body: { ...emptySketch(), surface: { kind: "photo" } } as unknown as Record<string, unknown>,
  refs: [{ kind: "base", to: photo.id }],
});
