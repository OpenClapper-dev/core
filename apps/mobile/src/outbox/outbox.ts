import { randomUUID } from "expo-crypto";
import { copyName, DEVICE_COPY, fieldOf, fileType, isListField, mergeFields, type ContentOp, sameContent, siblingNames, withFields, entryOf, type Changes, type Doc, type EntryChange, type Overwritten } from "@openclapper/model";
import { ApiError, binFiles, canCall, changeContent, getFile, isRejection, listFiles, moveFiles, putFile, putLockedFile, putValues, setEntries, type FileRec } from "../api";
import { signedInUserId } from "../auth";
import { kv } from "../kv";
import { log } from "../log";
import { placeOf } from "../place";
import { onProjectRemap, projects } from "../projects";
import { openApp } from "../shell/nav";
import { persisted } from "../store";
import { toast } from "../ui";
import { addEdit, addMake, addRemove, isUnmade, movesFrom, nextOp, overlaid, rebased, repointed, waitingOf, withoutFields, type Edit, type Gate, type Make, type Op, type Remove, type Root } from "./ops";

/**
 * The one outbox for every change of a file (docs/features/offline.md, "The outbox"; #630): a change is kept here first,
 * shows at once wherever files are listed (`overlaid`), and is sent from here in the order it was made, with a connection
 * at once, without one later. Only the fields that were changed are written, over the file as the server has it then;
 * what that replaces of someone else's is kept as a notice. Photos and their images have their own queue (media/queue.ts).
 */
const store = persisted<Op[]>("outbox.v1", [], Array.isArray);
export const outbox = { get: store.get, use: store.use, subscribe: store.subscribe };

/** What sending came upon that the person should know: another's change replaced, a change whose file, row or place is gone, a copy made, a new file whose place is gone. */
export interface Notice { n: number; id: string; type: string; name: string; at: string; kind: "overwritten" | "gone" | "row" | "place" | "copied" | "top"; lines: Overwritten[]; /** The copy's name. */ as?: string }
export const notices = persisted<Notice[]>("outbox.notices.v1", [], Array.isArray);
const tell = (op: Op, kind: Notice["kind"], lines: Overwritten[] = [], as?: string) =>
  notices.set((all) => [...all.slice(-99), { n: Math.max(0, ...all.map((x) => x.n)) + 1, id: op.id, type: op.type, name: op.name, at: new Date().toISOString(), kind, lines, ...(as ? { as } : {}) }]);

// ---------- Making a change ----------

const rootOf = (f: { project_id: string | null }): Root => (f.project_id ? { project_id: f.project_id } : { home: true });
export const revisionOf = (f: Pick<FileRec, "updated_at" | "created_at">) => f.updated_at ?? f.created_at;
const common = (f: Pick<FileRec, "id" | "type" | "name" | "project_id">) => ({ id: f.id, type: f.type, root: rootOf(f), user: signedInUserId(), name: f.name, at: new Date().toISOString() });

/**
 * Changes fields of a file, given as it is shown now: at once here, on the server as soon as it goes. `after`: wait that
 * long for more (a drag). `holder`: the edit lock it is saved under. `known`: false when what the server has is not known.
 */
export function change(file: Pick<FileRec, "id" | "type" | "name" | "project_id"> & Partial<FileRec>, changes: Changes, o: { after?: number; holder?: string; known?: boolean } = {}) {
  const f = { container: null, ...file }, fields: Edit["fields"] = {};
  for (const [k, to] of Object.entries(changes)) {
    const from = k === "doc" || o.known === false ? undefined : fieldOf(f, k);
    if (from === undefined || !sameContent(from, to)) fields[k] = { to, ...(from === undefined ? {} : { from }) };
  }
  if (!Object.keys(fields).length) return;
  store.set((ops) => addEdit(ops, { ...common(file), fields, ...("doc" in fields ? { rev: file.unsent ? null : revisionOf(file as FileRec) } : {}), ...(o.holder ? { holder: o.holder } : {}) }, sending));
  schedule(o.after ?? 0);
}

