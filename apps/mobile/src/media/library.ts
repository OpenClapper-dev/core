import { useMemo, useSyncExternalStore } from "react";
import { BREAKDOWN_TYPES, byTime, CONTENT_FOLDER, defaultFolderOf, definitionsAmong, isContentFolder, sameContent, type Changes, type Named, type PresetBody } from "@openclapper/model";
import { canCall, getFile, listFiles, reach, type FileRec, type PhotoFacts } from "../api";
import { log } from "../log";
import { change, flush as sendChanges, make, onSettled, outbox, recordOf, remove, setDefaultPlace } from "../outbox/outbox";
import { overlaid, without, type Op } from "../outbox/ops";
import { onAuthChange, signedInUserId } from "../auth";
import { APART, isHome, isOwn, keyAt, placeOf, rootAt } from "../place";
import { activePlace, currentPlace, projects } from "../projects";
import { persisted, type Persisted } from "../store";
import { onSync } from "../sync";
import { removeKept } from "./cache";
import { onUploaded, queue, queuedName, queuedUri, type QueuedPhoto } from "./queue";
import { stateOf, type QueueState } from "./steps";

/**
 * The files of a place as the phone keeps them (docs/features/offline.md): one copy per project and one of the account's
 * home (`HOME` in place of a project's id, #748), as the server had them at the last load, so every app opens at once and works offline. What is shown is that copy with the photos still in the
 * queue in it and the changes that wait in the outbox laid over it; nothing but the server's answers is written into it.
 */
export interface Library { projectId: string; files: FileRec[]; loaded: string }
const stores = new Map<string, Persisted<Library | null>>();
const listeners = new Set<() => void>();
const heard = () => { for (const cb of listeners) cb(); };
function storeOf(place: string): Persisted<Library | null> {
  const key = keyAt(place, signedInUserId());
  let s = stores.get(key);
  if (!s) { s = persisted<Library | null>(`library.v2.${key}`, null, (v) => v === null || Array.isArray((v as Library).files)); s.subscribe(heard); stores.set(key, s); }
  return s;
}
// A home is the account's: signed in as another one, another home is shown.
onAuthChange(heard);
/** The phone's copy of a place, as the server had it; null: never loaded here. */
export const libraryOf = (project: string): Library | null => storeOf(project).get();
export const onLibraryChange = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };

const NONE: readonly FileRec[] = [];
interface Known { files: readonly FileRec[]; key: string; ops: readonly Op[]; user: string | null; project: string; all: readonly FileRec[] }
let known: Known | null = null;
/** The files of the place one is in, as they are shown; the same list until one of them changed. */
function shown(): readonly FileRec[] {
  const project = activePlace.get();
  if (!project) return NONE;
  const user = signedInUserId(), files = libraryOf(project)?.files ?? NONE, queued = queue.get().filter((x) => placeOf(x.meta) === project && isOwn({ home: x.meta.home, user: x.user }, user)), key = queued.map((x) => x.id).join(), ops = outbox.get();
  if (known?.files === files && known.key === key && known.ops === ops && known.user === user && known.project === project) return known.all;
  const have = new Set(files.map((f) => f.id)), base = queued.length ? [...files, ...queued.filter((x) => !have.has(x.id)).map(asFile)] : files;
  const all = overlaid(base, isHome(project) ? ops.filter((o) => !APART.includes(o.type)) : ops, rootAt(project), user, recordOf);
  known = { files, key, ops, user, project, all };
  return all;
}
const watch = (cb: () => void) => { const offs = [onLibraryChange(cb), activePlace.subscribe(cb), queue.subscribe(cb), outbox.subscribe(cb)]; return () => { for (const off of offs) off(); }; };

