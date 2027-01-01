import { readFeatures, shutFor, type Feature, type Shut } from "@openclapper/model";
import { HttpError } from "@openclapper/service-kit";

/**
 * Tenancy (epic #107, per project since #748): who may do what. Every project belongs to a workspace, whose members have
 * one role in all of its projects; a project can say otherwise for one of them, or let in somebody from outside
 * (`project_members`). `roleIn` is that rule, the only place it is written: every route, room and list asks it through
 * the functions below. A file of an account home belongs to one user (files.ts).
 */

export const ROLES = ["viewer", "editor", "admin", "owner"] as const;
export type Role = (typeof ROLES)[number];
/** Each role can do everything the ones before it can. */
export const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };
/** What a project can say about an account: a role here, or that it has none. */
export const PROJECT_ROLES = ["viewer", "editor", "admin", "none"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/** What is known of an account about one project: its role in the project's workspace (null: no member), whether that reaches every project, and what the project itself says (null: nothing). */
export interface Standing { workspace: Role | null; all: boolean; here: ProjectRole | null }
/**
 * What an account is in a project; null: nothing, the project does not exist for it. Admins and the owner of the workspace
 * are never narrowed. Otherwise what the project says counts, and without that the workspace's role, where it reaches
 * every project.
 */
export function roleIn(s: Standing): Role | null {
  if (s.workspace && RANK[s.workspace] >= RANK.admin) return s.workspace;
  if (s.here) return s.here === "none" ? null : s.here;
  return s.workspace && s.all ? s.workspace : null;
}

export interface Tenant {
  userId: string;
  /** Not blocked (a request of a blocked account never gets here; a live room asks). */
  active: boolean;
  /** The features the account was given in the admin plane, and what is not there for it without the others (gate.ts). */
  features: Feature[];
  shut: Shut | null;
  /** Workspace id → the caller's role there, and whether it reaches every project of it. */
  workspaces: Map<string, { role: Role; all: boolean }>;
  /** Project id → what that project says about the caller. */
  projects: Map<string, ProjectRole>;
}

/**
 * The caller's memberships, read on every request: a revoked membership must stop working at once,
 * so it is not cached. (A live room looks again while it is open: live.ts.)
 */
export async function loadTenant(env: { DB: D1Database }, userId: string): Promise<Tenant> {
  const [ws, pr, me] = await env.DB.batch([
    env.DB.prepare("SELECT workspace_id, role, all_projects FROM workspace_members WHERE user_id = ?1").bind(userId),
    env.DB.prepare("SELECT project_id, role FROM project_members WHERE user_id = ?1").bind(userId),
    env.DB.prepare("SELECT status, features FROM users WHERE id = ?1").bind(userId),
  ]) as [D1Result<{ workspace_id: string; role: Role; all_projects: number }>, D1Result<{ project_id: string; role: ProjectRole }>, D1Result<{ status: string; features: string }>];
  const features = readFeatures(me.results[0]?.features);
  return {
    userId, active: me.results[0]?.status === "active", features, shut: shutFor(features),
    workspaces: new Map(ws.results.map((m) => [m.workspace_id, { role: m.role, all: m.all_projects === 1 }])),
    projects: new Map(pr.results.map((m) => [m.project_id, m.role])),
  };
}

/** A project as an access check needs it: its id and the workspace it is in now. */
export interface ProjectRef { id: string; workspace_id: string }
/** What the caller is in this project; null: it does not exist for them. */
export const roleOf = (t: Tenant, p: ProjectRef): Role | null => {
  const ws = t.workspaces.get(p.workspace_id);
  return roleIn({ workspace: ws?.role ?? null, all: ws?.all ?? false, here: t.projects.get(p.id) ?? null });
};

/** What a by-id access check needs from the request context. */
export interface Access {
  env: { DB: D1Database };
  tenant: Tenant;
  /**
   * The roots a request was allowed to change ("<project id>" or "home:<user id>"), noted by the access checks; after
   * a write that succeeded the Worker tells each root's live room, so open clients read it again (#426).
   */
  touched?: Set<string>;
}
/** Notes a root a write may change (see Access.touched). */
export const touch = (a: Access, root: string, min: Role) => { if (min !== "viewer") a.touched?.add(root); };

// ---------- A workspace: its name and its members ----------

/** Throws unless the caller has at least `min` in the workspace itself: 404 when not a member (nothing to see), 403 when the role is too low. Never for what is in a project: that is `assertRole`. */
export function assertWorkspace(t: Tenant, workspaceId: string, min: Role): void {
  const role = t.workspaces.get(workspaceId)?.role;
  if (!role) throw new HttpError(404, "workspace not found");
  if (RANK[role] < RANK[min]) throw new HttpError(403, `needs the ${min} role in this workspace`);
}

// ---------- A project and everything in it ----------

/** Throws unless the caller has at least `min` in the project: 404 when it does not exist for them, 403 when the role is too low. Returns what they are there. */
export function assertRole(t: Tenant, p: ProjectRef | null, min: Role, what = "project not found"): Role {
  const role = p && roleOf(t, p);
  if (!role) throw new HttpError(404, what);
  if (RANK[role] < RANK[min]) throw new HttpError(403, `needs the ${min} role in this project`);
  return role;
}

const projectRef = (env: Access["env"], id: string) => env.DB.prepare("SELECT id, workspace_id FROM projects WHERE id = ?1").bind(id).first<ProjectRef>();

/**
 * The by-id check of a project: it exists and grants the caller `min`. One they do not reach answers like a missing
 * one (404), so ids reveal nothing.
 */
export async function assertProject(a: Access, id: string, min: Role): Promise<ProjectRef> {
  const p = await projectRef(a.env, id);
  assertRole(a.tenant, p, min);
  touch(a, id, min);
  return p!;
}

/** For upserts: null when there is no such project yet (the caller makes it), else as assertProject: a PUT never overwrites a project because it knows the id. */
export async function projectIfExists(a: Access, id: string, min: Role): Promise<ProjectRef | null> {
  const p = await projectRef(a.env, id);
  if (p) assertRole(a.tenant, p, min);
  return p;
}

/**
 * A project named in a body (a new file's). Unknown and out of reach both answer 400 "project_id does not exist", as
 * before tenancy, so a phone's upload to a project it cannot reach parks as stuck.
 */
export async function assertProjectRef(a: Access, id: string, min: Role = "editor"): Promise<ProjectRef> {
  const p = await projectRef(a.env, id);
  if (!p || !roleOf(a.tenant, p)) throw new HttpError(400, "project_id does not exist");
  assertRole(a.tenant, p, min);
  touch(a, id, min);
  return p;
}

/**
 * SQL for lists: the projects (alias `p`) that can be within reach, with `binds` at ?n and ?n+1. Wider than the rule on
 * purpose: what comes back is kept only where `roleOf` says so.
 */
export const maybeReached = (t: Tenant, p: string, n: number) => ({
  sql: `(${p}.workspace_id IN (SELECT value FROM json_each(?${n})) OR ${p}.id IN (SELECT value FROM json_each(?${n + 1})))`,
  binds: [JSON.stringify([...t.workspaces.keys()]), JSON.stringify([...t.projects.keys()])],
});

/**
 * Where a new project goes when the body names no workspace: the caller's own (personal)
 * workspace, else the first one they can edit.
 */
export async function defaultWorkspace(a: Access): Promise<string> {
  const edits = (id: string) => RANK[a.tenant.workspaces.get(id)?.role ?? "viewer"] >= RANK.editor;
  const own = await a.env.DB.prepare("SELECT id FROM workspaces WHERE owner_user_id = ?1 AND kind = 'personal' ORDER BY created_at LIMIT 1")
    .bind(a.tenant.userId).first<{ id: string }>();
  if (own && edits(own.id)) return own.id;
  for (const id of a.tenant.workspaces.keys()) if (edits(id)) return id;
  throw new HttpError(403, "no workspace you can create in");
}
