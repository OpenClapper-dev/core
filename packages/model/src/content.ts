/**
 * The content of a file (#774, docs/features/files.md, "Content"): an ordered list of links to other files and, in it,
 * content folders. A content folder is a file of its own that lives inside what holds it (`internal_of`: the file, or
 * another folder of its content), as a progression lives inside its shot, and has a list like it. It sorts links: nothing
 * is moved in Files when a file is put into one. Where a folder lies is said twice, by `internal_of` and by the list that
 * names it; `applyContent` is the one place that changes either, on the server and on both clients.
 */
import { fileType, fileTypes, MAX_CONTAINER_DEPTH, MAX_FILE_NAME, nameError, type Ref } from "./files.ts";
import { mergeOrder } from "./order.ts";
import { PICTURE_TYPES } from "./shot.ts";

export const CONTENT_FOLDER = "content-folder";
/** Content folders nest as deep as the project's folders do. */
export const MAX_CONTENT_DEPTH = MAX_CONTAINER_DEPTH;

/** What the rules need of a file; the records of the clients are ones. */
export interface ContentFile { id: string; type: string; name?: string; internal_of?: string | null; deleted_at?: string | null; refs?: readonly { kind: string; to: string }[] | null }
/** A file of the project by its id; nothing for one that is not known. One in the recycle bin may be answered (`deleted_at`). */
export type FileOf<F extends ContentFile = ContentFile> = (id: string) => F | undefined;
const liveOf = <F extends ContentFile>(get: FileOf<F>, id: string | null | undefined): F | undefined => { const f = id ? get(id) : undefined; return f && !f.deleted_at ? f : undefined; };

export const isContentFolder = (f: { type: string } | null | undefined): boolean => f?.type === CONTENT_FOLDER;
/** Whether files of a type have a content list. */
export const holdsContent = (type: string): boolean => !!fileType(type)?.refs?.includes("content");
/** What one file's own list names, in its order: links and folders, also what is gone. */
export const contentList = (f: Pick<ContentFile, "refs"> | null | undefined): string[] => (f?.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to);

/** The file whose content something is: the file itself, or the one a content folder belongs to, however deep. Nothing when that is gone. */
export function contentOwner<F extends ContentFile>(f: F | undefined, get: FileOf<F>): F | undefined {
  let at = f;
  for (let n = 0; at && isContentFolder(at) && n <= 2 * MAX_CONTENT_DEPTH; n++) at = liveOf(get, at.internal_of);
  return at && !isContentFolder(at) ? at : undefined;
}
/** A content folder with the folders it lies in, the outermost first; none for any other file. */
export function contentPath<F extends ContentFile>(f: F | undefined, get: FileOf<F>): F[] {
  const out: F[] = [];
  for (let at = f; at && isContentFolder(at) && !out.includes(at); at = liveOf(get, at.internal_of)) out.unshift(at);
  return out;
}

/** What the content of a file takes: a shot pictures; any other file what a person makes or imports, but not what only sorts, refers or sets up. A folder takes what its file does (`owner`: that one's type). */
export const contentTakes = (type: string): readonly string[] => !holdsContent(type) || type === CONTENT_FOLDER ? [] : type === "shot" ? PICTURE_TYPES
  : fileTypes().filter((t) => t.roots.includes("project") && !t.holds && !t.onlyIn && !t.insideOf && !["shortcut", "filter", "preset"].includes(t.type)).map((t) => t.type);

