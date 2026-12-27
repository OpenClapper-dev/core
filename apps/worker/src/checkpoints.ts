/**
 * Checkpoints (docs/features/script.md, #619): copies of a file's body its writer sets, to look at and to go back to.
 * For every type that says so in the model (`checkpoints`; so far a script). A checkpoint is always made here from what
 * is stored, never from a body a client sends, so it is a state the file really had.
 */
import { assertUuid, HttpError, json, readJson, type Router } from "@openclapper/service-kit";
import { checkFile, fileType, MAX_AUTO_CHECKPOINTS, MAX_CHECKPOINTS, MAX_FILE_NAME, type FileType } from "@openclapper/model";
import { accessFile, changedOnly, fileOut, letGo, writeRefs } from "./files.ts";
import type { Ctx, Env } from "./index.ts";
import { tellRoom } from "./live.ts";
import { assertNotLocked } from "./sketches.ts";
import type { Role } from "./tenancy.ts";

interface Row { id: string; file_id: string; name: string; auto: number; created_at: string; created_by: string | null; body?: string; body_version: number; broken_down?: string | null; last?: number }
/** With when it was last broken down, and whether that is the breakdown the next one is compared with. */
const COLS = `id, file_id, name, auto, created_at, created_by, body_version, (SELECT max(b.at) FROM breakdowns b WHERE b.checkpoint_id = checkpoints.id) AS broken_down,
  id IS (SELECT b.checkpoint_id FROM breakdowns b WHERE b.file_id = checkpoints.file_id ORDER BY b.at DESC, b.rowid DESC LIMIT 1) AS last`;
const toApi = (r: Row) => ({ id: r.id, name: r.name, auto: r.auto === 1, created_at: r.created_at, created_by: r.created_by, broken_down: r.broken_down ?? null, last: r.last === 1 });

/** The script of a breakdown's route: the one type that is broken down. */
export async function scriptOf(ctx: Ctx, id: string, min: Role) {
  const { f } = await fileWith(ctx, id, min);
  if (f.type !== "script" || !f.project_id) throw new HttpError(400, "only a script is broken down");
  return f;
}
/** A checkpoint of this file, by its id. */
export async function findCheckpoint(env: Env, fileId: string, id: string): Promise<string> {
  const r = await env.DB.prepare("SELECT id FROM checkpoints WHERE id = ?1 AND file_id = ?2").bind(assertUuid(id, "checkpoint"), fileId).first<{ id: string }>();
  if (!r) throw new HttpError(404, "checkpoint not found");
  return r.id;
}

