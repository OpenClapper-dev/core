/**
 * Sketches and optics presets on the server (docs/features/sketch.md, docs/features/optics.md): the frames table
 * kept from the frames of photos, the edit lock (one editor at a time, for every lockable type), the render and
 * thumbnail of a sketch, a board, a progression or a timeline, and the additive rule of presets.
 */
import { tellRoom } from "./live.ts";
import { assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";
import { fileType, fileTypes, presetChangeError, type PhotoFrame, type PresetBody } from "@openclapper/model";
import { accessFile, changedOnly, fileOut } from "./files.ts";
import { assertBodySize, preconditionFailed, sniffImageType } from "./images.ts";
import { hidden } from "./gate.ts";
import { calledIn } from "./members.ts";
import type { Ctx, Env } from "./index.ts";

/** How long a lock holds without being renewed: the editor renews it while open, so a crash or a lost connection frees it soon. */
export const LOCK_MS = 60_000;

// ---------- Frames ----------

/** The statements that rewrite the rows a photo has in `frames` from the frames in its body. */
export function frameStatements(env: Env, photoId: string, frames: readonly PhotoFrame[]): D1PreparedStatement[] {
  const rows = frames.map((f) => ({ frame: f.id, preset: f.kind === "preset" ? f.preset ?? null : null, focal: f.focal ?? null }));
  return [
    env.DB.prepare("DELETE FROM frames WHERE photo_id = ?1").bind(photoId),
    ...(rows.length ? [env.DB.prepare(
      `INSERT INTO frames (photo_id, frame_id, preset_id, focal)
       SELECT ?1, json_extract(value, '$.frame'), json_extract(value, '$.preset'), json_extract(value, '$.focal') FROM json_each(?2)`,
    ).bind(photoId, JSON.stringify(rows))] : []),
  ];
}

/** The focal lengths frames use with a preset, on any photo of the project, binned ones too (a restore brings them back). */
export async function usedFocals(env: Env, presetId: string): Promise<number[]> {
  const { results } = await env.DB.prepare("SELECT DISTINCT focal FROM frames WHERE preset_id = ?1 AND focal IS NOT NULL").bind(presetId).all<{ focal: number }>();
  return results.map((r) => r.focal);
}

/** Before a preset's body is saved: only what the additive rule allows. */
export async function assertPresetChange(env: Env, presetId: string, before: PresetBody, after: PresetBody): Promise<void> {
  const wrong = presetChangeError(before, after, await usedFocals(env, presetId));
  if (wrong) throw new HttpError(400, wrong);
}

/** Before files go to the bin: a preset that frames use is archived, not deleted. */
export async function assertPresetsFree(env: Env, files: readonly { id: string; type: string; name: string }[]): Promise<void> {
  for (const f of files.filter((x) => x.type === "preset")) {
    if ((await usedFocals(env, f.id)).length) throw new HttpError(409, `“${f.name}” is used by frames; archive it instead`);
  }
}

/** Frames copied with their photos (old id → copy). */
export function copyFrames(env: Env, map: string): D1PreparedStatement {
  return env.DB.prepare(
    `INSERT INTO frames (photo_id, frame_id, preset_id, focal)
     SELECT m.value, fr.frame_id, fr.preset_id, fr.focal FROM frames fr JOIN json_each(?1) m ON m.key = fr.photo_id`,
  ).bind(map);
}

// ---------- The edit lock ----------

interface LockRow { lock_by: string | null; lock_holder: string | null; lock_until: string | null }
const now = () => new Date().toISOString();
const held = (r: LockRow) => r.lock_until !== null && r.lock_until > now();

/** SQL list: the types edited under a lock of their own. */
const LOCKABLE = () => JSON.stringify(fileTypes().filter((t) => t.lockable).map((t) => t.type));
/** The nearest file with a lock of its own, from a file up through what it lives in (a folder of a shot's content: the shot); null: there is none. */
export const lockAbove = (env: Env, id: string): Promise<{ id: string; type: string } | null> => env.DB.prepare(
  `WITH RECURSIVE up(id, type, internal_of, n) AS (
     SELECT f.id, f.type, f.internal_of, 0 FROM files f WHERE f.id = ?1
     UNION ALL SELECT f.id, f.type, f.internal_of, up.n + 1 FROM files f JOIN up ON f.id = up.internal_of WHERE up.type NOT IN (SELECT value FROM json_each(?2)) AND up.n < 64)
   SELECT id, type FROM up WHERE type IN (SELECT value FROM json_each(?2)) LIMIT 1`,
).bind(id, LOCKABLE()).first<{ id: string; type: string }>();

/** The same for a file without a lock of its own that lives in one with a lock (a shot's progression): that one's counts. */
export async function assertParentNotLocked(ctx: Ctx, f: { type: string; internal_of: string | null }): Promise<void> {
  if (!f.internal_of || fileType(f.type)?.lockable) return;
  const above = await lockAbove(ctx.env, f.internal_of);
  if (above) await assertNotLocked(ctx, above.id, above.type);
}

/**
 * Whether a save may go ahead: a lockable file someone else holds is read-only (`423`). The holder is
 * the editing window's own token (`x-lock-holder`), so a second window of the same person is someone
 * else too. A file nobody holds can be saved.
 */
export async function assertNotLocked(ctx: Ctx, id: string, type: string): Promise<void> {
  if (!fileType(type)?.lockable) return;
  const r = await ctx.env.DB.prepare("SELECT lock_by, lock_holder, lock_until FROM files WHERE id = ?1").bind(id).first<LockRow>();
  if (!r || !held(r)) return;
  const holder = ctx.request.headers.get("x-lock-holder");
  if (r.lock_by === ctx.tenant.userId && r.lock_holder === holder) return;
  throw new HttpError(423, "someone else is editing this file");
}

/**
 * Refuses to bin or move these files while another person edits one of them (`423`, saying who and what): their window
 * would lose what it has not saved. A file without a lock of its own counts as that of what it lives in (a shot's progression). One's
 * own windows are no reason to refuse.
 */
export async function assertNobodyEdits(ctx: Ctx, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  const { env, tenant } = ctx;
  const f = await env.DB.prepare(
    `WITH RECURSIVE asked(id, type, internal_of) AS (SELECT f.id, f.type, f.internal_of FROM files f WHERE f.id IN (SELECT value FROM json_each(?1)) AND f.deleted_at IS NULL AND NOT ${hidden("f", tenant.shut)}
       UNION SELECT u.id, u.type, u.internal_of FROM files u JOIN asked ON u.id = asked.internal_of WHERE asked.type NOT IN (SELECT value FROM json_each(?4)))
     SELECT l.id, l.name, l.project_id, l.lock_by, l.lock_until FROM files l
     WHERE l.lock_until > ?2 AND l.lock_by != ?3 AND l.id IN (SELECT id FROM asked) LIMIT 1`,
  ).bind(JSON.stringify(ids), now(), tenant.userId, LOCKABLE()).first<{ id: string; name: string; project_id: string | null; lock_by: string; lock_until: string }>();
  if (f) throw new HttpError(423, `${await calledIn(ctx, f.project_id, f.lock_by)} is editing “${f.name}”`);
}

const readHolder = (v: unknown) => {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(v)) throw new HttpError(400, "holder must be the editing window's token");
  return v;
};

