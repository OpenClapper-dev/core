import { useEffect, useState } from "react";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import { authHeaders, imageUrl, sketchImageUrl, type FileRec, type ImageSize } from "../api";
import { dataDir } from "../kv";
import { log } from "../log";
import { isOfflineMode, useOnline } from "../net";
import { renderName, staleRenders } from "./renders";

/**
 * Thumbnails and previews kept on the phone, by photo id: those of photos sent from here (moved over
 * from the queue), and those of the project kept on the device for Media without a connection
 * (Settings › Offline), with the pictures of its sketches, progressions, timelines and boards. An image not in here is
 * loaded from the server (and cached by the image view).
 */
type Small = Exclude<ImageSize, "original">;
const dir = () => { const d = dataDir("images"); if (!d.exists) d.create({ intermediates: true }); return d; };
const fileOf = (id: string, size: Small) => new File(dir(), `${id}-${size}.jpg`);

/** Moves a file into the cache (the queue's thumbnail and preview, once uploaded). */
export function cacheImage(id: string, size: Small, from: File) {
  try { const to = fileOf(id, size); if (to.exists) to.delete(); if (from.exists) from.move(to); } catch (e) { log("warn", "cache move failed", { id, size, error: e }); }
}

/** Where an image is shown from: the phone's copy, else the server. */
export interface Source { uri: string; headers?: Record<string, string> }
export function imageSource(id: string, size: Small): Source {
  const f = fileOf(id, size), uri = f.exists ? f.uri : onPhone.queued?.(id, size);
  return uri ? { uri } : { uri: imageUrl(id, size), headers: authHeaders() };
}
/** The image of a photo that still waits to be uploaded (queue.ts, which uses this module, says it). */
export const onPhone: { queued?: (id: string, size: Small) => string | null } = {};

export const isCached = (id: string, size: Small) => fileOf(id, size).exists;

/** Downloads an image into the cache unless it is there. */
export async function fetchImage(id: string, size: Small): Promise<void> {
  const f = fileOf(id, size);
  if (f.exists) return;
  await File.downloadFileAsync(imageUrl(id, size), f, { headers: authHeaders(), idempotent: true });
}

/** The pictures of files that are gone from their project. */
export function removeKept(ids: readonly string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  // A name starts with the file's id (a UUID).
  try { for (const f of dir().list()) if (f instanceof File && gone.has(f.name.slice(0, 36))) f.delete(); } catch (e) { log("warn", "pictures of gone files not removed", e); }
}

type Drawn = Pick<FileRec, "id" | "updated_at" | "created_at">;
const renderFile = (f: Drawn, size: "render" | "thumbnail") => new File(dir(), renderName(f, size));
/** Where the stored picture of a sketch, a progression, a timeline or a board is shown from: the phone's copy of this very version, else the server. */
export function renderSource(f: Drawn, size: "render" | "thumbnail"): Source {
  const kept = renderFile(f, size);
  return kept.exists ? { uri: kept.uri } : { uri: sketchImageUrl(f, size), headers: authHeaders() };
}
/** Keeps the stored pictures of these files on the phone, both sizes; those of earlier versions go. */
export async function fetchRenders(files: readonly Drawn[], go: () => boolean): Promise<void> {
  let failed = 0;
  for (const f of files) for (const size of ["thumbnail", "render"] as const) {
    if (!go()) return;
    const to = renderFile(f, size);
    if (to.exists) continue;
    // One the server does not have is passed over; several in a row are a lost connection.
    try { await File.downloadFileAsync(sketchImageUrl(f, size), to, { headers: authHeaders(), idempotent: true }); failed = 0; } catch (e) { if (++failed > 3) throw e; }
  }
  for (const name of staleRenders(dir().list().flatMap((x) => (x instanceof File ? [x.name] : [])), files)) new File(dir(), name).delete();
}

/** Whether a picture can be shown without the server: it is a file here, or the image view has it on disk. */
export const isHere = async (s: Source) => !/^https?:/.test(s.uri) || !!(await Image.getCachePathAsync(s.uri));
/** Pictures fetched to the disk before they are needed; those that cannot be had are left. In offline mode nothing is asked for. */
export async function fetchAhead(sources: readonly Source[]): Promise<void> {
  const far = [...new Set(sources.map((s) => s.uri))].filter((uri) => /^https?:/.test(uri));
  if (!far.length || isOfflineMode()) return;
  await Promise.all(far.map((uri) => Image.prefetch(uri, { headers: authHeaders(), cachePolicy: "disk" }).catch(() => false)));
}

/**
 * A picture as it can be shown now. The image view knows nothing of offline mode and would ask the server: there only
 * what is on the phone is given to it. `away`: it is not on the phone and cannot be had now; it is tried again once
 * there is a connection.
 */
export function useSource(source: Source | null): { source: Source | null; away: boolean; onError: () => void } {
  const online = useOnline(), offline = isOfflineMode(), uri = source?.uri ?? null, near = !uri || !/^https?:/.test(uri);
  const [found, setFound] = useState<{ uri: string; here: boolean } | null>(null), [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    setFailed(null);
    if (near || !offline) return;
    let on = true;
    void isHere({ uri }).then((here) => { if (on) setFound({ uri, here }); });
    return () => { on = false; };
  }, [uri, online, offline]);
  const known = near || !offline || found?.uri === uri, away = !!uri && (failed === uri || (!near && offline && known && !found?.here));
  return { source: away || !known ? null : source, away, onError: () => setFailed(uri) };
}

/** Bytes of the images kept on the phone. */
export function cacheBytes(): number {
  let bytes = 0;
  try { for (const f of dir().list()) if (f instanceof File) bytes += f.size ?? 0; } catch { /* no folder yet */ }
  return bytes;
}