/**
 * What waits of a file goes under this edit lock from now on: its editor holds it (again), and without it the server would
 * take what was changed here before for someone else's and refuse it for as long as the editor is open.
 */
export function sendUnder(id: string, holder: string) {
  const own = (o: Op): o is Edit => o.kind === "edit" && o.id === id && o.holder !== holder;
  if (!store.get().some(own)) return;
  store.set((ops) => ops.map((o) => (own(o) ? { ...o, holder } : o)), true);
  schedule(0);
}

let defaultPlace: (project: string, type: string) => string | undefined = () => undefined;
/** Where a new file starts that names no place, as the phone knows the project (the library says it: media/library.ts). */
export const setDefaultPlace = (of: typeof defaultPlace) => { defaultPlace = of; };

/**
 * A new file, here at once; answers it as it is shown until the server has it (without a name it gets the project's pattern's
 * there). Without a container it starts in its type's default folder (#746); while the phone does not know that one, the server puts it there.
 */
export function make(where: { project_id: string } | { home: true }, type: string, given: Make["file"] = {}): FileRec {
  const at = given.container === undefined && !given.internal_of ? defaultPlace(placeOf(where), type) : undefined, file = at ? { ...given, container: at } : given;
  const id = randomUUID(), label = fileType(type)?.label.toLowerCase() ?? type;
  const op = { ...common({ id, type, name: file.name ?? `New ${label}`, project_id: "project_id" in where ? where.project_id : null }), file };
  store.set((ops) => addMake(ops, op));
  schedule(0);
  return recordOf({ ...op, kind: "make", n: 0 });
}

/** A file to the recycle bin: gone here at once. One that is changed elsewhere before it is sent is asked about, unless `anyway`. */
export function remove(file: FileRec, anyway = false) {
  store.set((ops) => addRemove(ops, { ...common(file), rev: anyway || file.unsent ? null : revisionOf(file) }, sending));
  schedule(0);
}

/** A file made here, as it is shown until the server has it. */
export function recordOf(op: Make): FileRec {
  const t = fileType(op.type);
  return {
    id: op.id, project_id: "project_id" in op.root ? op.root.project_id : null, type: op.type, name: op.name, container: op.file.container ?? null, internal_of: op.file.internal_of ?? null, fixed: null,
    created_at: op.at, updated_at: op.at, created_by: op.user, deleted_at: null, body_version: t?.version ?? 1, body: op.file.body ?? t?.empty() ?? {},
    refs: (op.file.refs ?? []).map((r) => ({ ...r, data: r.data ?? null })), values: {}, rendered: false, unsent: true,
  };
}
/** The files of a root with what waits laid over them. */
export const withWaiting = (files: readonly FileRec[], root: Root): readonly FileRec[] => overlaid(files, store.get(), root, signedInUserId(), recordOf);
/** The fields of a file that are not on the server yet. */
export const waiting = (id: string): Changes => waitingOf(mine(store.get()), id);
/** Whether a file made here with this account is still to be sent; another account's never is while this one is signed in, so nothing waits for it. */
export const isUnsent = (id: string) => isUnmade(mine(store.get()), id);
/** The operations of this account (and those made before anyone signed in), the oldest first. */
export const mine = (ops: readonly Op[]) => ops.filter((o) => o.user === null || o.user === signedInUserId());

// ---------- What waits, by hand ----------

/** Sends a refused change once more. */
export function again(n: number) { store.set((ops) => ops.map((o) => { if (o.n !== n) return o; const { error: _was, ...rest } = o; return rest as Op; })); schedule(0); }
/** Takes a change back that is not on the server: the file is as the server has it. */
export const undo = (n: number) => store.set((ops) => { const op = ops.find((o) => o.n === n); return ops.filter((o) => (op?.kind === "make" ? o.id !== op.id : o.n !== n)); });
/** The answer about a file that was changed elsewhere after it was deleted here. */
export function answer(n: number, del: boolean) {
  store.set((ops) => ops.flatMap((o): Op[] => { if (o.n !== n || o.kind !== "remove") return [o]; const { asks: _a, ...rest } = o; return del ? [{ ...rest, rev: null }] : []; }));
  schedule(0);
}

