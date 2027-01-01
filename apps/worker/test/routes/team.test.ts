/**
 * The people of a project (#743): files of the type person, their properties with the field types phone, e-mail and
 * periods, the account one is linked to, and "Copy to a project…" for a person, whose values go along.
 */
import { env } from "cloudflare:workers";
import { planStarters, startersFor, type Named, type PropertyDef, type TeamStarter } from "@openclapper/model";
import { beforeAll, describe, expect, test } from "vitest";
import { addPhoto, api, newUser, ok, uuid, type User } from "./helpers.ts";

interface F { id: string; name: string; type: string; container: string | null; fixed: string | null; body: Record<string, unknown>; refs: { kind: string; to: string; missing: boolean }[]; values: Record<string, unknown> }
let u: User, other: User;
beforeAll(async () => { [u, other] = await Promise.all([newUser(), newUser()]); });
const newProject = async (by = u) => { const id = uuid(); await ok(api(by.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return id; };
const put = (id: string, body: unknown, status: number | number[] = [200, 201], by = u) => ok<{ file: F; error: string }>(api(by.token, "PUT", `/api/files/${id}`, body), status);
const get = async (id: string) => (await ok<{ file: F }>(api(u.token, "GET", `/api/files/${id}`))).file;
const all = async (project: string) => (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&body=1&refs=1&values=1&internal=1`))).files;
const make = async (project: string, type: string, name: string, more: Record<string, unknown> = {}) => { const id = uuid(); await put(id, { type, project_id: project, name, ...more }, 201); return id; };
const set = (id: string, values: Record<string, unknown>, status = 200) => ok<{ values: Record<string, unknown>; error: string }>(api(u.token, "PUT", `/api/files/${id}/properties`, { values }), status);

/** The project's properties, and those of the starters added for a type, as the Team app adds them. */
async function starters(project: string, ...types: string[]) {
  const settings = (await all(project)).find((f) => f.fixed === "settings")!.id;
  for (const type of types) {
    const defs: Named[] = (await all(project)).filter((f) => f.type === "property").map((f) => ({ id: f.id, name: f.name, def: f.body as unknown as PropertyDef })), plan = planStarters(type, startersFor(type, defs), defs, uuid);
    for (const [i, m] of plan.make.entries()) await put(m.id, { type: "property", project_id: project, name: m.name, container: settings, body: { ...m.def, order: defs.length + i } }, 201);
    for (const a of plan.attach) await put(a.id, { body: a.def });
  }
  const defs = (await all(project)).filter((f) => f.type === "property");
  return (k: TeamStarter) => defs.find((d) => d.body.starter === k)!.id;
}

describe("a person", () => {
  test("starts in the folder Team, of a project only, with what a file of a project has", async () => {
    const project = await newProject(), id = await make(project, "person", "Mara"), team = (await all(project)).find((f) => f.fixed === "person")!;
    expect(team).toMatchObject({ type: "folder", name: "Team", container: null });
    expect((await get(id)).container).toBe(team.id);
    expect((await put(uuid(), { type: "person", home: true }, 400)).error).toMatch(/project/);
    const photo = await addPhoto(u.token, project);
    await put(id, { refs: [{ kind: "content", to: photo }] });
    expect((await get(id)).refs).toMatchObject([{ kind: "content", to: photo, missing: false }]);
    await put(id, { body: { salary: 1 } }, 400);
  });

  test("its properties: a position follows the department, and that the group, down the whole chain", async () => {
    const project = await newProject(), at = await starters(project, "person", "location"), id = await make(project, "person", "Jonas");
    await set(id, { [at("group")]: "crew", [at("department")]: "camera", [at("position")]: "director-of-photography", [at("phone")]: "+49 30 555 0142", [at("email")]: "jonas@film.example" });
    expect((await set(id, { [at("position")]: "gaffer" }, 400)).error).toMatch(/depends/);
    expect((await set(id, { [at("phone")]: "ask Lena" }, 400)).error).toMatch(/phone number/);
    expect((await set(id, { [at("email")]: "jonas" }, 400)).error).toMatch(/e-mail/);
    // Another group: the department does not fit, and with it the position.
    const after = (await set(id, { [at("group")]: "cast" })).values;
    expect([after[at("group")], after[at("department")], after[at("position")], after[at("phone")]]).toEqual(["cast", undefined, undefined, "+49 30 555 0142"]);
  });

  test("periods: checked when they are set; without times any more, those that have some are asked about", async () => {
    const project = await newProject(), at = await starters(project, "person", "location"), id = await make(project, "person", "Ruth"), place = await make(project, "location", "Chapel");
    const value = [{ from: "2027-03-22", to: "2027-03-22", start: "08:00", end: "13:00", note: "Radio" }], def = at("unavailable");
    await set(id, { [def]: value });
    await set(place, { [def]: [{ from: "2027-04-01", to: "2027-04-05" }] });
    expect((await get(id)).values[def]).toEqual(value);
    expect((await set(id, { [def]: [{ from: "2027-03-22", to: "2027-03-20" }] }, 400)).error).toMatch(/Not available/);
    const body = { ...(await get(def)).body, times: false };
    const refused = await ok<{ conflicts: { id: string }[] }>(api(u.token, "PUT", `/api/files/${def}`, { body }), 409);
    expect(refused.conflicts.map((c) => c.id)).toEqual([id]);
    await ok(api(u.token, "PUT", `/api/files/${def}`, { body, values: { [id]: [{ from: "2027-03-22", to: "2027-03-22", note: "Radio" }] } }));
    expect((await get(place)).values[def]).toEqual([{ from: "2027-04-01", to: "2027-04-05" }]);
    const found = await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&q=radio`));
    expect(found.files.map((f) => f.id)).toEqual([id]);
  });

  test("the account it is linked to reaches the project; the link grants nothing and outlives the access", async () => {
    const project = await newProject(), id = await make(project, "person", "Lena");
    expect((await put(id, { body: { account: other.id } }, 400)).error).toMatch(/nobody of this project/);
    await put(id, { body: { account: uuid() } }, 400);
    await ok(api(other.token, "GET", `/api/files/${id}`), 404);
    await ok(api(u.token, "POST", `/api/projects/${project}/members`, { email: other.email, role: "viewer" }), 201);
    await put(id, { body: { account: other.id } });
    await put(id, { name: "Me" }, 403, other);
    await ok(api(u.token, "DELETE", `/api/projects/${project}/members/${other.id}`));
    await ok(api(other.token, "GET", `/api/files/${id}`), 404);
    await put(id, { body: { account: other.id }, name: "Lena O." });
    expect((await get(id)).body).toEqual({ account: other.id });
    await put(id, { body: {} });
  });
});

