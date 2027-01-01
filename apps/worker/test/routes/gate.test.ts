/**
 * The feature "Flows and hardware" (#748): without it nothing of these extensions is there, in a project that has Flows on
 * and in one's own home: not on a route, in a list, a search, a reference, a composition or a live room. And what is not
 * seen is not lost by whoever does not see it. Names of everything that must not show begin with SECRET.
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vitest";
import { router } from "../../src/routes.ts";
import { addPhoto, api, newUser, ok, uuid, type User } from "./helpers.ts";

const SECRET = "SECRET";
interface F { id: string; name: string; type: string; container: string | null; fixed: string | null; body: Record<string, unknown>; refs: { kind: string; to: string; missing: boolean }[]; values?: Record<string, unknown> }
let maker: User, plain: User;
beforeAll(async () => { maker = await newUser(); plain = await newUser({ features: [] }); });

const put = (u: User, id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body), status).then((r) => r.file);
const get = (u: User, id: string) => ok<{ file: F }>(api(u.token, "GET", `/api/files/${id}`)).then((r) => r.file);
const list = (u: User, project: string, q = "") => ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&body=1&refs=1&values=1&internal=1${q}`)).then((r) => r.files);
const light = (id = "l1", device: string | null = null) => ({ id, name: `${SECRET} key`, model: "neewer-fs230b", x: 0, y: 0, rot: 0, ...(device ? { device } : {}) });
const lit = (device: string | null = null) => ({ objects: [], ext: { flows: { lights: [light("l1", device)] } } });
const giveFeature = (u: User, on: boolean) => env.DB.prepare("UPDATE users SET features = ?2 WHERE id = ?1").bind(u.id, on ? '["flows-hardware"]' : "[]").run();

/** A project with Flows on in a workspace where `plain` is an admin, so that nothing but the feature is between them and it. */
async function place(role = "admin") {
  const ws = uuid(), project = uuid(), w = { ws, project, flow: uuid(), inside: uuid(), lying: uuid(), toFlow: uuid(), toApp: uuid(), comp: uuid(), mine: uuid(), inMine: uuid(), flows: "", p: { project_id: project } };
  await ok(api(maker.token, "PUT", `/api/workspaces/${ws}`, { name: `W ${ws}` }), 201);
  await ok(api(maker.token, "POST", `/api/workspaces/${ws}/members`, { email: plain.email, role }));
  await ok(api(maker.token, "PUT", `/api/projects/${project}`, { name: `P ${project}`, workspace_id: ws, extensions: ["hardware", "flows"] }), 201);
  w.flows = (await list(maker, project)).find((f) => f.fixed === "flow")!.id;
  await put(maker, w.flow, { type: "flow", ...w.p, name: `${SECRET} chase` });
  await put(maker, w.inside, { type: "folder", ...w.p, name: `${SECRET} cues`, container: w.flows });
  await addPhoto(maker.token, project, w.lying, { name: "Ordinary photo", container: w.inside });
  await put(maker, w.toFlow, { type: "shortcut", ...w.p, name: `${SECRET} link`, body: { app: null }, refs: [{ kind: "target", to: w.flow }] });
  await put(maker, w.toApp, { type: "shortcut", ...w.p, name: `${SECRET} app`, body: { app: "flows" } });
  await put(maker, w.comp, { type: "composition", ...w.p, name: "Car", body: lit() });
  await put(maker, w.mine, { type: "folder", ...w.p, name: "Scene 4" });
  await put(maker, w.inMine, { type: "flow", ...w.p, name: `${SECRET} in a folder`, container: w.mine });
  return w;
}
const secrets = (w: Awaited<ReturnType<typeof place>>) => [w.flow, w.inside, w.toFlow, w.toApp, w.inMine, w.flows, SECRET];
/** What a response shows of them; `sent`: what the request itself named. */
const shows = (text: string, w: Awaited<ReturnType<typeof place>>, sent = "") => secrets(w).filter((x) => text.includes(x) && !sent.includes(x));