// ---------- Sending ----------

/** How some files are sent another way than through the file route: a type an extension has routes for, a file the phone knows by what it is. */
export interface Sender {
  takes: (op: Op) => boolean;
  /** The file as the server has it now; null: gone. */
  find?: (op: Op) => Promise<FileRec | null>;
  /** Makes it (also where `find` of a changed file answers that there is none yet: `orMake`). */
  make?: (op: Make) => Promise<FileRec>;
  orMake?: (op: Edit) => Promise<FileRec>;
  /** Fields that have a route of their own, sent after the others; `others`: what that changed on other files. */
  own?: { fields: (field: string) => boolean; save: (id: string, write: Changes) => Promise<{ file: FileRec; others?: { file: FileRec; lines: Overwritten[] }[] }> };
  /** The last word on a body before it is saved. */
  body?: (body: Record<string, unknown>) => Record<string, unknown>;
}
const senders: Sender[] = [];
export const addSender = (s: Sender) => { senders.push(s); };

const settled = new Set<(op: Op, file: FileRec | null) => void>();
/** Told when something reached the server, with the file as it is there (null: gone): whoever keeps a copy takes it. */
export const onSettled = (cb: (op: Op, file: FileRec | null) => void) => { settled.add(cb); return () => { settled.delete(cb); }; };
const take = (op: Op, file: FileRec | null) => { for (const cb of settled) cb(op, file); };

const notYet: (() => { id: string; parked: boolean }[])[] = [];
/** Files the server does not have although nothing here makes them (photos in their queue): their changes wait for them, and so does what names them, unless they are `parked`. */
export const addNotYet = (files: () => { id: string; parked: boolean }[]) => { notYet.push(files); };

const find = async (id: string) => { try { return await getFile(id); } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e; } };
const placeGone = (e: unknown) => e instanceof ApiError && e.status === 400 && e.message.startsWith("container");
const rootBody = (op: Op) => ("home" in op.root ? { home: true as const } : { project_id: op.root.project_id });
const done = (n: number) => store.set((ops) => ops.filter((o) => o.n !== n));
const rebase = (op: Op, file: FileRec, was: string | null, made = false) => store.set((ops) => rebased(ops, file, revisionOf(file), was, made, op.id));

async function sendMake(op: Make, s: Sender | undefined) {
  // Sent before without an answer: it may be there, and changed since.
  let file = op.tried ? await find(op.id) : null;
  if (!file) {
    const req = { type: op.type, ...rootBody(op), ...op.file };
    try { file = s?.make ? await s.make(op) : await putFile(op.id, req); } catch (e) {
      if (!op.file.container || !placeGone(e)) throw e;
      // Left out, the server puts it into its type's default folder.
      file = await putFile(op.id, { ...req, container: undefined });
      tell(op, "top");
    }
  }
  take(op, { values: {}, ...file });
  rebase(op, file, null, true);
  done(op.n);
}

async function sendRemove(op: Remove, s: Sender | undefined) {
  const now = await (s?.find?.(op) ?? find(op.id));
  if (now && !now.deleted_at) {
    if (op.rev !== null && revisionOf(now) !== op.rev) { store.set((ops) => ops.map((o) => (o.n === op.n ? { ...op, asks: true as const } : o))); return; }
    await binFiles([now.id]);
  }
  take(op, null);
  done(op.n);
}

