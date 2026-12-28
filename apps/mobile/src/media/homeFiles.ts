import { useSyncExternalStore } from "react";
import { canCall, listFiles, type FileRec } from "../api";
import { signedInUserId } from "../auth";
import { log } from "../log";
import { mine, onSettled, outbox, recordOf } from "../outbox/outbox";
import { overlaid, type Op } from "../outbox/ops";
import { persisted } from "../store";

/**
 * The files of one type of the account's home as this phone keeps them (docs/features/offline.md): camera layouts,
 * remotes, hardware. As a project's files, they are the server's last answer with what waits in the outbox laid over it.
 * `keep`: which files of the type are meant.
 */
interface Kept { user: string | null; files: FileRec[] }
const HOME = { home: true } as const;
export function homeFiles(type: string, keep: (f: FileRec) => boolean) {
  const store = persisted<Kept>(`home.${type}.v1`, { user: null, files: [] }, (v) => typeof v === "object" && v !== null && Array.isArray((v as Kept).files));
  const NONE: readonly FileRec[] = [], takenAt = new Map<string, number>();
  const versionOf = (f: FileRec) => f.updated_at ?? f.created_at;

  let last: { files: readonly FileRec[]; ops: Op[]; all: readonly FileRec[] } | null = null;
  // Sending marks an operation without changing it: nothing is shown anew for that.
  const same = (a: readonly Op[], b: readonly Op[]) => a.length === b.length && a.every((o, i) => o === b[i] || (o.n === b[i].n && o.kind === b[i].kind && (o.kind !== "edit" || o.fields === (b[i] as typeof o).fields)));
  /** The files as they are shown; the same list until one of them changed. */
  const all = (): readonly FileRec[] => {
    const k = store.get(), user = signedInUserId(), files = k.user === user || !user ? k.files : NONE, ops = mine(outbox.get()).filter((o) => o.type === type && "home" in o.root);
    if (last?.files === files && same(last.ops, ops)) return last.all;
    last = { files, ops, all: overlaid(files, ops, HOME, user, recordOf) };
    return last.all;
  };
  const subscribe = (cb: () => void) => {
    let was = all();
    const heard = () => { const now = all(); if (now !== was) { was = now; cb(); } };
    const offs = [store.subscribe(heard), outbox.subscribe(heard)];
    return () => { for (const off of offs) off(); };
  };
  const put = (files: FileRec[]) => store.set({ user: signedInUserId(), files });
  /** Takes a file the server answered with, unless a newer one is here. */
  const take = (f: FileRec) => {
    if (!keep(f)) return;
    const files = store.get().files, had = files.find((x) => x.id === f.id);
    takenAt.set(f.id, Date.now());
    if (!had) put([...files, f]); else if (versionOf(had) <= versionOf(f)) put(files.map((x) => (x === had ? f : x)));
  };
  onSettled((op, f) => {
    if (op.type !== type || !("home" in op.root)) return;
    if (f && !f.deleted_at) take(f); else if (store.get().files.some((x) => x.id === op.id)) put(store.get().files.filter((x) => x.id !== op.id));
  });

  let loading: Promise<void> | null = null;
  /** Reads them again; the last copy stays when the server is not reached. */
  const load = (): Promise<void> => {
    loading ??= (async () => {
      if (!canCall()) return;
      const asked = Date.now();
      try {
        const got = (await listFiles(HOME, { type, body: true })).filter(keep), had = new Map(store.get().files.map((f) => [f.id, f])), ids = new Set(got.map((f) => f.id));
        // An answer that came in while the list was on its way knows better than the list.
        const since = (f: FileRec) => (takenAt.get(f.id) ?? 0) >= asked;
        put([...got.map((f) => { const h = had.get(f.id); return h && since(h) && versionOf(h) > versionOf(f) ? h : f; }), ...[...had.values()].filter((h) => !ids.has(h.id) && since(h))]);
      } catch (e) { log("info", "home files not loaded", { type, error: e }); }
    })().finally(() => { loading = null; });
    return loading;
  };
  return { all, use: () => useSyncExternalStore(subscribe, all), subscribe, take, load, get: (id: string) => all().find((f) => f.id === id) };
}
