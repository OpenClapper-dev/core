import type { Root } from "../place.ts";
import { CONTENT_FOLDER, fieldOf, sameContent, withFields, type Changes, type ChangedField, type Doc, type FieldsFile } from "@openclapper/model";

/**
 * The outbox's rules, apart from the phone so they can be tested (docs/features/offline.md, "The outbox"): what waits to
 * be sent, in which order, what may go now, and how it lies over the files the phone shows. outbox.ts keeps and sends it.
 */
export type { Root };
interface Common {
  /** Its place in the order things were done. */
  n: number;
  /** The file, by its id (or by the name of the one file it stands for, where the phone may not know the id yet: this device, the preferences). */
  id: string; type: string; root: Root;
  /** The account it was made under; null: before anyone signed in, for whoever does. */
  user: string | null;
  /** What the file was called then, for the list of what waits. */
  name: string;
  at: string;
  /** Refused by the server, with its words: kept and shown, sent again once it is changed or asked for. */
  error?: string;
  /** Under way at least once: the server may have it although no answer came. */
  tried?: true;
}
/** A new file. */
export interface Make extends Common { kind: "make"; file: { name?: string; container?: string | null; internal_of?: string | null; body?: Record<string, unknown>; refs?: { kind: string; to: string; data?: Record<string, unknown> | null }[] } }
/** Changed fields of a file. `rev`: the server's version a whole document was changed from. `holder`: whose edit lock it is saved under. */
export interface Edit extends Common { kind: "edit"; fields: Record<string, ChangedField>; rev?: string | null; holder?: string; /** The id of the copy it is saved as, where both sides changed the document. */ copy?: string }
/** A file to the recycle bin. `rev`: the version it had; another one on the server and the person is asked (`asks`); null: whatever it is. */
export interface Remove extends Common { kind: "remove"; rev: string | null; asks?: true }
export type Op = Make | Edit | Remove;
export type NewOp<T extends Op> = Omit<T, "n" | "kind">;

const nextN = (ops: readonly Op[]) => ops.reduce((n, o) => Math.max(n, o.n), 0) + 1;
const mentions = (what: unknown, id: string) => JSON.stringify(what ?? null).includes(id);

export const addMake = (ops: readonly Op[], op: NewOp<Make>): Op[] => [...ops, { ...op, kind: "make", n: nextN(ops) }];

/**
 * Changed fields of a file. They go into the change of that file that waits already, unless that one is under way
 * (`sending`) or the new contents name a file made after it. A field that is back at what it was leaves the outbox.
 */
export function addEdit(ops: readonly Op[], op: NewOp<Edit>, sending: number | null): Op[] {
  if (ops.some((o) => o.kind === "remove" && o.id === op.id)) return [...ops];
  const i = ops.findLastIndex((o) => o.id === op.id), last = i < 0 ? undefined : ops[i];
  if (last?.kind !== "edit" || last.n === sending || ops.slice(i + 1).some((o) => o.kind === "make" && mentions(op.fields, o.id))) return Object.keys(op.fields).length ? [...ops, { ...op, kind: "edit", n: nextN(ops) }] : [...ops];
  const fields = { ...last.fields };
  for (const [k, c] of Object.entries(op.fields)) {
    const from = k in fields ? fields[k].from : c.from;
    if (from !== undefined && !last.tried && sameContent(from, c.to)) delete fields[k];
    else fields[k] = { to: c.to, ...(from === undefined ? {} : { from }) };
  }
  if (!Object.keys(fields).length) return ops.filter((o) => o !== last);
  const { error: _was, ...rest } = last;
  return ops.map((o) => (o === last ? { ...rest, fields, holder: op.holder ?? last.holder } : o));
}

/** A file to the recycle bin; one the server never got leaves with everything that was to be sent of it. */
export function addRemove(ops: readonly Op[], op: NewOp<Remove>, sending: number | null): Op[] {
  const make = ops.find((o) => o.kind === "make" && o.id === op.id);
  if (make && make.n !== sending && !make.tried) return ops.filter((o) => o.id !== op.id);
  if (ops.some((o) => o.kind === "remove" && o.id === op.id)) return [...ops];
  return [...ops, { ...op, kind: "remove", n: nextN(ops) }];
}

/** What keeps an operation back now. */
export interface Gate {
  /** The account signed in. */
  user: string | null;
  /** Passed over in this run: held by someone's edit lock, or a server that is there but fails. */
  skip?: ReadonlySet<number>;
  /** Files the server does not know yet although nothing here makes them (a photo before its first upload step). */
  waiting?: ReadonlySet<string>;
  /** Files whose own changes wait although nothing else waits for them (a photo the server refused: it may never get there). */
  parked?: ReadonlySet<string>;
  /** Projects the server knows; absent: all. */
  projects?: ReadonlySet<string>;
}
/**
 * What goes next: the oldest that may go. One that may not holds back what comes after it for the same file, and what
 * names a file the server does not have yet; nothing else waits for it.
 */
