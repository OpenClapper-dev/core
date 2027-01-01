import { assertString, assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";
import { clearProject, fixedFolders, liveFiles, makeDefaultFolders, NOT_SETTINGS, unseenFiles } from "./files.ts";
import { extensionsError, fileType, masterError, type Shut } from "@openclapper/model";
import { hidden, notForThisAccount } from "./gate.ts";
import { peekName } from "./properties.ts";
import type { Ctx } from "./index.ts";
import { assertBodySize, imageSize, sniffImageType } from "./images.ts";
import { assertProject, assertWorkspace, defaultWorkspace, maybeReached, projectIfExists, roleIn, roleOf, touch, type Tenant } from "./tenancy.ts";

interface ProjectRow { id: string; name: string; workspace_id: string; created_at: string; updated_at: string | null; created_by: string | null; file_count: number; live: string; master: string; extensions: string; description: string; picture_at: string | null }
/** The extensions a project has on, as far as they are there for the caller (gate.ts). */
const seen = (stored: string | null, t: Tenant) => (JSON.parse(stored || "[]") as string[]).filter((e) => !t.shut?.extensions.includes(e));
/** A project as the API gives it: the master timeline as a list, what the caller is in it, and whether they were let into it alone (`outside`: no member of its workspace). */
const out = (p: ProjectRow, t: Tenant) => ({ ...p, master: JSON.parse(p.master || "[]") as string[], extensions: seen(p.extensions, t), role: roleOf(t, p), outside: !t.workspaces.has(p.workspace_id) });

/** A project with how many live files it holds; its fixed folders, what is in Settings and internal files are not counted. */
const listSql = (shut: Shut | null) => `SELECT pr.id, pr.name, pr.workspace_id, pr.created_at, pr.updated_at, pr.created_by, pr.live, pr.master, pr.extensions, pr.description, CASE WHEN pr.picture_type IS NULL THEN NULL ELSE pr.picture_at END AS picture_at,
  (SELECT count(*) FROM files f WHERE f.project_id = pr.id AND f.deleted_at IS NULL AND f.fixed IS NULL AND f.internal_of IS NULL AND ${NOT_SETTINGS("f")} AND NOT ${hidden("f", shut)}) AS file_count
  FROM projects pr`;

/**
 * A project is a root of files and belongs to a workspace (docs/rewrite/07-organisation.md).
 * Client-owned UUIDs with upsert semantics. Lists hold every project the caller reaches.
 */
export function registerProjectRoutes(r: Router<Ctx>) {
  r.on("GET", "/api/projects", async ({ env, tenant }) => {
    const maybe = maybeReached(tenant, "pr", 1);
    const { results } = await env.DB.prepare(`${listSql(tenant.shut)} WHERE ${maybe.sql} ORDER BY pr.name COLLATE NOCASE`).bind(...maybe.binds).all<ProjectRow>();
    return json({ projects: results.filter((p) => roleOf(tenant, p)).map((p) => out(p, tenant)) });
  });

  // Names are unique case-insensitively within a workspace: a clash answers 409 + existing_id so the
  // client can adopt that project (without the id where the caller does not reach it). A new project goes to `workspace_id` (default: the caller's own
  // workspace) and gets its fixed folders and settings pages (no properties); an existing one never changes workspace.
  r.on("PUT", "/api/projects/:id", async (ctx, { id }) => {
    const { env, request, tenant } = ctx;
    const pid = assertUuid(id, "id");
    const b = await readObject(request);
    // How watchers of a sketch see it change: realtime (a Durable Object) or gradual (reading D1). Absent: kept.
    const live = b.live === undefined ? null : b.live === "realtime" || b.live === "gradual" ? b.live : (() => { throw new HttpError(400, "live must be realtime or gradual"); })();
    const stored = await projectIfExists(ctx, pid, "editor");
    // A save changes only what it names: one of something else must not put back a name that was changed meanwhile.
    const name = stored && b.name === undefined ? null : assertString(b.name, "name", 80);
    const ws = stored?.workspace_id ?? (b.workspace_id == null ? await defaultWorkspace(ctx) : assertUuid(b.workspace_id, "workspace_id"));
    if (!stored) assertWorkspace(tenant, ws, "editor");
    const clash = name !== null && await env.DB.prepare("SELECT id, workspace_id FROM projects WHERE workspace_id = ?3 AND name = ?1 COLLATE NOCASE AND id != ?2")
      .bind(name, pid, ws).first<{ id: string; workspace_id: string }>();
    if (clash) return json({ error: "a project with this name already exists", ...(roleOf(tenant, clash) ? { existing_id: clash.id } : {}) }, 409);
    const now = new Date().toISOString();
    // The master timeline: an order of timeline ids (those that are gone are skipped where it is shown).
    const wrongMaster = b.master === undefined ? null : masterError(b.master);
    if (wrongMaster) throw new HttpError(400, wrongMaster);
    const master = b.master === undefined ? null : JSON.stringify((b.master as string[]).map((x) => x.toLowerCase()));
    // The extensions switched on (08-extensions.md); with what each needs. Absent: kept.
    const wrongExt = b.extensions === undefined ? null : extensionsError(b.extensions);
    if (wrongExt) throw new HttpError(400, wrongExt);
    // Only who made the project switches them, and only with the feature. What a client sends back as it saw it is no change.
    const had = stored ? (await env.DB.prepare("SELECT extensions, created_by FROM projects WHERE id = ?1").bind(pid).first<{ extensions: string; created_by: string | null }>())! : null;
    const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((e) => y.includes(e));
    const asked = b.extensions as string[] | undefined, switched = asked !== undefined && !same(asked, seen(had?.extensions ?? null, tenant)), on = switched ? asked : [];
    if (switched && tenant.shut) throw notForThisAccount();
    if (switched && had && had.created_by !== tenant.userId) throw new HttpError(403, "only who made the project switches its extensions");
    const ext = switched ? JSON.stringify(asked) : null;
    // What the project is about (#426): plain text, shown on its card and in General. Absent: kept.
    const description = b.description === undefined ? null : typeof b.description === "string" && b.description.length <= DESCRIPTION_MAX ? b.description.trim() : (() => { throw new HttpError(400, `description is text of at most ${DESCRIPTION_MAX} characters`); })();
    if (stored) {
      await env.DB.batch([env.DB.prepare("UPDATE projects SET name = coalesce(?2, name), updated_at = ?3, live = coalesce(?4, live), master = coalesce(?5, master), extensions = coalesce(?6, extensions), description = coalesce(?7, description) WHERE id = ?1").bind(pid, name, now, live, master, ext, description),
        // An extension brings its types' default folders; they stay when it is switched off.
        ...(on.length ? makeDefaultFolders(env, pid, tenant.userId, on) : [])]);
      if (on.length) touch(ctx, pid, "editor");
    } else {
      // Who reaches only the projects they are added to is added to the one they make.
      const mine = tenant.workspaces.get(ws)!, added = !roleIn({ workspace: mine.role, all: mine.all, here: null });
      if (added) tenant.projects.set(pid, "editor");
      await env.DB.batch([
        env.DB.prepare("INSERT INTO projects (id, name, workspace_id, created_at, live, master, extensions, description, created_by) VALUES (?1, ?2, ?3, ?4, coalesce(?5, 'realtime'), coalesce(?6, '[]'), coalesce(?7, '[]'), coalesce(?8, ''), ?9)").bind(pid, name, ws, now, live, master, ext, description, tenant.userId),
        ...(added ? [env.DB.prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (?1, ?2, 'editor')").bind(pid, tenant.userId)] : []),
        ...fixedFolders(env, pid, tenant.userId, on),
      ]);
    }
    const row = await env.DB.prepare(`${listSql(ctx.tenant.shut)} WHERE pr.id = ?1`).bind(pid).first<ProjectRow>();
    return json({ project: out(row!, ctx.tenant) }, stored ? 200 : 201);
  });

  // Only a project without live files can be deleted; its recycle bin is emptied with it. Live
  // files are never removed as a side effect, and nothing the caller does not see is.
  r.on("DELETE", "/api/projects/:id", async (ctx, { id }) => {
    const { env } = ctx;
    const pid = assertUuid(id, "id");
    await assertProject(ctx, pid, "editor");
    const used = await liveFiles(ctx, pid);
    if (used > 0) throw new HttpError(409, `the project still has ${used} ${used === 1 ? "file; delete it" : "files; delete them"} first`);
    if (await unseenFiles(ctx, pid)) throw new HttpError(409, "the project holds files this account does not see; who made it can delete it");
    await clearProject(env, pid);
    await env.SHOTS_BUCKET.delete(pictureKey(pid));
    await env.DB.prepare("DELETE FROM projects WHERE id = ?1").bind(pid).run();
    return json({ deleted: pid });
  });

  /**
   * The project's picture (#426): the image itself (JPEG, PNG or WebP, at most 5 MB and 4 megapixels; the Studio
   * scales a larger one down before it sends it). Not a file of the project: it belongs to the project itself.
   */
  r.on("PUT", "/api/projects/:id/picture", async (ctx, { id }) => {
    const { env, request } = ctx;
    const pid = assertUuid(id, "id");
    await assertProject(ctx, pid, "editor");
    assertBodySize(request, PICTURE_MAX_BYTES);
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (!bytes.byteLength) throw new HttpError(400, "the picture is empty");
    if (bytes.byteLength > PICTURE_MAX_BYTES) throw new HttpError(413, "the picture is larger than 5 MB");
    const type = sniffImageType(bytes.subarray(0, 16));
    if (!type || type === "image/heic") throw new HttpError(415, "the picture must be a JPEG, PNG or WebP image");
    const size = imageSize(bytes);
    if (!size) throw new HttpError(400, "the picture's size cannot be read");
    if (size.width * size.height > PICTURE_MAX_PIXELS) throw new HttpError(413, `the picture has more than 4 megapixels (${size.width} × ${size.height})`);
    await env.SHOTS_BUCKET.put(pictureKey(pid), bytes, { httpMetadata: { contentType: type } });
    await env.DB.prepare("UPDATE projects SET picture_type = ?2, picture_at = ?3 WHERE id = ?1").bind(pid, type, new Date().toISOString()).run();
    const row = await env.DB.prepare(`${listSql(ctx.tenant.shut)} WHERE pr.id = ?1`).bind(pid).first<ProjectRow>();
    return json({ project: out(row!, ctx.tenant) });
  });

  r.on("DELETE", "/api/projects/:id/picture", async (ctx, { id }) => {
    const { env } = ctx;
    const pid = assertUuid(id, "id");
    await assertProject(ctx, pid, "editor");
    await env.SHOTS_BUCKET.delete(pictureKey(pid));
    await env.DB.prepare("UPDATE projects SET picture_type = NULL, picture_at = NULL WHERE id = ?1").bind(pid).run();
    const row = await env.DB.prepare(`${listSql(ctx.tenant.shut)} WHERE pr.id = ?1`).bind(pid).first<ProjectRow>();
    return json({ project: out(row!, ctx.tenant) });
  });

  r.on("GET", "/api/projects/:id/picture", async (ctx, { id }) => {
    const { env } = ctx;
    const pid = assertUuid(id, "id");
    await assertProject(ctx, pid, "viewer");
    const obj = await env.SHOTS_BUCKET.get(pictureKey(pid));
    if (!obj) throw new HttpError(404, "the project has no picture");
    return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "private, max-age=31536000, immutable" } });
  });

  /** The name a new file of `?type=` would get from the project's naming pattern, without using up a number (#548). */
  r.on("GET", "/api/projects/:id/next-name", async (ctx, { id }) => {
    const pid = assertUuid(id, "id");
    await assertProject(ctx, pid, "editor");
    const type = new URL(ctx.request.url).searchParams.get("type") ?? "";
    if (!fileType(type) || ctx.tenant.shut?.types.includes(type)) throw new HttpError(400, "type must be a file type");
    return json({ name: await peekName(ctx.env, { projectId: pid, userId: null }, type) });
  });
  /** The same in the caller's home. */
  r.on("GET", "/api/home/next-name", async (ctx) => {
    const type = new URL(ctx.request.url).searchParams.get("type") ?? "";
    if (!fileType(type)?.roots.includes("home") || ctx.tenant.shut?.types.includes(type)) throw new HttpError(400, "type must be a type of file an account home has");
    return json({ name: await peekName(ctx.env, { projectId: null, userId: ctx.tenant.userId }, type) });
  });
}

const DESCRIPTION_MAX = 2000;
const PICTURE_MAX_BYTES = 5 * 1024 * 1024;
/** About 2000 × 2000: 2048² so a square picture scaled to 2048 px still fits. */
const PICTURE_MAX_PIXELS = 2048 * 2048;
const pictureKey = (projectId: string) => `projects/${projectId}/picture`;
