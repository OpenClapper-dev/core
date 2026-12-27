// What a picture of a shot, a set or a location shows (docs/features/shots.md): a photo or a sketch, always whole.
// Pure: the stage, the strips and every thumbnail use it, so a picture looks the same everywhere.
import type { SketchBody } from "@openclapper/model";
import { renderUrl, type FileRec } from "../api";
import { imageUrl } from "../media";
import { baseOf, isClear } from "../sketch/base";

export interface Seen {
  file?: FileRec;
  missing?: boolean;
  /** Its image and its aspect (width over height). */
  src?: string; aspect: number;
  /** A sketch on transparent paper. */
  clear?: boolean;
}

/** What a file is seen as, by its id. */
export function see(id: string, files: ReadonlyMap<string, FileRec>): Seen {
  const file = files.get(id);
  if (!file || file.deleted_at) return { file, missing: true, aspect: 4 / 3 };
  if (file.type === "photo") {
    const has = file.photo?.stored;
    return { file, src: has?.preview ? imageUrl(id, "preview") : has?.thumbnail ? imageUrl(id, "thumbnail") : undefined, aspect: baseOf(file)!.aspect };
  }
  if (file.type !== "sketch") return { file, aspect: 4 / 3 };
  const body = file.body as unknown as SketchBody | undefined;
  const base = body?.surface.kind === "photo" ? baseOf(files.get(file.refs?.find((r) => r.kind === "base")?.to ?? "")) : null;
  // Never saved in an editor, it has no picture yet: the photo it is drawn on stands in.
  const paper = body?.surface.kind === "blank" ? body.surface : null;
  return { file, src: file.rendered ? renderUrl(file, "render") : base?.src, aspect: paper?.aspect ?? base?.aspect ?? 4 / 3, clear: isClear(file) };
}
