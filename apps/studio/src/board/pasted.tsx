// Images pasted on a board or dropped on it from outside (#590): each becomes a photo made inside the board, uploaded
// through the import's queue (media.ts). While it uploads a placeholder stands in its place; the file is placed, in one
// step, once the server has the photo, since a board that names a file the server does not know lets go of it.
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Icon, Spinner } from "@openclapper/design";
import { inRows, type P } from "@openclapper/draw";
import { BOARD_UNIT, defaultFolderOf, placedSize } from "@openclapper/model";
import type { FileRec } from "../api";
import * as store from "../files";
import { toast, toastError } from "../hosts";
import { overlayOpen } from "../keys";
import { dropStuck, importFiles, refusalOf, retryUploads, uploaded, useUploads } from "../media";
import { isRedrawn, onlyImageLink, pastedNames, type Incoming } from "./paste";
import { placeRoot } from "../place";
import { getPrefs } from "../prefs";

/** Between images that come together, in px of the board. */
const GAP = 24;
/** The board's lock holds a minute after its window has closed (nobody renews it any more): the pictures under way have to be there, and saved, before. */
const AFTER_CLOSING_MS = 40_000;
export interface PlacedImage { file: string; x: number; y: number; w: number; h: number }
interface Waiting extends PlacedImage { url: string; name: string; batch: number }

/** The image as the server stores it, and its proportions. */
async function readImage(file: File, page: Document): Promise<{ file: File; aspect: number }> {
  const bmp = await createImageBitmap(file);
  try {
    const aspect = bmp.width / bmp.height;
    if (!isRedrawn(file.type)) return { file, aspect };
    const cv = page.createElement("canvas");
    cv.width = bmp.width; cv.height = bmp.height;
    cv.getContext("2d")!.drawImage(bmp, 0, 0);
    const png = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
    if (!png) throw new Error("not readable");
    return { file: new File([png], file.name, { type: "image/png", lastModified: file.lastModified }), aspect };
  } finally { bmp.close(); }
}

/** The folder in Photos that pasted pictures go to, made with the first of them. */
async function pastedFolder(projectId: string, files: readonly FileRec[], photos: string): Promise<string> {
  return files.find((f) => f.type === "folder" && f.container === photos && f.name === PASTED)?.id ?? (await store.create(placeRoot(projectId), "folder", { name: PASTED, container: photos })).id;
}
const PASTED = "Pasted";
/** Where new pictures go (Settings › Files): null, they are the board's own; else the folder they lie in. */
async function placeOfPasted(projectId: string, files: readonly FileRec[]): Promise<{ id: string; name: string } | null> {
  const to = getPrefs().pastedTo, photos = to === "board" ? null : defaultFolderOf(files, "photo");
  return !photos ? null : to === "photos" ? { id: photos.id, name: photos.name } : { id: await pastedFolder(projectId, files, photos.id), name: `${photos.name} › ${PASTED}` };
}

const incoming = (d: DataTransfer): Omit<Incoming, "files"> & { files: File[] } => ({ files: [...d.files], text: (t) => d.getData(t) });
/** A drag from outside the page that may hold an image. The page's own drags do not use the browser's. */
const fromOutside = (e: DragEvent) => !!e.dataTransfer?.types.some((t) => t === "Files" || t === "text/uri-list");

