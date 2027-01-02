// Changing the content of a file (#774, docs/features/files.md, "Content") from anywhere on the page: every change is what
// was done (added, moved, a folder made), sent at once. A window that shows the file shows the change before the server has
// answered; one that edits it under a lock (a shot) lends its lock, so nobody is refused by a window of their own.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { afterContent, applyContent, CONTENT_FOLDER, contentOwner, fileType, undoContent, type ContentOp } from "@openclapper/model";
import type { FileRec, Root } from "../api";
import { Held, underLock } from "../briefLock";
import * as store from "../files";
import { toast, toastError } from "../hosts";
import type { EditLock } from "../lock";

/** A content folder that was just made, as it is shown until the server answers. */
const newFolder = (root: Root) => (id: string, name: string, inside: string): FileRec => ({
  id, project_id: root === "home" ? null : root.project, home: root === "home", type: CONTENT_FOLDER, name, container: null, internal_of: inside, fixed: null,
  created_at: new Date().toISOString(), updated_at: null, created_by: null, deleted_at: null, lock: null, body_version: fileType(CONTENT_FOLDER)!.version, body: {}, refs: [], values: {},
});

/** A window that shows a file's content: its token for the edit lock, and how it makes changes. */
interface Open { holder: () => string | undefined; /** Whether it may change the file: nobody else edits it. */ can: () => boolean; run: (ops: readonly ContentOp[]) => Promise<boolean> }
const open = new Map<string, Open>();

/** The files whose contents these changes are about. */
function ownersOf(root: Root, ops: readonly ContentOp[]): FileRec[] {
  const at = store.filesById(root), get = (id: string) => at.get(id);
  const holders = ops.flatMap((o) => (o.op === "add" || o.op === "folder" ? [o.to] : o.op === "remove" ? [o.from] : o.op === "move" ? [o.from, o.to] : [o.of]));
  return [...new Map(holders.flatMap((id) => contentOwner(get(id), get) ?? []).map((f) => [f.id, f])).values()];
}
/**
 * Runs something with the edit locks of these files that have one: a window of this page that edits one lends its own, the
 * others are taken for the moment. `as`: the lock the caller holds already. Refused (`Held`) while somebody else has one.
 */
export async function withLocks<T>(files: readonly FileRec[], run: (holder: string | undefined) => Promise<T>, as?: string): Promise<T> {
  const locked = files.filter((f) => fileType(f.type)?.lockable), lent = as ?? locked.map((f) => open.get(f.id)?.holder()).find(Boolean);
  const rest = locked.filter((f) => !open.get(f.id)?.holder());
  const next = async (i: number, holder: string | undefined): Promise<T> => (i === rest.length ? run(holder) : underLock(rest[i].id, rest[i].type, (h) => next(i + 1, h), holder));
  return next(0, lent);
}
/** Makes changes of contents; throws what the server or a lock has against them. */
export async function changeContents(root: Root, ops: readonly ContentOp[]): Promise<void> {
  const owners = ownersOf(root, ops);
  if (!owners.length) return;
  const shown = owners.length === 1 ? open.get(owners[0].id) : undefined;
  if (shown?.can()) { if (!(await shown.run(ops))) throw new Said(); return; }
  await withLocks(owners, (holder) => store.changeContent(root, owners[0].id, ops, holder));
}
/** It failed, and the person was told. */
export class Said extends Error {}
/** Says why a change was not made. */
export function notChanged(e: unknown, nameOf?: (id: string) => string | null) {
  if (e instanceof Said) return;
  if (!(e instanceof Held)) { toastError(e); return; }
  const who = e.by && nameOf?.(e.by);
  toast(`Nothing changed: ${who ? `${who} is editing it` : "it is being edited by somebody else, or in another window of yours"}`, { tone: "warning" });
}
/** What takes these changes back, as the files are now; asked before they are made. */
export const undoOf = (root: Root, ops: readonly ContentOp[]): ContentOp[] => { const at = store.filesById(root); return undoContent(ops, (id) => at.get(id)); };

/**
 * The content of the file a window is about, as the window shows it: the project's files with the changes under way laid
 * over them. `lock`: the file is edited under it, and nothing is changed without it.
 */
export function useContent(f: FileRec, files: ReadonlyMap<string, FileRec>, lock?: { current: EditLock | null }) {
  const [waiting, setWaiting] = useState<readonly (readonly ContentOp[])[]>([]), root = store.rootOf(f);
  const line = useRef<Promise<unknown>>(Promise.resolve()), file = useRef(f);
  file.current = f;
  const map = useMemo(() => {
    if (!waiting.length) return files;
    const m = new Map(files);
    for (const ops of waiting) for (const [id, x] of afterContent(ops, (id) => m.get(id), newFolder(root))) m.set(id, x);
    return m;
  }, [files, waiting]);
  const seen = useRef(map);
  seen.current = map;
  useEffect(() => { lock?.current?.noted(f); }, [f.updated_at]);
  /** Makes changes, shown at once; false when they were not made (the person was told). One after the other, in the order they were asked for. */
  const run = (ops: readonly ContentOp[]): Promise<boolean> => {
    if (!ops.length) return Promise.resolve(true);
    const l = lock?.current;
    // Watching: somebody else edits it, or nobody until Edit.
    if (l && !l.held()) return Promise.resolve(false);
    const fits = applyContent(ops, (id) => seen.current.get(id));
    if (!fits.ok) { toastError(new Error(fits.error)); return Promise.resolve(false); }
    setWaiting((w) => [...w, ops]);
    const sent = line.current.then(async () => {
      try { await withLocks(ownersOf(root, ops).filter((x) => x.id !== file.current.id), (h) => store.changeContent(root, file.current.id, ops, h), l?.holder); return true; }
      catch (e) { notChanged(e); return false; }
      finally { setWaiting((w) => w.filter((x) => x !== ops)); }
    });
    line.current = sent;
    return sent;
  };
  const now = useRef(run);
  now.current = run;
  useEffect(() => {
    const me: Open = { holder: () => (lock?.current?.held() ? lock.current.holder : undefined), can: () => !lock?.current || lock.current.held(), run: (ops) => now.current(ops) };
    open.set(f.id, me);
    return () => { if (open.get(f.id) === me) open.delete(f.id); };
  }, [f.id]);
  return { /** The file with its list as it is shown. */ f: map.get(f.id) ?? f, map, run, /** Waits for what is on its way. */ flush: async () => { await line.current; } };
}
