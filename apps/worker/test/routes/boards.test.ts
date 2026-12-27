/** Boards (#610, #576): files placed by reference, what is gone for good, the lock and the picture of a board, copies. */
import { beforeAll, expect, test } from "vitest";
import { addPhoto, api, newUser, ok, png, putRender, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => { u = await newUser(); });

async function newProject() { const id = uuid(); await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return (project = id); }
interface F { id: string; body: { objects: { id: string; file?: string | null }[] }; refs: { kind: string; to: string; missing: boolean }[]; rendered?: boolean }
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

test("one editor at a time, and a picture of its own that is copied with it", async () => {
  await newProject();
  const b = uuid(), copy = uuid(), folder = uuid();
  await put(b, { type: "board", project_id: project }, 201);
  await put(folder, { type: "folder", project_id: project }, 201);
  expect((await get(b)).rendered).toBe(false);
  await ok(api(u.token, "POST", `/api/files/${b}/lock`, { holder: "window-aaaa" }));
  await put(b, { name: "Mine" }, 423, { "x-lock-holder": "window-bbbb" });
  expect((await putRender(u.token, b, "thumbnail", png(), { "x-lock-holder": "window-bbbb" })).status).toBe(423);
  await ok(putRender(u.token, b, "thumbnail", png(), { "x-lock-holder": "window-aaaa" }));
  expect((await get(b)).rendered).toBe(true);
  await ok(api(u.token, "POST", `/api/files/${b}/duplicate`, { id: copy }), 201);
  expect((await api(u.token, "GET", `/api/files/${copy}/render?size=thumbnail`)).status).toBe(200);
  expect((await putRender(u.token, folder, "thumbnail", png())).status).toBe(400);
});
