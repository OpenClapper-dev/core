import { randomUUID } from "expo-crypto";
import { BREAKDOWN_TYPES, definitionsAmong, type Named, type PresetBody } from "@openclapper/model";
import { binFiles, canCall, getFile, listFiles, moveFiles, putFile, reach, type FileRec, type PhotoFacts } from "../api";
import { log } from "../log";
import { currentProject } from "../projects";
import { settings } from "../settings";
import { persisted } from "../store";
import { onSync } from "../sync";
import { fetchImage, fetchRenders, isCached } from "./cache";
import { learnPaper } from "./papers";
import { editQueued, onUploaded, queue, queuedName, queuedUri, type QueuedPhoto } from "./queue";
import { stateOf, type QueueState } from "./steps";

/**
 * What Media shows of a project: its photos, collections and folders from the server, kept on the
 * phone (so Media opens at once and works offline), with the photos still in the queue merged in.
 */
export interface Library { projectId: string; files: FileRec[]; loaded: string }
const store = persisted<Library | null>("library.v1", null);

/** The project's optics presets, by id (a photo's frames are measured with them). */
export function usePresets(): Map<string, PresetBody> {
  const lib = store.use();
  return new Map((lib?.files ?? []).filter((f) => f.type === "preset" && f.body).map((f) => [f.id, f.body as unknown as PresetBody]));
}

/** The project's property definitions, as Media loaded them. */
export function useDefinitions(): Named[] {
  const lib = store.use();
  const project = currentProject();
  if (!lib || lib.projectId !== project?.id) return [];
  return definitionsAmong(lib.files);
}
let known: { files: readonly FileRec[]; key: string; all: readonly FileRec[] } | null = null;
const NONE: readonly FileRec[] = [];
/** Every file of the active project the phone knows, photos still in the queue too; the same list until one of them changed. */
export function useProjectFiles(): readonly FileRec[] {
  const lib = store.use(), id = currentProject()?.id;
  const files = lib && lib.projectId === id ? lib.files : NONE;
  return withQueued(files, queue.use().filter((x) => x.meta.project_id === id));
}
function withQueued(files: readonly FileRec[], queued: QueuedPhoto[]): readonly FileRec[] {
  const key = queued.map((x) => `${x.id}${x.meta.name ?? ""}${x.meta.container ?? ""}`).join();
  if (known?.files !== files || known.key !== key) { const have = new Set(files.map((f) => f.id)); known = { files, key, all: [...files, ...queued.filter((x) => !have.has(x.id)).map(asFile)] }; }
  return known.all;
}
/** Every file of the loaded library, by id (a shot's pictures, a reference's name). */
export function useLibraryMap(): Map<string, FileRec> {
  const lib = store.use();
  return new Map((lib?.files ?? []).map((f) => [f.id, f]));
}
/** Puts a file the server answered with into the copy on the phone (a shot after its lists changed). */
export const takeFile = (file: FileRec) => store.set((l) => (l ? { ...l, files: l.files.some((f) => f.id === file.id) ? l.files.map((f) => (f.id === file.id ? { ...f, ...file, values: file.values ?? f.values } : f)) : [file, ...l.files] } : l));

// Files with a change of this phone on its way: what is shown of them is ahead of the server, so nothing read meanwhile replaces it.
const held = new Map<string, number>();
/** Says that a change of a file is on its way; the answer says that it is settled. */
export function holdFile(id: string): () => void {
  held.set(id, (held.get(id) ?? 0) + 1);
  return () => { const n = held.get(id)! - 1; if (n) held.set(id, n); else held.delete(id); };
}
/** The types the library holds whole, which `GET /api/files/:id` can replace one by one (the others are kept without their bodies). */
const WHOLE = ["shot", "set", "location", "progression", "shotlist", "composition", "template"];
/** Reads a file again that was changed elsewhere (live.ts); one the library does not know brings the whole library. */
export async function rereadFile(id: string): Promise<void> {
  const had = libraryFile(id);
  if (!had) return loadLibrary();
  if (!WHOLE.includes(had.type) || !canCall()) return;
  const file = await getFile(id).catch(() => null), now = libraryFile(id);
  // An answer from before what is here already (its own change was quicker) is dropped.
  if (file && now && !held.has(id) && (file.updated_at ?? "") >= (now.updated_at ?? "")) takeFile(file);
}

/** A file of the loaded library by id (for the names of references). */
export const libraryFile = (id: string) => store.get()?.files.find((f) => f.id === id) ?? null;
/** Stored values of a file of the library. */
export const storedValues = (id: string): Record<string, unknown> => store.get()?.files.find((f) => f.id === id)?.values ?? {};
/** Applies values the server answered with to the copy on the phone. */
export const takeValues = (id: string, values: Record<string, unknown>) => store.set((l) => (l ? { ...l, files: l.files.map((f) => (f.id === id ? { ...f, values } : f)) } : l));

