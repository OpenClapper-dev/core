import { useEffect, useState } from "react";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import { authHeaders, imageUrl, sketchImageUrl, type ImageSize } from "../api";
import { dataDir } from "../kv";
import { log } from "../log";
import { isOnline, useOnline, wire } from "../net";
import type { Need } from "./needs";
import { earlierRender, earlierRenders, renderName, type Drawn } from "./renders";

/**
 * The pictures kept on the phone (docs/features/offline.md): thumbnails and previews of photos sent from here (moved over
 * from the queue), and those of projects made available offline, with the pictures of their sketches, boards and so on. One
 * that is not in here is loaded from the server (and cached by the image view, for as long as it likes).
 */
type Small = Exclude<ImageSize, "original">;
const dir = () => { const d = dataDir("images"); if (!d.exists) d.create({ intermediates: true }); return d; };
const PART = ".part";
let names: Map<string, number> | null = null;
/** What is kept, by name, with its size: read from the folder once, then kept up with every change. */
export function kept(): ReadonlyMap<string, number> { return index(); }
function index(): Map<string, number> {
  if (names) return names;
  names = new Map();
  // A download that was cut off is no picture.
  try { for (const f of dir().list()) if (f instanceof File) { if (f.name.endsWith(PART)) f.delete(); else names.set(f.name, f.size); } } catch (e) { log("warn", "kept pictures not read", e); }
  return names;
}
const uriOf = (name: string) => new File(dir(), name).uri;

/** Moves a file into the cache (the queue's thumbnail and preview, once uploaded). */
export function cacheImage(id: string, size: Small, from: File) {
  try { if (!from.exists) return; const to = new File(dir(), `${id}-${size}.jpg`); if (to.exists) to.delete(); from.moveSync(to); index().set(to.name, to.size); } catch (e) { log("warn", "cache move failed", { id, size, error: e }); }
}

/** Where an image is shown from: the phone's copy, else the server. */
export interface Source { uri: string; headers?: Record<string, string>; /** For one of the server's: the phone's copy, asked again when it is shown, since it may have come after this was made. */ copy?: () => string | undefined }
export function imageSource(id: string, size: Small): Source {
  const copy = () => { const name = `${id}-${size}.jpg`; return index().has(name) ? uriOf(name) : onPhone.queued?.(id, size) ?? undefined; }, uri = copy();
  return uri ? { uri } : { uri: imageUrl(id, size), headers: authHeaders(), copy };
}
/** The image of a photo that still waits to be uploaded (queue.ts, which uses this module, says it). */
export const onPhone: { queued?: (id: string, size: Small) => string | null } = {};

/** Downloads a picture into its place. It gets its name only once it is whole, so one that was cut off never counts. */
export async function fetchPicture(n: Need, f: Drawn): Promise<void> {
  const part = new File(dir(), n.name + PART); let moved = false;
  const url = n.kind === "photo" ? imageUrl(n.id, n.size as Small) : sketchImageUrl(f, n.size as "render" | "thumbnail");
  try {
    await wire((signal) => File.downloadFileAsync(url, part, { headers: authHeaders(), idempotent: true, signal }));
    const size = part.size;
    if (!size || (n.bytes !== null && size !== n.bytes)) throw new Error(`the download was cut off (${size} of ${n.bytes ?? "?"} bytes)`);
    const to = new File(dir(), n.name);
    if (to.exists) to.delete();
    // From here on `part` is the picture itself: a file that is moved goes by its new name.
    moved = true;
    part.moveSync(to);
    index().set(n.name, size);
    // The picture it had before.
    if (n.kind === "render") for (const old of earlierRenders(index().keys(), f, n.size as "render" | "thumbnail")) if (old !== n.name) drop(old);
  } finally { try { if (!moved && part.exists) part.delete(); } catch { /* the next start clears it */ } }
}
const drop = (name: string) => { index().delete(name); try { const f = new File(dir(), name); if (f.exists) f.delete(); } catch (e) { log("warn", "kept picture not removed", { name, error: e }); } };
/** The pictures of these files leave the phone (files that are gone, a project that is no longer kept). */
export function removeKept(ids: readonly string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  // A name starts with the file's id (a UUID).
  for (const name of [...index().keys()]) if (gone.has(name.slice(0, 36))) drop(name);
}

/** Where the stored picture of a sketch, a progression, a timeline or a board is shown from: the phone's copy of this very picture, without the server also an earlier one, else the server. */
export function renderSource(f: Drawn, size: "render" | "thumbnail"): Source {
  const copy = () => { const name = renderName(f, size), have = index().has(name) ? name : isOnline() ? undefined : earlierRender(index().keys(), f, size); return have && uriOf(have); }, uri = copy();
  return uri ? { uri } : { uri: sketchImageUrl(f, size), headers: authHeaders(), copy };
}

/** Whether a picture can be shown without the server: it is a file here, or the image view has it on disk. */
export const isHere = async (s: Source) => !/^https?:/.test(s.uri) || !!(await Image.getCachePathAsync(s.uri));
/** Pictures fetched to the disk before they are needed; those that cannot be had are left. Without the server nothing is asked for. */
export async function fetchAhead(sources: readonly Source[]): Promise<void> {
  const far = [...new Set(sources.map((s) => s.uri))].filter((uri) => /^https?:/.test(uri));
  if (!far.length || !isOnline()) return;
  await Promise.all(far.map((uri) => Image.prefetch(uri, { headers: authHeaders(), cachePolicy: "disk" }).catch(() => false)));
}

/**
 * A picture as it can be shown now. The image view knows nothing of the server being away and would ask it: then only
 * what is on the phone is given to it. `away`: it is not on the phone and cannot be had now; it is tried again once
 * there is a connection.
 */
export function useSource(asked: Source | null): { source: Source | null; away: boolean; onError: () => void } {
  // A list that was open while its project was made available still holds the server's addresses.
  const online = useOnline(), copy = asked?.copy?.(), source = copy ? { uri: copy } : asked, uri = source?.uri ?? null, near = !uri || !/^https?:/.test(uri);
  const [found, setFound] = useState<{ uri: string; here: boolean } | null>(null), [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    setFailed(null);
    if (near || online) return;
    let on = true;
    void isHere({ uri }).then((here) => { if (on) setFound({ uri, here }); });
    return () => { on = false; };
  }, [uri, online]);
  const known = near || online || found?.uri === uri, away = !!uri && (failed === uri || (!near && !online && known && !found?.here));
  return { source: away || !known ? null : source, away, onError: () => setFailed(uri) };
}
