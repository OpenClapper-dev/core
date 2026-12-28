/** Compositions and templates (#616): what may be placed in what, no circles, what is gone, copies, the lock and the picture. */
import { beforeAll, expect, test } from "vitest";
import { addPhoto, api, newUser, ok, png, putRender, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => { u = await newUser(); project = uuid(); await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: "Harbour" }), 201); });

interface F { id: string; body: { objects?: { file?: string | null }[]; of?: string | null; values?: Record<string, unknown> }; refs: { kind: string; to: string; missing: boolean }[]; rendered?: boolean }
const put = (id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body), status);
const obj = (id: string, more: Record<string, unknown> = {}) => ({ id, kind: "rect", name: "", x: 0, y: 0, w: 0.32, h: 0.27, stroke: 0, width: 0, opacity: 1, visible: true, locked: false, ...more });
const holding = (...files: string[]) => ({ body: { objects: files.map((file, i) => obj(`o${i}`, { kind: "file", file })) }, refs: files.map((to) => ({ kind: "placed", to })) });
const of = (template: string, values: Record<string, unknown> = {}, swaps: string[] = []) => ({ body: { of: template, values }, refs: [...swaps.map((to) => ({ kind: "placed", to })), { kind: "target", to: template }] });
const make = async (type: string, more: Record<string, unknown> = {}) => { const id = uuid(); await put(id, { type, project_id: project, ...more }, 201); return id; };

test("only compositions are placed in one, and an instance is made from a template", async () => {
  const a = await make("composition"), t = await make("template"), photo = await addPhoto(u.token, project);
  const set = await make("composition", holding(a));
  expect((await put(set, holding(photo), 400)).error).toMatch(/a placed of a composition is a composition, not a photo/);
  expect((await put(set, holding(t), 400)).error).toMatch(/not a template/);
  expect((await put(set, of(a), 400)).error).toMatch(/a target of a composition is a template/);
  const f = (await put(set, of(t))).file;
  expect(f.body).toEqual({ of: t, values: {} });
  expect(f.refs.map((r) => r.kind)).toEqual(["target"]);
});

test("a circle is refused, through nesting, a template and what is swapped in, also over the recycle bin", async () => {
  const a = await make("composition"), b = await make("composition", holding(a)), t = await make("template", { ...holding(b), body: { ...holding(b).body, exposed: [] } }), i = await make("composition", of(t));
  expect((await put(a, holding(a), 400)).error).toBe("a composition cannot be placed in itself");
  expect((await put(a, holding(b), 400)).error).toMatch(/holds this composition/);
  expect((await put(a, holding(i), 400)).error).toMatch(/holds this composition/);
  expect((await put(a, of(t), 400)).error).toMatch(/holds this composition/);
  const free = await make("composition");
  await put(i, of(t, { bar: { file: free } }, [free]));
  expect((await put(free, holding(i), 400)).error).toMatch(/holds this composition/);
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [b] }));
  expect((await put(a, holding(b), 400)).error).toMatch(/holds this composition/);
  // The same one twice on two ways is no circle.
  await put(await make("composition"), holding(a, i));
});

test("placed in a sketch beside its photo, on a board, and shown by a timeline's clip", async () => {
  const a = await make("composition"), photo = await addPhoto(u.token, project);
  const sketch = { body: { surface: { kind: "photo" }, objects: [obj("o", { kind: "file", file: a, view: [0, 0, 1, 1] })], comments: [] }, refs: [{ kind: "base", to: photo }, { kind: "placed", to: a }] };
  const s = await make("sketch", sketch);
  await make("board", { body: { surface: { color: null }, objects: [obj("o", { kind: "file", file: a })] }, refs: [{ kind: "placed", to: a }] });
  const clip = { id: "c", kind: "file", file: a, mid: [0, 0], at: 0, ms: 1000, x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 1 };
  await make("timeline", { body: { stage: { aspect: 1.5, color: 0 }, tracks: [{ id: "t", name: "Track 1", clips: [clip] }] }, refs: [{ kind: "clip", to: a }] });
  const { uses } = await ok<{ uses: { type: string }[] }>(api(u.token, "GET", `/api/files/${a}/uses`));
  expect(uses.map((x) => x.type).sort()).toEqual(["board", "sketch", "timeline"]);
  // Both gone for good: the composition leaves its place, the sketch still names its photo.
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [a, photo] }));
  await ok(api(u.token, "POST", "/api/files/purge", { ids: [a, photo] }));
  const f = (await put(s, sketch)).file;
  expect(f.body.objects![0].file).toBe(null);
  expect(f.refs.map((r) => [r.kind, r.missing])).toEqual([["base", true]]);
});

test("an instance whose template is gone for good says so; copies keep what they name", async () => {
  const t = await make("template"), i = await make("composition", of(t)), copy = uuid();
  const c = (await ok<{ file: F }>(api(u.token, "POST", `/api/files/${i}/duplicate`, { id: copy }), 201)).file;
  expect(c.body.of).toBe(t);
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [t] }));
  expect((await put(i, of(t))).file.refs[0].missing).toBe(true);
  await ok(api(u.token, "POST", "/api/files/purge", { ids: [t] }));
  expect((await put(i, of(t))).file).toMatchObject({ body: { of: null }, refs: [] });
});

test("both are edited under a lock and keep a picture", async () => {
  for (const type of ["composition", "template"]) {
    const id = await make(type);
    await ok(api(u.token, "POST", `/api/files/${id}/lock`, { holder: "window-one" }));
    await put(id, { name: "Car" }, 423);
    await ok(putRender(u.token, id, "thumbnail", png(), { "x-lock-holder": "window-one" }), 201);
    const { files } = await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=${type}`));
    expect(files.find((f) => f.id === id)?.rendered).toBe(true);
  }
});

test("lights (Flows): devices in a composition, slots in a template, an instance sets them; a copy keeps them, and nothing refers to a device", async () => {
  const light = { id: "key", name: "Key", model: "aputure-mc", x: 0.1, y: 0.1, rot: 0 }, device = uuid(), withLights = (lights: unknown[]) => ({ body: { objects: [obj("r")], ext: { flows: { lights } } } });
  const a = await make("composition", withLights([{ ...light, device }])), t = await make("template", { body: { ...withLights([light]).body, exposed: [] } });
  expect((await put(t, { body: { ...withLights([{ ...light, device }]).body, exposed: [] } }, 400)).error).toMatch(/slot/);
  expect((await put(a, withLights([{ ...light, model: "bmd-pocket-6k" }]), 400)).error).toMatch(/light model/);
  const i = await make("composition", { ...of(t), body: { of: t, values: {}, ext: { flows: { devices: { key: device } } } } });
  expect((await put(i, { ...of(t), body: { of: t, values: {}, ext: { flows: { lights: [light] } } } }, 400)).error).toMatch(/devices of its template's lights/);
  const copy = uuid();
  await ok(api(u.token, "POST", `/api/files/${a}/duplicate`, { id: copy }), 201);
  const got = (await ok<{ file: F & { body: { ext: unknown } } }>(api(u.token, "GET", `/api/files/${copy}`))).file;
  expect(got.body.ext).toEqual({ flows: { lights: [{ ...light, device }] } });
  expect(got.refs).toEqual([]);
});
