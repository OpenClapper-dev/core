import { assertEnum, assertString, assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";

const assertBoolean = (v: unknown, field: string): boolean => { if (typeof v !== "boolean") throw new HttpError(400, `${field} is true or false`); return v; };
import type { Ctx } from "./index.ts";
import { accessChanged } from "./live.ts";
import { assertWorkspace, maybeReached, RANK, roleOf, ROLES, type ProjectRef, type ProjectRole, type Role } from "./tenancy.ts";

interface MemberRow { user_id: string; email: string; name: string | null; role: Role; created_at: string; all_projects: number }
const projectsOf = async (ctx: Ctx, wid: string) => (await ctx.env.DB.prepare("SELECT id FROM projects WHERE workspace_id = ?1").bind(wid).all<{ id: string }>()).results.map((p) => p.id);

/**
 * Workspaces and their members (epic #107). Every user has a personal workspace and can be invited
 * into others on the same instance; there is no sign-up, so an invite names an existing account.
 * A role holds in every project of the workspace, unless a project says otherwise (members.ts, #748).
 * Roles: viewer reads, editor changes content, admin also manages editors and viewers, owner also
 * manages admins. Ownership itself does not change here (the owner cannot be removed or demoted).
 */
export function registerWorkspaceRoutes(r: Router<Ctx>) {
  r.on("GET", "/api/workspaces", async ({ env, tenant }) => {
    const { results } = await env.DB.prepare(
      `SELECT w.id, w.name, m.role, (w.kind = 'personal' AND w.owner_user_id = ?1) AS personal, w.created_at, w.new_members_all, m.all_projects,
         (SELECT count(*) FROM workspace_members x WHERE x.workspace_id = w.id) AS member_count
       FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = ?1 ORDER BY personal DESC, w.name COLLATE NOCASE`,
    ).bind(tenant.userId).all<{ id: string; personal: number; new_members_all: number; all_projects: number }>();
    // Counted are the projects the caller reaches: the others do not exist for them.
    const maybe = maybeReached(tenant, "p", 1), count = new Map<string, number>();
    for (const p of (await env.DB.prepare(`SELECT p.id, p.workspace_id FROM projects p WHERE ${maybe.sql}`).bind(...maybe.binds).all<ProjectRef>()).results) if (roleOf(tenant, p)) count.set(p.workspace_id, (count.get(p.workspace_id) ?? 0) + 1);
    return json({ workspaces: results.map((w) => ({ ...w, personal: w.personal === 1, new_members_all: w.new_members_all === 1, all_projects: w.all_projects === 1, project_count: count.get(w.id) ?? 0 })) });
  });

  /**
   * A new shared workspace, owned by the caller: JSON { name }. Of one that is there an admin changes the name and
   * `new_members_all`, whether who is added from now on reaches every project; what is absent is kept.
   */
  r.on("PUT", "/api/workspaces/:id", async (ctx, { id }) => {
    const { env, tenant, request } = ctx;
    const wid = assertUuid(id, "id");
    const b = await readObject(request);
    const all = b.new_members_all === undefined ? null : assertBoolean(b.new_members_all, "new_members_all") ? 1 : 0;
    const exists = await env.DB.prepare("SELECT name FROM workspaces WHERE id = ?1").bind(wid).first<{ name: string }>();
    if (exists) assertWorkspace(tenant, wid, "admin");
    const name = exists && b.name === undefined ? exists.name : assertString(b.name, "name", 80);
    if (exists) {
      await env.DB.prepare("UPDATE workspaces SET name = ?2, updated_at = ?3, new_members_all = coalesce(?4, new_members_all) WHERE id = ?1").bind(wid, name, new Date().toISOString(), all).run();
    } else {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO workspaces (id, name, owner_user_id, new_members_all) VALUES (?1, ?2, ?3, coalesce(?4, 1))").bind(wid, name, tenant.userId, all),
        env.DB.prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?1, ?2, 'owner')").bind(wid, tenant.userId),
      ]);
    }
    return json({ workspace: { id: wid, name } }, exists ? 200 : 201);
  });

  /**
   * The people of a workspace. An admin also gets where a project says otherwise: `projects` of a member ([{ project_id,
   * role }]), and `outside`, the accounts that are in single projects of it only. Anybody else does not, since it would
   * name projects they may not reach.
   */
  r.on("GET", "/api/workspaces/:id/members", async (ctx, { id }) => {
    const wid = assertUuid(id, "id");
    assertWorkspace(ctx.tenant, wid, "viewer");
    const { results } = await ctx.env.DB.prepare(
      `SELECT m.user_id, u.email, u.name, m.role, m.created_at, m.all_projects FROM workspace_members m JOIN users u ON u.id = m.user_id
       WHERE m.workspace_id = ?1 ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'editor' THEN 2 ELSE 3 END, u.email COLLATE NOCASE`,
    ).bind(wid).all<MemberRow>();
    const members = results.map((m) => ({ ...m, all_projects: m.all_projects === 1 || RANK[m.role] >= RANK.admin }));
    if (RANK[ctx.tenant.workspaces.get(wid)!.role] < RANK.admin) return json({ members });
    const said = (await ctx.env.DB.prepare(
      `SELECT x.user_id, u.email, u.name, x.project_id, x.role FROM project_members x JOIN projects p ON p.id = x.project_id JOIN users u ON u.id = x.user_id
       WHERE p.workspace_id = ?1 ORDER BY u.email COLLATE NOCASE, p.name COLLATE NOCASE`,
    ).bind(wid).all<{ user_id: string; email: string; name: string | null; project_id: string; role: ProjectRole }>()).results;
    const of = (user: string) => said.filter((x) => x.user_id === user).map((x) => ({ project_id: x.project_id, role: x.role }));
    const inside = new Set(members.map((m) => m.user_id)), outside = new Map(said.filter((x) => !inside.has(x.user_id)).map((x) => [x.user_id, { user_id: x.user_id, email: x.email, name: x.name, projects: of(x.user_id) }]));
    return json({ members: members.map((m) => ({ ...m, projects: RANK[m.role] >= RANK.admin ? [] : of(m.user_id) })), outside: [...outside.values()] });
  });

  /**
   * Add or re-role a member: JSON { email, role, all_projects? } (role: admin, editor or viewer). An admin manages
   * editors and viewers; making, changing or removing an admin needs the owner. `all_projects`: whether the role reaches
   * every project or only those they are added to; absent, a new member gets what the workspace says, another keeps theirs.
   */
  r.on("POST", "/api/workspaces/:id/members", async (ctx, { id }) => {
    const { env, request } = ctx;
    const wid = assertUuid(id, "id");
    assertWorkspace(ctx.tenant, wid, "admin");
    const b = await readObject(request), all = b.all_projects === undefined ? null : assertBoolean(b.all_projects, "all_projects") ? 1 : 0;
    const email = assertString(b.email, "email", 320);
    const role = assertEnum(b.role, "role", ROLES.filter((x) => x !== "owner"));
    const user = await env.DB.prepare("SELECT id FROM users WHERE email = ?1 COLLATE NOCASE AND status = 'active'").bind(email).first<{ id: string }>();
    if (!user) throw new HttpError(404, "no account with this email");
    const cur = await env.DB.prepare("SELECT role FROM workspace_members WHERE workspace_id = ?1 AND user_id = ?2").bind(wid, user.id).first<{ role: Role }>();
    assertCanManage(ctx, wid, cur?.role ?? null, role);
    await env.DB.prepare(
      `INSERT INTO workspace_members (workspace_id, user_id, role, all_projects) VALUES (?1, ?2, ?3, coalesce(?4, (SELECT new_members_all FROM workspaces WHERE id = ?1)))
       ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = ?3, all_projects = coalesce(?4, all_projects)`,
    ).bind(wid, user.id, role, all).run();
    // Who reaches everything as an admin has nothing said about them by single projects, so nothing old comes back with a lower role.
    if (role === "admin") await env.DB.prepare("DELETE FROM project_members WHERE user_id = ?2 AND project_id IN (SELECT id FROM projects WHERE workspace_id = ?1)").bind(wid, user.id).run();
    if (cur) await accessChanged(env, await projectsOf(ctx, wid));
    return json({ member: { user_id: user.id, role } }, cur ? 200 : 201);
  });

  /** Remove a member, or leave (your own id). The owner cannot leave or be removed. What projects of the workspace said about them goes too, so nobody stays in one by it. */
  r.on("DELETE", "/api/workspaces/:id/members/:user", async (ctx, { id, user }) => {
    const { env, tenant } = ctx;
    const wid = assertUuid(id, "id");
    const uid = assertUuid(user, "user");
    assertWorkspace(tenant, wid, "viewer");
    const cur = await env.DB.prepare("SELECT role FROM workspace_members WHERE workspace_id = ?1 AND user_id = ?2").bind(wid, uid).first<{ role: Role }>();
    if (!cur) throw new HttpError(404, "not a member");
    if (cur.role === "owner") throw new HttpError(400, "the owner cannot leave or be removed");
    if (uid !== tenant.userId) assertCanManage(ctx, wid, cur.role, null);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM project_members WHERE user_id = ?2 AND project_id IN (SELECT id FROM projects WHERE workspace_id = ?1)").bind(wid, uid),
      env.DB.prepare("DELETE FROM workspace_members WHERE workspace_id = ?1 AND user_id = ?2").bind(wid, uid),
    ]);
    await accessChanged(env, await projectsOf(ctx, wid));
    return json({ removed: uid });
  });
}

/** `from` → `to` (null = not a member) must stay below the caller: admins manage editors and viewers, the owner also admins. */
function assertCanManage(ctx: Ctx, wid: string, from: Role | null, to: Role | null) {
  if (from === "owner") throw new HttpError(400, "the owner's role does not change here");
  const mine = RANK[ctx.tenant.workspaces.get(wid)?.role ?? "viewer"];
  const needs = Math.max(RANK[from ?? "viewer"], RANK[to ?? "viewer"]) >= RANK.admin ? RANK.owner : RANK.admin;
  if (mine < needs) throw new HttpError(403, needs === RANK.owner ? "only the owner manages admins" : "needs the admin role in this workspace");
}
