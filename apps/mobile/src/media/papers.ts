import type { SketchBody } from "@openclapper/model";
import { canCall, getFile, type FileRec } from "../api";
import { persisted } from "../store";
import { pictureVersion } from "./renders";

/**
 * The paper a sketch is drawn on: its shape, and whether it is transparent. Sketch bodies are not in the library (they can
 * be large), so one is read once and what it says is kept on the phone: without it a sketch's picture has the wrong shape.
 */
interface Paper { at: string; aspect: number; clear: boolean }
const papers = persisted<Record<string, Paper>>("papers.v1", {});
const waiting = new Set<string>();

export const usePapers = papers.use;
/** Of a sketch on paper; one on a photo has none, and one never read is not known. */
export const paperOf = (f: FileRec): Paper | undefined => papers.get()[f.id];
/** Whether a sketch's paper is known as it is now; one on a photo has none. */
export const knowsPaper = (f: FileRec) => !!f.refs?.some((r) => r.kind === "base") || paperOf(f)?.at === pictureVersion(f);
/** Reads a sketch's paper unless it is known. */
export async function learnPaper(f: FileRec): Promise<void> {
  if (knowsPaper(f) || waiting.has(f.id) || !canCall()) return;
  waiting.add(f.id);
  try {
    const s = ((await getFile(f.id)).body as unknown as SketchBody | undefined)?.surface;
    if (s?.kind === "blank") papers.set((p) => ({ ...p, [f.id]: { at: pictureVersion(f), aspect: s.aspect, clear: s.color === null } }));
  } catch { /* known as before; asked again when it is shown next */ } finally { waiting.delete(f.id); }
}