describe("a project with Flows on, for a member without the feature", () => {
  test("nothing of it in any list, and everything else as always", async () => {
    const w = await place();
    const q = `/api/files?project_id=${w.project}`;
    for (const path of [q, `${q}&internal=1&body=1&refs=1&values=1`, `${q}&type=flow`, `${q}&type=shortcut&refs=1`, `${q}&q=secret`, `${q}&container=top`, `${q}&limit=5`, `${q}&container=${w.mine}`, "/api/projects", `/api/files/${w.comp}`, `/api/files/${w.comp}/uses`, `/api/files/${w.lying}`]) {
      const text = await (await api(plain.token, "GET", path)).text();
      expect(shows(text, w, path), path).toEqual([]);
      expect(text, path).not.toContain('"flows"');
    }
    const seen = await list(plain, w.project), all = await list(maker, w.project);
    expect(all.filter((f) => !seen.some((s) => s.id === f.id)).map((f) => f.id).sort()).toEqual([...secrets(w).slice(0, 6), all.find((f) => f.body.page === "extensions")!.id].sort());
    // An ordinary file that lies among the flows is there, at the top, also where only the top is asked for.
    expect(seen.find((f) => f.id === w.lying)!.container).toBeNull();
    expect((await list(plain, w.project, "&container=top")).some((f) => f.id === w.lying)).toBe(true);
    const project = (u: User) => ok<{ projects: { id: string; extensions: string[]; file_count: number }[] }>(api(u.token, "GET", "/api/projects")).then((r) => r.projects.find((p) => p.id === w.project)!);
    expect([(await project(plain)).extensions, (await project(maker)).extensions, (await project(maker)).file_count - (await project(plain)).file_count]).toEqual([[], ["hardware", "flows"], 5]);
    expect((await list(maker, w.project, "&q=secret")).length).toBe(5);
  });

  test("every route that takes a file answers for a flow as for none", async () => {
    const w = await place(), before = await get(maker, w.flow);
    const bodies: Record<string, unknown> = { "POST /api/files/move": { ids: [w.flow], container: null }, "POST /api/files/bin": { ids: [w.flow] }, "POST /api/files/restore": { ids: [w.flow] }, "POST /api/files/purge": { ids: [w.flow] }, "POST /api/properties/set": { ids: [w.flow], values: {} }, "POST /api/files/:id/duplicate": { id: uuid() }, "POST /api/files/:id/lock": { holder: "holder-0001" }, "PUT /api/files/:id/properties": { values: {} } };
    const routes = router.list().filter((r) => r.pattern.includes("/files/:id") || `${r.method} ${r.pattern}` in bodies);
    expect(routes.length).toBeGreaterThan(20);
    for (const r of routes) {
      const path = r.pattern.replace(":id", w.flow).replace(":part", "render").replace(/:\w+/g, uuid()) + (r.pattern.endsWith("/lock") ? "?holder=holder-0001" : ""), key = `${r.method} ${r.pattern}`;
      const res = await api(plain.token, r.method, path, r.method === "GET" ? undefined : bodies[key] ?? {}, r.pattern.endsWith("/live") ? { Upgrade: "websocket" } : {}), text = await res.text();
      expect(res.status, `${key}: ${text}`).toBe(404);
      expect(text).not.toContain(SECRET);
    }
    await put(plain, w.flow, { name: "Mine now" }, 404);
    await put(plain, w.inside, { name: "Mine now" }, 404);
    expect(await get(maker, w.flow)).toEqual(before);
  });

  test("nothing of it is made: no flow, no shortcut to it, nothing put among the flows", async () => {
    const w = await place();
    await put(plain, uuid(), { type: "flow", ...w.p }, 403);
    await put(plain, uuid(), { type: "shortcut", ...w.p, body: { app: "flows" } }, 403);
    await put(plain, uuid(), { type: "folder", ...w.p, name: "X", container: w.flows }, 400);
    await put(plain, uuid(), { type: "shortcut", ...w.p, internal_of: w.flow, body: { app: "files" } }, 400);
    await ok(api(plain.token, "POST", "/api/files/move", { ids: [w.comp], container: w.inside }), 400);
    await ok(api(plain.token, "GET", `/api/projects/${w.project}/next-name?type=flow`), 400);
    // A photo is never refused for its place: it lies with the photos.
    const photo = await addPhoto(plain.token, w.project, uuid(), { container: w.flows }, ["thumbnail"]);
    expect((await get(maker, photo)).container).toBe((await list(maker, w.project)).find((f) => f.fixed === "photo")!.id);
  });

  test("a file that lies among the flows stays there when it is saved or moved to the top by who sees it there", async () => {
    const w = await place();
    await put(plain, w.lying, { name: "Renamed", container: null });
    await ok(api(plain.token, "POST", "/api/files/move", { ids: [w.lying], container: null }));
    expect(await get(maker, w.lying)).toMatchObject({ name: "Renamed", container: w.inside });
    await ok(api(plain.token, "POST", "/api/files/move", { ids: [w.lying], container: w.mine }));
    expect((await get(maker, w.lying)).container).toBe(w.mine);
  });
});