/** One row of a content, as a tree that folds shows it. */
export interface ContentRow<F extends ContentFile = ContentFile> {
  /** Its own in the content: a file may stand in several folders. */
  key: string;
  id: string;
  /** What it is; nothing when it is gone. */
  file?: F;
  /** What holds it: the file, or a folder. */
  holder: string;
  depth: number;
  /** Its place in the holder's list. */
  at: number;
}
/** The content as rows, the folders' own under them unless they are folded. A folder that is in the recycle bin or gone has no row; a file that is has one, which says so. */
export function contentRows<F extends ContentFile>(f: F, get: FileOf<F>, folded: ReadonlySet<string> = new Set()): ContentRow<F>[] {
  const out: ContentRow<F>[] = [], seen = new Set<string>();
  const walk = (holder: F, depth: number) => {
    if (seen.has(holder.id)) return;
    seen.add(holder.id);
    contentList(holder).forEach((id, at) => {
      const file = get(id);
      if (isContentFolder(file) && (file!.deleted_at || file!.internal_of !== holder.id)) return;
      out.push({ key: `${holder.id}/${id}`, id, file, holder: holder.id, depth, at });
      if (isContentFolder(file) && !folded.has(id)) walk(file!, depth + 1);
    });
  };
  walk(f, 0);
  return out;
}
/** Every file a content links, the folders' included, each once in the order of the rows; folders themselves not. */
export const contentFiles = <F extends ContentFile>(f: F, get: FileOf<F>): string[] => [...new Set(contentRows(f, get).filter((r) => !isContentFolder(r.file)).map((r) => r.id))];
/** The same as references, for what reads a content without its folders (`shotCover`). */
export const contentRefs = <F extends ContentFile>(f: F, get: FileOf<F>): Ref[] => contentFiles(f, get).map((to) => ({ kind: "content", to }));
/** The folders of a content, each after the one it lies in. */
export const contentFolders = <F extends ContentFile>(f: F, get: FileOf<F>): F[] => contentRows(f, get).flatMap((r) => (isContentFolder(r.file) ? [r.file!] : []));
/** What of a content holds a file: the file itself, folders of it. */
export const contentPlaces = <F extends ContentFile>(f: F, id: string, get: FileOf<F>): F[] => contentRows(f, get).filter((r) => r.id === id).flatMap((r) => get(r.holder) ?? (r.holder === f.id ? [f] : []));
/** "2 folders · 6 files" for what a content or a folder of it holds itself, or "Empty". */
export function contentText<F extends ContentFile>(f: F, get: FileOf<F>): string {
  const own = contentRows(f, get, new Set(contentList(f))), folders = own.filter((r) => isContentFolder(r.file)).length, files = own.length - folders, n = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
  return [folders ? n(folders, "folder") : "", files ? n(files, "file") : ""].filter(Boolean).join(" · ") || "Empty";
}

// ---------- Changing it ----------

/**
 * One change of a content. Each names the holders it is about (the file, or a folder of its content) and says what was
 * done, not what the whole list is then, so changes of two people come together. `before`: the entry it stands before;
 * without one, or when that is gone, it goes to the end. Sent twice, a change does nothing the second time.
 */
export type ContentOp =
  /** Files linked, each once per holder. */
  | { op: "add"; to: string; files: string[]; before?: string | null }
  /** Links taken away; the files stay. A folder is not removed but deleted (to the recycle bin). */
  | { op: "remove"; from: string; files: string[] }
  /** Links or folders to another holder, or to another place in the same one. */
  | { op: "move"; from: string; to: string; files: string[]; before?: string | null }
  /** A new folder. */
  | { op: "folder"; to: string; id: string; name: string; before?: string | null }
  /** A list as it was and as somebody made it, brought together with what it is now (`mergeOrder`): how the phone sends what was changed without a connection. */
  | { op: "order"; of: string; was: string[]; list: string[] };
