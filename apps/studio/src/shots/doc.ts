// What a shot, a set or a location holds, as a window edits it (docs/features/shots.md): its content list. Changes show at
// once and are saved a moment later as one PUT of the file's references; the store reads the file again after. A shot is
// edited under its lock (lock.ts): only the window that holds it changes it, and its saves carry the token. The shot's live
// room streams the content to watchers. A shot's progressions are documents of their own (tracks/doc.ts).
import { useEffect, useRef, useState } from "preact/hooks";
import type { FileRec } from "../api";
import { loadFiles, rootOf, saveFile } from "../files";
import { toastError } from "../hosts";
import type { EditLock } from "../lock";

export interface Doc { content: string[] }

const SAVE_AFTER_MS = 400;

export const docOf = (f: Pick<FileRec, "refs">): Doc => ({ content: (f.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to) });
const contentRefs = (d: Doc) => d.content.map((to) => ({ kind: "content", to }));

/**
 * A window's copy of the list: changed at once, saved shortly after, replaced when the file changed elsewhere and nothing
 * is pending or being saved.
 */
export function useDoc(f: FileRec, lock?: { current: EditLock | null }) {
  const [doc, setDoc] = useState(() => docOf(f));
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null), latest = useRef(doc), saving = useRef(0), file = useRef(f);
  latest.current = doc; file.current = f;
  useEffect(() => { if (!pending.current && !saving.current) { latest.current = docOf(f); setDoc(latest.current); lock?.current?.noted(f); } }, [f.updated_at]);
  /** What a save sends. */
  const mine = () => ({ refs: contentRefs(latest.current) });
  const save = async () => {
    pending.current = null;
    const l = lock?.current, at = file.current;
    if (l && !l.held()) return false;
    saving.current++;
    try { return !!(await (l ? l.save() : saveFile(at.id, mine()))); }
    catch (e) { toastError(e); return false; }
    finally { await loadFiles(rootOf(at), [at.id]); saving.current--; }
  };
  useEffect(() => () => { if (pending.current) { clearTimeout(pending.current); void save(); } }, []);
  const change = (next: Doc | ((d: Doc) => Doc)) => {
    // Watching: someone else edits it (or nobody, until Edit).
    if (lock?.current && !lock.current.editing) return;
    const d = typeof next === "function" ? next(latest.current) : next;
    latest.current = d; setDoc(d);
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void save(), SAVE_AFTER_MS);
    lock?.current?.send(() => ({ body: {}, refs: contentRefs(latest.current) }));
  };
  /** What the server or the live room says the file is now: nothing of this window's is kept (lock.ts handed it over). */
  const reset = (x: Pick<FileRec, "body" | "refs">) => { if (pending.current) { clearTimeout(pending.current); pending.current = null; } const d = docOf(x); latest.current = d; setDoc(d); };
  /** Saves now what is pending (before something that reads the server, such as binning); false when that failed. */
  const flush = async () => { if (!pending.current) return true; clearTimeout(pending.current); return await save(); };
  return { doc, change, flush, reset, mine };
}
