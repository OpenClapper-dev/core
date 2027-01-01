/**
 * Access per project (#748): who changes it, what a change does to lists, images and open sockets. That every route of a
 * project keeps out who has no access is in tenancy.test.ts, for each way of having none; the rule itself in
 * test/unit/tenancy.test.ts, in every combination.
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vitest";
import type { LiveRoom } from "../../src/live.ts";
import { addPhoto, api, jpeg, newUser, ok, png, putImage, putRender, uuid, type User } from "./helpers.ts";

let owner: User, admin: User, mira: User, tom: User, priya: User;
beforeAll(async () => { [owner, admin, mira, tom, priya] = await Promise.all([newUser(), newUser(), newUser(), newUser(), newUser()]); });

interface Member { user_id: string; role: string | null; workspace_role: string | null; project_role: string | null }
/** A workspace of the owner's with an admin, an editor (mira) and a viewer (tom), and a project in it; priya is from outside. */
async function place() {
  const ws = uuid(), project = uuid();
  await ok(api(owner.token, "PUT", `/api/workspaces/${ws}`, { name: `W ${ws}` }), 201);
  for (const [u, role] of [[admin, "admin"], [mira, "editor"], [tom, "viewer"]] as const) await ok(api(owner.token, "POST", `/api/workspaces/${ws}/members`, { email: u.email, role }));
  await ok(api(owner.token, "PUT", `/api/projects/${project}`, { name: `P ${project}`, workspace_id: ws }), 201);
  return { ws, project };
}
const say = (by: User, project: string, whom: User, role: string, status: number | number[] = [200, 201]) => ok<{ member: { role: string | null }; error: string }>(api(by.token, "POST", `/api/projects/${project}/members`, { email: whom.email, role }), status);
const unsay = (by: User, project: string, whom: User, status = 200) => ok<{ role: string | null }>(api(by.token, "DELETE", `/api/projects/${project}/members/${whom.id}`), status);
const membersOf = async (by: User, project: string) => ok<{ members: Member[]; can_manage: boolean }>(api(by.token, "GET", `/api/projects/${project}/members`));
const reach = async (u: User) => new Map((await ok<{ projects: { id: string; role: string; outside: boolean }[] }>(api(u.token, "GET", "/api/projects"))).projects.map((p) => [p.id, p]));
const folder = (u: User, project: string) => api(u.token, "PUT", `/api/files/${uuid()}`, { type: "folder", project_id: project, name: "F" }).then((r) => r.status);