/** How many changes one request makes, and how many files one names. */
export const MAX_CONTENT_OPS = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isId = (v: unknown) => typeof v === "string" && UUID.test(v);
const ids = (v: unknown) => Array.isArray(v) && v.length <= 1000 && v.every(isId);
/** Null when these are changes of a content, by their shape. */
export function contentOpsError(ops: unknown): string | null {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_CONTENT_OPS) return `ops is a list of 1 to ${MAX_CONTENT_OPS} changes`;
  for (const [i, o] of (ops as Record<string, unknown>[]).entries()) {
    const no = (what: string) => `ops[${i}]: ${what}`;
    if (typeof o !== "object" || o === null) return no("a change is an object");
    if (o.before != null && !isId(o.before)) return no("before names an entry");
    switch (o.op) {
      case "add": if (!isId(o.to) || !ids(o.files)) return no("add names files and what they go to"); break;
      case "remove": if (!isId(o.from) || !ids(o.files)) return no("remove names files and what they leave"); break;
      case "move": if (!isId(o.from) || !isId(o.to) || !ids(o.files)) return no("move names files, where they are and where they go"); break;
      case "folder": { if (!isId(o.to) || !isId(o.id)) return no("folder names the new folder and what it goes into"); const e = nameError(o.name); if (e) return no(e); break; }
      case "order": if (!isId(o.of) || !ids(o.was) || !ids(o.list)) return no("order names a list, as it was and as it is"); break;
      default: return no("op is add, remove, move, folder or order");
    }
  }
  return null;
}
/** The files these changes name: holders, and what goes in and out. */
export const namedByOps = (ops: readonly ContentOp[]): string[] => [...new Set(ops.flatMap((o) => (o.op === "add" ? [o.to, ...o.files] : o.op === "remove" ? [o.from, ...o.files] : o.op === "move" ? [o.from, o.to, ...o.files] : o.op === "folder" ? [o.to, o.id] : [o.of, ...o.list])).map((x) => x.toLowerCase()))];

/**
 * Why a file cannot be in this content (a file with one, or a folder of it), or null. A file that lives inside another is
 * linked only where it lives; a picture that was pasted onto a board is, too: it goes with the board.
 */
export function contentMisfit<F extends ContentFile>(holder: F, f: F, get: FileOf<F>): "self" | "type" | "internal" | null {
  const owner = contentOwner(holder, get);
  if (!owner || owner.id === f.id) return "self";
  if (!contentTakes(owner.type).includes(f.type)) return "type";
  if (!f.internal_of) return null;
  const at = get(f.internal_of);
  return f.internal_of === owner.id || at?.type === "board" || (isContentFolder(at) && contentOwner(at, get)?.id === owner.id) ? null : "internal";
}

/** How many folders deep the folders in a folder go, itself counted. */
const height = <F extends ContentFile>(f: F, get: FileOf<F>): number => 1 + Math.max(0, ...contentRows(f, get).filter((r) => isContentFolder(r.file)).map((r) => r.depth + 1));
/** Why a folder cannot go into a holder, or null: into itself (but a copy of it can), too deep, or its links are not for that content. */
export function folderMisfit<F extends ContentFile>(holder: F, folder: F | null | undefined, get: FileOf<F>, copy = false): string | null {
  const path = contentPath(holder, get);
  if (folder && !copy && path.some((p) => p.id === folder.id)) return "a folder cannot go inside itself";
  if (path.length + (folder ? height(folder, get) : 1) > MAX_CONTENT_DEPTH) return `folders in a content nest at most ${MAX_CONTENT_DEPTH} deep`;
  const a = folder && contentOwner(folder, get), b = contentOwner(holder, get);
  if (a && b && a.id !== b.id) { const not = contentFiles(folder, get).map(get).find((f) => f && contentMisfit(holder, f, get)); if (not && contentMisfit(holder, not, get) === "internal") return `"${not.name ?? "a file in it"}" was made inside ${label(a.type)} and stays there`; if (not) return `the content of ${label(b.type)} does not take ${label(not.type)}`; }
  return null;
}
const label = (type: string) => { const l = (fileType(type)?.label ?? "file").toLowerCase(); return `${/^[aeiou]/.test(l) ? "an" : "a"} ${l}`; };

/** What changes of a content come to: the lists that are different now, folders made, and folders that lie in another holder. */
export interface ContentChange { lists: Map<string, string[]>; made: { id: string; name: string; in: string }[]; moved: Map<string, string> }
/**
 * Runs changes over the content as it is. What they name that is gone is passed over, never refused: a change made without
 * a connection must not get stuck on it. An error says what the content does not take.
 */