export function nextOp(ops: readonly Op[], g: Gate): Op | null {
  const held = new Set<string>(g.parked ?? []), unsent = new Set(g.waiting ?? []);
  for (const o of ops) {
    if (o.user !== null && o.user !== g.user) continue;
    const mine = held.has(o.id) || unsent.has(o.id), payload = o.kind === "make" ? o.file : o.kind === "edit" ? o.fields : null;
    const far = "project_id" in o.root && !!g.projects && !g.projects.has(o.root.project_id);
    // A file whose making was refused is not waited for: what names it goes, and shows it as missing.
    if (mine || far || o.error || (o.kind === "remove" && o.asks) || g.skip?.has(o.n) || (payload && [...unsent].some((id) => id !== o.id && mentions(payload, id)))) {
      held.add(o.id);
      if (o.kind === "make" && !o.error) unsent.add(o.id);
      continue;
    }
    return o;
  }
  return null;
}
/** The moves to one place that follow the first one directly, so many photos go in one request. */
export function movesFrom(ops: readonly Op[], first: Op, g: Gate): Edit[] {
  const move = (o: Op | undefined): o is Edit => o?.kind === "edit" && "container" in o.fields && Object.keys(o.fields).length === 1 && !o.error;
  if (!move(first)) return [];
  const out: Edit[] = [], ids = new Set<string>();
  for (let i = ops.indexOf(first); i < ops.length; i++) {
    const o = ops[i];
    if (!move(o) || o.fields.container.to !== first.fields.container.to || JSON.stringify(o.root) !== JSON.stringify(first.root) || o.user !== first.user || ids.has(o.id) || g.skip?.has(o.n) || g.waiting?.has(o.id) || g.parked?.has(o.id)) break;
    ids.add(o.id); out.push(o);
  }
  // One whose earlier change is held back waits with it.
  return out.filter((o) => o === first || nextOp([...ops.filter((x) => x.n < o.n && x.id === o.id), o], g) !== null);
}

/** Whether a file made here is still to be sent (and was not refused): what is put into it waits for it. */
export const isUnmade = (ops: readonly Op[], id: string) => ops.some((o) => o.kind === "make" && o.id === id && !o.error);

/** Without the fields the server has now; an edit without any left is done. */
export function withoutFields(ops: readonly Op[], n: number, done: readonly string[]): Op[] {
  return ops.flatMap((o): Op[] => {
    if (o.n !== n || o.kind !== "edit") return [o];
    const fields = Object.fromEntries(Object.entries(o.fields).filter(([k]) => !done.includes(k)));
    return Object.keys(fields).length ? [{ ...o, fields }] : [];
  });
}

/**
 * After an answer about a file: what still waits for it was changed from what the server has now. `made`: the file is new
 * there, so whatever it was given there (its name) is nobody's change. `was`: the version before this phone's save; what
 * waits from another version stays so, someone else changed the file.
 */
export function rebased(ops: readonly Op[], file: FieldsFile & { id: string }, now: string, was: string | null, made = false, id = file.id): Op[] {
  return ops.map((o): Op => {
    if (o.id !== id || o.kind === "make") return o;
    const rev = o.rev !== undefined && o.rev !== null && (made || o.rev === was) ? { rev: now } : o.kind === "edit" && made && "doc" in o.fields ? { rev: now } : {};
    if (o.kind === "remove") return { ...o, ...rev };
    const fields = made ? Object.fromEntries(Object.entries(o.fields).map(([k, c]) => [k, k === "doc" ? { to: c.to } : { ...c, from: fieldOf(file, k) }])) : o.fields;
    return { ...o, fields, ...rev };
  });
}

/** A project made on the phone that the server knows under another id. */
export const repointed = (ops: readonly Op[], from: string, to: string): Op[] => ops.map((o) => ("project_id" in o.root && o.root.project_id === from ? { ...o, root: { project_id: to } } : o));

const sameRoot = (a: Root, b: Root) => ("home" in a ? "home" in b : "project_id" in b && a.project_id === b.project_id);
/** A file as the phone lists it. */
export interface Listed extends FieldsFile { id: string }
/** What waits laid over the files of a root: made ones added (`record` says how a new file looks), changed ones changed, removed ones gone. The same list when nothing waits. */
export function overlaid<T extends Listed>(files: readonly T[], ops: readonly Op[], root: Root, user: string | null, record: (op: Make) => T): readonly T[] {
  const mine = ops.filter((o) => sameRoot(o.root, root) && (o.user === null || o.user === user));
  if (!mine.length) return files;
  const by = new Map<string, Op[]>();
  for (const o of mine) by.set(o.id, [...(by.get(o.id) ?? []), o]);
  const lay = (f: T | null, own: readonly Op[]): T | null => {
    let out = f;
    for (const o of own) {
      if (o.kind === "make") out ??= record(o);
      else if (o.kind === "remove") out = null;
      else if (out) out = withFields(out, Object.fromEntries(Object.entries(o.fields).map(([k, c]) => [k, c.to])));
    }
    return out;
  };
  const have = new Set(files.map((f) => f.id));
  // A content folder that was deleted here is no file to miss in the content it lay in (#774).
  const gone = new Set(mine.filter((o) => o.kind === "remove" && o.type === CONTENT_FOLDER).map((o) => o.id));
  return without([
    ...files.flatMap((f) => { const own = by.get(f.id), x = own ? lay(f, own) : f; return x ? [x] : []; }),
    ...[...by].flatMap(([id, own]) => { const x = have.has(id) || own[0].kind !== "make" ? null : lay(null, own); return x ? [x] : []; }),
  ], gone);
}
/** The files without the entries of a content that name these. */
export const without = <T extends Listed>(files: readonly T[], ids: ReadonlySet<string>): readonly T[] => (!ids.size ? files : files.map((f) => (f.refs?.some((r) => r.kind === "content" && ids.has(r.to)) ? { ...f, refs: f.refs.filter((r) => r.kind !== "content" || !ids.has(r.to)) } : f)));

/** The fields of a file that wait, with what they hold here. */
export function waitingOf(ops: readonly Op[], id: string): Changes {
  return Object.assign({}, ...ops.filter((o): o is Edit => o.kind === "edit" && o.id === id).map((o) => Object.fromEntries(Object.entries(o.fields).map(([k, c]) => [k, c.to])))) as Changes;
}
export type { Doc };