describe("a project's members", () => {
  test("narrowed, raised, kept out, let in, and back to the workspace's role", async () => {
    const { ws, project } = await place();
    expect([await folder(mira, project), await folder(tom, project), await folder(priya, project)]).toEqual([201, 403, 400]);
    await say(owner, project, mira, "viewer");
    await say(admin, project, tom, "editor");
    await say(admin, project, priya, "editor");
    expect([await folder(mira, project), await folder(tom, project), await folder(priya, project)]).toEqual([403, 201, 201]);
    expect((await reach(priya)).get(project)).toMatchObject({ role: "editor", outside: true });
    expect((await reach(tom)).get(project)).toMatchObject({ role: "editor", outside: false });
    // Let into one project, they know nothing of the workspace.
    await ok(api(priya.token, "GET", `/api/workspaces/${ws}/members`), 404);
    await ok(api(priya.token, "PUT", `/api/projects/${uuid()}`, { name: "Mine", workspace_id: ws }), 404);

    await say(owner, project, mira, "none");
    expect((await reach(mira)).has(project)).toBe(false);
    await ok(api(mira.token, "GET", `/api/files?project_id=${project}`), 404);
    expect(await folder(mira, project)).toBe(400);
    expect((await unsay(owner, project, mira)).role).toBe("editor");
    expect((await reach(mira)).get(project)).toMatchObject({ role: "editor" });
    expect((await unsay(owner, project, priya)).role).toBeNull();
    expect((await reach(priya)).has(project)).toBe(false);
    // Removed from the workspace, nobody stays by what a project said; added again they start anew.
    await ok(api(owner.token, "DELETE", `/api/workspaces/${ws}/members/${tom.id}`));
    expect((await reach(tom)).has(project)).toBe(false);
  });

  test("who may change what: an admin of the project its editors and viewers, the workspace's admins also its admins, nobody those", async () => {
    const { ws, project } = await place();
    await say(mira, project, tom, "editor", 403);
    await say(priya, project, priya, "admin", 404);
    await say(admin, project, priya, "admin");
    await say(priya, project, priya, "viewer", 403);
    await say(owner, project, admin, "viewer", 400);
    // "No access" is for members of the workspace; who came from outside is removed.
    const stranger = await newUser({ signIn: false });
    await say(owner, project, stranger, "none", 400);
    await say(owner, project, mira, "owner", 400);
    await ok(api(owner.token, "POST", `/api/projects/${project}/members`, { email: "nobody@test.invalid", role: "viewer" }), 404);
    // Nobody lifts what the project says about themselves; who came from outside may leave, also as its admin.
    await say(owner, project, mira, "viewer");
    await unsay(mira, project, mira, 403);
    await unsay(tom, project, mira, 403);
    await unsay(priya, project, priya);
    await ok(api(priya.token, "GET", `/api/projects/${project}/members`), 404);
    await unsay(owner, project, priya, 404);
    // Raised to an admin of the project, a viewer of the workspace still manages nothing of the workspace.
    await say(owner, project, tom, "admin");
    await say(tom, project, mira, "editor");
    await say(tom, project, mira, "admin", 403);
    await say(tom, project, admin, "viewer", 400);
    await say(tom, project, owner, "none", 400);
    await ok(api(tom.token, "POST", `/api/workspaces/${ws}/members`, { email: priya.email, role: "viewer" }), 403);
  });

  test("the list: everyone with what they are here; who has no access only for those who manage", async () => {
    const { ws, project } = await place();
    await say(owner, project, mira, "none");
    await say(owner, project, priya, "viewer");
    const all = await membersOf(owner, project), of = (l: Member[], u: User) => l.find((m) => m.user_id === u.id);
    expect(all.can_manage).toBe(true);
    expect([owner, admin, mira, tom, priya].map((u) => of(all.members, u)).map((m) => [m!.workspace_role, m!.project_role, m!.role])).toEqual([
      ["owner", null, "owner"], ["admin", null, "admin"], ["editor", "none", null], ["viewer", null, "viewer"], [null, "viewer", "viewer"]]);
    const seen = await membersOf(tom, project);
    expect([seen.can_manage, seen.members.length, of(seen.members, mira)]).toEqual([false, 4, undefined]);
    // The workspace's page: where projects say otherwise, for its admins; the others are not told of projects they may not reach.
    interface Ws { members: { user_id: string; projects?: { project_id: string; role: string }[] }[]; outside?: { user_id: string; projects: unknown[] }[] }
    const page = await ok<Ws>(api(admin.token, "GET", `/api/workspaces/${ws}/members`));
    expect(page.members.find((m) => m.user_id === mira.id)!.projects).toEqual([{ project_id: project, role: "none" }]);
    expect(page.outside).toMatchObject([{ user_id: priya.id, projects: [{ project_id: project, role: "viewer" }] }]);
    const plain = await api(mira.token, "GET", `/api/workspaces/${ws}/members`).then((r) => r.text());
    expect([plain.includes(project), plain.includes(priya.id)]).toEqual([false, false]);
  });

  test("from outside, also as an admin of the project, one sees and changes only people the project names", async () => {
    const { project } = await place(), other = await newUser();
    await say(owner, project, priya, "admin");
    await say(owner, project, mira, "none");
    await say(owner, project, tom, "editor");
    await say(owner, project, other, "viewer");
    const res = await api(priya.token, "GET", `/api/projects/${project}/members`), text = await res.text(), got = JSON.parse(text) as { members: Member[]; can_manage: boolean };
    expect([got.can_manage, got.members.map((m) => m.user_id).sort()]).toEqual([true, [priya.id, tom.id, other.id].sort()]);
    expect([text.includes("workspace_role"), ...[owner, admin, mira].map((u) => text.includes(u.email))]).toEqual([false, false, false, false]);
    await say(priya, project, tom, "viewer");
    await say(priya, project, other, "editor");
    // Somebody of the workspace they do not see here, and an account that does not exist, answer alike.
    const answers = await Promise.all([mira, admin, owner, { email: "nobody@test.invalid" } as User].map((u) => say(priya, project, u, "viewer", 403).then((r) => r.error)));
    expect(new Set(answers).size).toBe(1);
    await unsay(priya, project, mira, 404);
  });

  test("only an admin of the workspace keeps somebody out, lets them back, and lets in somebody from outside", async () => {
    const { project } = await place(), stranger = await newUser();
    await say(owner, project, tom, "admin");
    await say(tom, project, mira, "none", 403);
    await say(admin, project, mira, "none");
    await say(tom, project, mira, "editor", 403);
    await unsay(tom, project, mira, 403);
    await unsay(admin, project, mira);
    await say(tom, project, mira, "viewer");
    // An account there is and one there is not: the same answer, so nobody learns who has an account.
    const [there, not] = await Promise.all([stranger, { email: "nobody@test.invalid" } as User].map((u) => say(tom, project, u, "viewer", 403)));
    expect(there.error).toBe(not.error);
    await say(admin, project, stranger, "viewer");
    await say(tom, project, stranger, "editor");
    await unsay(tom, project, stranger);
  });

  test("made an admin of the workspace, what single projects said is gone and does not come back with a lower role", async () => {
    const { ws, project } = await place();
    await say(owner, project, mira, "none");
    await say(owner, project, tom, "admin");
    for (const u of [mira, tom]) for (const role of ["admin", "viewer"]) await ok(api(owner.token, "POST", `/api/workspaces/${ws}/members`, { email: u.email, role }));
    expect([(await reach(mira)).get(project)?.role, (await reach(tom)).get(project)?.role]).toEqual(["viewer", "viewer"]);
  });

  test("new members reach every project, or only those they are added to; a project they make is theirs", async () => {
    const { ws, project } = await place(), late = await newUser();
    await ok(api(mira.token, "PUT", `/api/workspaces/${ws}`, { new_members_all: false }), 403);
    await ok(api(admin.token, "PUT", `/api/workspaces/${ws}`, { new_members_all: false }));
    await ok(api(admin.token, "POST", `/api/workspaces/${ws}/members`, { email: late.email, role: "editor" }), 201);
    expect([(await reach(late)).has(project), (await reach(mira)).has(project)]).toEqual([false, true]);
    const count = async (u: User) => (await ok<{ workspaces: { id: string; project_count: number }[] }>(api(u.token, "GET", "/api/workspaces"))).workspaces.find((w) => w.id === ws)!.project_count;
    expect([await count(late), await count(mira)]).toEqual([0, 1]);
    // A name taken by a project they do not reach is refused without saying which one has it.
    const taken = await ok<{ existing_id?: string }>(api(late.token, "PUT", `/api/projects/${uuid()}`, { name: `P ${project}`, workspace_id: ws }), 409);
    expect(taken.existing_id).toBeUndefined();
    const own = uuid();
    const made = await ok<{ project: { role: string } }>(api(late.token, "PUT", `/api/projects/${own}`, { name: `O ${own}`, workspace_id: ws }), 201);
    expect(made.project.role).toBe("editor");
    expect([...(await reach(late)).keys()].filter((id) => id === own || id === project)).toEqual([own]);
    await say(admin, project, late, "viewer");
    expect((await reach(late)).get(project)!.role).toBe("viewer");
    // A new role keeps how far they reach; an admin reaches everything.
    await ok(api(admin.token, "POST", `/api/workspaces/${ws}/members`, { email: late.email, role: "viewer" }));
    await unsay(admin, project, late);
    expect((await reach(late)).has(project)).toBe(false);
    await ok(api(owner.token, "POST", `/api/workspaces/${ws}/members`, { email: late.email, role: "admin" }));
    expect((await reach(late)).get(project)!.role).toBe("admin");
  });

  test("a project in another workspace goes by that one's members; who was let into it alone stays", async () => {
    const { project } = await place(), other = uuid();
    await say(owner, project, priya, "viewer");
    await ok(api(tom.token, "PUT", `/api/workspaces/${other}`, { name: `T ${other}` }), 201);
    // No route moves a project; the rule is about where it is.
    await env.DB.prepare("UPDATE projects SET workspace_id = ?2 WHERE id = ?1").bind(project, other).run();
    expect([(await reach(owner)).has(project), (await reach(mira)).has(project)]).toEqual([false, false]);
    expect([(await reach(tom)).get(project)!.role, (await reach(priya)).get(project)!.role]).toEqual(["owner", "viewer"]);
    await ok(api(owner.token, "GET", `/api/files?project_id=${project}`), 404);
  });
});

