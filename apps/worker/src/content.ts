/**
 * The content of a file and its folders (#774; the rules are in packages/model, content.ts): changes that say what was done
 * (added, removed, moved, a folder made, an order), run over the lists as they are here and now, so what two people change at
 * once comes together. Besides: a folder copied into a content, and one that becomes a folder of the project.
 */
import { assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";
import {
  applyContent, CONTENT_FOLDER, contentList, contentOpsError, contentOwner, contentRows, fileType, folderMisfit, isContentFolder, keepFolders, mergeOrder, MAX_BULK, MAX_CONTENT, namedByOps, type ContentFile, type ContentOp, type FileOf, type Ref,
} from "@openclapper/model";
import { accessFile, assertPlace, changedOnly, fileOut, inRoot, writeRefs, type Root } from "./files.ts";
import { hidden } from "./gate.ts";
import type { Ctx, Env } from "./index.ts";
import { tellRoom } from "./live.ts";
import { assertNotLocked } from "./sketches.ts";

interface Row extends ContentFile { name: string; internal_of: string | null; deleted_at: string | null; list: string }
type AnyRoot = Pick<Root, "projectId" | "userId">;
const list = (v: readonly unknown[]) => JSON.stringify(v);

/** These files, what they live in, and every content folder of that, with their lists. What is not there for the caller is not in it. */
async function read({ env, tenant }: Ctx, root: AnyRoot, ids: readonly string[]): Promise<Row[]> {
  const { results } = await env.DB.prepare(
    `WITH RECURSIVE up(id) AS (SELECT value FROM json_each(?1) UNION SELECT f.internal_of FROM files f JOIN up ON f.id = up.id WHERE f.internal_of IS NOT NULL),
       down(id) AS (SELECT id FROM up UNION SELECT f.id FROM files f JOIN down ON f.internal_of = down.id WHERE f.type = '${CONTENT_FOLDER}')
     SELECT f.id, f.type, f.name, f.internal_of, f.deleted_at, ${LIST("f.id")} AS list FROM files f JOIN down ON down.id = f.id WHERE ${inRoot("f", 2)} AND NOT ${hidden("f", tenant.shut)}`,
  ).bind(list(ids), root.projectId, root.userId).all<Row>();
  return results.map((r) => ({ ...r, refs: (JSON.parse(r.list) as string[]).map((to) => ({ kind: "content", to })) }));
}
/** SQL: a file's content list as JSON, in its order. */
const LIST = (id: string) => `(SELECT coalesce(json_group_array(o.to_file), '[]') FROM (SELECT r.to_file FROM refs r WHERE r.from_file = ${id} AND r.kind = 'content' ORDER BY r.position) o)`;

/** The files as the rules read them. `deep`: also what the folders link, where a folder may go into another file's content. */
async function worldOf(ctx: Ctx, root: AnyRoot, ids: readonly string[], deep: boolean): Promise<FileOf<Row>> {
  let rows = await read(ctx, root, ids);
  if (deep) rows = await read(ctx, root, [...new Set([...ids, ...rows.filter(isContentFolder).flatMap(contentList)])]);
  const by = new Map(rows.map((r) => [r.id, r]));
  return (id) => by.get(id);
}

/** Stops the batch it stands in when a list (`was`: its ids as JSON) is no longer what was read: nothing is written then, and the change is worked out again. For a change under `untilApplied`. */
export const unchanged = (env: Env, id: string, was: string) =>
  env.DB.prepare(`INSERT INTO refs (from_file, kind, position, to_file) SELECT NULL, 'content', 0, '' WHERE ${LIST("?1")} IS NOT ?2`).bind(id, was);
const raced = (e: unknown) => /NOT NULL constraint failed: refs\.from_file/.test(String(e));
/**
 * Runs a change that stands on `unchanged` until it applies. Each time a list moved on, somebody else's change went through, so
 * as many at once as there are need at most that many tries; the random, growing wait lets them pass one another long before.
 * The bound is there against a fault that never ends, not against people.
 */
export async function untilApplied<T>(change: () => Promise<T>): Promise<T> {
  for (let n = 0; n < TRIES; n++) {
    try { return await change(); } catch (e) { if (!raced(e)) throw e; }
    await new Promise((done) => setTimeout(done, Math.random() * Math.min(MAX_WAIT, 10 * 2 ** n)));
  }
  throw new HttpError(503, "this content is changing all the time; try again");
}
const TRIES = 60, MAX_WAIT = 400;

/** The files whose record changes with these holders: they, and the files whose content it is. Refused while somebody else edits one of those. */
async function holdersFree(ctx: Ctx, holders: readonly string[], get: FileOf<Row>): Promise<Row[]> {
  const owners = [...new Set(holders.map((h) => contentOwner(get(h), get)).filter((o): o is Row => !!o))];
  for (const o of owners) await assertNotLocked(ctx, o.id, o.type);
  return owners;
}
const touched = (env: Env, ids: readonly string[], at: string) => env.DB.prepare("UPDATE files SET updated_at = ?2 WHERE id IN (SELECT value FROM json_each(?1))").bind(list(ids), at);
/** Whoever watches a file that is edited under a lock reads its content again. */
const tell = async (env: Env, owners: readonly Row[]) => { for (const o of owners) if (fileType(o.type)?.lockable) await tellRoom(env, o.id, { type: "saved" }); };

/** Runs changes of contents and saves what they come to; answers the ids of the files that are different now. */
export async function changeContent(ctx: Ctx, root: AnyRoot, ops: readonly ContentOp[]): Promise<string[]> {
  const { env, tenant } = ctx, named = namedByOps(ops);
  return untilApplied(async () => {
    const get = await worldOf(ctx, root, named, ops.some((o) => o.op === "move")), r = applyContent(ops, get);
    if (!r.ok) throw new HttpError(400, r.error);
    const { lists, made, moved } = r.change, at = new Date().toISOString(), fresh = new Set(made.map((m) => m.id));
    if (!lists.size && !made.length && !moved.size) return [];
    for (const l of lists.values()) if (l.length > MAX_CONTENT) throw new HttpError(400, `at most ${MAX_CONTENT} files in the content`);
    if (made.length && (await env.DB.prepare("SELECT 1 FROM files WHERE id IN (SELECT value FROM json_each(?1))").bind(list([...fresh])).first())) throw new HttpError(409, "id is taken");
    const holders = [...lists.keys()].filter((id) => !fresh.has(id)), owners = await holdersFree(ctx, [...holders, ...moved.keys()], get), changed = [...new Set([...holders, ...moved.keys(), ...owners.map((o) => o.id)])];
    await env.DB.batch([
      ...holders.map((id) => unchanged(env, id, get(id)!.list)),
      // Outermost first as they were made, so each finds what it lives in.
      ...made.map((m) => env.DB.prepare("INSERT INTO files (id, project_id, home_of, type, name, internal_of, created_by, created_at, body, body_version) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '{}', ?9)")
        .bind(m.id, root.projectId, root.userId, CONTENT_FOLDER, m.name, m.in, tenant.userId, at, fileType(CONTENT_FOLDER)!.version)),
      ...[...moved].map(([id, to]) => env.DB.prepare("UPDATE files SET internal_of = ?2 WHERE id = ?1").bind(id, to)),
      ...[...lists].flatMap(([id, l]) => writeRefs(env, id, l.map((to): Ref => ({ kind: "content", to })))),
      touched(env, changed, at),
    ]);
    await tell(env, owners);
    return [...changed, ...fresh];
  });
}

/**
 * A content list that comes with a whole save, without what such a save cannot do: it neither takes a folder of another
 * content in nor loses one of its own.
 */
export async function wholeList(env: Env, id: string, stored: readonly Ref[], sent: Ref[]): Promise<Ref[]> {
  const { results } = await env.DB.prepare(`SELECT f.id, f.internal_of FROM files f WHERE f.type = '${CONTENT_FOLDER}' AND f.id IN (SELECT value FROM json_each(?1))`)
    .bind(list([...new Set([...stored, ...sent].map((r) => r.to))])).all<{ id: string; internal_of: string }>();
  if (!results.length) return sent;
  const folders = new Map(results.map((f) => [f.id, f])), own = sent.filter((r) => !folders.has(r.to) || folders.get(r.to)!.internal_of === id), by = new Map([...stored, ...own].map((r) => [r.to, r]));
  return keepFolders(stored.map((r) => r.to), own.map((r) => r.to), (x) => folders.get(x)?.internal_of === id).map((x) => by.get(x)!);
}
/**
 * A content list that was sent whole, where the stored one is no longer what it was when the save came (`was`): what came in
 * since is in it, what went since is not. The sender could not know of either.
 */
export function sinceThen(was: readonly string[], stored: readonly string[], sent: Ref[]): Ref[] {
  const by = new Map(sent.map((r) => [r.to, r]));
  return mergeOrder(was, sent.map((r) => r.to), stored).list.map((to) => by.get(to) ?? { kind: "content", to });
}
/** What restores a content folder into a list that does not name it any more: at its end. */
export const listedAgain = (env: Env, ids: readonly string[]): D1PreparedStatement[] => ids.map((id) => env.DB.prepare(
  `INSERT INTO refs (from_file, kind, position, to_file) SELECT f.internal_of, 'content', coalesce((SELECT max(r.position) FROM refs r WHERE r.from_file = f.internal_of AND r.kind = 'content'), -1) + 1, f.id
   FROM files f WHERE f.id = ?1 AND f.type = '${CONTENT_FOLDER}' AND NOT EXISTS (SELECT 1 FROM refs r WHERE r.from_file = f.internal_of AND r.to_file = f.id)`).bind(id));

/** Where a copy of a content folder goes: checked, with the statements that list it there, behind the folder it is a copy of or at the end. For a batch under `untilApplied`. */
export async function copyInto(ctx: Ctx, root: AnyRoot, folder: string, copy: string, into: string): Promise<{ stmts: D1PreparedStatement[]; owners: string[]; told: () => Promise<void> }> {
  const get = await worldOf(ctx, root, [folder, into], true), f = get(folder)!, to = get(into);
  if (!to || to.deleted_at || !contentOwner(to, get)) throw new HttpError(400, "into: no such content here");
  const wrong = folderMisfit(to, f, get, true);
  if (wrong) throw new HttpError(400, wrong);
  const owners = await holdersFree(ctx, [into], get), had = contentList(to), at = had.indexOf(folder);
  const next = at < 0 ? [...had, copy] : [...had.slice(0, at + 1), copy, ...had.slice(at + 1)];
  return { stmts: [unchanged(ctx.env, into, to.list), ...writeRefs(ctx.env, into, next.map((x): Ref => ({ kind: "content", to: x }))), touched(ctx.env, [into, ...owners.map((o) => o.id)], new Date().toISOString())], owners: owners.map((o) => o.id), told: () => tell(ctx.env, owners) };
}

export function registerContentRoutes(r: Router<Ctx>) {
  /**
   * Change the content of a file, or of a folder in it: JSON { ops: [{ op: "add" | "remove" | "move" | "folder" | "order", … }] }
   * (docs/api.md, "The content of a file") → { files }, every file that is different now. All or none. What a change names
   * that is gone is passed over. `423` while somebody else edits the file (a shot).
   */
  r.on("POST", "/api/files/:id/content", async (ctx, { id }) => {
    const f = await accessFile(ctx, assertUuid(id, "id"), "editor"), { ops } = await readObject(ctx.request);
    if (f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
    if (!fileType(f.type)?.refs?.includes("content")) throw new HttpError(400, `a ${(fileType(f.type)?.label ?? f.type).toLowerCase()} has no content`);
    const wrong = contentOpsError(ops);
    if (wrong) throw new HttpError(400, wrong);
    const ids = await changeContent(ctx, { projectId: f.project_id, userId: f.home_of }, ops as ContentOp[]);
    changedOnly(ctx, ...ids);
    return json({ files: await Promise.all(ids.map((x) => fileOut(ctx, x))) });
  });

  /**
   * A folder of a content as a folder of the project: JSON { id (the new folder's), container?, keep? } → { file, folders,
   * shortcuts } (201). Its folders become folders, its links shortcuts; the files stay where they lie. The content folder goes to
   * the recycle bin, unless `keep` says it stays (a copy). What is missing in it is left out. Sent again with the same id it answers with the folder.
   */
  r.on("POST", "/api/files/:id/to-folder", async (ctx, { id }) => {
    const { env, tenant } = ctx, f = await accessFile(ctx, assertUuid(id, "id"), "editor"), b = await readObject(ctx.request), to = assertUuid(b.id, "id");
    if (!isContentFolder(f)) throw new HttpError(400, "only a folder of a content becomes a folder of the project");
    const root: Root = { kind: "project", projectId: f.project_id, userId: null };
    if (await env.DB.prepare("SELECT 1 FROM files WHERE id = ?1").bind(to).first()) {
      if ((await accessFile(ctx, to, "editor")).project_id !== f.project_id) throw new HttpError(409, "id is taken");
      return json({ file: await fileOut(ctx, to), folders: 0, shortcuts: 0 });
    }
    if (f.deleted_at) throw new HttpError(409, "the folder is in the recycle bin; restore it first");
    const container = b.container == null ? null : assertUuid(b.container, "container"), get = await worldOf(ctx, root, [f.id], true), me = get(f.id)!;
    const rows = contentRows(me, get).filter((x) => x.file && !x.file.deleted_at), ids = new Map([[f.id, to]]);
    if (rows.length >= MAX_BULK) throw new HttpError(400, `at most ${MAX_BULK} files in one folder that is made this way; this one has ${rows.length + 1}`);
    for (const x of rows) if (isContentFolder(x.file)) ids.set(x.id, crypto.randomUUID());
    const folders = [...ids.keys()], depth = 1 + Math.max(0, ...rows.filter((x) => isContentFolder(x.file)).map((x) => x.depth + 1));
    await assertPlace(ctx, root, container, [{ id: to, type: fileType("folder")!, isNew: true, height: depth }]);
    const keep = b.keep === true, owners = keep ? [] : await holdersFree(ctx, [f.id], get), at = new Date().toISOString();
    const links = rows.filter((x) => !isContentFolder(x.file)).map((x) => ({ id: crypto.randomUUID(), name: x.file!.name, container: ids.get(x.holder)!, to: x.id }));
    const insert = (type: string, version: number, body: string, files: { id: string; name: string; container: string | null }[]) => env.DB.prepare(
      `INSERT INTO files (id, project_id, type, name, container, created_by, created_at, body, body_version)
       SELECT json_extract(value, '$.id'), ?2, ?3, json_extract(value, '$.name'), json_extract(value, '$.container'), ?4, ?5, ?6, ?7 FROM json_each(?1) ORDER BY key`,
    ).bind(JSON.stringify(files), f.project_id, type, tenant.userId, at, body, version);
    await env.DB.batch([
      insert("folder", 1, "{}", folders.map((x) => ({ id: ids.get(x)!, name: get(x)!.name, container: x === f.id ? container : ids.get(get(x)!.internal_of!)! }))),
      ...(links.length ? [insert("shortcut", 1, '{"app":null}', links),
        env.DB.prepare("INSERT INTO refs (from_file, kind, position, to_file) SELECT json_extract(value, '$.id'), 'target', 0, json_extract(value, '$.to') FROM json_each(?1)").bind(JSON.stringify(links))] : []),
      ...(keep ? [] : [
        env.DB.prepare("UPDATE files SET deleted_at = ?2, deleted_with = nullif(?3, id) WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?1))").bind(list(folders), at, f.id),
        ...(owners.length ? [touched(env, owners.map((o) => o.id), at)] : []),
      ]),
    ]);
    await tell(env, owners);
    return json({ file: await fileOut(ctx, to), folders: folders.length, shortcuts: links.length }, 201);
  });
}