// ---------- Renders ----------

type Part = "render" | "thumbnail";
const LIMIT: Record<Part, number> = { render: 12 * 1024 * 1024, thumbnail: 600 * 1024 };
const renderKey = (id: string, part: Part) => `renders/${id}/${part}`;

/** The R2 objects of these files' renders, for purging and copying. */
export async function renderKeys(env: Env, ids: string): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT file_id, part FROM renders WHERE file_id IN (SELECT value FROM json_each(?1))").bind(ids).all<{ file_id: string; part: Part }>();
  return results.map((r) => renderKey(r.file_id, r.part));
}
export const removeRenders = (env: Env, keys: string[]) => (keys.length ? env.SHOTS_BUCKET.delete(keys) : Promise.resolve());

/** Copies the renders of copied files (old id → new id) in R2 and in `renders`. */
export async function copyRenders(env: Env, ids: ReadonlyMap<string, string>): Promise<void> {
  const { results } = await env.DB.prepare("SELECT file_id, part, type, bytes, at FROM renders WHERE file_id IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify([...ids.keys()])).all<{ file_id: string; part: Part; type: string; bytes: number; at: string }>();
  for (const r of results) {
    const obj = await env.SHOTS_BUCKET.get(renderKey(r.file_id, r.part));
    if (!obj) continue;
    const to = ids.get(r.file_id)!;
    await env.SHOTS_BUCKET.put(renderKey(to, r.part), await obj.arrayBuffer(), { httpMetadata: { contentType: r.type } });
    await env.DB.prepare("INSERT OR REPLACE INTO renders (file_id, part, type, bytes, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(to, r.part, r.type, r.bytes, r.at).run();
  }
}

export function registerSketchRoutes(r: Router<Ctx>) {
  /**
   * Take or renew the edit lock: JSON { holder, take_over? } → { lock: { by, until }, renewed }. Taken when nobody
   * holds it, it ran out, or the same window holds it; else `423` with who has it. `renewed`: this window held it until now.
   * False for one that ran out and is asked for again: somebody may have edited in between, so the window reads the file
   * before it saves (#775). `take_over` also takes it from
   * another window of the same person (#556: one left open somewhere); never from someone else.
   */
  r.on("POST", "/api/files/:id/lock", async (ctx, { id }) => {
    const { env, tenant } = ctx;
    const f = await accessFile(ctx, assertUuid(id, "id"), "editor");
    if (!fileType(f.type)?.lockable) throw new HttpError(400, `a ${fileType(f.type)?.label.toLowerCase() ?? "file"} is not edited under a lock`);
    if (f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
    const b = await readObject(ctx.request);
    const holder = readHolder(b.holder);
    const takeOver = b.take_over === true ? 1 : 0;
    const until = new Date(Date.now() + LOCK_MS).toISOString();
    // A lock that is still this window's is renewed; else one statement takes it only if free, run out or ours: two windows
    // asking at once cannot both win.
    const at = now(), set = "UPDATE files SET lock_by = ?2, lock_holder = ?3, lock_until = ?4 WHERE id = ?1 AND";
    const [kept, took] = await env.DB.batch([
      env.DB.prepare(`${set} lock_by = ?2 AND lock_holder = ?3 AND lock_until > ?5`).bind(f.id, tenant.userId, holder, until, at),
      env.DB.prepare(`${set} (lock_until IS NULL OR lock_until <= ?5 OR (lock_by = ?2 AND (lock_holder = ?3 OR ?6 = 1)))`).bind(f.id, tenant.userId, holder, until, at, takeOver),
    ]);
    const row = await env.DB.prepare("SELECT lock_by, lock_until FROM files WHERE id = ?1").bind(f.id).first<{ lock_by: string; lock_until: string }>();
    if (!took.meta.changes) return json({ error: "someone else is editing this file", lock: { by: row!.lock_by, until: row!.lock_until } }, 423);
    await tellRoom(env, f.id, { type: "lock", by: row!.lock_by, until: row!.lock_until, holder });
    return json({ lock: { by: row!.lock_by, until: row!.lock_until }, renewed: kept.meta.changes > 0 });
  });

  /** Let go of the lock: JSON { holder }. Only its holder can; anyone else's call changes nothing. Always `204`. */
  r.on("DELETE", "/api/files/:id/lock", async (ctx, { id }) => {
    const f = await accessFile(ctx, assertUuid(id, "id"), "viewer");
    const holder = readHolder(ctx.url.searchParams.get("holder"));
    const letGo = await ctx.env.DB.prepare("UPDATE files SET lock_by = NULL, lock_holder = NULL, lock_until = NULL WHERE id = ?1 AND lock_by = ?2 AND lock_holder = ?3").bind(f.id, ctx.tenant.userId, holder).run();
    if (letGo.meta.changes) await tellRoom(ctx.env, f.id, { type: "lock", by: null, until: null });
    return new Response(null, { status: 204 });
  });

  /** The render or thumbnail of a sketch, a board, a progression or a timeline (its stage at the start), the body is the image (PNG, JPEG or WebP). Replaces the one there; needs the lock when someone holds it. */
  r.on("PUT", "/api/files/:id/render/:part", async (ctx, { id, part }) => {
    const { env, request } = ctx;
    if (part !== "render" && part !== "thumbnail") throw new HttpError(404, "not found");
    const f = await accessFile(ctx, assertUuid(id, "id"), "editor");
    if (!fileType(f.type)?.rendered) throw new HttpError(400, `a ${fileType(f.type)?.label.toLowerCase() ?? "file"} has no render`);
    if (f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
    await assertNotLocked(ctx, f.id, f.type);
    await assertParentNotLocked(ctx, f);
    assertBodySize(request, LIMIT[part]);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!bytes.byteLength) throw new HttpError(400, "the image is empty");
    if (bytes.byteLength > LIMIT[part]) throw new HttpError(413, `the ${part} is larger than ${Math.floor(LIMIT[part] / 1024)} KB`);
    const type = sniffImageType(bytes.subarray(0, 16));
    if (!type || type === "image/heic") throw new HttpError(415, `the ${part} must be a PNG, JPEG or WebP image`);
    await env.SHOTS_BUCKET.put(renderKey(f.id, part), bytes, { httpMetadata: { contentType: type }, customMetadata: { file: f.id, workspace_id: f.ws ?? "" } });
    const at = now();
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO renders (file_id, part, type, bytes, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(f.id, part, type, bytes.byteLength, at),
      env.DB.prepare("UPDATE files SET updated_at = ?2 WHERE id = ?1").bind(f.id, at),
    ]);
    changedOnly(ctx, f.id);
    return json({ file: await fileOut(ctx, f.id) }, 201);
  });

  /**
   * The render of a sketch, a board, a progression or a timeline (`?size=render`, the default) or thumbnail. It changes with every save, so it is
   * revalidated (its ETag); clients add the file's `updated_at` to the address to skip the request.
   */
  r.on("GET", "/api/files/:id/render", async (ctx, { id }) => {
    const { env, request, url } = ctx;
    const part = (url.searchParams.get("size") ?? "render") as Part;
    if (part !== "render" && part !== "thumbnail") throw new HttpError(400, "size must be render or thumbnail");
    const f = await accessFile(ctx, assertUuid(id, "id"), "viewer");
    const obj = await env.SHOTS_BUCKET.get(renderKey(f.id, part), { onlyIf: request.headers });
    if (!obj) throw new HttpError(404, `the ${part} has not been made yet`);
    if (!("body" in obj) && preconditionFailed(request, obj)) throw new HttpError(412, "precondition failed");
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("etag", obj.httpEtag);
    headers.set("cache-control", url.searchParams.has("v") ? "private, max-age=31536000, immutable" : "private, no-cache");
    headers.set("x-content-type-options", "nosniff");
    if (!("body" in obj) || !obj.body) return new Response(null, { status: 304, headers });
    return new Response(obj.body, { headers });
  });
}
