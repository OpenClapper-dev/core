import { applyContent, CONTENT_FOLDER, contentList, contentOwner, type ContentOp } from "@openclapper/model";
import { restoreFiles, type FileRec } from "../api";
import { edit, libraryFile, loadLibrary } from "../media/library";
import { make, mine, outbox, remove, undo } from "../outbox/outbox";
import { persisted } from "../store";
import { toast } from "../ui";

/**
 * Changing the content of a file on the phone (docs/features/files.md, "Content"; #774), at once here and through the outbox
 * like everything else, so offline too. The model's rule works out the lists (`applyContent`, the server's own); each list
 * that is different goes as it was and as it is now, and is brought together with what was changed elsewhere meanwhile.
 */
const get = (id: string) => libraryFile(id) ?? undefined;

/** Makes these changes; what the content does not take is answered in words, and nothing is changed. */
export function changeContent(ops: readonly ContentOp[]): string | null {
  const r = applyContent(ops, get);
  if (!r.ok) return r.error;
  // A folder goes to its new place before the lists say so: the server takes none in that lies elsewhere.
  for (const [id, to] of r.change.moved) edit(id, { inside: to });
  for (const [id, list] of r.change.lists) edit(id, { content: list });
  return null;
}
/** The same, with the refusal said. Answers whether it was done. */
export function change(ops: readonly ContentOp[]): boolean {
  const no = changeContent(ops);
  if (no) toast(no.charAt(0).toUpperCase() + no.slice(1), "danger");
  return !no;
}

/** A new folder on top of a content, or of a folder of it. */
export function newFolder(holder: FileRec, name: string): FileRec | null {
  const no = applyContent([{ op: "folder", to: holder.id, id: "00000000-0000-4000-8000-000000000000", name }], get);
  if (!no.ok) { toast(no.error.charAt(0).toUpperCase() + no.error.slice(1), "danger"); return null; }
  const f = make({ project_id: holder.project_id! }, CONTENT_FOLDER, { name, internal_of: holder.id }), had = contentList(get(holder.id));
  edit(holder.id, { content: [f.id, ...had] });
  return f;
}

/** Deletes a folder with the folders in it; its files stay. Undo in the toast, also once it was sent. */
export function deleteFolder(f: FileRec) {
  remove(f, true);
  toast(`“${f.name}” is deleted. Its files stay in Files`, "neutral", { label: "Undo", run: () => {
    const op = mine(outbox.get()).find((o) => o.kind === "remove" && o.id === f.id);
    if (op) { undo(op.n); return; }
    // One that never reached the server left nothing behind to bring back.
    if (f.unsent) { toast("It was not on the server yet: make it again", "neutral"); return; }
    void restoreFiles([f.id]).then(() => loadLibrary()).catch((e: unknown) => toast((e as Error).message, "danger"));
  } });
}

/** The folders that are folded, per file whose content it is; kept on this device. */
const folded = persisted<Record<string, string[]>>("contentFolded.v1", {});
export function useFolded(file: string): [ReadonlySet<string>, (folder: string) => void] {
  const list = folded.use()[file] ?? NONE;
  return [new Set(list), (folder) => folded.set((all) => { const had = all[file] ?? NONE; return { ...all, [file]: had.includes(folder) ? had.filter((x) => x !== folder) : [...had, folder] }; })];
}
const NONE: string[] = [];
export const ownerOf = (f: FileRec): FileRec => contentOwner(f, get) ?? f;