describe("the lights of a composition", () => {
  test("are not shown, are kept by a save, and cannot be brought in", async () => {
    const w = await place();
    expect((await get(plain, w.comp)).body).toEqual({ objects: [] });
    const answered = await put(plain, w.comp, { body: { objects: [], colours: ["#112233"] } });
    expect(answered.body).toEqual({ objects: [], colours: ["#112233"] });
    expect((await get(maker, w.comp)).body).toEqual({ ...lit(), colours: ["#112233"] });
    await put(plain, w.comp, { body: { objects: [], ext: { flows: { lights: [] } } } });
    expect((await get(maker, w.comp)).body).toEqual(lit());
    const own = uuid();
    await put(plain, own, { type: "composition", ...w.p, body: lit() });
    expect((await get(maker, own)).body).toEqual({ objects: [] });
    // A copy takes them along, unseen.
    const copy = uuid(), made = await ok<{ file: F }>(api(plain.token, "POST", `/api/files/${w.comp}/duplicate`, { id: copy }), 201);
    expect([made.file.body, (await get(maker, copy)).body]).toEqual([{ objects: [] }, lit()]);
  });

  test("go to the template made from it, and come back when it leaves the template", async () => {
    const w = await place(), template = uuid(), device = uuid();
    await put(maker, w.comp, { body: lit(device) });
    await put(plain, template, { type: "template", ...w.p, name: "Car", body: { objects: [], exposed: [] } });
    await put(plain, w.comp, { body: { of: template, values: {} }, refs: [{ kind: "target", to: template }] });
    expect((await get(maker, template)).body).toEqual({ objects: [], exposed: [], ext: { flows: { lights: [light()] } } });
    expect((await get(maker, w.comp)).body).toEqual({ of: template, values: {}, ext: { flows: { devices: { l1: device } } } });
    await put(plain, w.comp, { body: { objects: [] }, refs: [] });
    expect((await get(maker, w.comp)).body).toEqual({ objects: [], ext: { flows: { lights: [light("l1", device)] } } });
  });
});

