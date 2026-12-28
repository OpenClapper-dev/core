// The scripts that windows of this page are writing right now. Such a window holds the script's lock, its text and its
// history, so a change that comes from elsewhere on the page (a character renamed, cues.ts) is a step of its own there.
import type { ScriptElement } from "@openclapper/model";

export interface ScriptWriter {
  elements: () => readonly ScriptElement[];
  /** Changes the text as one step of the window's history, and saves it. */
  change: (fn: (els: readonly ScriptElement[]) => ScriptElement[]) => Promise<unknown>;
}
const open = new Map<string, ScriptWriter>();
/** A window writes this script from now on; the answer ends that. */
export function writesScript(id: string, w: ScriptWriter): () => void {
  open.set(id, w);
  return () => { if (open.get(id) === w) open.delete(id); };
}
/** The window of this page that writes a script, if there is one. */
export const scriptWriter = (id: string): ScriptWriter | undefined => open.get(id);
