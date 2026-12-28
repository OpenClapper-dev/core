// What stands for a file as a picture (docs/features/shots.md): a photo or a sketch, always whole, and a progression or a
// timeline by the stage at its start. Pure: the stage, the strips and every thumbnail use it, so a picture looks the same
// everywhere.
import { allClips, coverTime, hasClips, isCompositionType, pictureView, stageAt, tracksOf, type SketchBody } from "@openclapper/model";
import { renderUrl, type FileRec } from "../api";
import { readerIn } from "../composition/read";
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
  if (file.type === "progression" || file.type === "timeline") {
    const body = tracksOf(file.body), aspect = body.stage.aspect;
    if (!hasClips(body)) return { file, aspect };
    if (file.rendered) return { file, src: renderUrl(file, "render"), aspect };
    // Its picture is on its way, or was never made: the first file on its stage stands in.
    const first = stageAt(body, coverTime(body)).find((s) => s.clip.file)?.clip.file ?? allClips(body).find((c) => c.file)?.file, pic = first ? files.get(first) : undefined;
    const seen = pic && pic.type !== "shot" ? see(pic.id, files) : null;
    return { file, src: seen?.src, aspect: seen?.src ? seen.aspect : aspect };
  }
  if (isCompositionType(file.type)) {
    const d = readerIn(files).of(id), box = d && pictureView(d);
    return { file, src: box && file.rendered ? renderUrl(file, "render") : undefined, aspect: box ? box[2] / box[3] : 4 / 3, clear: true };
  }
  if (file.type !== "sketch") return { file, aspect: 4 / 3 };
  const body = file.body as unknown as SketchBody | undefined;
  const base = body?.surface.kind === "photo" ? baseOf(files.get(file.refs?.find((r) => r.kind === "base")?.to ?? "")) : null;
  // Never saved in an editor, it has no picture yet: the photo it is drawn on stands in.
  const paper = body?.surface.kind === "blank" ? body.surface : null;
  return { file, src: file.rendered ? renderUrl(file, "render") : base?.src, aspect: paper?.aspect ?? base?.aspect ?? 4 / 3, clear: isClear(file) };
}

/** The same picture from its thumbnail, for a small one among many. */
export function small(s: Seen): Seen {
  // A photo, or a file never rendered, which shows a photo; the thumbnail is the first image that arrives.
  if (s.src?.endsWith("size=preview")) return { ...s, src: s.src.replace("size=preview", "size=thumbnail") };
  return s.file?.rendered && s.src ? { ...s, src: renderUrl(s.file, "thumbnail") } : s;
}
