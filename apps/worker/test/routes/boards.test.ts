/** Boards (#610, #576): files placed by reference, what is gone for good, the lock and the picture of a board, copies. */
import { beforeAll, expect, test } from "vitest";
import { addPhoto, api, newUser, ok, png, putRender, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => { u = await newUser(); });

async function newProject() { const id = uuid(); await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return (project = id); }
interface F { id: string; body: { objects: { id: string; file?: string | null }[] }; refs: { kind: string; to: string; missing: boolean }[]; rendered?: boolean; rendered_at?: string }
const put = (id: string, body: unknown, status: number | number[] = [200, 201], headers: Record<string, string> = {}) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body, headers), status);
const get = async (id: string) => (await ok<{ file: F }>(api(u.token, "GET", `/api/files/${id}`))).file;
const placed = (id: string, file: string | null) => ({ id, kind: "file", name: "", file, x: 0, y: 0, w: 0.32, h: 0.27, stroke: 0, width: 0, opacity: 1, visible: true, locked: false });
const saved = (...files: string[]) => ({ body: { surface: { color: null }, objects: files.map((f, i) => placed(`o${i}`, f)) }, refs: [...new Set(files)].map((to) => ({ kind: "placed", to })) });

test("a board holds files by reference, each once; it is found where they are used", async () => {
  await newProject();
  const b = uuid(), photo = await addPhoto(u.token, project), shot = uuid();
  await put(shot, { type: "shot", project_id: project }, 201);
  expect((await put(b, { type: "board", project_id: project }, 201)).file.body).toEqual({ surface: { color: null }, objects: [] });
  const f = (await put(b, saved(photo, shot, photo))).file;
  expect(f.refs.map((r) => [r.kind, r.to, r.missing])).toEqual([["placed", photo, false], ["placed", shot, false]]);
  const { uses } = await ok<{ uses: { id: string; kind: string }[] }>(api(u.token, "GET", `/api/files/${photo}/uses`));
  expect(uses).toEqual([expect.objectContaining({ id: b, kind: "placed" })]);
  expect((await put(b, { ...saved(photo), refs: [] }, 400)).error).toMatch(/references are the board's files/);
});

test("no board, collection or folder is placed on a board", async () => {
  await newProject();
  const b = uuid();
  await put(b, { type: "board", project_id: project }, 201);
  for (const type of ["board", "collection", "folder"]) {
    const other = uuid();
    await put(other, { type, project_id: project }, 201);
    expect((await put(b, saved(other), 400)).error).toMatch(/a placed of a board is a photo or/);
  }
  expect((await put(b, saved(b), 400)).error).toMatch(/not a board/);
});

test("a binned file stays on the board as missing; one gone for good, or of another project, is let go", async () => {
  const elsewhere = await addPhoto(u.token, await newProject());
  await newProject();
  const b = uuid(), photo = await addPhoto(u.token, project), stays = await addPhoto(u.token, project);
  await put(b, { type: "board", project_id: project, ...saved(photo, stays) }, 201);
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [photo] }));
  let f = (await put(b, saved(photo, stays))).file;
  expect(f.refs.map((r) => r.missing)).toEqual([true, false]);
  await ok(api(u.token, "POST", "/api/files/purge", { ids: [photo] }));
  expect((await get(b)).refs[0].missing).toBe(true);
  // A client that has not heard of it saves as before.
  f = (await put(b, saved(photo, stays, elsewhere))).file;
  expect(f.body.objects.map((o) => o.file)).toEqual([null, stays, null]);
  expect(f.refs.map((r) => r.to)).toEqual([stays]);
});

test("an area refers to the file it stands for; it is let go like a placed one", async () => {
  await newProject();
  const b = uuid(), shot = uuid(), photo = await addPhoto(u.token, project);
  await put(shot, { type: "shot", project_id: project, refs: [{ kind: "content", to: photo }] }, 201);
  const area = { ...placed("a", null), kind: "area", name: "Area", file: undefined, link: { kind: "content", file: shot } };
  const body = { surface: { color: null }, objects: [area, placed("p", photo)] }, refs = [{ kind: "placed", to: photo }, { kind: "target", to: shot }];
  await put(b, { type: "board", project_id: project, body, refs }, 201);
  expect((await ok<{ uses: { id: string; kind: string }[] }>(api(u.token, "GET", `/api/files/${shot}/uses`))).uses).toEqual([expect.objectContaining({ id: b, kind: "target" })]);
  expect((await put(b, { body: { ...body, objects: [{ ...area, link: { kind: "content" } }] }, refs: [] }, 400)).error).toMatch(/an area adds/);
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [shot] }));
  expect((await put(b, { body, refs })).file.refs[1].missing).toBe(true);
  await ok(api(u.token, "POST", "/api/files/purge", { ids: [shot] }));
  const f = (await put(b, { body, refs })).file as F & { body: { objects: { link?: unknown }[] } };
  expect(f.body.objects[0].link).toEqual({ kind: "content", file: null });
  expect(f.refs.map((r) => r.to)).toEqual([photo]);
});

test("an image pasted on a board is a photo made inside it: in no list, copied and binned with it, released on its own", async () => {
  await newProject();
  const b = uuid(), photo = uuid(), copy = uuid();
  await put(b, { type: "board", project_id: project }, 201);
  const add = (id: string, internal_of: string) => ok<{ file: { internal_of: string | null; container: string | null } }>(api(u.token, "PUT", `/api/photos/${id}`, { project_id: project, origin: "import", media_type: "image/png", width: 40, height: 30, name: "Pasted image 1", internal_of }), 201);
  expect((await add(photo, b)).file.internal_of).toBe(b);
  const listed = async () => (await ok<{ files: { id: string }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=photo`))).files.map((f) => f.id);
  expect(await listed()).toEqual([]);
  await put(b, saved(photo));
  await ok(api(u.token, "POST", `/api/files/${b}/duplicate`, { id: copy }), 201);
  expect((await get(copy)).refs[0].to).not.toBe(photo);
  await ok(api(u.token, "POST", `/api/files/${photo}/release`, { container: null }));
  expect(await listed()).toEqual([photo]);
  // The board is gone: the photo is kept, as one of the project.
  await ok(api(u.token, "POST", "/api/files/bin", { ids: [b] }));
  expect((await add(uuid(), b)).file.internal_of).toBe(null);
});

test("one editor at a time, and a picture of its own that is copied with it", async () => {
  await newProject();
  const b = uuid(), copy = uuid(), folder = uuid();
  await put(b, { type: "board", project_id: project }, 201);
  await put(folder, { type: "folder", project_id: project }, 201);
  expect((await get(b)).rendered).toBe(false);
  expect((await get(b)).rendered_at).toBeUndefined();
  await ok(api(u.token, "POST", `/api/files/${b}/lock`, { holder: "window-aaaa" }));
  await put(b, { name: "Mine" }, 423, { "x-lock-holder": "window-bbbb" });
  expect((await putRender(u.token, b, "thumbnail", png(), { "x-lock-holder": "window-bbbb" })).status).toBe(423);
  await ok(putRender(u.token, b, "thumbnail", png(), { "x-lock-holder": "window-aaaa" }));
  expect((await get(b)).rendered).toBe(true);
  expect(Date.parse((await get(b)).rendered_at!)).toBeGreaterThan(0);
  await ok(api(u.token, "POST", `/api/files/${b}/duplicate`, { id: copy }), 201);
  expect((await api(u.token, "GET", `/api/files/${copy}/render?size=thumbnail`)).status).toBe(200);
  expect((await putRender(u.token, folder, "thumbnail", png())).status).toBe(400);
});
