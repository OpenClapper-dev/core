import { useEffect, useState } from "preact/hooks";
import { readExif, readoutOf, takenAt, type Exif } from "@openclapper/model";
import { ApiError, send, type Root } from "./api";
import * as store from "./files";

/**
 * Importing photos in the Studio (docs/rewrite/01-media.md). The browser makes what the server does
 * not: it reads the EXIF, draws a preview (about 2048 px) and a thumbnail (about 400 px), and sends
 * them first, then the untouched original. Each photo goes through the queue below, which keeps
 * trying a refused step and says per photo where it stands.
 */
export type UploadState = "waiting" | "preview" | "stuck";
interface Job { id: string; root: Root; file: File; name: string; container: string | null; /** The file it is made inside (a board it was pasted on). */ inside?: string; state: UploadState; error: string | null; step: number; tries: number; busy: boolean }

const ACCEPT = ["image/jpeg", "image/png", "image/webp"];
const PREVIEW = 2048, THUMB = 400;
const AT_ONCE = 2;

let jobs: Job[] = [];
let running = 0;
const listeners = new Set<() => void>();
const notify = () => { for (const cb of listeners) cb(); };

/** Where each photo's upload stands, by file id; a photo not in here is stored. */
export function useUploads(): ReadonlyMap<string, { state: UploadState; error: string | null; name: string }> {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []);
  return new Map(jobs.map((j) => [j.id, { state: j.state, error: j.error, name: j.name }]));
}
export const uploadsPending = () => jobs.length;
/** Called on every change of the queue; returns the unsubscribe. */
export function onUploads(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

/**
 * Waits until these photos have a preview on the server (or their original too, `all`), one that is stuck or `within` ms
 * aside; answers which ones have.
 */
export function uploaded(ids: readonly string[], within: number, all = false): Promise<string[]> {
  const there = (id: string) => { const j = jobs.find((x) => x.id === id); return !j || (!all && j.step >= 3); };
  const settled = () => ids.every((id) => there(id) || jobs.find((x) => x.id === id)!.state === "stuck");
  return new Promise((resolve) => {
    const end = () => { clearTimeout(timer); off(); resolve(ids.filter(there)); };
    const off = onUploads(() => { if (settled()) end(); }), timer = setTimeout(end, within);
    if (settled()) end();
  });
}
/** Every photo under way is stored, as far as that takes no longer than `within` ms. */
export const allUploaded = (within: number): Promise<unknown> => uploaded(jobs.map((j) => j.id), within, true);

// ---------- Batches (#521): the photos of one import, as its dialog and its progress toast follow them ----------

/** Where one photo of a batch stands: not started, being sent, stored, or stuck with the reason. */
export type BatchFileState = "waiting" | "uploading" | "done" | "failed";
export interface BatchFile { id: string; name: string; size: number; state: BatchFileState; error: string | null }
export interface BatchProgress { files: BatchFile[]; done: number; failed: number; total: number; /** Nothing waits or is being sent: every photo is stored or stuck. */ finished: boolean }
interface Batch { id: number; files: { id: string; name: string; size: number }[]; stored: Set<string> }
let batches: Batch[] = [];
let batchSeq = 0;

/** Where a batch stands now; null for one that is not known (any more). */
export function batchProgress(id: number): BatchProgress | null {
  const b = batches.find((x) => x.id === id);
  if (!b) return null;
  const files = b.files.map((f): BatchFile => {
    if (b.stored.has(f.id)) return { ...f, state: "done", error: null };
    const j = jobs.find((x) => x.id === f.id);
    // Not in the queue and not stored: given up (Give up in the file browser).
    if (!j) return { ...f, state: "failed", error: "Removed" };
    if (j.state === "stuck") return { ...f, state: "failed", error: j.error };
    return { ...f, state: j.busy ? "uploading" : "waiting", error: null };
  });
  const done = files.filter((f) => f.state === "done").length, failed = files.filter((f) => f.state === "failed").length;
  return { files, done, failed, total: files.length, finished: done + failed === files.length };
}
/** A batch's progress, drawn again on every change of the queue. */
export function useBatch(id: number | null): BatchProgress | null {
  const [, tick] = useState(0);
  useEffect(() => onUploads(() => tick((n) => n + 1)), []);
  return id === null ? null : batchProgress(id);
}
/** Forget a finished batch (its dialog closed, its toast said how it ended). */
export function forgetBatch(id: number) { batches = batches.filter((b) => b.id !== id); }

/**
 * Import chosen files as one batch (the preview dialog's Upload): the same queue as `importFiles`, followed as a
 * whole. Returns the batch, or null when nothing could be taken, and what was refused.
 */
export function importBatch(root: Root, files: File[], container: string | null): { batch: number | null; refused: { name: string; why: string }[] } {
  const { queued, refused } = importFiles(root, files, container);
  if (!queued.length) return { batch: null, refused };
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const b: Batch = { id: ++batchSeq, files: queued.map((id) => ({ id, name: byId.get(id)!.file.name, size: byId.get(id)!.file.size })), stored: new Set() };
  batches.push(b);
  notify();
  return { batch: b.id, refused };
}
/** Why a file cannot be imported, or null when it can: the browser draws only JPEG, PNG and WebP. */
export function refusalOf(file: File): string | null {
  if (ACCEPT.includes(file.type)) return null;
  return /heic|heif/i.test(file.type || file.name) ? "HEIC cannot be read by the browser; import it from the phone" : "not a JPEG, PNG or WebP image";
}

/** The picture drawn at most `edge` px on its long side, as JPEG. `createImageBitmap` turns it upright by its EXIF. */
async function derive(bmp: ImageBitmap, edge: number, quality: number): Promise<Blob> {
  const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, w, h);
  return c.convertToBlob({ type: "image/jpeg", quality });
}

