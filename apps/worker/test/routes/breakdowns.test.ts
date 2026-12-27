/** Breaking a script down (#619): a reviewed plan is applied whole or not at all, compared with the one before it, and undone. */
import { beforeAll, beforeEach, expect, test } from "vitest";
import { compare, reviewOf, type BreakdownPlan, type BreakdownState, type Choices, type Review, type ScriptBody } from "@openclapper/model";
import { env } from "cloudflare:workers";
import { api, newUser, ok, snapshot, uuid, type User } from "./helpers.ts";

let u: User, project: string, script: string;
beforeAll(async () => { u = await newUser(); });

interface F { id: string; name: string; type: string; container: string | null; breakdown?: string | null; body: Record<string, unknown>; values: Record<string, unknown> }
interface Break { id: string; checkpoint: string | null; state: BreakdownState }
interface Cp { id: string; name: string; broken_down: string | null; last: boolean }
const files = async (more = "") => (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&body=1&values=1${more}`))).files;
const put = (id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body), status);
const last = async () => (await ok<{ breakdown: Break | null }>(api(u.token, "GET", `/api/files/${script}/breakdown`))).breakdown;
const points = async () => (await ok<{ checkpoints: Cp[] }>(api(u.token, "GET", `/api/files/${script}/checkpoints`))).checkpoints;
const el = (id: string, type: string, text: string, tag?: string) => ({ id: `id${id}`.padEnd(8, "0"), type, text, ...(tag ? { tags: [{ from: text.indexOf(tag), to: text.indexOf(tag) + tag.length, as: "prop", file: null }] } : {}) });
const FIRST = [el("s1", "scene", "EXT. QUAY - DAWN"), el("a1", "action", "A rope.", "rope"), el("c1", "character", "ANNA"), el("d1", "dialogue", "Six."), el("s2", "scene", "INT. HALL - DAY"), el("c2", "character", "BEN"), el("d2", "dialogue", "No.")];

/** Writes the text and sets a checkpoint of it. */
async function write(elements: unknown[]) { await put(script, { body: { elements }, refs: [] }); const id = uuid(); await ok(api(u.token, "PUT", `/api/files/${script}/checkpoints/${id}`, {}), 201); return id; }
/** The review as the Studio makes it, from what the API answers. */
async function review(cp: string, choices: Choices = {}): Promise<Review> {
  const bodyOf = async (id: string) => (await ok<{ checkpoint: { body: ScriptBody } }>(api(u.token, "GET", `/api/files/${script}/checkpoints/${id}`))).checkpoint.body;
  const b = await last(), all = await files(), bin = (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&bin=1&values=1`))).files;
  const keys = new Map(all.filter((f) => f.type === "property").map((f) => [f.id, f.body.system as string]));
  const asFile = (binned: boolean) => (f: F) => ({ id: f.id, type: f.type, name: f.name, binned, values: Object.fromEntries(Object.entries(f.values).map(([k, v]) => [keys.get(k)!, v])) });
  const ids = new Map<string, string>();
  return reviewOf(compare({ script: { id: script, name: "S" }, now: await bodyOf(cp), was: b?.checkpoint ? await bodyOf(b.checkpoint) : null, state: b?.state ?? null, files: [...all.map(asFile(false)), ...bin.map(asFile(true))] }), choices, (k) => { let id = ids.get(k); if (!id) ids.set(k, id = uuid()); return id; }, { id: uuid(), after: b?.id ?? null });
}
const apply = (cp: string, plan: BreakdownPlan, status: number | number[] = 201) => ok<{ breakdown: Break; error: string; problems: { file: string; name: string; reason: string }[] }>(api(u.token, "POST", `/api/files/${script}/checkpoints/${cp}/breakdown`, plan), status);
const undo = (id: string, status = 200) => ok<{ binned: number; restored: number; changed: number; left: number; kept: number; breakdown: Break | null; error: string }>(api(u.token, "DELETE", `/api/files/${script}/breakdown/${id}`), status);
const def = async (key: string) => (await files("&type=property")).find((f) => f.body.system === key)!.id;
const byName = async (name: string) => (await files()).find((f) => f.name === name)!;
const values = (id: string, v: Record<string, unknown>) => ok(api(u.token, "PUT", `/api/files/${id}/properties`, { values: v }));