/** Every file of the active project the phone knows, photos still in the queue and what was made here too; the same list until one of them changed. */
export const useProjectFiles = (): readonly FileRec[] => useSyncExternalStore(watch, shown);
/** The same, outside a component. */
export const projectFiles = shown;
const maps = new WeakMap<readonly FileRec[], Map<string, FileRec>>();
const mapOf = (files: readonly FileRec[]) => { let m = maps.get(files); if (!m) maps.set(files, (m = new Map(files.map((f) => [f.id, f])))); return m; };
/** The same by id (a shot's pictures, a reference's name). */
export const useLibraryMap = (): Map<string, FileRec> => mapOf(useProjectFiles());
/** A file of the active project by id, as it is shown. */
export const libraryFile = (id: string): FileRec | null => mapOf(shown()).get(id) ?? null;

/** The project's optics presets, by id (a photo's frames are measured with them). */
export function usePresets(): Map<string, PresetBody> {
  const files = useProjectFiles();
  return useMemo(() => new Map(files.filter((f) => f.type === "preset" && f.body).map((f) => [f.id, f.body as unknown as PresetBody])), [files]);
}
/** The project's property definitions. */
export const useDefinitions = (): Named[] => definitionsAmong(useProjectFiles());

// When an answer about a file came in: a list that was asked for before that does not know it yet.
const takenAt = new Map<string, number>();
const newer = (a: FileRec, b: FileRec) => (a.updated_at ?? a.created_at) > (b.updated_at ?? b.created_at);
/** Puts a file the server answered with into the copy of its project, unless that has a newer one. */
export function takeFile(file: FileRec) {
  const l = !file.project_id && APART.includes(file.type) ? null : libraryOf(placeOf(file)), had = l?.files.find((f) => f.id === file.id);
  if (!l || (had && newer(had, file))) return;
  takenAt.set(file.id, Date.now());
  storeOf(l.projectId).set({ ...l, files: had ? l.files.map((f) => (f === had ? { ...f, ...file, values: file.values ?? f.values } : f)) : [file, ...l.files] });
}
const dropFile = (project: string, id: string) => storeOf(project).set((l) => (l && l.files.some((f) => f.id === id) ? { ...l, files: [...without(l.files.filter((f) => f.id !== id), new Set(l.files.filter((f) => f.id === id && isContentFolder(f)).map((f) => f.id)))] } : l));
onSettled((op, file) => { if (file && !file.deleted_at) takeFile(file); else dropFile(placeOf(op.root), op.id); });

/** The types the library holds whole, which `GET /api/files/:id` can replace one by one (the others are kept without their bodies). */
const WHOLE = [CONTENT_FOLDER, ...BREAKDOWN_TYPES, "shot", "set", "location", "person", "progression", "shotlist", "composition", "template", "flow"];
/** Reads a file again that was changed elsewhere (live.ts); one the library does not know brings the whole library. */
export async function rereadFile(id: string): Promise<void> {
  const had = libraryFile(id);
  if (!had) return loadLibrary();
  if (!WHOLE.includes(had.type) || !canCall()) return;
  const file = await getFile(id).catch(() => null);
  if (file) takeFile(file);
}

/** A photo as Media shows it, from the server or still on the phone. */
export interface MediaPhoto {
  id: string; name: string; container: string | null; taken: string | null;
  width: number; height: number;
  photo: PhotoFacts | null;
  /** In the queue: where it stands, and its local thumbnail. */
  queued: { state: QueueState; error: string | null; uri: string | null } | null;
}
export interface Holder { id: string; type: "folder" | "collection"; name: string; container: string | null; color: number | string; created: string; fixed: boolean }

const loading = new Map<string, Promise<boolean>>();
const loadListeners = new Set<(busy: boolean) => void>();
export const onLoading = (cb: (busy: boolean) => void) => { loadListeners.add(cb); return () => { loadListeners.delete(cb); }; };