const copied = new Set<(id: string, copy: string) => void>();
/** Told when a document was saved as a copy: whoever has it open goes on in the copy. */
export const onCopied = (cb: (id: string, copy: string) => void) => { copied.add(cb); return () => { copied.delete(cb); }; };
/** A whole document that was changed on both sides, or whose file is gone: this one goes beside it, nothing is overwritten. */
async function sendCopy(op: Edit, now: FileRec | null) {
  // The copy's id is kept first, so an answer that is lost makes no second one.
  const copy = op.copy ?? randomUUID(), doc = op.fields.doc.to as Doc;
  if (!op.copy) store.set((ops) => ops.map((o) => (o.n === op.n ? { ...op, copy } : o)), true);
  // Its name differs from every other's as the server has them now: a second conflict of the same file makes a second copy (#707).
  const others = (await listFiles(op.root)).filter((f) => f.id !== copy);
  const name = copyName((op.fields.name?.to as string | undefined) ?? now?.name ?? op.name, siblingNames(others, { type: op.type }), DEVICE_COPY);
  const file = await putFile(copy, { type: op.type, ...rootBody(op), name, body: doc.body, refs: doc.refs });
  take(op, { values: {}, ...file });
  if (now) take(op, now); else take(op, null);
  tell(op, "copied", [], name);
  // What was changed since goes on in the copy.
  store.set((ops) => ops.flatMap((o): Op[] => (o.n === op.n ? [] : o.kind === "edit" && o.id === op.id && "doc" in o.fields ? [{ ...o, id: copy, rev: revisionOf(file), holder: undefined }] : [o])));
  toast(`“${op.name}” was changed elsewhere too: this device's version is saved as “${name}”`, "neutral");
  for (const cb of copied) cb(op.id, copy);
}