describe("what is not seen is not lost", () => {
  const bin = (u: User, project: string) => ok<{ files: (F & { binned_with: number })[] }>(api(u.token, "GET", `/api/files?project_id=${project}&bin=1`)).then((r) => r.files);
  test("a folder binned, purged or emptied away leaves the flow that was in it", async () => {
    const w = await place();
    await ok(api(plain.token, "POST", "/api/files/bin", { ids: [w.mine] }));
    expect(await get(maker, w.inMine)).toMatchObject({ container: w.flows, name: `${SECRET} in a folder` });
    expect((await list(maker, w.project)).some((f) => f.id === w.inMine)).toBe(true);

    // Binned by somebody who sees it, it went along; who does not see it is told of none, and purging leaves it in the bin.
    for (const how of ["purge", "empty"] as const) {
      const v = await place();
      await ok(api(maker.token, "POST", "/api/files/bin", { ids: [v.mine, v.flow] }));
      expect((await bin(maker, v.project)).find((f) => f.id === v.mine)!.binned_with).toBe(1);
      const seen = await bin(plain, v.project);
      expect([seen.map((f) => f.id), seen[0].binned_with]).toEqual([[v.mine], 0]);
      await ok(how === "purge" ? api(plain.token, "POST", "/api/files/purge", { ids: [v.mine] }) : api(plain.token, "DELETE", `/api/bin?project_id=${v.project}`));
      expect((await bin(maker, v.project)).map((f) => f.id).sort()).toEqual([v.flow, v.inMine].sort());
      await ok(api(maker.token, "POST", "/api/files/restore", { ids: [v.inMine] }));
      expect((await get(maker, v.inMine)).container).toBeNull();
    }
  });

  test("a copied folder comes without it; a project that holds one is not deleted", async () => {
    const w = await place(), copy = uuid();
    await ok(api(plain.token, "POST", `/api/files/${w.mine}/duplicate`, { id: copy }), 201);
    expect((await list(maker, w.project, `&container=${copy}`)).length).toBe(0);
    const visible = (await list(plain, w.project)).filter((f) => !f.fixed && f.type !== "settings").map((f) => f.id);
    await ok(api(plain.token, "POST", "/api/files/bin", { ids: visible }));
    const refused = await ok<{ error: string }>(api(plain.token, "DELETE", `/api/projects/${w.project}`), 409);
    expect(refused.error).toMatch(/does not see/);
    expect((await get(maker, w.flow)).name).toBe(`${SECRET} chase`);
  });

  test("a property that names a flow: the value stays, nothing is found by the flow's name, and a change says nothing of it", async () => {
    const w = await place(), settings = (await list(maker, w.project)).find((f) => f.fixed === "settings")!.id, def = uuid(), sketch = uuid(), other = uuid();
    const body = (targets: string[]) => ({ field: "reference", targets, many: true, attached: [{ type: "sketch" }, { type: "flow" }], order: 0 });
    await put(maker, sketch, { type: "sketch", ...w.p, name: "Plan" });
    await put(maker, other, { type: "sketch", ...w.p, name: "Other" });
    await put(maker, def, { type: "property", ...w.p, name: "Goes with", container: settings, body: body(["flow", "sketch"]) });
    const set = (u: User, file: string, v: string[], status = 200) => ok(api(u.token, "PUT", `/api/files/${file}/properties`, { values: { [def]: v } }), status);
    await set(maker, sketch, [w.flow]);
    expect((await list(maker, w.project, "&q=chase&type=sketch")).map((f) => f.id)).toEqual([sketch]);
    expect(await list(plain, w.project, "&q=chase")).toEqual([]);
    await set(plain, other, [w.flow], 400);
    // Given without the flow, changed and emptied, the value keeps it.
    const value = async (u: User) => (await ok<{ file: F }>(api(u.token, "GET", `/api/files/${sketch}`))).file.values?.[def];
    expect([await value(plain), (await list(plain, w.project)).find((f) => f.id === sketch)!.values]).toEqual([undefined, {}]);
    const answered = await ok<{ values: Record<string, unknown> }>(api(plain.token, "PUT", `/api/files/${sketch}/properties`, { values: { [def]: [other] } }));
    expect([answered.values[def], await value(maker)]).toEqual([[other], [other, w.flow]]);
    await ok(api(plain.token, "PUT", `/api/files/${sketch}/properties`, { values: { [def]: null } }));
    expect(await value(maker)).toEqual([w.flow]);
    await set(maker, w.inMine, [other]);
    await set(maker, sketch, [w.flow, other]);
    // Narrowed to sketches, the value of a flow would be lost: refused, and the flow is not named.
    await set(maker, w.flow, [w.inMine]);
    const res = await api(plain.token, "PUT", `/api/files/${def}`, { body: { ...body(["sketch"]), field: "text", targets: undefined, many: undefined } }), text = await res.text();
    expect(res.status, text).toBe(409);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(w.flow);
    expect(await value(maker)).toEqual([w.flow, other]);
  });
});