describe("what hangs on a file follows its project", () => {
  test("images by address, renders, internal files and uploads", async () => {
    const { project } = await place(), photo = await addPhoto(owner.token, project), half = await addPhoto(owner.token, project, uuid(), {}, ["thumbnail"]), sketch = uuid(), inside = uuid();
    await ok(api(owner.token, "PUT", `/api/files/${sketch}`, { type: "sketch", project_id: project }), 201);
    await ok(putRender(owner.token, sketch, "render", png()));
    await ok(api(owner.token, "PUT", `/api/files/${inside}`, { type: "shortcut", project_id: project, internal_of: sketch, body: { app: "files" } }), 201);
    const reads = [`/api/photos/${photo}/image`, `/api/photos/${photo}/image?size=original`, `/api/files/${sketch}/render`, `/api/files/${inside}`, `/api/files?project_id=${project}&internal=1`, `/api/files?project_id=${project}&q=new`];
    const look = async (u: User) => [...new Set(await Promise.all(reads.map(async (p) => { const r = await api(u.token, "GET", p); await r.arrayBuffer(); return r.status; })))];
    const change = async (u: User) => [...new Set([(await putImage(u.token, half, "preview", jpeg())).status, (await putRender(u.token, sketch, "thumbnail", png())).status])];
    expect([await look(mira), await look(priya), await change(priya)]).toEqual([[200], [404], [404]]);
    await say(owner, project, mira, "none");
    expect([await look(mira), await change(mira)]).toEqual([[404], [404]]);
    await say(owner, project, mira, "viewer");
    expect([await look(mira), await change(mira)]).toEqual([[200], [403]]);
    await say(owner, project, priya, "editor");
    expect([await look(priya), await change(priya)]).toEqual([[200], [201]]);
  });
});