async function sendEdit(op: Edit, s: Sender | undefined) {
  let now = await (s?.find?.(op) ?? find(op.id));
  if (!now && s?.orMake) now = await s.orMake(op);
  const gone = !now || !!now.deleted_at, doc = op.fields.doc?.to as Doc | undefined;
  if (doc && (gone || (op.rev != null && revisionOf(now!) !== op.rev && !sameContent(now!.body, doc.body)))) return sendCopy(op, gone ? null : now);
  if (!now || gone) { tell(op, "gone", Object.entries(op.fields).map(([field, c]) => ({ field, theirs: null, mine: c.to }))); take(op, null); done(op.n); return; }

  const was = revisionOf(now), { write, overwritten, gone: rowless } = mergeFields(now, op.fields);
  if (rowless.length) tell(op, "row", rowless.map((field) => ({ field, theirs: null, mine: op.fields[field].to })));
  let file: FileRec = now;
  const said = new Set<string>();
  /** These fields are on the server: they leave the outbox, and what they replaced is said. */
  const saved = (fields: readonly string[], f: FileRec) => {
    file = { ...f, values: f.values ?? file.values };
    const lines = overwritten.filter((o) => fields.includes(o.field) && !said.has(o.field));
    for (const o of lines) said.add(o.field);
    if (lines.length) tell(op, "overwritten", lines);
    take(op, file);
    store.set((ops) => withoutFields(ops, op.n, fields));
  };
  // What the server has already as it was wanted.
  const nothing = Object.keys(op.fields).filter((k) => !(k in write));
  if (nothing.length) saved(nothing, file);

  const keys = Object.keys(write), own = keys.filter((k) => s?.own?.fields(k)), entries = keys.filter((k) => entryOf(k)), values = keys.filter((k) => k.startsWith("value:")), content = keys.filter((k) => CONTENT.includes(k));
  const rest = keys.filter((k) => !own.includes(k) && !entries.includes(k) && !values.includes(k) && !content.includes(k));
  if (rest.length) {
    const next = withFields(now, Object.fromEntries(rest.map((k) => [k, write[k]]))), listed = rest.some(isListField), body = listed || rest.some((k) => k.startsWith("body:") || k === "doc"), refs = listed || !!doc?.refs;
    const req = {
      type: now.type, ...rootBody(op), ...(rest.includes("name") ? { name: next.name } : {}), ...(rest.includes("container") ? { container: next.container } : {}),
      ...(body ? { body: s?.body ? s.body(next.body ?? {}) : next.body } : {}), ...(refs ? { refs: (next.refs ?? []).map(({ kind, to, data }) => ({ kind, to, data: data ?? null })) } : {}),
    };
    const send = (r: typeof req) => (op.holder ? putLockedFile(now.id, op.holder, r) : putFile(now.id, r));
    try { saved(rest, await send(req)); } catch (e) {
      if (!rest.includes("container") || !placeGone(e)) throw e;
      // The folder it was moved into is gone: it stays where it is.
      tell(op, "place", [{ field: "container", theirs: null, mine: write.container }]);
      const { container: _gone, ...left } = req;
      saved(rest, rest.length > 1 ? await send(left as typeof req) : now);
    }
  }
  // A content is changed by what was done here, and the server brings it together with what it has by then (#774): a
  // folder that went somewhere else first, then the lists.
  if (content.length) {
    const ops: ContentOp[] = [
      ...("inside" in write ? [{ op: "move" as const, from: now.internal_of!, to: write.inside as string, files: [now.id] }] : []),
      ...("content" in write ? [{ op: "order" as const, of: now.id, was: (op.fields.content.from ?? fieldOf(now, "content")) as string[], list: op.fields.content.to as string[] }] : []),
    ];
    const changed = await changeContent(now.id, ops, op.holder);
    // What holds it changed too; whoever keeps a copy takes each.
    for (const x of changed) if (x.id !== now.id) take({ ...op, id: x.id, type: x.type }, x);
    saved(content, changed.find((x) => x.id === now.id) ?? file);
  }
  if (values.length) {
    const put = async (ks: readonly string[]) => { const r = await putValues(now.id, Object.fromEntries(ks.map((k) => [k.slice(6), write[k]]))); saved(ks, { ...file, values: r.values, updated_at: r.updated_at }); };
    let refused: unknown = null;
    try { await put(values); } catch (e) {
      if (values.length === 1 || !isRejection(e)) throw e;
      // One of them does not fit: the others are saved all the same.
      for (const k of values) try { await put([k]); } catch (x) { if (!isRejection(x)) throw x; refused = x; }
    }
    if (refused) throw refused;
  }
  if (entries.length) {
    const by = new Map<string, EntryChange>();
    for (const k of entries) { const e = entryOf(k)!, id = `${e.value}=${String(write[k])}`, c = by.get(id) ?? { entries: [], values: { [e.value]: write[k] as string | number | null } }; c.entries.push(e.row); by.set(id, c); }
    const all = [...by.values()];
    for (let i = 0; i < all.length; i += 100) {
      const part = all.slice(i, i + 100), r = await setEntries(now.id, part);
      saved(entries.filter((k) => part.some((c) => c.entries.includes(entryOf(k)!.row) && entryOf(k)!.value in c.values && c.values[entryOf(k)!.value] === write[k])), r.file);
    }
  }
  if (own.length) { const r = await s!.own!.save(now.id, Object.fromEntries(own.map((k) => [k, write[k]]))); saved(own, r.file); for (const x of r.others ?? []) tell({ ...op, id: x.file.id, name: x.file.name }, "overwritten", x.lines); }
  rebase(op, file, was);
}

/** Many files into one place in one request (photos into a new collection). */
async function sendMoves(ops: Edit[]) {
  const root = ops[0].root, to = ops[0].fields.container.to as string | null;
  /** Out of the outbox; one that was moved on meanwhile goes on from here. */
  const moved = (op: Edit) => store.set((all) => all.flatMap((o): Op[] => (o.n !== op.n || o.kind !== "edit" ? [o] : o.fields.container.to !== to ? [{ ...o, fields: { ...o.fields, container: { from: to, to: o.fields.container.to } } }] : withoutFields([o], o.n, ["container"]))));
  const there = new Map((await listFiles(root, { type: [...new Set(ops.map((o) => o.type))].join(), values: true, refs: true })).map((f) => [f.id, f])), go: { op: Edit; now: FileRec }[] = [];
  for (const op of ops) {
    const now = there.get(op.id);
    if (!now) { tell(op, "gone", [{ field: "container", theirs: null, mine: to }]); take(op, null); done(op.n); continue; }
    const { write, overwritten } = mergeFields(now, op.fields);
    if ("container" in write) { go.push({ op, now }); if (overwritten.length) tell(op, "overwritten", overwritten); } else moved(op);
  }
  if (!go.length) return;
  await moveFiles(go.map((x) => x.now.id), to);
  for (const { op, now } of go) { take(op, { ...now, container: to }); moved(op); }
}