describe("files internal to another", () => {
  const inside = async (w: Awaited<ReturnType<typeof place>>, type: string, parent: string, name: string) => { const id = uuid(); await put(maker, id, { type, ...w.p, name, internal_of: parent }); return id; };

  test("what is internal to a flow is not there either, however deep", async () => {
    const w = await place(), plan = await inside(w, "sketch", w.flow, `${SECRET} plan`), deep = await inside(w, "composition", plan, `${SECRET} rig`), seen = `/api/files?project_id=${w.project}`;
    for (const path of [`${seen}&internal=1`, `${seen}&internal_of=${w.flow}`, `${seen}&internal_of=${plan}`, `${seen}&internal=1&q=rig`]) {
      const text = await (await api(plain.token, "GET", path)).text();
      for (const id of [plan, deep, SECRET, ...(path.includes(w.flow) ? [] : [w.flow])]) expect(text.includes(id) && !path.includes(id), `${path} ${id}`).toBe(false);
    }
    for (const id of [plan, deep]) {
      await ok(api(plain.token, "GET", `/api/files/${id}`), 404);
      await put(plain, id, { name: "Mine" }, 404);
      for (const what of ["bin", "purge"]) await ok(api(plain.token, "POST", `/api/files/${what}`, { ids: [id] }), 404);
    }
    expect((await get(maker, deep)).name).toBe(`${SECRET} rig`);
    // A folder that held the flow purged: the flow stays in the bin with what is internal to it.
    const kept = await inside(w, "sketch", w.inMine, `${SECRET} kept`);
    await ok(api(maker.token, "POST", "/api/files/bin", { ids: [w.mine] }));
    await ok(api(plain.token, "POST", "/api/files/purge", { ids: [w.mine] }));
    await ok(api(maker.token, "POST", "/api/files/restore", { ids: [w.inMine] }));
    expect(await get(maker, kept)).toMatchObject({ internal_of: w.inMine });
    expect((await list(maker, w.project)).some((f) => f.id === kept)).toBe(true);
  });

  test.each(["purge", "empty"])("a flow internal to an ordinary file outlives it: %s", async (how) => {
    const w = await place(), flow = await inside(w, "flow", w.comp, `${SECRET} inside`), plan = await inside(w, "sketch", flow, `${SECRET} plan`);
    await ok(api(plain.token, "POST", "/api/files/bin", { ids: [w.comp] }));
    await ok(how === "purge" ? api(plain.token, "POST", "/api/files/purge", { ids: [w.comp] }) : api(plain.token, "DELETE", `/api/bin?project_id=${w.project}`));
    await ok(api(maker.token, "GET", `/api/files/${w.comp}`), 404);
    await ok(api(maker.token, "POST", "/api/files/restore", { ids: [flow] }));
    expect([(await get(maker, flow)).name, await get(maker, plan)]).toMatchObject([`${SECRET} inside`, { internal_of: flow }]);
    expect((await list(maker, w.project)).filter((f) => [flow, plan].includes(f.id)).length).toBe(2);
  });
});

