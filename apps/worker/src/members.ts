/**
 * The people of one project (#748; docs/features/accounts.md, "Access per project"): everyone of its workspace with what
 * they are here, and who was let into this project alone. The rule of who reaches what is `roleIn` (tenancy.ts); these
 * routes only change what a project says about an account. An admin of the project manages its editors and viewers, an
 * admin or the owner of the workspace also its admins, and nobody changes an admin or the owner of the workspace here.
 */
import { assertEnum, assertString, assertUuid, HttpError, json, readJson, type Router } from "@openclapper/service-kit";
import type { Ctx } from "./index.ts";
import { accessChanged } from "./live.ts";
import { assertProject, assertRole, PROJECT_ROLES, RANK, roleIn, type ProjectRef, type ProjectRole, type Role } from "./tenancy.ts";

interface Row { user_id: string; email: string; name: string | null; workspace_role: Role | null; all_projects: number | null; here: ProjectRole | null }
const standing = (r: Pick<Row, "workspace_role" | "all_projects" | "here">) => ({ workspace: r.workspace_role, all: r.all_projects === 1, here: r.here });
const above = (role: Role | null) => !!role && RANK[role] >= RANK.admin;

/** One account as the project and its workspace know it. */
const rowOf = (ctx: Ctx, p: ProjectRef, userId: string) => ctx.env.DB.prepare(
  `SELECT u.id AS user_id, u.email, u.name, w.role AS workspace_role, w.all_projects, m.role AS here FROM users u
   LEFT JOIN workspace_members w ON w.user_id = u.id AND w.workspace_id = ?2 LEFT JOIN project_members m ON m.user_id = u.id AND m.project_id = ?3 WHERE u.id = ?1`,
).bind(userId, p.workspace_id, p.id).first<Row>();

/** From what the project says now to what it would say: not about the workspace's admins, and a project's admins only by those. */
function assertMayChange(ctx: Ctx, p: ProjectRef, r: Row, to: ProjectRole | null) {
  if (above(r.workspace_role)) throw new HttpError(400, "admins and the owner of the workspace reach every project of it with their role there");
  if ((r.here === "admin" || to === "admin") && !above(ctx.tenant.workspaces.get(p.workspace_id)?.role ?? null)) throw new HttpError(403, "only an admin of the workspace manages a project's admins");
}

/** The project, for whoever manages its members; no change of its files, so nobody reads those again for it. */
async function managed(ctx: Ctx, id: string): Promise<ProjectRef> {
  const p = await assertProject(ctx, id, "viewer");
  assertRole(ctx.tenant, p, "admin");
  return p;
}

export function registerMemberRoutes(r: Router<Ctx>) {
  /**
   * Who reaches the project: { members: [{ user_id, email, name, role, workspace_role, project_role }], can_manage }.
   * `role`: what they are here; `workspace_role`: in the workspace (null: let into this project alone); `project_role`:
   * what the project itself says (null: nothing). Who has no access (`role` null) is listed for those who manage only.
   */
  r.on("GET", "/api/projects/:id/members", async (ctx, { id }) => {
    const pid = assertUuid(id, "id"), p = await assertProject(ctx, pid, "viewer");
    const { results } = await ctx.env.DB.prepare(
      `SELECT u.id AS user_id, u.email, u.name, w.role AS workspace_role, w.all_projects, m.role AS here FROM users u
       LEFT JOIN workspace_members w ON w.user_id = u.id AND w.workspace_id = ?1 LEFT JOIN project_members m ON m.user_id = u.id AND m.project_id = ?2
       WHERE w.user_id IS NOT NULL OR m.user_id IS NOT NULL ORDER BY w.role IS NULL, CASE w.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.email COLLATE NOCASE`,
    ).bind(p.workspace_id, pid).all<Row>();
    const all = results.map((m) => ({ user_id: m.user_id, email: m.email, name: m.name, role: roleIn(standing(m)), workspace_role: m.workspace_role, project_role: above(m.workspace_role) ? null : m.here }));
    const manages = above(all.find((m) => m.user_id === ctx.tenant.userId)?.role ?? null);
    return json({ members: manages ? all : all.filter((m) => m.role), can_manage: manages });
  });

  /**
   * What an account is in this project: JSON { email, role } (viewer, editor, admin; "none": a member of the workspace
   * without access to this project). Someone who is no member of the workspace is let into this project alone.
   */
  r.on("POST", "/api/projects/:id/members", async (ctx, { id }) => {
    const pid = assertUuid(id, "id"), p = await managed(ctx, pid);
    const b = await readJson<Record<string, unknown>>(ctx.request);
    const email = assertString(b.email, "email", 320), role = assertEnum(b.role, "role", PROJECT_ROLES);
    const user = await ctx.env.DB.prepare("SELECT id FROM users WHERE email = ?1 COLLATE NOCASE AND status = 'active'").bind(email).first<{ id: string }>();
    if (!user) throw new HttpError(404, "no account with this email");
    const cur = (await rowOf(ctx, p, user.id))!;
    assertMayChange(ctx, p, cur, role);
    if (role === "none" && !cur.workspace_role) throw new HttpError(400, "this account is not in the workspace; remove it from the project instead");
    await ctx.env.DB.prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (?1, ?2, ?3) ON CONFLICT (project_id, user_id) DO UPDATE SET role = ?3").bind(pid, user.id, role).run();
    await accessChanged(ctx.env, [pid]);
    return json({ member: { user_id: user.id, role: roleIn({ ...standing(cur), here: role }), workspace_role: cur.workspace_role, project_role: role } }, cur.here ? 200 : 201);
  });

  /**
   * The project says nothing about an account any more: a member of the workspace has their role there again, anybody
   * else is out. Someone from outside can leave by themselves; a member cannot lift what the project says about them.
   */
  r.on("DELETE", "/api/projects/:id/members/:user", async (ctx, { id, user }) => {
    const pid = assertUuid(id, "id"), uid = assertUuid(user, "user"), p = await assertProject(ctx, pid, "viewer");
    const cur = await rowOf(ctx, p, uid), leaving = uid === ctx.tenant.userId && !cur?.workspace_role;
    if (!leaving) await managed(ctx, pid);
    if (!cur?.here) throw new HttpError(404, "the project says nothing about this account");
    if (!leaving) assertMayChange(ctx, p, cur, null);
    await ctx.env.DB.prepare("DELETE FROM project_members WHERE project_id = ?1 AND user_id = ?2").bind(pid, uid).run();
    await accessChanged(ctx.env, [pid]);
    return json({ removed: uid, role: roleIn({ ...standing(cur), here: null }) });
  });
}