/** Loads the files of a project, or of one's home, from the server; keeps the last copy when it cannot. Answers whether it could. */
export function loadProject(id: string): Promise<boolean> {
  // A home that is being read when another account signs in is not that one's.
  const user = signedInUserId(), run_ = keyAt(id, user), under = loading.get(run_);
  if (under) return under;
  if (!canCall() || !(isHome(id) || projects.get().some((p) => p.id === id && p.synced))) return Promise.resolve(false);
  for (const cb of loadListeners) cb(true);
  const asked = Date.now();
  const run = (async () => {
    try {
      const root = rootAt(id);
      // Everything with its property values: a composed one can read any file (#609). Folders, collections, the property definitions and what each type is shown as (naming) with their bodies.
      // Sketches without their bodies (those can be large): a sketch's page loads its own.
      // Shots, sets and locations with their lists (references) and bodies, and the progressions inside shots; sketches made inside a shot or a progression too (internal).
      // Shot lists and flows the same way, so they open and change offline; and compositions and templates, which a stage draws from their bodies.
      // Boards by name too: their page shows their picture. Timelines without their bodies, so Files and a shot's content name them offline; a shortcut with what it opens.
      // So are scripts. What their breakdown makes comes with its content, and the folders of every content with theirs (#774).
      // The fixed folders too, but Settings: what lies in it is not browsed here.
      const [photos, holders, places, named] = await Promise.all([
        listFiles(root, { type: "photo,sketch", values: true, refs: true, internal: true }),
        listFiles(root, { type: "folder,collection,property,naming,preset,filter,shortcut", body: true, refs: true, values: true }),
        listFiles(root, { type: WHOLE.join(), body: true, refs: true, values: true, internal: true }),
        listFiles(root, { type: "timeline,board,script", values: true }),
      ]);
      if (isHome(id) && signedInUserId() !== user) return false;
      // At home nor the folders of what has its own pages here (Hardware, Remotes, the camera's layouts).
      const list = [...holders.filter((f) => f.fixed !== "settings" && !(isHome(id) && APART.includes(f.fixed ?? ""))), ...photos, ...places, ...named], had = mapOf(libraryOf(id)?.files ?? NONE), got = new Set(list.map((f) => f.id));
      // An answer that came in while the list was on its way knows better than the list.
      const since = (f: FileRec) => (takenAt.get(f.id) ?? 0) >= asked;
      // What did not change stays the very same record, and nothing changed the very same list: nothing on a screen is drawn again for it.
      const now = [...list.map((f) => { const h = had.get(f.id); return h && ((since(h) && newer(h, f)) || sameContent(h, f)) ? h : f; }), ...[...had.values()].filter((h) => !got.has(h.id) && since(h))];
      const was = libraryOf(id)?.files, files = was?.length === now.length && now.every((f, i) => f === was[i]) ? was : now;
      storeOf(id).set({ projectId: id, files, loaded: new Date().toISOString() });
      const there = new Set(files.map((f) => f.id));
      removeKept([...had.keys()].filter((x) => !there.has(x)));
      return true;
    } catch (e) { log("warn", "project files not loaded", { project: id, error: e }); return false; }
  })().finally(() => { loading.delete(run_); if (!loading.size) for (const cb of loadListeners) cb(false); });
  loading.set(run_, run);
  return run;
}
/** The phone lets go of a place's files; not of those of the one it is in, which it would read again at once. */
export const forgetProject = (id: string) => { if (id !== activePlace.get()) storeOf(id).set(null); };
/** Loads the files of the place one is in. */
export async function loadLibrary(): Promise<void> { const p = currentPlace(); if (p) await loadProject(p.id); }
onSync(loadLibrary);
/** The same when a person asks for it: the server is asked anew when it was away, and what waits goes first. */
export const refreshLibrary = async (): Promise<void> => { if (!(await reach())) return; await sendChanges(); await loadLibrary(); };