export function usePasted({ f, files, projectId, off, active, host, at, middle, onReady }: {
  /** The board. */
  f: FileRec; files: readonly FileRec[]; projectId: string;
  /** Someone else edits. */
  off: boolean; active: boolean;
  /** The element the board is seen in. */
  host: { current: HTMLElement | null };
  /** The point of the board under a point of the screen, and the middle of what is seen. */
  at: (e: { clientX: number; clientY: number }) => P; middle: () => P;
  /** The photos are there: place them. */
  onReady: (images: PlacedImage[]) => void;
}) {
  const [waiting, setWaiting] = useState<Waiting[]>([]), uploads = useUploads(), pointer = useRef<{ clientX: number; clientY: number } | null>(null), batch = useRef(0), [over, setOver] = useState(false);
  const kept = useRef(waiting);
  kept.current = waiting;
  useEffect(() => () => { for (const w of kept.current) URL.revokeObjectURL(w.url); }, []);
  const drop = (ids: readonly string[]) => setWaiting((was) => was.filter((w) => { const gone = ids.includes(w.file); if (gone) URL.revokeObjectURL(w.url); return !gone; }));

  const take = async (list: File[], point: P, pasted: boolean) => {
    const page = host.current?.ownerDocument;
    if (!page) return;
    const read: { file: File; aspect: number }[] = [];
    for (const x of list) {
      const why = isRedrawn(x.type) ? null : refusalOf(x);
      if (why) { toast(`${pasted ? "The image" : `“${x.name}”`} cannot be placed: ${why}`, { tone: "warning" }); continue; }
      try { read.push(await readImage(x, page)); } catch { toast(`${pasted ? "The image" : `“${x.name}”`} cannot be read`, { tone: "warning" }); }
    }
    if (!read.length) return;
    let to: Awaited<ReturnType<typeof placeOfPasted>>;
    try { to = await placeOfPasted(projectId, files); } catch (e) { toastError(e); return; }
    const names = pastedNames(files.filter((x) => (to ? x.container === to.id : x.internal_of === f.id)).map((x) => x.name).concat(kept.current.map((w) => w.name)), read.length);
    const named = read.map((r, i) => (pasted ? new File([r.file], names[i], { type: r.file.type, lastModified: r.file.lastModified }) : r.file));
    const { queued } = importFiles(placeRoot(projectId), named, to?.id ?? null, to ? undefined : f.id), sizes = read.map((r) => placedSize(r.aspect)), spots = inRows(sizes, point, GAP / BOARD_UNIT), n = ++batch.current;
    if (to) toast(`${named.length === 1 ? `“${named[0].name.replace(/\.\w+$/, "")}” is` : `${named.length} pictures are`} in ${to.name}`, { tone: "success" });
    setWaiting((was) => [...was, ...queued.map((file, i): Waiting => ({ file, x: spots[i][0], y: spots[i][1], ...sizes[i], url: URL.createObjectURL(named[i]), name: named[i].name, batch: n }))]);
  };
  /** Takes what came in; false when nothing of it is for the board. */
  const receive = (d: DataTransfer, point: P, pasted: boolean): boolean => {
    const got = incoming(d), images = got.files.filter((x) => x.type.startsWith("image/") || /\.hei[cf]$/i.test(x.name));
    if (images.length) { void take(images, point, pasted); return true; }
    if (onlyImageLink(got)) { toast("Copy the image itself, not its link", { tone: "info" }); return true; }
    if (got.files.length) { toast("Only images can be placed from outside", { tone: "warning" }); return true; }
    return false;
  };
  const now = useRef(receive);
  now.current = receive;

  useEffect(() => {
    const page = host.current?.ownerDocument;
    if (!page || off || !active) return;
    const paste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || !e.clipboardData || overlayOpen() || (e.target as Element | null)?.closest?.("input, textarea, [contenteditable]")) return;
      if (now.current(e.clipboardData, pointer.current ? at(pointer.current) : middle(), true)) e.preventDefault();
    };
    page.addEventListener("paste", paste);
    return () => page.removeEventListener("paste", paste);
  });

  // Those that came together are placed together, once none of them is on its way any more.
  const known = new Map(files.map((x) => [x.id, x]));
  const there = (w: Waiting) => !!known.get(w.file)?.photo?.stored.preview, stuck = (w: Waiting) => !there(w) && uploads.get(w.file)?.state === "stuck";
  const ready = off ? [] : waiting.filter((w) => there(w) && waiting.every((x) => x.batch !== w.batch || there(x) || stuck(x)));
  useEffect(() => {
    if (!ready.length) return;
    drop(ready.map((w) => w.file));
    onReady(ready.map(({ file, x, y, w, h }) => ({ file, x, y, w, h })));
  }, [ready.map((w) => w.file).join()]);

  return {
    over,
    /** For a window that has closed: the images that were still under way, once they are there; null when there were none. */
    rest: (): Promise<PlacedImage[]> | null => {
      const left = kept.current;
      return left.length ? uploaded(left.map((w) => w.file), AFTER_CLOSING_MS).then((ids) => left.filter((w) => ids.includes(w.file)).map(({ file, x, y, w, h }) => ({ file, x, y, w, h }))) : null;
    },
    /** Pictures chosen on this device: they go to the middle of the view, as a dropped file does. */
    add: (list: File[]) => { if (!off) void take(list, middle(), false); },
    /** For the element the board is seen in. */
    props: {
      onPointerMove: (e: PointerEvent) => { pointer.current = { clientX: e.clientX, clientY: e.clientY }; },
      onPointerLeave: () => { pointer.current = null; },
      onDragOver: (e: DragEvent) => { if (!fromOutside(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = off ? "none" : "copy"; if (!over && !off) setOver(true); },
      onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) setOver(false); },
      onDrop: (e: DragEvent) => { if (!fromOutside(e)) return; e.preventDefault(); setOver(false); if (!off) receive(e.dataTransfer!, at(e), false); },
    },
    /** Over the objects, in shares of the surface as they are. */
    view: waiting.map((w) => (
      <span key={w.file} className={stuck(w) ? "bd-wait is-stuck" : "bd-wait"} style={{ left: `${w.x * 100}%`, top: `${w.y * 100}%`, width: `${w.w * 100}%`, height: `${w.h * 100}%` }}>
        <img src={w.url} alt="" />
        <span className="bd-wait__say">
          {stuck(w) ? <><Icon name="warning" size={16} /><span>{uploads.get(w.file)?.error ?? "Not uploaded"}</span>
            <Button size="sm" onClick={retryUploads}>Try again</Button><Button size="sm" onClick={() => { dropStuck(w.file); drop([w.file]); }}>Remove</Button></>
            : <><Spinner size={16} />Uploading</>}
        </span>
      </span>
    )),
  };
}
