/** Scripts and what their breakdown makes (#619): checkpoints, the properties the app brings, tags that refer to files. */
import { beforeAll, expect, test } from "vitest";
import { MAX_CHECKPOINTS, SYSTEM_PROPERTIES } from "@openclapper/model";
import { env } from "cloudflare:workers";
import { api, newUser, ok, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => { u = await newUser(); });
async function newProject() { const id = uuid(); await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return (project = id); }

interface F { id: string; name: string; type: string; body: Record<string, unknown> & { elements: { id: string; text: string; tags?: { file: string | null }[] }[] }; refs: { kind: string; to: string }[]; values?: Record<string, unknown> }
interface Cp { id: string; name: string; auto: boolean; created_at: string; body?: F["body"] }
const put = (id: string, body: unknown, status: number | number[] = [200, 201], headers: Record<string, string> = {}) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body, headers), status);
const el = (n: number, text: string, more = {}) => ({ id: `elem${String(n).padStart(4, "0")}`, type: "action", text, ...more });
const written = (...texts: string[]) => ({ body: { elements: texts.map((t, i) => el(i, t)) }, refs: [] });
const list = async (id: string) => (await ok<{ checkpoints: Cp[] }>(api(u.token, "GET", `/api/files/${id}/checkpoints`))).checkpoints;
const set = (id: string, body: unknown = {}, status: number | number[] = 201, cp = uuid()) => ok<{ checkpoint: Cp; error: string }>(api(u.token, "PUT", `/api/files/${id}/checkpoints/${cp}`, body), status);
const back = (id: string, cp: string, status = 200, headers = {}) => ok<{ file: F; kept: string | null; error: string }>(api(u.token, "POST", `/api/files/${id}/checkpoints/${cp}/restore`, { id: uuid() }, headers), status);
const textOf = (b: F["body"]) => b.elements.map((e) => e.text).join("|");
const definitions = async () => (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=property&body=1`))).files;

test("a checkpoint keeps what is stored; a roll back keeps what was there before it", async () => {
  await newProject();
  const s = uuid();
  expect((await put(s, { type: "script", project_id: project }, 201)).file.body.elements).toHaveLength(1);
  await put(s, written("one"));
  const a = (await set(s, { name: "  First draft " })).checkpoint;
  expect([a.name, a.auto]).toEqual(["First draft", false]);
  await put(s, written("one", "two"));
  const r = await back(s, a.id);
  expect(textOf(r.file.body)).toBe("one");
  let all = await list(s);
  expect(all.map((c) => [c.name, c.auto])).toEqual([["", true], ["First draft", false]]);
  expect(all.every((c) => !("body" in c))).toBe(true);
  const one = (await ok<{ checkpoint: Cp }>(api(u.token, "GET", `/api/files/${s}/checkpoints/${r.kept}`))).checkpoint;
  expect(textOf(one.body!)).toBe("one|two");
  // What it goes back from is a checkpoint already: nothing is kept twice.
  const again = await back(s, r.kept!);
  expect([again.kept, textOf(again.file.body), (await list(s)).length]).toEqual([null, "one|two", 2]);
  // Named, the app's own is the writer's.
  expect((await set(s, { name: "With two" }, 200, r.kept!)).checkpoint).toMatchObject({ name: "With two", auto: false });
  await ok(api(u.token, "DELETE", `/api/files/${s}/checkpoints/${a.id}`));
  all = await list(s);
  expect(all.map((c) => c.name)).toEqual(["With two"]);
  await ok(api(u.token, "GET", `/api/files/${s}/checkpoints/${a.id}`), 404);
});

test("a project's list has no script's text; the file has it", async () => {
  await newProject();
  const s = uuid(), b = uuid();
  await put(s, { type: "script", project_id: project, ...written("one") }, 201);
  await put(b, { type: "board", project_id: project }, 201);
  const { files } = await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&body=1&values=1&refs=1`));
  expect(files.find((f) => f.id === s)).not.toHaveProperty("body");
  expect(files.find((f) => f.id === b)).toHaveProperty("body");
  expect(textOf((await ok<{ file: F }>(api(u.token, "GET", `/api/files/${s}`))).file.body)).toBe("one");
});

test("while someone edits, only their window sets a checkpoint or rolls back", async () => {
  await newProject();
  const s = uuid();
  await put(s, { type: "script", project_id: project }, 201);
  const cp = (await set(s)).checkpoint;
  await ok(api(u.token, "POST", `/api/files/${s}/lock`, { holder: "holder-0001" }));
  await set(s, {}, 423);
  await back(s, cp.id, 423);
  await back(s, cp.id, 200, { "x-lock-holder": "holder-0001" });
  await set(s, { name: "Named meanwhile" }, 200, cp.id);
});