/** A photo as Media shows it, from the server or still on the phone. */
export interface MediaPhoto {
  id: string; name: string; container: string | null; taken: string | null;
  width: number; height: number;
  photo: PhotoFacts | null;
  /** In the queue: where it stands, and its local thumbnail. */
  queued: { state: QueueState; error: string | null; uri: string | null } | null;
}
export interface Holder { id: string; type: "folder" | "collection"; name: string; container: string | null; color: number | string; created: string; fixed: boolean }

let loading: Promise<void> | null = null;
const loadListeners = new Set<(busy: boolean) => void>();
export const onLoading = (cb: (busy: boolean) => void) => { loadListeners.add(cb); return () => { loadListeners.delete(cb); }; };

/** Loads the active project's media from the server; keeps the last copy when it cannot. */
export function loadLibrary(): Promise<void> {
  if (loading) return loading;
  const project = currentProject();
  if (!project || !canCall() || !project.synced) return Promise.resolve();
  for (const cb of loadListeners) cb(true);
  loading = (async () => {
    try {
      const root = { project_id: project.id };
      // Everything with its property values: a composed one can read any file (#609). Folders, collections, the property definitions and what each type is shown as (naming) with their bodies.
      // Sketches without their bodies (those can be large): a sketch's page loads its own.
      // Shots, sets and locations with their lists (references) and bodies, and the progressions inside shots; sketches made inside a shot or a progression too (internal).
      // Shot lists the same way, so a list reads offline; and compositions and templates, which a progression's stage draws from their bodies.
      // Boards by name too: their page shows their picture. Flows and timelines without their bodies, so Files and a shot's content name them offline; a shortcut with what it opens.
      // So are scripts, and what their breakdown makes: that is a name and values and nothing else (#619).
      // Of the fixed folders the Desktop only: files lie in it. What lies in Settings is not browsed here.
      const [photos, holders, places, named] = await Promise.all([
        listFiles(root, { type: "photo,sketch", values: true, refs: true, internal: true }),
        listFiles(root, { type: "folder,collection,property,naming,preset,filter,shortcut", body: true, refs: true, values: true }),
        listFiles(root, { type: "shot,set,location,progression,shotlist,composition,template", body: true, refs: true, values: true, internal: true }),
        listFiles(root, { type: `flow,timeline,board,script,${BREAKDOWN_TYPES.join()}`, values: true }),
      ]);
      const files = [...holders.filter((f) => !f.fixed || f.fixed === "desktop"), ...photos, ...places, ...named].map((f) => (held.has(f.id) ? libraryFile(f.id) ?? f : f));
      store.set({ projectId: project.id, files, loaded: new Date().toISOString() });
      if (settings.get().keepProject) void keepOnPhone();
    } catch (e) { log("warn", "media load failed", e); }
  })().finally(() => { loading = null; for (const cb of loadListeners) cb(false); });
  return loading;
}
onSync(loadLibrary);
/** The same when a person asks for it: the server is asked anew when it was away. */
export const refreshLibrary = async (): Promise<void> => { if (await reach()) await loadLibrary(); };
// A photo whose preview reached the server is now one of the project's: reload to show its server facts.
let reloadTimer: ReturnType<typeof setTimeout> | undefined;
onUploaded((_id, done) => {
  // Until the reload, the photo that just left the queue is shown from what the phone knows of it.
  if (done) store.set((l) => (l && l.projectId === done.meta.project_id && !l.files.some((f) => f.id === done.id) ? { ...l, files: [...l.files, asFile(done)] } : l));
  clearTimeout(reloadTimer); reloadTimer = setTimeout(() => void loadLibrary(), 1500);
});

function asFile(q: QueuedPhoto): FileRec {
  const m = q.meta;
  return {
    id: q.id, project_id: m.project_id, type: "photo", name: m.name ?? "Photo", container: m.container ?? null, internal_of: null, fixed: null,
    created_at: q.added, updated_at: q.added, created_by: null, deleted_at: null, body_version: 1,
    photo: { origin: m.origin, media_type: m.media_type ?? null, taken_at: m.taken_at ?? q.added, width: m.width, height: m.height, stored: { thumbnail: 1, preview: 1, original: 1 }, angle_of_view: null, device_id: m.device_id ?? null },
  };
}

