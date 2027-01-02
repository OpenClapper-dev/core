import { useEffect, useState } from "preact/hooks";
import { copyName, siblingNames, type ContentOp } from "@openclapper/model";
import * as api from "./api.ts";
import type { FileRec, Root } from "./api.ts";
import { saveInOrder } from "./saving.ts";

/**
 * The files of a root, one copy for every window (docs/rewrite/07-organisation.md): the Files app,
 * the desktop's icons, the taskbar's pins and the recycle bin all read this store, so a change in
 * one shows in all. A change goes to the server first and what it changed is read again: the one
 * file when only its own record changed, else the root; nothing is guessed locally (#599: reading
 * the root after every save cost a project's worth of database rows each time).
 */
export interface RootFiles { files: FileRec[] | null; bin: FileRec[] | null; error: string | null }
const EMPTY: RootFiles = { files: null, bin: null, error: null };

export const rootKey = (r: Root) => (r === "home" ? "home" : r.project);
const roots = new Map<string, RootFiles>();
const listeners = new Set<() => void>();
const notify = () => { for (const cb of listeners) cb(); };
const put = (r: Root, change: Partial<RootFiles>) => { roots.set(rootKey(r), { ...(roots.get(rootKey(r)) ?? EMPTY), ...change }); notify(); };

export const getRoot = (r: Root): RootFiles => roots.get(rootKey(r)) ?? EMPTY;

// Reads of one root run one after the other, so what a later read found is never replaced by an earlier one's
// answer. `rootAt` and `fileAt`: when the last read of the root, or of one file, began; a change heard before that
// is in what it read.
interface Reads { line: Promise<void>; waiting: Promise<void> | null; rootAt: number; fileAt: Map<string, number> }
const reads = new Map<string, Reads>();
let account = 0;
function readsOf(key: string): Reads {
  let x = reads.get(key);
  if (!x) reads.set(key, x = { line: Promise.resolve(), waiting: null, rootAt: 0, fileAt: new Map() });
  return x;
}
function inLine(key: string, run: () => Promise<void>): Promise<void> {
  const x = readsOf(key);
  return x.line = x.line.then(run, run);
}

async function readRoot(r: Root): Promise<void> {
  const x = readsOf(rootKey(r)), mine = account;
  x.rootAt = performance.now();
  x.fileAt.clear();
  try {
    const [files, bin] = await Promise.all([api.fetchFiles(r), api.fetchBin(r)]);
    if (mine === account) put(r, { files, bin, error: null });
  } catch (e) { if (mine === account) put(r, { error: (e as Error).message }); }
}

/** Read a root's live files and its bin again. A read that waits for its turn answers every call until it starts. */
export function loadRoot(r: Root): Promise<void> {
  const x = readsOf(rootKey(r));
  return x.waiting ??= inLine(rootKey(r), () => { x.waiting = null; return readRoot(r); });
}

/** More files than this are not read one by one: the root is read once. */
const ONE_BY_ONE = 16;
// As the server lists them: by name without case (ASCII's only, as SQLite's NOCASE), then by id.
const fold = (s: string) => s.replace(/[A-Z]+/g, (c) => c.toLowerCase());
const inOrder = (a: FileRec, b: FileRec) => { const x = fold(a.name), y = fold(b.name); return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0; };

/**
 * Read these files again and put them into the root's list (#599): for a change of nothing but their own records
 * (a body, a name, values, a photo's images). Anything it cannot place (a file that left the list, a file not
 * found, another root's) reads the root instead.
 */
export function loadFiles(r: Root, ids: readonly string[]): Promise<void> {
  const key = rootKey(r), want = [...new Set(ids)];
  if (!want.length) return Promise.resolve();
  if (want.length > ONE_BY_ONE || !roots.get(key)?.files) return loadRoot(r);
  return inLine(key, async () => {
    const x = readsOf(key), mine = account, at = performance.now();
    for (const id of want) x.fileAt.set(id, at);
    try {
      const fresh = await Promise.all(want.map((id) => api.fetchFile(id)));
      const cur = roots.get(key)?.files;
      if (mine !== account) return;
      if (!cur) throw new Error("the root is not read yet");
      const listed = new Set(cur.map((f) => f.id));
      // A binned file that was not listed changed nothing here (a photo's image arriving for a copy in the bin).
      const live = fresh.filter((f) => !f.deleted_at || listed.has(f.id));
      if (live.some((f) => f.deleted_at || rootKey(rootOf(f)) !== key)) throw new Error("not a file of this list any more");
      const got = new Map(live.map((f) => [f.id, f]));
      put(r, { files: [...cur.filter((f) => !got.has(f.id)), ...live].sort(inOrder), error: null });
    } catch { await readRoot(r); }
  });
}

/** Forget everything (another account signed in). */
export function clearFiles() { account++; reads.clear(); roots.clear(); for (const k of [...watches.keys()]) { const w = watches.get(k)!; w.users = 0; clearTimeout(w.retry); clearTimeout(w.soon); w.ws?.close(); watches.delete(k); } notify(); }