describe("a person copied to another project", () => {
  const copy = (id: string, project: string, status = 201, by = u) => ok<{ file: F; along: { type: string }[]; left: string[]; error: string }>(api(by.token, "POST", `/api/files/${id}/copy-to`, { id: uuid(), project_id: project }), status);

  test("goes with the pictures and the values; roles, the account and what the other project has no place for stay", async () => {
    const from = await newProject(), at = await starters(from, "person", "location"), to = await newProject();
    const photo = await addPhoto(u.token, from), place = await make(from, "location", "Her flat", { refs: [{ kind: "content", to: photo }] }), role = await make(from, "character", "ELSA");
    const settings = (await all(from)).find((f) => f.fixed === "settings")!.id, diet = await make(from, "property", "Diet", { container: settings, body: { field: "text", attached: [{ type: "person" }], order: 90 } });
    const id = await make(from, "person", "Mara", { body: { account: u.id }, refs: [{ kind: "content", to: photo }, { kind: "content", to: place }] });
    const periods = [{ from: "2027-04-01", to: "2027-04-05" }];
    await set(id, { [at("department")]: null, [at("group")]: "cast", [at("phone")]: "030 555 0142", [at("plays")]: [role], [at("unavailable")]: periods, [diet]: "vegan" });
    await set(id, { [at("department")]: "cast", [at("position")]: "lead" });
    const said = await ok<{ along: { type: string }[]; left: string[] }>(api(u.token, "GET", `/api/files/${id}/copy-to?project_id=${to}`));
    expect(said).toMatchObject({ along: [{ type: "photo" }] });
    expect(said.left.sort()).toEqual(["Account", "Diet", "Plays"]);
    expect((await all(to)).some((f) => f.type === "property")).toBe(false);

    const made = await copy(id, to), there = await all(to), by = (k: TeamStarter) => there.find((f) => f.body.starter === k);
    expect(made.left.sort()).toEqual(["Account", "Diet", "Plays"]);
    const copied = there.find((f) => f.id === made.file.id)!;
    expect(copied).toMatchObject({ name: "Mara", body: {}, container: there.find((f) => f.fixed === "person")!.id });
    expect(copied.refs.map((r) => r.to)).toEqual(there.filter((f) => f.type === "photo").map((f) => f.id));
    expect(copied.values).toEqual({ [by("group")!.id]: "cast", [by("department")!.id]: "cast", [by("position")!.id]: "lead", [by("phone")!.id]: "030 555 0142", [by("unavailable")!.id]: periods });
    expect(by("position")!.body.dependsOn).toMatchObject({ property: by("department")!.id });
    // A second one finds the properties there, and nothing of the first project changed.
    const again = await copy(id, to);
    expect((await get(again.file.id)).values[by("phone")!.id]).toBe("030 555 0142");
    expect((await all(to)).filter((f) => f.type === "property").length).toBe(there.filter((f) => f.type === "property").length);
    expect((await get(id)).body).toEqual({ account: u.id });
  });

  test("not where the caller may not write, not out of a project they do not reach, and no other type", async () => {
    const from = await newProject(), id = await make(from, "person", "Mara"), theirs = await newProject(other);
    await copy(id, theirs, 400);
    await copy(id, theirs, 404, other);
    await copy(id, from, 400);
    await copy(await make(from, "location", "Quay"), await newProject(), 400);
  });
});

test("existing projects get the folder once (migration 0013)", async () => {
  const project = await newProject();
  await env.DB.prepare("DELETE FROM files WHERE project_id = ?1 AND fixed = 'person'").bind(project).run();
  const sql = (env as unknown as { TEST_MIGRATIONS: { name: string; queries: string[] }[] }).TEST_MIGRATIONS.find((m) => m.name.startsWith("0013"))!.queries;
  for (let i = 0; i < 2; i++) for (const q of sql) await env.DB.prepare(q).run();
  expect((await all(project)).filter((f) => f.fixed === "person").map((f) => f.name)).toEqual(["Team"]);
});