/** The library of the active project, with queued photos merged in. */
export function useLibrary(): { photos: MediaPhoto[]; holders: Holder[]; loaded: string | null } {
  const lib = store.use();
  const q = queue.use();
  const project = currentProject();
  const files = lib && lib.projectId === project?.id ? lib.files : [];
  const queued = q.filter((x) => x.meta.project_id === project?.id);
  const qIds = new Set(queued.map((x) => x.id));
  const photos: MediaPhoto[] = [
    ...files.filter((f) => f.type === "photo" && !qIds.has(f.id)).map((f): MediaPhoto => ({ id: f.id, name: f.name, container: f.container, taken: f.photo?.taken_at ?? f.created_at, width: f.photo?.width ?? 0, height: f.photo?.height ?? 0, photo: f.photo ?? null, queued: null })),
    ...queued.map(fromQueue),
  ].sort((a, b) => (a.taken ?? "").localeCompare(b.taken ?? ""));
  const holders = files.filter((f) => f.type === "folder" || f.type === "collection").map((f): Holder => ({ id: f.id, type: f.type as Holder["type"], name: f.name, container: f.container, color: (f.body?.color as number | string | undefined) ?? 1, created: f.created_at, fixed: !!f.fixed }));
  return { photos, holders, loaded: lib && lib.projectId === project?.id ? lib.loaded : null };
}

function fromQueue(x: QueuedPhoto): MediaPhoto {
  return { id: x.id, name: queuedName(x), container: x.meta.container ?? null, taken: x.meta.taken_at ?? x.added, width: x.meta.width, height: x.meta.height, photo: null, queued: { state: stateOf(x), error: x.error, uri: queuedUri(x) } };
}

/** Whether the server knows the photo already (its first step went through). */
const announced = (id: string) => { const x = queue.get().find((q) => q.id === id); return !x || x.step !== "meta"; };

/** Applies a change to the copy on the phone at once (the server's answer replaces it at the next load). */
function patch(ids: string[], change: Partial<FileRec>) {
  store.set((l) => (l ? { ...l, files: l.files.map((f) => (ids.includes(f.id) ? { ...f, ...change } : f)) } : l));
}

export async function renamePhoto(id: string, name: string) {
  const n = name.trim().slice(0, 120);
  if (!n) return;
  editQueued(id, { name: n });
  patch([id], { name: n });
  const project = currentProject();
  if (announced(id) && project) await putFile(id, { type: "photo", project_id: project.id, name: n });
}

/** Puts photos into a collection or folder (null: the top level), on the server and in the queue. */
export async function placePhotos(ids: string[], container: string | null) {
  for (const id of ids) editQueued(id, { container });
  patch(ids, { container });
  const sent = ids.filter(announced);
  if (sent.length) await moveFiles(sent, container);
}

/** A new collection of these photos, in a random one of the eight colours, where they are. */
/** Makes a collection of these photos; the server names it from the project's pattern (#548). Returns its name. */
export async function makeCollection(ids: string[], container: string | null): Promise<string> {
  const project = currentProject();
  if (!project) throw new Error("no project");
  const id = randomUUID();
  const file = await putFile(id, { type: "collection", project_id: project.id, container, body: { color: 1 + Math.floor(Math.random() * 8), order: "time" } });
  store.set((l) => (l ? { ...l, files: [file, ...l.files] } : l));
  await placePhotos(ids, id);
  return file.name;
}

export async function binPhoto(id: string) {
  await binFiles([id]);
  store.set((l) => (l ? { ...l, files: l.files.filter((f) => f.id !== id) } : l));
}

/** The body of a photo (its EXIF readout), loaded for the photo's facts. */
export const photoFile = (id: string) => getFile(id);

let keeping: Promise<void> | null = null;
/** Downloads the thumbnails and previews of the project's photos not on the phone yet, then the pictures of its sketches, progressions, timelines and boards as they are now (Settings › Offline). */
export function keepOnPhone(): Promise<void> {
  if (keeping) return keeping;
  keeping = (async () => {
    const lib = store.get();
    if (!lib) return;
    for (const f of lib.files.filter((x) => x.type === "photo" && x.photo?.stored.preview)) {
      if (!settings.get().keepProject) return;
      try {
        if (!isCached(f.id, "thumbnail")) await fetchImage(f.id, "thumbnail");
        if (!isCached(f.id, "preview")) await fetchImage(f.id, "preview");
      } catch (e) { log("warn", "keep on phone stopped", e); return; }
    }
    for (const f of lib.files) if (f.type === "sketch" && settings.get().keepProject) await learnPaper(f);
    try { await fetchRenders(lib.files.filter((x) => x.rendered && !x.deleted_at), () => settings.get().keepProject); } catch (e) { log("warn", "keep on phone stopped", e); }
  })().finally(() => { keeping = null; });
  return keeping;
}