export function applyContent<F extends ContentFile>(ops: readonly ContentOp[], get: FileOf<F>): { ok: true; change: ContentChange } | { ok: false; error: string } {
  const lists = new Map<string, string[]>(), made: ContentChange["made"] = [], parent = new Map<string, string>();
  // The files as the changes so far have them.
  const now = (id: string): ContentFile | undefined => {
    const m = made.find((x) => x.id === id), f: ContentFile | undefined = m ? { id, type: CONTENT_FOLDER, name: m.name, internal_of: m.in } : get(id);
    return f && { ...f, ...(parent.has(id) ? { internal_of: parent.get(id) } : {}), ...(lists.has(id) ? { refs: lists.get(id)!.map((to) => ({ kind: "content", to })) } : {}) };
  };
  const holder = (id: string) => { const f = liveOf(now, id); return f && holdsContent(f.type) && contentOwner(f, now) ? f : undefined; };
  const listOf = (id: string) => contentList(now(id));
  const put = (id: string, list: readonly string[], what: readonly string[], before: string | null | undefined) => {
    const rest = list.filter((x) => !what.includes(x)), at = before ? rest.indexOf(before) : -1;
    lists.set(id, at < 0 ? [...rest, ...what] : [...rest.slice(0, at), ...what, ...rest.slice(at)]);
  };
  const fail = (error: string) => ({ ok: false as const, error });
  /** Why a link cannot go there. What is not known is taken: the server may hear of it later. */
  const wrong = (to: ContentFile, id: string): string | null => {
    const f = now(id), owner = contentOwner(to, now)!;
    if (f?.type === "progression") return f.internal_of === to.id ? null : "a progression stays at the top of its shot's content";
    const why = f && contentMisfit(to, f, now);
    return !why ? null : why === "self" ? "a file is not in its own content" : why === "internal" ? "a file made inside another one is only in the content of that one" : `the content of ${label(owner.type)} does not take ${label(f!.type)}`;
  };
  for (const raw of ops) {
    const o = JSON.parse(JSON.stringify(raw).toLowerCase()) as ContentOp;
    if (o.op === "folder") {
      if (now(o.id)) continue;
      const to = holder(o.to);
      if (!to) return fail("the content the folder was made in is gone");
      const no = folderMisfit(to, null, now);
      if (no) return fail(no);
      const list = listOf(to.id);
      made.push({ id: o.id, name: (raw as typeof o).name.trim().slice(0, MAX_FILE_NAME), in: to.id });
      put(to.id, list, [o.id], o.before);
    } else if (o.op === "remove") {
      if (holder(o.from)) lists.set(o.from, listOf(o.from).filter((x) => !o.files.includes(x) || isContentFolder(liveOf(now, x))));
    } else if (o.op === "add") {
      const to = holder(o.to), list = to ? listOf(to.id) : [], add = [...new Set(o.files)].filter((x) => !list.includes(x) && !isContentFolder(now(x)));
      if (!to) return fail("the content the files were added to is gone");
      for (const id of add) { const no = wrong(to, id); if (no) return fail(no); }
      put(to.id, list, add, o.before);
    } else if (o.op === "move") {
      const to = holder(o.to);
      if (!to) return fail("the content the files were moved to is gone");
      const go: string[] = [];
      for (const id of new Set(o.files)) {
        const f = now(id);
        if (isContentFolder(f)) {
          if (f!.deleted_at) continue;
          const no = folderMisfit(to, f!, now);
          if (no) return fail(no);
          const was = f!.internal_of!;
          if (was !== to.id) { lists.set(was, listOf(was).filter((x) => x !== id)); parent.set(id, to.id); }
          go.push(id);
          continue;
        }
        // Taken out elsewhere meanwhile: it stays out.
        if (!listOf(o.from).includes(id)) continue;
        if (o.from !== to.id) {
          const no = wrong(to, id);
          if (no) return fail(no);
          lists.set(o.from, listOf(o.from).filter((x) => x !== id));
          if (listOf(to.id).includes(id)) continue;
        }
        go.push(id);
      }
      if (go.length) put(to.id, listOf(to.id), go, o.before);
    } else {
      const of = holder(o.of);
      if (!of) return fail("the content that was changed is gone");
      const theirs = listOf(of.id), merged = mergeOrder(o.was, o.list, theirs).list;
      // Folders come and go by changes of their own.
      const mine = (x: string) => { const f = now(x); return !isContentFolder(f) || (!f!.deleted_at && f!.internal_of === of.id); };
      const out = [...new Set(merged)].filter(mine);
      for (const id of out) if (!theirs.includes(id)) { const no = wrong(of, id); if (no && !isContentFolder(now(id))) return fail(no); }
      lists.set(of.id, keepFolders(theirs, out, (x) => isContentFolder(liveOf(now, x))));
    }
  }
  const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
  for (const [id, list] of lists) if (!made.some((m) => m.id === id) && same(list, contentList(get(id)))) lists.delete(id);
  for (const [id, to] of parent) if (get(id)?.internal_of === to) parent.delete(id);
  // A folder that was made and moved on in one go is made where it ended up.
  for (const m of made) { m.in = parent.get(m.id) ?? m.in; parent.delete(m.id); }
  return { ok: true, change: { lists, made, moved: parent } };
}