describe("references to what is not there", () => {
  test("are left out, and kept by a save: in a list of contents, and where the body names the files", async () => {
    const w = await place(), set = uuid(), a = uuid(), b = uuid(), content = (...ids: string[]) => ids.map((to) => ({ kind: "content", to }));
    for (const id of [a, b]) await put(maker, id, { type: "sketch", ...w.p });
    await put(maker, set, { type: "set", ...w.p, refs: content(a, w.flow, b) });
    const to = async (u: User) => (await get(u, set)).refs.map((r) => r.to);
    expect([await to(plain), (await list(plain, w.project)).find((f) => f.id === set)!.refs.map((r) => r.to)]).toEqual([[a, b], [a, b]]);
    expect((await put(plain, set, { refs: content(b, a) })).refs.map((r) => r.to)).toEqual([b, a]);
    expect(await to(maker)).toEqual([b, a, w.flow]);
    await put(plain, set, { name: "Kitchen" });
    await put(plain, set, { refs: [] });
    expect([await to(plain), await to(maker)]).toEqual([[], [w.flow]]);

    const comp = uuid(), rig = uuid(), placed = (id: string, file: string | null) => ({ id, kind: "file", name: "", file, x: 0, y: 0, w: 0.3, h: 0.3, stroke: 0, width: 0, opacity: 1, visible: true, locked: false });
    await put(maker, rig, { type: "composition", ...w.p, name: `${SECRET} rig`, internal_of: w.flow });
    await put(maker, comp, { type: "composition", ...w.p, body: { objects: [placed("a", rig), placed("b", w.comp)] }, refs: [rig, w.comp].map((x) => ({ kind: "placed", to: x })) });
    const given = await get(plain, comp);
    expect(given.refs.map((r) => r.to)).toEqual([w.comp]);
    await put(plain, comp, { body: given.body, refs: given.refs.map(({ kind, to: x }) => ({ kind, to: x })) });
    expect((await get(maker, comp)).refs.map((r) => r.to)).toEqual([rig, w.comp]);
  });
});

describe("switching the extensions of a project", () => {
  test("only who made it, and only with the feature; sent back as it was seen it is no change", async () => {
    const w = await place(), other = await newUser();
    await ok(api(maker.token, "POST", `/api/workspaces/${w.ws}/members`, { email: other.email, role: "admin" }));
    const name = `P ${w.project}`, put = (u: User, extensions: unknown, status = 200) => ok<{ project: { extensions: string[] } }>(api(u.token, "PUT", `/api/projects/${w.project}`, { name, extensions }), status);
    expect((await put(plain, [])).project.extensions).toEqual([]);
    await put(plain, ["hardware"], 403);
    expect((await put(other, ["flows", "hardware"])).project.extensions).toEqual(["hardware", "flows"]);
    await put(other, [], 403);
    await giveFeature(maker, false);
    await put(maker, ["hardware"], 403);
    await giveFeature(maker, true);
    expect((await put(maker, ["hardware"])).project.extensions).toEqual(["hardware"]);
    await ok(api(plain.token, "PUT", `/api/projects/${uuid()}`, { name: `N ${uuid()}`, extensions: ["hardware", "flows"] }), 403);
    await ok(api(plain.token, "PUT", `/api/projects/${uuid()}`, { name: `N ${uuid()}`, extensions: [] }), 201);
  });
});