describe("an open socket hears nothing once access is gone", () => {
  type Msg = { type: string; body?: unknown };
  async function join(u: User, path: string) {
    const ws = (await api(u.token, "GET", path, undefined, { Upgrade: "websocket" })).webSocket!;
    const got: Msg[] = [], closed: number[] = [];
    ws.accept();
    ws.addEventListener("message", (e) => { got.push(JSON.parse(String(e.data)) as Msg); });
    ws.addEventListener("close", (e) => { closed.push(e.code); });
    return { ws, got, closed };
  }
  const settle = () => new Promise((r) => setTimeout(r, 60));
  const lock = (u: User, id: string, holder: string) => ok(api(u.token, "POST", `/api/files/${id}/lock`, { holder }));
  const sketchIn = async (project: string) => { const id = uuid(); await ok(api(owner.token, "PUT", `/api/files/${id}`, { type: "sketch", project_id: project }), 201); return id; };

  test("a file's room: a viewer kept out of the project, and an editor who may only look from now on", async () => {
    const { project } = await place(), id = await sketchIn(project);
    await lock(tom, id, "wtom00000001").catch(() => {});
    await lock(mira, id, "wmira0000001");
    const edits = await join(mira, `/api/files/${id}/live?holder=wmira0000001`), looks = await join(tom, `/api/files/${id}/live?holder=wtom00000002`), stays = await join(owner, `/api/files/${id}/live?holder=wowner000001`);
    const draw = (n: number) => edits.ws.send(JSON.stringify({ type: "draft", draft: { n } }));
    draw(1); await settle();
    await expect.poll(() => [looks.got.filter((m) => m.type === "draft").length, stays.got.filter((m) => m.type === "draft").length], { timeout: 4000 }).toEqual([1, 1]);
    await say(owner, project, tom, "none");
    await settle();
    await expect.poll(() => looks.closed, { timeout: 4000 }).toEqual([4003]);
    draw(2); await settle();
    await expect.poll(() => [looks.got.filter((m) => m.type === "draft").length, stays.got.filter((m) => m.type === "draft").length], { timeout: 4000 }).toEqual([1, 2]);
    await ok(api(tom.token, "GET", `/api/files/${id}/live?holder=wtom00000002`, undefined, { Upgrade: "websocket" }), 404);
    // Looking only, the editor's socket is no longer one.
    await say(owner, project, mira, "viewer");
    await settle();
    await expect.poll(() => edits.closed, { timeout: 4000 }).toEqual([4003]);
    stays.ws.close(1000);
  });

  test("with many files being edited the project's own room still hears at once", async () => {
    const { project } = await place(), ids = await Promise.all(Array.from({ length: 45 }, () => sketchIn(project)));
    await env.DB.prepare("UPDATE files SET lock_by = ?2, lock_holder = 'wowner000009', lock_until = '2999-01-01T00:00:00.000Z' WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(ids), owner.id).run();
    const root = await join(mira, `/api/live/root?project_id=${project}`), last = await join(mira, `/api/files/${ids[44]}/live?holder=wmira0000044`);
    await say(owner, project, mira, "none");
    await settle();
    await expect.poll(() => [root.closed, last.closed], { timeout: 4000 }).toEqual([[4003], [4003]]);
  });

  test("a project's room: a member removed from the workspace, and someone from outside removed from the project", async () => {
    const { ws, project } = await place();
    await say(owner, project, priya, "viewer");
    const [m, p, o] = [await join(mira, `/api/live/root?project_id=${project}`), await join(priya, `/api/live/root?project_id=${project}`), await join(owner, `/api/live/root?project_id=${project}`)];
    await ok(api(owner.token, "DELETE", `/api/workspaces/${ws}/members/${mira.id}`));
    await unsay(owner, project, priya);
    await folder(owner, project); await settle();
    await expect.poll(() => [m.closed, p.closed, o.closed], { timeout: 4000 }).toEqual([[4003], [4003], []]);
    expect([m.got, p.got, o.got].map((g) => g.filter((x) => x.type === "changed").length)).toEqual([0, 0, 1]);
    o.ws.close(1000);
  });

  test("what no route tells the room (the admin plane, a project in another workspace) it finds out before a message, once it asks again", async () => {
    const { project } = await place(), late = await newUser(), elsewhere = uuid();
    await say(owner, project, late, "viewer");
    const blocked = await join(late, `/api/live/root?project_id=${project}`), moved = await join(mira, `/api/live/root?project_id=${project}`);
    await env.DB.prepare("UPDATE users SET status = 'blocked' WHERE id = ?1").bind(late.id).run();
    const room = env.LIVE.get(env.LIVE.idFromName(`root:${project}`)), later = () => runInDurableObject(room, (r: LiveRoom) => { (r as unknown as { asked: number }).asked = 0; });
    await later();
    await folder(owner, project); await settle();
    await expect.poll(() => [blocked.closed, blocked.got.filter((x) => x.type === "changed").length, moved.got.filter((x) => x.type === "changed").length], { timeout: 4000 }).toEqual([[4003], 0, 1]);
    await ok(api(tom.token, "PUT", `/api/workspaces/${elsewhere}`, { name: `E ${elsewhere}` }), 201);
    await env.DB.prepare("UPDATE projects SET workspace_id = ?2 WHERE id = ?1").bind(project, elsewhere).run();
    await later();
    await folder(tom, project); await settle();
    await expect.poll(() => [moved.closed, moved.got.filter((x) => x.type === "changed").length], { timeout: 4000 }).toEqual([[4003], 1]);
  });
});