/** The file of a route, of a type that has checkpoints. */
async function fileWith(ctx: Ctx, id: string, min: Role) {
  const f = await accessFile(ctx, assertUuid(id, "id"), min), t = fileType(f.type);
  if (!t?.checkpoints) throw new HttpError(400, `a ${t?.label.toLowerCase() ?? "file"} has no checkpoints`);
  if (min !== "viewer" && f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
  return { f, t: t as FileType & { checkpoints: NonNullable<FileType["checkpoints"]> } };
}
async function find(env: Env, fileId: string, id: string): Promise<Row> {
  const r = await env.DB.prepare(`SELECT ${COLS}, body FROM checkpoints WHERE id = ?1 AND file_id = ?2`).bind(assertUuid(id, "checkpoint"), fileId).first<Row>();
  if (!r) throw new HttpError(404, "checkpoint not found");
  return r;
}
/** A checkpoint's body at the version this server writes. */
function bodyOf(t: FileType & { checkpoints: NonNullable<FileType["checkpoints"]> }, r: Row) {
  const raw = JSON.parse(r.body!) as Record<string, unknown>, checked = checkFile(t, raw, r.body_version, t.checkpoints.refs(raw));
  if (!checked.ok) throw new HttpError(400, `this checkpoint cannot be read: ${checked.error}`);
  return { body: checked.body, version: checked.version, refs: checked.refs ?? [] };
}
function readName(v: unknown): string {
  if (typeof v !== "string" || v.trim().length > MAX_FILE_NAME) throw new HttpError(400, `name is a text of at most ${MAX_FILE_NAME} characters`);
  return v.trim();
}
const KEEP = (env: Env, id: string, fileId: string, name: string, auto: number, userId: string, at: string) =>
  env.DB.prepare("INSERT INTO checkpoints (id, file_id, name, auto, created_at, created_by, body, body_version) SELECT ?1, id, ?3, ?4, ?5, ?6, body, body_version FROM files WHERE id = ?2").bind(id, fileId, name, auto, at, userId);

export function registerCheckpointRoutes(r: Router<Ctx>) {
  /** A file's checkpoints, the newest first, without their bodies. */
  r.on("GET", "/api/files/:id/checkpoints", async (ctx, { id }) => {
    const { f } = await fileWith(ctx, id, "viewer");
    const { results } = await ctx.env.DB.prepare(`SELECT ${COLS} FROM checkpoints WHERE file_id = ?1 ORDER BY created_at DESC, id`).bind(f.id).all<Row>();
    return json({ checkpoints: results.map(toApi) });
  });

  /** One with its body. */
  r.on("GET", "/api/files/:id/checkpoints/:checkpoint", async (ctx, { id, checkpoint }) => {
    const { f, t } = await fileWith(ctx, id, "viewer");
    const row = await find(ctx.env, f.id, checkpoint), { body, version } = bodyOf(t, row);
    return json({ checkpoint: { ...toApi(row), body, body_version: version } });
  });

  /**
   * Sets a checkpoint of the file as it is stored, or renames one: JSON { name? }. Setting one needs the edit lock when
   * someone holds it, since what they have not saved yet would be missing. Naming one the app set makes it the writer's own.
   */
  r.on("PUT", "/api/files/:id/checkpoints/:checkpoint", async (ctx, { id, checkpoint }) => {
    const { env, tenant } = ctx, { f } = await fileWith(ctx, id, "editor"), cid = assertUuid(checkpoint, "checkpoint");
    const b = await readJson<Record<string, unknown>>(ctx.request), name = b.name === undefined ? undefined : readName(b.name);
    const had = await env.DB.prepare(`SELECT ${COLS} FROM checkpoints WHERE id = ?1`).bind(cid).first<Row>();
    if (had && had.file_id !== f.id) throw new HttpError(404, "checkpoint not found");
    if (!had || (had.auto && name)) {
      const { n } = (await env.DB.prepare("SELECT count(*) AS n FROM checkpoints WHERE file_id = ?1 AND auto = 0").bind(f.id).first<{ n: number }>())!;
      if (n >= MAX_CHECKPOINTS) throw new HttpError(400, `at most ${MAX_CHECKPOINTS} checkpoints; delete one first`);
    }
    if (had) { if (name !== undefined) await env.DB.prepare("UPDATE checkpoints SET name = ?2, auto = CASE WHEN ?2 = '' THEN auto ELSE 0 END WHERE id = ?1").bind(cid, name).run(); }
    else {
      await assertNotLocked(ctx, f.id, f.type);
      await KEEP(env, cid, f.id, name ?? "", 0, tenant.userId, new Date().toISOString()).run();
    }
    changedOnly(ctx, f.id);
    return json({ checkpoint: toApi((await env.DB.prepare(`SELECT ${COLS} FROM checkpoints WHERE id = ?1`).bind(cid).first<Row>())!) }, had ? 200 : 201);
  });

  /** Deletes one for good. One that is gone already is no error; the one the last breakdown was made from stays, the next is compared with it. */
  r.on("DELETE", "/api/files/:id/checkpoints/:checkpoint", async (ctx, { id, checkpoint }) => {
    const { f } = await fileWith(ctx, id, "editor"), cid = assertUuid(checkpoint, "checkpoint");
    const had = await ctx.env.DB.prepare(`SELECT ${COLS} FROM checkpoints WHERE id = ?1 AND file_id = ?2`).bind(cid, f.id).first<Row>();
    if (had?.last) throw new HttpError(409, "the script was last broken down from this checkpoint; the next breakdown is compared with it, so it stays");
    await ctx.env.DB.prepare("DELETE FROM checkpoints WHERE id = ?1 AND file_id = ?2").bind(cid, f.id).run();
    changedOnly(ctx, f.id);
    return json({ deleted: cid });
  });

  /**
   * Rolls the file back to a checkpoint: JSON { id } (the id of the checkpoint that keeps the state it had). Both in one
   * batch, so nothing is lost: first the text as it is becomes a checkpoint of the app's own, unless it is the same as
   * one that is there; of those the newest MAX_AUTO_CHECKPOINTS stay.
   */
  r.on("POST", "/api/files/:id/checkpoints/:checkpoint/restore", async (ctx, { id, checkpoint }) => {
    const { env, tenant } = ctx, { f, t } = await fileWith(ctx, id, "editor");
    const kept = assertUuid((await readJson<Record<string, unknown>>(ctx.request)).id, "id");
    await assertNotLocked(ctx, f.id, f.type);
    const row = await find(env, f.id, checkpoint), save = bodyOf(t, row), at = new Date().toISOString();
    await letGo(env, { projectId: f.project_id, userId: f.home_of }, t, save);
    const same = await env.DB.prepare("SELECT 1 FROM checkpoints c JOIN files f ON f.id = c.file_id WHERE c.file_id = ?1 AND c.body = f.body LIMIT 1").bind(f.id).first();
    if (!same && (await env.DB.prepare("SELECT 1 FROM checkpoints WHERE id = ?1").bind(kept).first())) throw new HttpError(409, "id is a checkpoint already");
    await env.DB.batch([
      ...(same ? [] : [
        KEEP(env, kept, f.id, "", 1, tenant.userId, at),
        env.DB.prepare("DELETE FROM checkpoints WHERE file_id = ?1 AND auto = 1 AND id NOT IN (SELECT id FROM checkpoints WHERE file_id = ?1 AND auto = 1 AND id != ?3 ORDER BY created_at DESC, id LIMIT ?2) AND id NOT IN (?3, ?4) AND id NOT IN (SELECT checkpoint_id FROM breakdowns WHERE file_id = ?1 AND checkpoint_id IS NOT NULL)").bind(f.id, MAX_AUTO_CHECKPOINTS - 1, kept, row.id),
      ]),
      env.DB.prepare("UPDATE files SET body = ?2, body_version = ?3, updated_at = ?4 WHERE id = ?1").bind(f.id, JSON.stringify(save.body), save.version, at),
      ...writeRefs(env, f.id, save.refs),
    ]);
    if (t.lockable) await tellRoom(env, f.id, { type: "saved" });
    changedOnly(ctx, f.id);
    return json({ file: await fileOut(env, f.id), kept: same ? null : kept });
  });
}
