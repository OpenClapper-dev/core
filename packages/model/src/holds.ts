import { fileType, fileTypes } from "./files.ts";

/** What stands first in a folder's line: where one goes on to, then what one mostly looks for. */
const FIRST = ["folder", "collection", "photo"];

/**
 * What a folder or collection holds at any depth, as its row says it in every client (#596): "5 folders · 42 photos",
 * "Empty". Files are counted by type, so a folder of folders does not look empty. `files` are the live files of the
 * root (what a client never lists is left out by the caller); a file inside another file has no container and is not counted.
 */
export function holdsText(files: readonly { id: string; type: string; container: string | null }[], id: string): string {
  const inside = new Map<string, { id: string; type: string }[]>();
  for (const f of files) if (f.container) { const list = inside.get(f.container); if (list) list.push(f); else inside.set(f.container, [f]); }
  const counts = new Map<string, number>(), seen = new Set([id]), open = [id];
  for (let at = open.pop(); at !== undefined; at = open.pop()) {
    for (const f of inside.get(at) ?? []) {
      if (seen.has(f.id)) continue;
      seen.add(f.id); open.push(f.id);
      counts.set(f.type, (counts.get(f.type) ?? 0) + 1);
    }
  }
  const order = [...new Set([...FIRST, ...fileTypes().map((t) => t.type), ...counts.keys()])];
  const parts = order.filter((t) => counts.has(t)).map((t) => { const n = counts.get(t)!, k = fileType(t); return `${n} ${(n === 1 ? k?.label ?? t : k?.plural ?? `${t}s`).toLowerCase()}`; });
  return parts.join(" · ") || "Empty";
}