/** What of a file is its content, or its place in one. */
const CONTENT: readonly string[] = ["content", "inside"];
const RETRY_MS = 20_000, MANY = 5, MOST = 400;
let sending: number | null = null, running: Promise<void> | null = null, more = false;
let soon: ReturnType<typeof setTimeout> | undefined, late: ReturnType<typeof setTimeout> | undefined;
function schedule(ms: number) { clearTimeout(soon); soon = setTimeout(() => void flush(), ms); }

async function run() {
  const skip = new Set<number>();
  let later = false;
  const gate = (): Gate => { const away = notYet.flatMap((f) => f()), of = (parked: boolean) => new Set(away.filter((x) => x.parked === parked).map((x) => x.id)); return { user: signedInUserId(), skip, waiting: of(false), parked: of(true), projects: new Set(projects.get().filter((p) => p.synced).map((p) => p.id)) }; };
  for (let op: Op | null; canCall() && (op = nextOp(store.get(), gate())); ) {
    const cur = op, s = senders.find((x) => x.takes(cur));
    sending = cur.n;
    // Written, but told to no one: nothing on a screen depends on it.
    if (!cur.tried) store.set((ops) => ops.map((o) => (o.n === cur.n ? { ...o, tried: true as const } : o)), true);
    const now = store.get().find((o) => o.n === cur.n)!;
    try {
      const moves = s ? [] : movesFrom(store.get(), now, gate()).slice(0, MOST);
      if (moves.length >= MANY) await sendMoves(moves);
      else if (now.kind === "make") await sendMake(now, s); else if (now.kind === "remove") await sendRemove(now, s); else await sendEdit(now, s);
      // Whatever is left of it after going through waits for another run, never for this one again.
      const left = store.get().find((o) => o.n === cur.n);
      if (left && !(left.kind === "remove" && left.asks)) skip.add(cur.n);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) break;
      if (isRejection(e) && (e as ApiError).status !== 423) {
        const error = (e as Error).message;
        log("warn", "change refused", { op: cur, error: e });
        store.set((ops) => ops.map((o) => (o.n === cur.n ? { ...o, error } : o)));
        toast(`“${cur.name}” was not saved: ${error}`, "danger", { label: "Show", run: () => { openApp("setup", "changes"); } });
      } else {
        // Held by someone's edit lock, or the server fails: later. Without a connection nothing else goes either.
        log("info", "change waits", { file: cur.id, kind: cur.kind, error: e });
        skip.add(cur.n); later = true;
        if (!(e instanceof ApiError) || e.status === 0) break;
      }
    } finally { sending = null; }
  }
  clearTimeout(late);
  if (later) late = setTimeout(() => void flush(), RETRY_MS);
}
/** Sends what may go, one after the other. Runs once at a time; a call while it runs has it look again after. */
export function flush(): Promise<void> {
  if (running) { more = true; return running; }
  running = (async () => { do { more = false; await run(); } while (more); })().finally(() => { running = null; });
  return running;
}
/** Waits until a file is on the server with everything changed here, for what cannot go on without it (an editor in a web view). Throws why it is not. */
export async function sent(id: string): Promise<void> {
  await flush();
  const left = mine(store.get()).find((o) => o.id === id);
  if (left) throw new Error(left.error ?? "it waits for a connection");
}

onProjectRemap((from, to) => store.set((ops) => repointed(ops, from, to)));
// What the separate queues kept before there was one outbox (#630): nothing reads it any more.
for (const k of ["pendingValues.v1", "flowEdits.v1", "shotlist.marks.v1", "library.v1", "flows.v1", "hardware.edits.v1", "hardware.devices.v1", "hardware.remotes.v1", "layoutEdits.v1", "layouts.v2", "prefs.v2", "device.v2"]) try { kv.removeItemSync(k); } catch { /* none */ }
