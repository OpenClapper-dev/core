// A small fake project for boards: one project and its files as the Studio reads them from the server (`FileRec`),
// bodies and references as `@openclapper/model` defines them. Typed against both, so a change of the model or the
// Studio's records breaks the typecheck here; `fixtureErrors` holds every body against the model's rules at run time.
// No server: nothing here is saved.
import { checkFile, emptyTracks, fileClip, fileType, insertClips, inSequence, tracksRefs, type RefKind, type ShotBody } from "@openclapper/model";
import type { FileRec, FileRef, PhotoFacts, Project } from "@studio/api";

const at = "2026-11-12T09:30:00.000Z";
/** Fixed ids, v4-shaped as the model wants them; the last digits tell the files apart. */
const id = (n: number) => `5e1d0c4a-0b0a-4d00-8000-${String(n).padStart(12, "0")}`;

export const PROJECT: Project = {
  id: id(1), name: "Harbour film", workspace_id: id(2), created_at: at, updated_at: at, file_count: 8, live: "gradual",
  master: [], extensions: [], description: "A short film at the old harbour: two nights, one day.", picture_at: null, role: "owner", outside: false, created_by: null,
};

const ref = (kind: RefKind, to: string, data: Record<string, unknown> | null = null): FileRef => ({ kind, to, data });

function file(n: number, type: string, name: string, body: Record<string, unknown>, more: Partial<FileRec> = {}): FileRec {
  return {
    id: id(n), project_id: PROJECT.id, home: false, type, name, container: null, internal_of: null, fixed: null,
    created_at: at, updated_at: at, created_by: null, deleted_at: null, lock: null,
    body_version: fileType(type)?.version ?? 1, body, refs: [], ...more,
  };
}

const photo = (n: number, name: string, takenAt: string, container: string): FileRec => file(n, "photo", name, { exif: {}, readout: { make: "Google", model: "Pixel 8", lens: "1×" } }, {
  container,
  photo: {
    origin: "capture", media_type: "image/jpeg", taken_at: takenAt, width: 4080, height: 3072, frame: null, frames: [], taken_hidden: false,
    stored: { thumbnail: null, preview: null, original: null }, angle_of_view: { horizontal: 73.7, vertical: 58.7, source: "exif-35mm" }, device_id: null,
  } satisfies PhotoFacts,
});

const COLLECTION = file(10, "collection", "Pier at night", { color: 3, order: "time" });
const progression = insertClips(emptyTracks(4 / 3), 0, inSequence([fileClip("a", id(11), 0, 3000), fileClip("b", id(12), 0, 3000)]), 0);
const shot: ShotBody = {};

/** The project's files: a collection of three photos, a shot with its progression, a set and a location. */
export const FILES: FileRec[] = [
  COLLECTION,
  photo(11, "Pier, wide", "2026-11-10T21:04:00.000Z", COLLECTION.id),
  photo(12, "Pier, lamp", "2026-11-10T21:06:00.000Z", COLLECTION.id),
  photo(13, "Ferry ramp", "2026-11-10T21:15:00.000Z", COLLECTION.id),
  file(20, "shot", "Shot 001 · arrival", shot, { refs: [ref("content", id(21))] }),
  file(21, "progression", "Progression", progression as unknown as Record<string, unknown>, { internal_of: id(20), refs: tracksRefs(progression).map((r) => ref(r.kind, r.to)) }),
  file(30, "set", "Night pier", {}, { refs: [ref("content", id(20))] }),
  file(40, "location", "Old harbour, pier 4", {}, { refs: [ref("content", id(30))] }),
];

/** Every fixture file the model would refuse, with its reason; empty when all are valid. */
export function fixtureErrors(): string[] {
  return FILES.flatMap((f) => {
    const t = fileType(f.type);
    if (!t) return [`${f.name}: the model has no type "${f.type}"`];
    const c = checkFile(t, f.body, f.body_version, f.refs);
    return c.ok ? [] : [`${f.name}: ${c.error}`];
  });
}