describe("one's own home", () => {
  test("remotes, lights and the hardware's routes are there only with the feature; taken away, everything is kept", async () => {
    const u = await newUser(), remote = uuid(), lamp = uuid(), net = uuid(), phone = (await ok<{ file: F }>(api(u.token, "POST", "/api/devices/register", { fingerprint: `fp-${uuid()}`, kind: "phone", make: "G", model: "P", lenses: [], screen: null, app: "1" }), 201)).file.id;
    await put(u, remote, { type: "remote", home: true, name: `${SECRET} remote` });
    await ok(api(u.token, "POST", "/api/hardware/devices", { id: lamp, model: "neewer-fs230b", address: "AA:BB:CC:DD:EE:0A", name: `${SECRET} lamp` }), 201);
    await ok(api(u.token, "PUT", `/api/hardware/mesh-networks/${net}`, { name: `${SECRET} net` }));
    const home = async () => (await ok<{ files: F[] }>(api(u.token, "GET", "/api/files?home=1&body=1"))).files;
    const all = await home();
    expect((await ok<{ features: string[] }>(api(u.token, "GET", "/api/me"))).features).toEqual(["flows-hardware"]);
    await giveFeature(u, false);
    expect((await ok<{ features: string[] }>(api(u.token, "GET", "/api/me"))).features).toEqual([]);
    const now = await home();
    expect([now.some((f) => f.name.includes(SECRET)), now.some((f) => f.id === phone)]).toEqual([false, true]);
    for (const id of [remote, lamp]) { await ok(api(u.token, "GET", `/api/files/${id}`), 404); await put(u, id, { name: "x" }, 404); await ok(api(u.token, "POST", "/api/files/bin", { ids: [id] }), 404); }
    await put(u, uuid(), { type: "remote", home: true }, 403);
    for (const r of router.list().filter((x) => x.pattern.startsWith("/api/hardware/"))) expect((await api(u.token, r.method, r.pattern.replace(":id", r.pattern.includes("mesh") ? net : lamp), r.method === "GET" ? undefined : {})).status, r.pattern).toBe(404);
    await giveFeature(u, true);
    expect((await home()).map((f) => f.id).sort()).toEqual(all.map((f) => f.id).sort());
  });
});