// A photo whose preview reached the server is now one of the project's: reload to show its server facts.
let reloadTimer: ReturnType<typeof setTimeout> | undefined;
onUploaded((_id, done) => {
  // Until the reload, the photo that just left the queue is shown from what the phone knows of it.
  if (done && !libraryOf(placeOf(done.meta))?.files.some((f) => f.id === done.id)) takeFile(asFile(done));
  clearTimeout(reloadTimer); reloadTimer = setTimeout(() => void loadLibrary(), 1500);
  // The changes made to it while the server did not know it.
  void sendChanges();
});

function asFile(q: QueuedPhoto): FileRec {
  const m = q.meta;
  return {
    id: q.id, project_id: m.project_id ?? null, type: "photo", name: queuedName(q), container: m.container ?? null, internal_of: null, fixed: null,
    created_at: q.added, updated_at: q.added, created_by: null, deleted_at: null, body_version: 1, values: {}, refs: [],
    photo: { origin: m.origin, media_type: m.media_type ?? null, taken_at: m.taken_at ?? q.added, width: m.width, height: m.height, stored: { thumbnail: 1, preview: 1, original: 1 }, angle_of_view: null, device_id: m.device_id ?? null, readout: m.readout ?? null },
  };
}

/** The photos, folders and collections of the active project, photos still in the queue with where they stand. */
export function useLibrary(): { photos: MediaPhoto[]; holders: Holder[] } {
  const files = useProjectFiles(), q = queue.use();
  return useMemo(() => {
    const queued = new Map(q.map((x) => [x.id, x]));
    const photos = files.filter((f) => f.type === "photo").map((f): MediaPhoto => {
      const x = queued.get(f.id);
      return { id: f.id, name: f.name, container: f.container, taken: f.photo?.taken_at ?? f.created_at, width: f.photo?.width ?? 0, height: f.photo?.height ?? 0, photo: x ? null : f.photo ?? null, queued: x ? { state: stateOf(x), error: x.error, uri: queuedUri(x) } : null };
    }).sort((a, b) => byTime(a.taken ?? "", b.taken ?? ""));
    const holders = files.filter((f) => f.type === "folder" || f.type === "collection").map((f): Holder => ({ id: f.id, type: f.type as Holder["type"], name: f.name, container: f.container, color: (f.body?.color as number | string | undefined) ?? 1, created: f.created_at, fixed: !!f.fixed }));
    return { photos, holders };
  }, [files, q]);
}

// ---------- Changing files ----------

/** Changes fields of a file of the project (packages/model, fields.ts), at once and also offline. */
export function edit(id: string, changes: Changes, o?: Parameters<typeof change>[2]) { const f = libraryFile(id); if (f) change(f, changes, o); }
/** A file's new name, as typed; an empty one changes nothing. */
export const rename = (id: string, name: string) => { const n = name.trim().slice(0, 120); if (n) edit(id, { name: n }); };
/** Puts files into a collection or folder (null: the top level). */
export const place = (ids: readonly string[], container: string | null) => { for (const id of ids) edit(id, { container }); };
/** The default folder of a type (#746) in a project, as the phone knows it; undefined while it does not. */
export const defaultPlaceOf = (project: string, type: string): string | undefined => defaultFolderOf(libraryOf(project)?.files ?? [], type)?.id;
setDefaultPlace(defaultPlaceOf);
/** Makes a collection of these photos, in Photos unless a container is given, in a random one of the eight colours; the server names it from the project's pattern (#548). */
export function makeCollection(project: string, ids: readonly string[], container?: string, name?: string): FileRec {
  const file = make(rootAt(project), "collection", { ...(container ? { container } : {}), ...(name ? { name } : {}), body: { color: 1 + Math.floor(Math.random() * 8), order: "time" } });
  place(ids, file.id);
  return file;
}
/** A photo to the recycle bin. While it was in the queue nobody else could change it, so that is not asked about. */
export function binFile(id: string) { const f = libraryFile(id); if (f) remove(f, queue.get().some((q) => q.id === id)); }