test("checkpoints are bounded, go with their file, and only a script has them", async () => {
  await newProject();
  const s = uuid(), shot = uuid(), other = uuid();
  await put(s, { type: "script", project_id: project }, 201);
  await put(other, { type: "script", project_id: project }, 201);
  await put(shot, { type: "shot", project_id: project }, 201);
  expect((await set(shot, {}, 400)).error).toMatch(/a shot has no checkpoints/);
  const cp = (await set(s)).checkpoint;
  await set(other, { name: "x" }, 404, cp.id);
  await env.DB.prepare("WITH RECURSIVE n(i) AS (SELECT 2 UNION ALL SELECT i + 1 FROM n WHERE i < ?2) INSERT INTO checkpoints (id, file_id, created_at, body, body_version) SELECT 'c' || i, ?1, '2026-01-01', '{}', 1 FROM n").bind(s, MAX_CHECKPOINTS).run();
  expect((await set(s, {}, 400)).error).toMatch(/at most 100/);
  // A copy starts without them.
  const copy = uuid();
  await ok(api(u.token, "POST", `/api/files/${s}/duplicate`, { id: copy }), 201);
  expect(await list(copy)).toEqual([]);
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [s] }));
  await set(s, {}, 409);
  await ok(api(u.token, "POST", "/api/files/purge", { ids: [s] }));
  expect((await env.DB.prepare("SELECT count(*) AS n FROM checkpoints WHERE file_id = ?1").bind(s).first<{ n: number }>())!.n).toBe(0);
});

test("a tag refers to its file; rolled back, one that is gone since is linked to nothing", async () => {
  await newProject();
  const s = uuid(), prop = uuid(), scene = uuid();
  await put(prop, { type: "prop", project_id: project }, 201);
  await put(scene, { type: "scene", project_id: project }, 201);
  const tagged = (file: string) => ({ body: { elements: [el(1, "The gun.", { tags: [{ from: 4, to: 7, as: "prop", file }] })] }, refs: [{ kind: "target", to: file }] });
  expect((await put(s, { type: "script", project_id: project, ...tagged(prop) }, 201)).file.refs).toMatchObject([{ kind: "target", to: prop }]);
  expect((await put(s, tagged(scene), 400)).error).toMatch(/target of a script is a character or/);
  const cp = (await set(s)).checkpoint;
  await put(s, written("Nothing."));
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [prop] }));
  await ok(api(u.token, "POST", "/api/files/purge", { ids: [prop] }));
  const { file } = await back(s, cp.id);
  expect([file.body.elements[0].tags![0].file, file.refs]).toEqual([null, []]);
});

test("the first file that needs them brings the app's properties, once; they stay what they are", async () => {
  await newProject();
  await put(uuid(), { type: "shot", project_id: project }, 201);
  expect(await definitions()).toEqual([]);
  const a = uuid();
  await Promise.all([put(a, { type: "scene", project_id: project }, 201), put(uuid(), { type: "script", project_id: project }, 201), put(uuid(), { type: "prop", project_id: project }, 201)]);
  const defs = await definitions();
  expect(defs.map((d) => d.body.system).sort()).toEqual(SYSTEM_PROPERTIES.map((p) => p.key).sort());
  const time = defs.find((d) => d.body.system === "scene.time")!, num = defs.find((d) => d.body.system === "scene.number")!;
  // Renamed, moved and hidden as any other; not changed in what the app relies on, not deleted, copied or made by hand.
  await put(time.id, { name: "Tageszeit", body: { ...time.body, section: "Mine", attached: [{ type: "scene", hidden: true }] } });
  expect((await put(time.id, { body: { ...time.body, options: [] } }, 400)).error).toMatch(/own options/);
  expect((await put(num.id, { body: { field: "number", attached: [{ type: "scene" }], order: 0 } }, 400)).error).toMatch(/stays one/);
  expect((await put(uuid(), { type: "property", project_id: project, name: "x", container: (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=folder`))).files.find((f) => f.name === "Settings")!.id, body: num.body }, 400)).error).toMatch(/made by the server/);
  expect((await ok<{ error: string }>(api(u.token, "POST", "/api/files/bin", { ids: [num.id] }), 400)).error).toMatch(/belongs to the app/);
  await ok(api(u.token, "POST", `/api/files/${num.id}/duplicate`, { id: uuid() }), 400);
  // Values are set as on any file.
  const set_ = await ok<{ values: Record<string, unknown> }>(api(u.token, "PUT", `/api/files/${a}/properties`, { values: { [num.id]: "12A", [time.id]: "night" } }));
  expect(set_.values).toEqual({ [num.id]: "12A", [time.id]: "night" });
});