/** A list that was sent whole, with the folders it left out back in it, each behind what it stood behind: a folder leaves its content only by being deleted or moved. */
export function keepFolders(stored: readonly string[], sent: readonly string[], isFolder: (id: string) => boolean): string[] {
  const out = [...sent];
  stored.forEach((id, i) => {
    if (out.includes(id) || !isFolder(id)) return;
    const before = stored.slice(0, i).map((x) => out.indexOf(x)).filter((n) => n >= 0);
    out.splice(before.length ? before[before.length - 1] + 1 : 0, 0, id);
  });
  return out;
}

/**
 * What takes changes back, worked out before they are made: folders go back to where they lay, and each list to what it
 * was, merged with what somebody else does to it meanwhile. A folder that was made goes by being deleted, a copy too.
 */
export function undoContent<F extends ContentFile>(ops: readonly ContentOp[], get: FileOf<F>): ContentOp[] {
  const r = applyContent(ops, get);
  if (!r.ok) return [];
  const { lists, made, moved } = r.change, fresh = new Set(made.map((m) => m.id));
  return [
    ...[...moved].map(([id, to]): ContentOp => { const from = get(id)!.internal_of!, had = contentList(get(from)); return { op: "move", from: to, to: from, files: [id], before: had[had.indexOf(id) + 1] ?? null }; }),
    ...[...lists].filter(([id]) => !fresh.has(id)).map(([id, now]): ContentOp => ({ op: "order", of: id, was: now, list: contentList(get(id)) })),
  ];
}

/** The files as they are after these changes, for a client that shows them before the server has answered: the changed ones only. */
export function afterContent<F extends ContentFile>(ops: readonly ContentOp[], get: FileOf<F>, make: (id: string, name: string, inside: string) => F): Map<string, F> {
  const r = applyContent(ops, get), out = new Map<string, F>();
  if (!r.ok) return out;
  const { lists, made, moved } = r.change;
  for (const m of made) out.set(m.id, make(m.id, m.name, m.in));
  for (const [id, to] of moved) out.set(id, { ...(out.get(id) ?? get(id)!), internal_of: to });
  for (const [id, list] of lists) { const f = out.get(id) ?? get(id); if (f) out.set(id, { ...f, refs: [...(f.refs ?? []).filter((x) => x.kind !== "content"), ...list.map((to) => (f.refs ?? []).find((x) => x.kind === "content" && x.to === to) ?? { kind: "content", to, data: null })] }); }
  return out;
}