describe("rooms", () => {
  type Msg = Record<string, unknown> & { type: string };
  async function join(u: User, path: string) {
    const ws = (await api(u.token, "GET", path, undefined, { Upgrade: "websocket" })).webSocket!, got: Msg[] = [], closed: number[] = [];
    ws.accept();
    ws.addEventListener("message", (e) => { got.push(JSON.parse(String(e.data)) as Msg); });
    ws.addEventListener("close", (e) => { closed.push(e.code); });
    return { ws, got, closed };
  }
  const settle = () => new Promise((r) => setTimeout(r, 80));
  /** The room forgets when it last looked, as after ten seconds. */
  const later = (stub: DurableObjectStub) => runInDurableObject(stub, (r) => { const room = r as unknown as { asked?: number; read?: unknown }; if (room.asked !== undefined) room.asked = 0; else room.read = null; });

  test("a project's room names a changed flow only to who sees it", async () => {
    const w = await place(), path = `/api/live/root?project_id=${w.project}`, [a, b] = [await join(maker, path), await join(plain, path)];
    await put(maker, w.flow, { name: `${SECRET} again` });
    await put(maker, w.comp, { name: "Car 2" });
    await settle();
    await expect.poll(() => a.got.filter((m) => m.type === "changed").map((m) => m.files), { timeout: 4000 }).toEqual([[w.flow], [w.comp]]);
    expect(b.got.filter((m) => m.type === "changed").map((m) => m.files)).toEqual([[w.comp]]);
    a.ws.close(1000); b.ws.close(1000);
  });

  test("a composition edited live comes without its lights; a flow's room closes when the feature is taken away", async () => {
    const w = await place(), third = await newUser();
    await ok(api(maker.token, "POST", `/api/workspaces/${w.ws}/members`, { email: third.email, role: "editor" }));
    await ok(api(maker.token, "POST", `/api/files/${w.comp}/lock`, { holder: "wmaker000001" }));
    const edits = await join(maker, `/api/files/${w.comp}/live?holder=wmaker000001`), sees = await join(third, `/api/files/${w.comp}/live?holder=wthird000001`), not = await join(plain, `/api/files/${w.comp}/live?holder=wplain000001`);
    edits.ws.send(JSON.stringify({ type: "doc", body: lit() }));
    await settle();
    const doc = (x: { got: Msg[] }) => x.got.filter((m) => m.type === "doc").map((m) => [m.body, m.partial]);
    expect([doc(sees), doc(not)]).toEqual([[[lit(), undefined]], [[{ objects: [] }, undefined]]]);
    const flow = await join(third, `/api/files/${w.flow}/live?holder=wthird000002`);
    await giveFeature(third, false);
    await later(env.LIVE.get(env.LIVE.idFromName(w.flow)));
    await later(env.LIVE.get(env.LIVE.idFromName(w.comp)));
    await put(maker, w.flow, { name: `${SECRET} once more` });
    edits.ws.send(JSON.stringify({ type: "doc", body: lit() }));
    await settle();
    await expect.poll(() => [flow.closed, flow.got.filter((m) => m.type === "saved").length, doc(sees).length, doc(sees)[1]], { timeout: 4000 }).toEqual([[4003], 0, 2, [{ objects: [] }, undefined]]);
    edits.ws.close(1000); sees.ws.close(1000); not.ws.close(1000);

    // Edited by who does not see the lights, it says that something is missing in it.
    await put(maker, w.comp, { name: "x" }, 423);
    await ok(api(maker.token, "DELETE", `/api/files/${w.comp}/lock?holder=wmaker000001`), 204).catch(() => {});
    await ok(api(plain.token, "POST", `/api/files/${w.comp}/lock`, { holder: "wplain000002" }));
    const by = await join(plain, `/api/files/${w.comp}/live?holder=wplain000002`), watches = await join(maker, `/api/files/${w.comp}/live?holder=wmaker000002`);
    by.ws.send(JSON.stringify({ type: "doc", body: { objects: [] } }));
    await settle();
    await expect.poll(() => doc(watches), { timeout: 4000 }).toEqual([[{ objects: [] }, true]]);
    by.ws.close(1000); watches.ws.close(1000);
  });

  test("a file edited live comes without its references to a flow", async () => {
    const w = await place(), board = uuid(), third = await newUser(), refs = [w.flow, w.comp].map((to) => ({ kind: "target", to }));
    await ok(api(maker.token, "POST", `/api/workspaces/${w.ws}/members`, { email: third.email, role: "viewer" }));
    await put(maker, board, { type: "board", ...w.p });
    await ok(api(maker.token, "POST", `/api/files/${board}/lock`, { holder: "wmaker000003" }));
    const edits = await join(maker, `/api/files/${board}/live?holder=wmaker000003`), sees = await join(third, `/api/files/${board}/live?holder=wthird000003`), not = await join(plain, `/api/files/${board}/live?holder=wplain000003`);
    for (let i = 0; i < 2; i++) edits.ws.send(JSON.stringify({ type: "doc", body: {}, refs }));
    await settle();
    const got = (x: { got: Msg[] }) => x.got.filter((m) => m.type === "doc").map((m) => m.refs);
    expect([got(sees), got(not)]).toEqual([[refs, refs], [[refs[1]], [refs[1]]]]);
    for (const s of [edits, sees, not]) s.ws.close(1000);
  });

  test("the phone link carries an extension's channel only with the feature, also once it is taken away", async () => {
    const u = await newUser(), phone = await join(u, "/api/link?role=phone"), studio = await join(u, "/api/link?role=studio");
    const send = async () => { studio.ws.send(JSON.stringify({ ch: "hardware", type: "command" })); phone.ws.send(JSON.stringify({ ch: "flows", type: "state" })); await settle(); return [phone, studio].map((s) => s.got.filter((m) => m.ch === "hardware" || m.ch === "flows").length); };
    expect(await send()).toEqual([1, 1]);
    await giveFeature(u, false);
    await later(env.PREVIEW.get(env.PREVIEW.idFromName(u.id)));
    expect(await send()).toEqual([1, 1]);
    // The link itself stays, and a feature given again works with the next connection.
    await giveFeature(u, true);
    const again = await join(u, "/api/link?role=phone");
    expect(await send()).toEqual([2, 2]);
    for (const s of [phone, studio, again]) s.ws.close(1000);
  });
});
