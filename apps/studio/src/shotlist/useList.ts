import { readShotList, shotListBody, shotListRefs, withValues, type ShotListDoc, type ShotState } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { loadFiles, rootOf, saveFile } from "../files";
import { toastError } from "../hosts";
import { usePending } from "../saving";

/** What was sent last for each list, so the next change goes out after it: a value of a row just added must find the row. */
const last = new Map<string, Promise<unknown>>();
function inTurn(f: FileRec, send: () => Promise<unknown>): Promise<void> {
  const mine = (last.get(f.id) ?? Promise.resolve()).then(send).catch(toastError).finally(() => { if (last.get(f.id) === mine) last.delete(f.id); return loadFiles(rootOf(f), [f.id]); });
  last.set(f.id, mine);
  return mine as Promise<void>;
}

/**
 * A shot list as its window edits it: the stored file, or the change on its way until the store has it, so a drag or a
 * mark shows at once. What the list is (its day, its rows and their order) is saved whole, the last save stands; what a
 * row carries (minutes, its state) goes to that row alone, so neither undoes what the phone does meanwhile.
 */
export function useList(f: FileRec) {
  const [doc, edit] = usePending(readShotList(f.body, f.refs));
  return {
    doc,
    save: (change: Partial<ShotListDoc> | ((d: ShotListDoc) => Partial<ShotListDoc>)) =>
      edit((d) => ({ ...d, ...(typeof change === "function" ? change(d) : change) }), (next) => inTurn(f, () => saveFile(f.id, { body: shotListBody(next), refs: shotListRefs(next) }))),
    set: (keys: string[], values: { minutes?: number | null; state?: ShotState }) =>
      edit((d) => ({ ...d, rows: withValues(d.rows, keys, values) }), () => inTurn(f, () => api.setEntries(f.id, [{ entries: keys, values }]))),
  };
}