const putImage = async (id: string, part: "thumbnail" | "preview" | "original", body: Blob) => {
  const res = await fetch(`/api/photos/${id}/${part}`, { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/octet-stream" }, body });
  if (!res.ok) { const b = (await res.json().catch(() => ({}))) as { error?: string }; throw new ApiError(res.status, b.error ?? `Upload failed (${res.status})`); }
};

/** One photo, from where it stopped: 0 what is known, 1 thumbnail, 2 preview, 3 original, 4 done. */
async function run(j: Job): Promise<void> {
  const bytes = new Uint8Array(await j.file.arrayBuffer());
  const exif: Exif = j.file.type === "image/jpeg" ? readExif(bytes) : {};
  const bmp = await createImageBitmap(j.file);
  try {
    if (j.step === 0) {
      // The bitmap is already upright (createImageBitmap applies the EXIF orientation): its size is the photo's as shown.
      const width = bmp.width, height = bmp.height;
      await send("PUT", `/api/photos/${j.id}`, {
        project_id: j.root === "home" ? null : j.root.project, origin: "import", media_type: j.file.type, width, height, name: j.name, container: j.container, internal_of: j.inside,
        taken_at: takenAt(exif) ?? (j.file.lastModified ? new Date(j.file.lastModified).toISOString() : undefined), exif, readout: readoutOf(exif),
      });
      j.step = 1;
    }
    if (j.step === 1) { await putImage(j.id, "thumbnail", await derive(bmp, THUMB, 0.8)); j.step = 2; }
    if (j.step === 2) { await putImage(j.id, "preview", await derive(bmp, PREVIEW, 0.86)); j.step = 3; j.state = "preview"; notify(); void store.loadFiles(j.root, [j.id]); }
    if (j.step === 3) { await putImage(j.id, "original", j.file); j.step = 4; }
  } finally { bmp.close(); }
}

function pump() {
  while (running < AT_ONCE) {
    const j = jobs.find((x) => x.state !== "stuck" && x.step < 4 && !x.busy);
    if (!j) return;
    j.busy = true;
    running++;
    void run(j).then(
      () => { jobs = jobs.filter((x) => x !== j); for (const b of batches) if (b.files.some((f) => f.id === j.id)) b.stored.add(j.id); },
      (e: unknown) => {
        j.tries++;
        j.error = e instanceof Error ? e.message : String(e);
        // What the server refuses as wrong will not get better by itself; anything else is tried again.
        const final = e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
        j.state = "stuck";
        if (!final) setTimeout(() => { if (jobs.includes(j)) { j.state = j.step >= 3 ? "preview" : "waiting"; pump(); notify(); } }, Math.min(60_000, 2000 * 2 ** j.tries));
      },
    ).finally(() => {
      j.busy = false;
      running--;
      notify();
      // The last upload of a root: read it again, so every window shows what is stored.
      if (!jobs.some((x) => store.rootKey(x.root) === store.rootKey(j.root) && x.state !== "stuck")) void store.loadRoot(j.root);
      pump();
    });
  }
}

/** Try every stuck upload again now. */
export function retryUploads() { for (const j of jobs) if (j.state === "stuck") { j.state = j.step >= 3 ? "preview" : "waiting"; j.error = null; } notify(); pump(); }
/** Give up the stuck uploads, or this one: what was not stored yet is not stored. */
export function dropStuck(id?: string) { jobs = jobs.filter((j) => j.state !== "stuck" || (id !== undefined && j.id !== id)); notify(); }

/**
 * Queue files for import into a container of a root. Returns what was taken and, per refused
 * file, why: only JPEG, PNG and WebP can be drawn by the browser (HEIC comes from the phone). `inside`: they become
 * internal files of that file instead.
 */
export function importFiles(root: Root, files: Iterable<File>, container: string | null, inside?: string): { queued: string[]; refused: { name: string; why: string }[] } {
  const queued: string[] = [], refused: { name: string; why: string }[] = [];
  for (const file of files) {
    const why = refusalOf(file);
    if (why) { refused.push({ name: file.name, why }); continue; }
    const id = crypto.randomUUID();
    jobs.push({ id, root, file, name: file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 120) || "Photo", container, inside, state: "waiting", error: null, step: 0, tries: 0, busy: false });
    queued.push(id);
  }
  notify();
  pump();
  return { queued, refused };
}

/** Before the page closes with uploads still running: the browser asks the person to stay. */
if (typeof window !== "undefined") window.addEventListener("beforeunload", (e) => { if (jobs.some((j) => j.state !== "stuck")) e.preventDefault(); });

/** The URL of a photo's image in a size. */
export const imageUrl = (id: string, size: "thumbnail" | "preview" | "original" = "preview") => `/api/photos/${id}/image?size=${size}`;
