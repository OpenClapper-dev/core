import { useEffect, useState } from "preact/hooks";
import { History } from "@openclapper/draw";
import * as api from "../api";
import type { FileRec } from "../api";
import { loadFiles, rootOf } from "../files";
import { toastError } from "../hosts";
import { saveInOrder } from "../saving";
import { main } from "../pages";
import { FramesDraft, type FramesDoc } from "./draft";

// One draft per photo for the whole page: stepping on or closing the window leaves nothing unsaved.
const drafts = new Map<string, FramesDraft>();
const listeners = new Set<() => void>();
const told = () => { for (const cb of listeners) cb(); };
main?.addEventListener("pagehide", () => { for (const d of drafts.values()) void d.flush(); });
/** What was changed on a photo's frames is saved now; settles once it is. */
export const saveFrames = (id: string): Promise<void> => drafts.get(id)?.flush() ?? Promise.resolve();

const storedOf = (f: FileRec): FramesDoc => ({ frames: f.photo?.frames ?? [], takenHidden: !!f.photo?.taken_hidden });
function draftOf(f: FileRec): FramesDraft {
  let d = drafts.get(f.id);
  if (!d) drafts.set(f.id, d = new FramesDraft(storedOf(f), {
    history: new History<FramesDoc>(), told, refused: toastError,
    save: async (doc) => {
      await saveInOrder(`frames:${f.id}`, doc, (c) => api.putPhotoFrames(f.id, { frames: c.frames, taken_hidden: c.takenHidden }));
      await loadFiles(rootOf(f), [f.id]);
    },
  }));
  return d;
}

/** A photo's frames to show and change (docs/features/media.md, "Framing"): every window of the page has the same ones. */
export function usePhotoFrames(f: FileRec): FramesDraft {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []);
  const d = draftOf(f);
  useEffect(() => { if (d.adopt(storedOf(f))) told(); }, [f]);
  return d;
}