/** The root a file belongs to. */
export const rootOf = (f: Pick<FileRec, "project_id">): Root => (f.project_id ? { project: f.project_id } : "home");

/** Run a change, then read the root again, whether it worked or not (a refusal may be about what changed meanwhile). */
async function change<T>(r: Root, run: () => Promise<T>): Promise<T> {
  try { return await run(); } finally { await loadRoot(r); }
}
/** The same for a change of one file's own record (its name, its body, making it): that file is read again. */
async function changeOne<T>(r: Root, id: string, run: () => Promise<T>): Promise<T> {
  try { return await run(); } finally { await loadFiles(r, [id]); }
}

export const create = (r: Root, type: string, more: { id?: string; name?: string; container?: string | null; body?: Record<string, unknown>; refs?: { kind: string; to: string; data?: Record<string, unknown> | null }[] } = {}) => {
  const { id = crypto.randomUUID(), ...rest } = more;
  return changeOne(r, id, () => api.createFile(r, id, { type, ...rest }));
};
/**
 * Send a change of a file that exists, after the ones before it (saving.ts): every save of a name, a body or
 * references goes through here. `holder`: the edit lock this window holds on it.
 */
export const saveFile = (id: string, change: { name?: string; body?: object; /** With a property's body: files' new values (props.ts, `saveDefinition`). */ values?: Record<string, unknown>; refs?: { kind: string; to: string; data?: Record<string, unknown> | null }[] }, holder?: string): Promise<FileRec> =>
  saveInOrder(`file:${id}:${holder ?? ""}`, change, (c) => (holder ? api.putFileLocked(id, c, holder) : api.putFile(id, c)));