beforeEach(async () => {
  project = uuid(); script = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}` }), 201);
  await put(script, { type: "script", project_id: project, name: "S" }, 201);
});

test("a first breakdown makes the files in a folder with their values, and is remembered", async () => {
  const cp = await write(FIRST), r = await review(cp);
  const { breakdown } = await apply(cp, r.plan);
  expect(breakdown).toMatchObject({ id: r.plan.id, checkpoint: cp });
  const all = await files(), folder = all.find((f) => f.name === "S – breakdown")!;
  expect(all.filter((f) => f.container === folder.id).map((f) => `${f.type} ${f.name}`).sort()).toEqual(["character ANNA", "character BEN", "prop Rope", "scene EXT. QUAY - DAWN", "scene INT. HALL - DAY", "set HALL", "set QUAY"]);
  const scene = await byName("EXT. QUAY - DAWN"), quay = await byName("QUAY");
  expect([scene.values[await def("scene.number")], scene.values[await def("scene.side")], scene.values[await def("scene.set")]]).toEqual(["1", "ext", [quay.id]]);
  const { uses } = await ok<{ uses: { id: string }[] }>(api(u.token, "GET", `/api/files/${quay.id}/uses`));
  expect(uses.map((x) => x.id)).toEqual([scene.id]);
  expect((await byName("S")).breakdown).toBe(r.plan.id);
  expect((await points())[0]).toMatchObject({ last: true, broken_down: expect.any(String) });
  // Sent again (its answer was lost), it is done once.
  const n = all.length;
  expect((await apply(cp, r.plan, 200)).breakdown.id).toBe(r.plan.id);
  expect((await files()).length).toBe(n);
  expect((await review(cp)).rows.every((x) => x.kind === "same")).toBe(true);
});

test("a plan that does not fit the project any more changes nothing and says why", async () => {
  const cp = await write(FIRST);
  await apply(cp, (await review(cp)).plan);
  const next = await write([el("s1", "scene", "EXT. QUAY - NIGHT"), ...FIRST.slice(1, 4), el("s2", "scene", "INT. OLD HALL - DAY"), el("c2", "character", "BENN"), FIRST[6]]);
  const r = await review(next, { "set:old hall": "rename" });
  expect(r.plan.rename.map((x) => x.to).sort()).toEqual(["BENN", "EXT. QUAY - NIGHT", "INT. OLD HALL - DAY", "OLD HALL"]);
  const scene = await byName("EXT. QUAY - DAWN"), ben = await byName("BEN"), hall = await byName("HALL");
  await values(scene.id, { [await def("scene.time")]: "dusk" });
  await put(ben.id, { name: "Benjamin" });
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [hall.id] }));
  const before = await snapshot(), no = await apply(next, r.plan, 409);
  expect(no.problems.map((x) => `${x.name}: ${x.reason}`).sort()).toEqual(["Benjamin: was renamed meanwhile", "EXT. QUAY - DAWN: “Time of day” was changed meanwhile", "HALL: is gone"]);
  expect(await snapshot()).toBe(before);
  // Compared again it fits, and the change by hand is a conflict now.
  const again = await review(next);
  expect(again.rows.filter((x) => x.kind === "conflict").map((x) => x.changes[0].from)).toEqual(["dusk"]);
  await apply(next, again.plan);
  expect((await byName("EXT. QUAY - NIGHT")).values[await def("scene.time")]).toBe("dusk");
});

test("two breakdowns from the same state: the second is refused", async () => {
  const cp = await write(FIRST), a = await review(cp), b = await review(cp);
  const answers = await Promise.all([a, b].map((r) => api(u.token, "POST", `/api/files/${script}/checkpoints/${cp}/breakdown`, r.plan)));
  expect(answers.map((x) => x.status).sort()).toEqual([201, 409]);
  expect((await files("&type=scene")).length).toBe(2);
  expect((await apply(cp, { ...a.plan, id: uuid() }, 409)).error).toMatch(/meanwhile/);
});

test("undo: what was made is in the bin, the rest as before, and what a person changed since stays", async () => {
  const cp = await write(FIRST), one = (await review(cp)).plan;
  await apply(cp, one);
  const next = await write([el("s1", "scene", "EXT. PIER - NIGHT"), el("a1", "action", "A lamp.", "lamp"), el("c1", "character", "ANNE"), FIRST[3]]), two = await review(next);
  await apply(next, two.plan);
  const night = await byName("EXT. PIER - NIGHT");
  expect(night.values[await def("scene.time")]).toBe("night");
  await values(night.id, { [await def("scene.time")]: "dawn" });
  expect((await undo(one.id, 409)).error).toMatch(/only the last/);
  expect(await undo(two.plan.id)).toMatchObject({ binned: 2, restored: 1, changed: 2, left: 1, breakdown: { id: one.id, checkpoint: cp } });
  const scene = await byName("EXT. QUAY - DAWN");
  expect([scene.id, scene.values[await def("scene.time")], scene.values[await def("scene.set")]]).toEqual([night.id, "dawn", [(await byName("QUAY")).id]]);
  const all = (await files()).map((f) => f.name);
  expect(["ANNA", "INT. HALL - DAY", "Rope"].every((n) => all.includes(n))).toBe(true);
  expect(["PIER", "Lamp", "ANNE"].some((n) => all.includes(n))).toBe(false);
  // The first one too: nothing is left of it, the folder neither.
  expect(await undo(one.id)).toMatchObject({ binned: 7, breakdown: null });
  expect((await files()).filter((f) => f.type !== "property" && f.type !== "settings").map((f) => f.name).sort()).toEqual(["Desktop", "S", "Settings"]);
});

test("undo keeps what something else uses by now, with what that names, and the next breakdown finds it again", async () => {
  const cp = await write(FIRST), one = (await review(cp)).plan;
  await apply(cp, one);
  const scene = await byName("EXT. QUAY - DAWN"), shot = uuid();
  await put(shot, { type: "shot", project_id: project, name: "Rope, close" }, 201);
  await values(shot, { [await def("shot.scene")]: [scene.id] });
  expect(await undo(one.id)).toMatchObject({ binned: 3, kept: 4, breakdown: null });
  const all = (await files()).map((f) => f.name);
  expect(["EXT. QUAY - DAWN", "QUAY", "ANNA", "Rope", "S – breakdown"].every((n) => all.includes(n))).toBe(true);
  expect(["INT. HALL - DAY", "HALL", "BEN"].some((n) => all.includes(n))).toBe(false);
  const again = await review(cp);
  expect(again.counts).toMatchObject({ made: 3, conflicts: 0 });
  expect(again.rows.find((r) => r.title === "EXT. QUAY - DAWN")).toMatchObject({ kind: "link", file: scene.id });
  await apply(cp, again.plan);
  expect((await files("&type=folder")).filter((f) => f.name === "S – breakdown").length).toBe(1);
});

test("the checkpoint broken down last stays; others go, and a roll back leaves what was settled", async () => {
  const cp = await write(FIRST), next = await write([...FIRST, el("s3", "scene", "INT. X")]);
  await apply(cp, (await review(cp)).plan);
  expect((await ok<{ error: string }>(api(u.token, "DELETE", `/api/files/${script}/checkpoints/${cp}`), 409)).error).toMatch(/stays/);
  await ok(api(u.token, "POST", `/api/files/${script}/checkpoints/${cp}/restore`, { id: uuid() }));
  expect((await last())!.checkpoint).toBe(cp);
  const r = await review(next);
  await apply(next, r.plan);
  expect(r.counts).toMatchObject({ made: 2, changed: 0 });
  await ok(api(u.token, "DELETE", `/api/files/${script}/checkpoints/${cp}`));
  // The one the last was compared with is gone: undone, the next compares with what was settled.
  expect((await undo(r.plan.id)).breakdown).toMatchObject({ checkpoint: null });
  expect((await review(next)).counts).toMatchObject({ made: 2, changed: 0 });
});

test("a plan names only what a breakdown may touch", async () => {
  const cp = await write(FIRST), plan = (await review(cp)).plan, shot = uuid();
  await put(shot, { type: "shot", project_id: project, name: "Shot" }, 201);
  expect((await apply(cp, { ...plan, bin: [shot] }, 409)).problems).toMatchObject([{ name: "Shot", reason: "is gone" }]);
  expect((await apply(cp, { ...plan, rename: [{ id: shot, from: "Shot", to: "x" }] }, 409)).problems).toHaveLength(1);
  const time = Object.keys(plan.values)[0];
  expect((await apply(cp, { ...plan, values: { ...plan.values, [time]: { "scene.time": "noon" } } }, 400)).error).toMatch(/one of the options/);
  expect((await apply(cp, { ...plan, values: { ...plan.values, [time]: { "scene.prop": plan.values[time]["scene.character"] } } }, 400)).error).toMatch(/refers to props only/);
  await apply(cp, { ...plan, make: [{ id: uuid(), type: "shot", name: "x" }] } as BreakdownPlan, 400);
  // Another project's file is not here.
  const mine = project, other = uuid(), prop = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${other}`, { name: `P ${other}` }), 201);
  await put(prop, { type: "prop", project_id: other, name: "Theirs" }, 201);
  project = mine;
  const no = await apply(cp, { ...plan, values: { ...plan.values, [time]: { "scene.prop": [prop] } } }, 409);
  expect(no.problems).toEqual([{ file: prop, name: "A file", reason: "is gone" }]);
  expect((await env.DB.prepare("SELECT count(*) AS n FROM breakdowns WHERE file_id = ?1").bind(script).first<{ n: number }>())!.n).toBe(0);
});
