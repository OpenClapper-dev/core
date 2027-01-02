// What a drop on a content, a folder of one or the project does with what is dragged (#774): the rule Files has, for links.
// Plain moves, Ctrl copies, Alt links; the files themselves never move. Pure, so `dropSays` (fileOps.tsx) can say it while
// one drags and the drop does the same.
import { contentList, contentMisfit, folderMisfit, isContentFolder, type ContentOp } from "@openclapper/model";
import type { DropMode } from "@openclapper/design";
import type { FileRec } from "../api";

type Get = (id: string) => FileRec | undefined;
export interface ContentDrop {
  /** The verb, for the label; what follows is the place. */
  verb: "Move to" | "Copy to" | "Link in" | "Add to" | "Move here" | "Stays here";
  ops: ContentOp[];
  /** Folders a copy is made of: the server makes those. */
  copies: FileRec[];
  /** How many files and folders it takes. */
  taken: FileRec[];
}
/**
 * A drop into `holder` (a file with a content, or a folder of one). `from`: for what was dragged out of a content, by its
 * id, what held it there; a file from Files has none and is added with any key. `before`: the entry it is let go before
 * (null: at the end); absent: anywhere in it.
 */
export function contentDrop(get: Get, holder: FileRec, list: readonly FileRec[], from: ReadonlyMap<string, string>, mode: DropMode, before?: string | null): ContentDrop | null {
  const had = contentList(holder), ops: ContentOp[] = [], copies: FileRec[] = [], taken: FileRec[] = [], stay: string[] = [], add: string[] = [], go = new Map<string, string[]>();
  let moves = false;
  for (const f of list) {
    const at = from.get(f.id), folder = isContentFolder(f);
    if (folder) {
      if (mode === "link") continue;
      if (mode === "copy") { if (!folderMisfit(holder, f, get, true)) { copies.push(f); taken.push(f); } continue; }
      if (f.internal_of === holder.id) { stay.push(f.id); taken.push(f); continue; }
      if (folderMisfit(holder, f, get)) continue;
    } else if (at === holder.id) {
      // It is in there once, and stands somewhere else from now on.
      if (mode === "move") { stay.push(f.id); taken.push(f); }
      continue;
    } else if (had.includes(f.id) || contentMisfit(holder, f, get) || (f.type === "progression")) continue;
    taken.push(f);
    if (at !== undefined && mode === "move") { moves = true; go.set(at, [...(go.get(at) ?? []), f.id]); } else if (folder) { moves = true; go.set(f.internal_of!, [...(go.get(f.internal_of!) ?? []), f.id]); } else add.push(f.id);
  }
  if (!taken.length) return null;
  for (const [x, files] of go) ops.push({ op: "move", from: x, to: holder.id, files, before });
  if (add.length) ops.push({ op: "add", to: holder.id, files: add, before });
  if (!ops.length && !copies.length) {
    if (before === undefined) return { verb: "Stays here", ops: [], copies, taken };
    const rest = had.filter((x) => !stay.includes(x)), i = before && rest.includes(before) ? rest.indexOf(before) : before ? had.slice(0, had.indexOf(before)).filter((x) => !stay.includes(x)).length : rest.length;
    const next = [...rest.slice(0, i), ...stay, ...rest.slice(i)];
    return next.join() === had.join() ? { verb: "Stays here", ops: [], copies, taken } : { verb: "Move here", ops: [{ op: "move", from: holder.id, to: holder.id, files: stay, before: rest[i] ?? null }], copies, taken };
  }
  if (stay.length && before !== undefined) ops.push({ op: "move", from: holder.id, to: holder.id, files: stay, before });
  const out = list.some((f) => from.has(f.id) || isContentFolder(f));
  return { verb: copies.length || (out && !moves && mode === "copy") ? "Copy to" : moves ? "Move to" : out && mode === "link" ? "Link in" : "Add to", ops, copies, taken };
}