/** Rename a file; `holder`: the edit lock this window holds on it (a flow or shot open for editing), else it counts as someone else. */
export const rename = (f: FileRec, name: string, holder?: string) => changeOne(rootOf(f), f.id, () => saveFile(f.id, { name }, holder));
/** Save a file's body (a collection's colour or order); the type's rules are checked by the server. */
export const saveBody = (f: FileRec, body: Record<string, unknown>) => changeOne(rootOf(f), f.id, () => saveFile(f.id, { body }));
// The bodies on their way to the server, per file, and how many saves of each are not settled.
const sending = new Map<string, { body: Record<string, unknown>; saves: number }>();
/** Change part of a file's body: built on what is on its way, else on what the store has, so two quick changes both stay. */
export async function changeBody(f: FileRec, fn: (body: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
  const now = sending.get(f.id) ?? { body: getRoot(rootOf(f)).files?.find((x) => x.id === f.id)?.body ?? f.body ?? {}, saves: 0 };
  now.body = fn(now.body); now.saves++;
  sending.set(f.id, now);
  try { await saveBody(f, now.body); } finally { if (--now.saves === 0) sending.delete(f.id); }
}
export const move = (r: Root, ids: string[], container: string | null) => change(r, () => api.moveFiles(ids, container));
export const bin = (r: Root, ids: string[]) => change(r, () => api.binFiles(ids));
export const restore = (r: Root, ids: string[]) => change(r, () => api.restoreFiles(ids));
export const purge = (r: Root, ids: string[]) => change(r, () => api.purgeFiles(ids));
export const emptyBin = (r: Root) => change(r, () => api.emptyBin(r));
/** Changes contents (#774): every file the server names is read again. `holder`: the edit lock they are changed under. */
export async function changeContent(r: Root, id: string, ops: readonly ContentOp[], holder?: string): Promise<FileRec[]> {
  let changed: FileRec[] = [];
  try { return changed = await api.changeContent(id, ops, holder); } finally { await loadFiles(r, changed.length ? changed.map((f) => f.id) : [id]); }
}
/** A folder of a content becomes one of the project. */
export const contentToFolder = (r: Root, id: string, body: { id: string; container: string | null; keep: boolean }, holder?: string) => change(r, () => api.contentToFolder(id, body, holder));
/** The name of a copy that a client makes itself, by the rule the server's Duplicate follows (#707). */
export const copyNameOf = (f: Pick<FileRec, "type" | "name" | "project_id"> & { container?: string | null }): string => copyName(f.name, siblingNames(getRoot(rootOf(f)).files ?? [], f));
export const duplicate = (f: FileRec, more: { name?: string; container?: string | null; into?: string } = {}, holder?: string) => change(rootOf(f), () => api.duplicateFile(f.id, { id: crypto.randomUUID(), ...more }, holder));

// ---------- Live: a root on screen reads itself again when its files changed elsewhere (#426) ----------
// One socket per root while some window shows it (`/api/live/root`, the root's room in the Worker): every write that
// changed a file of the root, from any client (a phone's upload too), says `changed`: with the files it names, when
// only their own records changed (#599), and those are read again; without, the root is (once for a burst). A change
// this window made itself is heard too, and skipped when the read after it already began. After a drop it reconnects
// and reads the root again, for what it missed meanwhile.
interface Watch { users: number; ws: WebSocket | null; retry?: ReturnType<typeof setTimeout>; soon?: ReturnType<typeof setTimeout>; /** Heard and not read yet: the whole root (when), files (each when). */ root: number | null; files: Map<string, number>; /** Told of every change heard, by the files named (null: anything may have changed, also while the socket was not open). */ heard: Set<Heard> }
export type Heard = (files: string[] | null) => void;
const watches = new Map<string, Watch>();
/** Reads what a root's socket said changed, unless a read that began after it was said has it already. */
function readHeard(r: Root, w: Watch) {
  const x = readsOf(rootKey(r));
  const root = w.root !== null && w.root >= x.rootAt;
  const files = [...w.files].filter(([id, at]) => at >= Math.max(x.rootAt, x.fileAt.get(id) ?? 0)).map(([id]) => id);
  const named = w.root === null ? [...w.files.keys()] : null;
  w.root = null; w.files.clear();
  for (const cb of w.heard) cb(named);
  // Nobody reads this root (the preferences only listen to the home): there is no copy to bring up to date.
  if (!x.rootAt) return;
  if (root) void loadRoot(r);
  else if (files.length) void loadFiles(r, files);
}
/** Keeps a root's socket open while someone shows the root (`useRoot`) or listens to it (`heard`); the answer lets go of it. */
export function watch(r: Root, heard?: Heard): () => void {
  const key = rootKey(r);
  let w = watches.get(key);
  const stop = () => { if (heard) watches.get(key)?.heard.delete(heard); unwatch(key); };
  if (w) { w.users++; if (heard) w.heard.add(heard); return stop; }
  w = { users: 1, ws: null, root: null, files: new Map(), heard: new Set(heard && [heard]) };
  watches.set(key, w);
  const entry = w;
  const open = (again: boolean) => {
    if (entry.users === 0) return;
    const q = r === "home" ? "home=1" : `project_id=${r.project}`;
    const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/live/root?${q}`);
    entry.ws = ws;
    ws.onopen = () => { for (const cb of entry.heard) cb(null); if (again && readsOf(key).rootAt) void loadRoot(r); };
    ws.onmessage = (e) => {
      let m: { type?: unknown; files?: unknown };
      try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
      if (m.type !== "changed") return;
      const at = performance.now();
      if (Array.isArray(m.files)) { for (const id of m.files) if (typeof id === "string") entry.files.set(id, at); }
      else entry.root = at;
      clearTimeout(entry.soon);
      entry.soon = setTimeout(() => readHeard(r, entry), 250);
    };
    ws.onclose = () => { if (entry.ws === ws) entry.ws = null; if (entry.users > 0) entry.retry = setTimeout(() => open(true), 3000); };
  };
  open(false);
  return stop;
}
function unwatch(key: string) {
  const w = watches.get(key);
  if (!w || --w.users > 0) return;
  clearTimeout(w.retry); clearTimeout(w.soon);
  w.ws?.close();
  watches.delete(key);
}

export function useRoot(r: Root): RootFiles {
  const key = rootKey(r);
  const [, tick] = useState(0);
  useEffect(() => {
    const cb = () => tick((n) => n + 1);
    listeners.add(cb);
    if (!roots.get(key)?.files) void loadRoot(r);
    const stop = watch(r);
    return () => { listeners.delete(cb); stop(); };
  }, [key]);
  return getRoot(r);
}

// ---------- Reading the tree ----------

export const byId = (files: readonly FileRec[]) => new Map(files.map((f) => [f.id, f]));
const indexes = new WeakMap<readonly FileRec[], ReadonlyMap<string, FileRec>>();
/** A root's live files by id, one map per state of the list: for what asks outside of a view that has its own. */
export const filesById = (r: Root): ReadonlyMap<string, FileRec> => { const files = getRoot(r).files ?? NO_FILES; let m = indexes.get(files); if (!m) indexes.set(files, m = byId(files)); return m; };
const NO_FILES: readonly FileRec[] = [];
export const fixedFolder = (files: readonly FileRec[], which: string) => files.find((f) => f.fixed === which) ?? null;
/** The containers from the top level down to a file's own container (empty at the top level). */
export function pathOf(files: readonly FileRec[], containerId: string | null): FileRec[] {
  const m = byId(files);
  const out: FileRec[] = [];
  for (let c = containerId ? m.get(containerId) : undefined, n = 0; c && n < 64; c = c.container ? m.get(c.container) : undefined, n++) out.unshift(c);
  return out;
}
/** A file and everything inside it (ids). */
export function subtree(files: readonly FileRec[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const f of files) if (f.container && out.has(f.container) && !out.has(f.id)) { out.add(f.id); grew = true; } }
  return out;
}
