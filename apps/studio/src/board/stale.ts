// Whether a board's picture still shows its files as they are (docs/features/board.md, "Its picture"). It is made by
// whoever edits the board; a file that changes while nobody does leaves it behind until the board is opened again. Pure.
import { isCompositionType, type DrawObject } from "@openclapper/model";

interface Dated { id: string; type: string; updated_at: string | null; deleted_at: string | null; refs?: readonly { kind: string; to: string }[] | null }

/**
 * True when there is no picture (and something to draw), or a file it shows changed after it was made: one that is placed
 * or that an area stands for, or one that such a file takes its own picture from (a shot's content, a progression).
 * Rather once too often than not: drawing it again costs a moment.
 */
export function isStale(at: string | undefined, objects: readonly Pick<DrawObject, "kind" | "file" | "link">[], files: ReadonlyMap<string, Dated>, bin: ReadonlyMap<string, Dated>): boolean {
  if (!at) return objects.some((o) => o.kind !== "group");
  const seen = new Set<string>();
  const newer = (id: string | null | undefined, depth: number): boolean => {
    if (!id || seen.has(id)) return false;
    seen.add(id);
    const f = files.get(id) ?? bin.get(id);
    if (!f) return false;
    if ((f.updated_at ?? "") > at || (f.deleted_at ?? "") > at) return true;
    // A composition: whatever is in it, however deep; so in a sketch, whose picture is drawn anew with it.
    if (isCompositionType(f.type)) return (f.refs ?? []).some((r) => (r.kind === "placed" || r.kind === "target") && newer(r.to, depth));
    return depth > 0 && f.type !== "photo" && f.type !== "sketch" && (f.refs ?? []).some((r) => (r.kind === "content" || r.kind === "clip") && newer(r.to, depth - 1));
  };
  return objects.some((o) => newer(o.file, 2) || (!!o.link && "file" in o.link && newer(o.link.file, 0)));
}
