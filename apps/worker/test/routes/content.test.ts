/**
 * The content of a file and its folders (#774): what a breakdown makes has a content too; folders in it are made, filled,
 * moved, copied, binned and turned into folders of the project, and nothing of it moves a file in Files.
 */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vitest";
import type { ContentOp } from "@openclapper/model";
import worker from "../../src/index.ts";
import { addPhoto, api, newUser, ok, uuid, type User } from "./helpers.ts";

interface F { id: string; name: string; type: string; container: string | null; internal_of: string | null; deleted_at: string | null; updated_at: string | null; refs: { kind: string; to: string; missing: boolean }[]; error: string }
let u: User, project: string;
beforeAll(async () => { u = await newUser(); });
const put = (id: string, body: unknown, status: number | number[] = [200, 201], headers: Record<string, string> = {}) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body, headers), status);
const get = async (id: string) => (await ok<{ file: F }>(api(u.token, "GET", `/api/files/${id}`))).file;
const post = <T = { error: string }>(path: string, body: unknown, status: number | number[] = [200, 201], headers: Record<string, string> = {}) => ok<T & { error: string }>(api(u.token, "POST", path, body, headers), status);
const change = (id: string, ops: ContentOp[], status: number | number[] = 200, headers: Record<string, string> = {}) => post<{ files: F[] }>(`/api/files/${id}/content`, { ops }, status, headers);
const listed = async (id: string) => (await get(id)).refs.map((r) => r.to);
const all = async (q = "") => (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&refs=1&internal=1${q}`))).files;

/** A prop with a photo and a folder “Ideas”, that one with a photo and a folder “Shapes”. */
async function lantern() {
  project = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}` }), 201);
  const w = { prop: uuid(), ideas: uuid(), shapes: uuid(), a: await addPhoto(u.token, project), b: await addPhoto(u.token, project), c: await addPhoto(u.token, project) };
  await put(w.prop, { type: "prop", project_id: project, name: "Lantern" }, 201);
  await change(w.prop, [{ op: "folder", to: w.prop, id: w.ideas, name: "Ideas" }, { op: "folder", to: w.ideas, id: w.shapes, name: "Shapes" }, { op: "add", to: w.ideas, files: [w.a] }, { op: "add", to: w.shapes, files: [w.b] }, { op: "add", to: w.prop, files: [w.a] }]);
  return w;
}

describe("folders in a content", () => {
  test("they hold links in an order; the files stay where they lie, and the folder is in no list of the project's", async () => {
    const w = await lantern(), photos = (await get(w.a)).container;
    expect([await listed(w.prop), await listed(w.ideas), await listed(w.shapes)]).toEqual([[w.ideas, w.a], [w.shapes, w.a], [w.b]]);
    expect([(await get(w.ideas)).internal_of, (await get(w.shapes)).internal_of]).toEqual([w.prop, w.ideas]);
    const r = await change(w.prop, [{ op: "move", from: w.shapes, to: w.prop, files: [w.b], before: w.a }, { op: "add", to: w.shapes, files: [w.c, w.c] }]);
    expect(r.files.map((f) => f.id).sort()).toEqual([w.prop, w.shapes].sort());
    expect([await listed(w.prop), await listed(w.shapes)]).toEqual([[w.ideas, w.b, w.a], [w.c]]);
    expect((await get(w.a)).container).toBe(photos);
    const plain = (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&q=ideas`))).files;
    expect(plain).toEqual([]);
    expect((await ok<{ uses: { id: string; kind: string }[] }>(api(u.token, "GET", `/api/files/${w.c}/uses`))).uses.map((x) => x.id)).toEqual([w.shapes]);
    // Sent again nothing changes, and nobody is told.
    const before = (await get(w.prop)).updated_at;
    expect((await change(w.prop, [{ op: "folder", to: w.prop, id: w.ideas, name: "Ideas" }, { op: "add", to: w.prop, files: [w.a] }])).files).toEqual([]);
    expect((await get(w.prop)).updated_at).toBe(before);
  });

  test("what does not go is refused as a whole", async () => {
    const w = await lantern(), shot = uuid(), board = uuid();
    await put(shot, { type: "shot", project_id: project }, 201);
    await put(board, { type: "board", project_id: project }, 201);
    expect((await change(w.prop, [{ op: "add", to: w.prop, files: [w.c] }, { op: "move", from: w.prop, to: w.shapes, files: [w.ideas] }], 400)).error).toMatch(/inside itself/);
    expect(await listed(w.prop)).toEqual([w.ideas, w.a]);
    await change(w.prop, [{ op: "add", to: w.shapes, files: [board] }]);
    expect((await change(shot, [{ op: "move", from: w.prop, to: shot, files: [w.ideas] }], 400)).error).toMatch(/a shot does not take a board/);
    expect((await change(w.a, [{ op: "add", to: w.prop, files: [w.c] }], 400)).error).toMatch(/a photo has no content/);
    expect((await change(w.prop, [{ op: "go" } as unknown as ContentOp], 400)).error).toMatch(/op is/);
    expect((await change(w.prop, [{ op: "folder", to: w.prop, id: shot, name: "x" }], [200])).files).toEqual([]);
    await put(uuid(), { type: "content-folder", project_id: project, name: "Alone" }, 400);
    expect((await post(`/api/files/${w.ideas}/release`, {}, 400)).error).toMatch(/lives inside/);
    await put(w.ideas, { container: w.a }, 400);
  });

  test("a whole save of the list neither loses a folder nor takes another content's", async () => {
    const w = await lantern(), other = uuid(), refs = (...ids: string[]) => ids.map((to) => ({ kind: "content", to }));
    await put(w.prop, { refs: refs(w.c, w.a) });
    expect(await listed(w.prop)).toEqual([w.ideas, w.c, w.a]);
    await put(other, { type: "prop", project_id: project, refs: refs(w.ideas, w.b) }, 201);
    expect(await listed(other)).toEqual([w.b]);
    // Made with the file route it is listed at once (the phone's outbox makes files this way).
    const made = uuid();
    await put(made, { type: "content-folder", project_id: project, internal_of: w.shapes, name: "Light" }, 201);
    await put(made, { type: "content-folder", project_id: project, internal_of: w.shapes, name: "Light" }, 200);
    expect(await listed(w.shapes)).toEqual([w.b, made]);
    await put(made, { name: "Dark" });
    expect((await get(made)).name).toBe("Dark");
  });

  test("two people at once: both changes are there", async () => {
    const w = await lantern(), ids = Array.from({ length: 6 }, () => uuid());
    await Promise.all(ids.map((id) => change(w.prop, [{ op: "add", to: w.ideas, files: [id] }])));
    expect((await listed(w.ideas)).slice(2).sort()).toEqual([...ids].sort());
    // An order made from an older list keeps what came in since.
    await change(w.prop, [{ op: "order", of: w.ideas, was: [w.shapes, w.a], list: [w.a, w.shapes] }]);
    const now = await listed(w.ideas);
    expect(now.length).toBe(8);
    expect(now.indexOf(w.a)).toBeLessThan(now.indexOf(w.shapes));
  });

  /** A save of the whole file during which `meanwhile` happens: after the server has read the file, before it writes. */
  async function saveWhile(id: string, body: unknown, meanwhile: () => Promise<unknown>): Promise<F> {
    // The write of the file itself is the batch after its UPDATE was prepared; the session may be written before it.
    let writing = false, writes = 0;
    const DB = new Proxy(env.DB, {
      get(db, key) {
        if (key === "prepare") return (sql: string) => { if (sql.startsWith("UPDATE files SET name = ")) writing = true; return db.prepare(sql); };
        if (key === "batch") return async (stmts: D1PreparedStatement[]) => { if (writing && !writes++) await meanwhile(); return db.batch(stmts); };
        const v = Reflect.get(db, key) as unknown;
        return typeof v === "function" ? v.bind(db) : v;
      },
    });
    const ctx = createExecutionContext();
    const res = await worker.fetch(new Request(`http://openclapper.test/api/files/${id}`, { method: "PUT", headers: { Authorization: `Bearer ${u.token}`, "content-type": "application/json" }, body: JSON.stringify(body) }), { ...env, DB }, ctx);
    await waitOnExecutionContext(ctx);
    expect(writes).toBeGreaterThan(0);
    return (await ok<{ file: F }>(res, 200)).file;
  }
  const refs = (...ids: string[]) => ids.map((to) => ({ kind: "content", to }));

  test("a change of the content while the whole file is saved: both are there", async () => {
    const w = await lantern(), dark = uuid();
    await change(w.prop, [{ op: "add", to: w.prop, files: [w.b] }]);
    // The save takes b out and turns the order; meanwhile a photo and a folder come in and a goes.
    const saved = await saveWhile(w.prop, { name: "Lamp", refs: refs(w.a, w.ideas) }, () =>
      change(w.prop, [{ op: "add", to: w.prop, files: [w.c] }, { op: "folder", to: w.prop, id: dark, name: "Dark" }, { op: "remove", from: w.prop, files: [w.a] }]));
    expect(saved.name).toBe("Lamp");
    expect(saved.refs.map((r) => r.to).sort()).toEqual([w.ideas, w.c, dark].sort());
    expect(await listed(w.prop)).toEqual(saved.refs.map((r) => r.to));
  });

  test("a folder that leaves the content while the whole file is saved is in one content only", async () => {
    const w = await lantern(), crate = uuid();
    await put(crate, { type: "prop", project_id: project, name: "Crate" }, 201);
    await saveWhile(w.prop, { refs: refs(w.a, w.ideas) }, () => change(w.prop, [{ op: "move", from: w.prop, to: crate, files: [w.ideas] }]));
    expect([await listed(w.prop), await listed(crate), (await get(w.ideas)).internal_of]).toEqual([[w.a], [w.ideas], crate]);
  });

  test("twenty at once: every change is there, every copy of a folder too, each with a name of its own", async () => {
    const w = await lantern(), ids = Array.from({ length: 20 }, () => uuid()), copies = Array.from({ length: 20 }, () => uuid());
    await Promise.all(ids.map((id) => change(w.prop, [{ op: "add", to: w.ideas, files: [id] }])));
    expect((await listed(w.ideas)).slice(2).sort()).toEqual([...ids].sort());
    await Promise.all(copies.map((id) => post(`/api/files/${w.shapes}/duplicate`, { id }, 201)));
    const now = await listed(w.ideas);
    expect(now.length).toBe(42);
    expect(now.filter((id) => copies.includes(id)).sort()).toEqual([...copies].sort());
    expect(new Set((await all()).filter((f) => copies.includes(f.id)).map((f) => f.name)).size).toBe(20);
  });

  test("deleted it goes with its folders, its files stay; Undo brings it back in its place; purged it leaves nothing behind", async () => {
    const w = await lantern();
    await post("/api/files/bin", { ids: [w.ideas] });
    expect([(await get(w.shapes)).deleted_at, (await get(w.a)).deleted_at].map((x) => !!x)).toEqual([true, false]);
    expect(await listed(w.prop), "in the bin it is no file to miss").toEqual([w.a]);
    await post("/api/files/restore", { ids: [w.ideas] });
    expect([await listed(w.prop), !!(await get(w.shapes)).deleted_at]).toEqual([[w.ideas, w.a], false]);
    await post("/api/files/bin", { ids: [w.ideas] });
    // A client that never saw it in the bin saves the list without it; restored it is where it was, behind what it stood behind.
    await put(w.prop, { refs: [{ kind: "content", to: w.a }] });
    await change(w.prop, [{ op: "order", of: w.prop, was: [w.a], list: [w.c, w.a] }]);
    await post("/api/files/restore", { ids: [w.ideas] });
    expect(await listed(w.prop)).toEqual([w.ideas, w.c, w.a]);
    await post("/api/files/bin", { ids: [w.ideas] });
    await post("/api/files/purge", { ids: [w.ideas] });
    expect(await listed(w.prop)).toEqual([w.c, w.a]);
    await ok(api(u.token, "GET", `/api/files/${w.shapes}`), 404);
  });

  test("the folders go to the bin and come back with the file, and a copy of it has its own", async () => {
    const w = await lantern(), copy = uuid();
    await post(`/api/files/${w.prop}/duplicate`, { id: copy });
    const files = await all(), ideas = files.find((f) => f.internal_of === copy)!, shapes = files.find((f) => f.internal_of === ideas.id)!;
    expect([await listed(copy), await listed(ideas.id), await listed(shapes.id)]).toEqual([[ideas.id, w.a], [shapes.id, w.a], [w.b]]);
    await post("/api/files/bin", { ids: [w.prop] });
    expect((await all()).filter((f) => f.type === "content-folder").map((f) => f.id).sort()).toEqual([ideas.id, shapes.id].sort());
    await change(w.prop, [{ op: "add", to: w.ideas, files: [w.c] }], 409);
    await post("/api/files/restore", { ids: [w.prop] });
    expect(await listed(w.ideas)).toEqual([w.shapes, w.a]);
  });

  test("moved to another prop, and copied into one", async () => {
    const w = await lantern(), crate = uuid(), copy = uuid();
    await put(crate, { type: "prop", project_id: project, name: "Crate" }, 201);
    await post(`/api/files/${w.ideas}/duplicate`, { id: copy, into: crate });
    const made = await get(copy);
    expect([made.name, made.internal_of, await listed(crate)]).toEqual(["Ideas copy", crate, [copy]]);
    expect(made.refs[0].to).not.toBe(w.shapes);
    await change(w.prop, [{ op: "move", from: w.prop, to: crate, files: [w.ideas], before: copy }]);
    expect([await listed(w.prop), await listed(crate), (await get(w.ideas)).internal_of]).toEqual([[w.a], [w.ideas, copy], crate]);
    // Beside itself.
    const beside = uuid();
    await post(`/api/files/${w.shapes}/duplicate`, { id: beside });
    expect(await listed(w.ideas)).toEqual([w.shapes, beside, w.a]);
  });

  test("onto the project it becomes a folder of shortcuts: moved it leaves the content, copied it stays", async () => {
    const w = await lantern(), art = uuid(), copy = uuid(), moved = uuid();
    await put(art, { type: "folder", project_id: project, name: "Art" }, 201);
    await change(w.prop, [{ op: "add", to: w.ideas, files: [uuid()] }]);
    const r = await post<{ file: F; folders: number; shortcuts: number }>(`/api/files/${w.ideas}/to-folder`, { id: copy, container: art, keep: true }, 201);
    expect([r.file.name, r.file.type, r.file.container, r.folders, r.shortcuts]).toEqual(["Ideas", "folder", art, 2, 2]);
    const files = await all(), inside = files.filter((f) => f.container === copy), shapes = inside.find((f) => f.type === "folder")!;
    expect([inside.find((f) => f.type === "shortcut")!.refs[0].to, shapes.name, files.find((f) => f.container === shapes.id)!.refs[0].to]).toEqual([w.a, "Shapes", w.b]);
    expect(await listed(w.prop)).toEqual([w.ideas, w.a]);
    await post(`/api/files/${w.ideas}/to-folder`, { id: moved, container: null }, 201);
    await post(`/api/files/${w.ideas}/to-folder`, { id: moved, container: null }, 200);
    expect((await get(w.ideas)).deleted_at).toBeTruthy();
    expect((await get(w.shapes)).deleted_at).toBeTruthy();
    await post("/api/files/restore", { ids: [w.ideas] });
    expect(await listed(w.prop)).toEqual([w.ideas, w.a]);
    expect((await post(`/api/files/${w.prop}/to-folder`, { id: uuid() }, 400)).error).toMatch(/only a folder of a content/);
  });

  test("a shot's folders are edited under its lock, and its watchers hear of them", async () => {
    const w = await lantern(), shot = uuid(), takes = uuid(), deep = uuid(), mine = { "x-lock-holder": "wholder00001" };
    await put(shot, { type: "shot", project_id: project }, 201);
    await change(shot, [{ op: "folder", to: shot, id: takes, name: "Takes" }, { op: "folder", to: takes, id: deep, name: "Wide" }]);
    const before = (await get(shot)).updated_at!;
    await ok(api(u.token, "POST", `/api/files/${shot}/lock`, { holder: "wholder00001" }));
    await change(shot, [{ op: "add", to: deep, files: [w.a] }], 423);
    await put(deep, { name: "Close" }, 423);
    await put(uuid(), { type: "content-folder", project_id: project, internal_of: deep, name: "x" }, 423);
    await change(shot, [{ op: "add", to: deep, files: [w.a] }], 200, mine);
    await put(deep, { name: "Close" }, 200, mine);
    expect((await get(shot)).updated_at! > before).toBe(true);
    // Somebody else may neither delete it nor take it out while it is edited.
    await env.DB.prepare("UPDATE files SET lock_by = ?2 WHERE id = ?1").bind(shot, (await newUser()).id).run();
    await post("/api/files/bin", { ids: [deep] }, 423);
    await post(`/api/files/${takes}/to-folder`, { id: uuid(), container: null }, 423);
  });

  test("another project's folder is not there: nothing of it is moved or shown", async () => {
    const theirs = await lantern(), mine = await lantern();
    expect((await change(mine.prop, [{ op: "move", from: theirs.prop, to: mine.prop, files: [theirs.ideas] }])).files).toEqual([]);
    await post(`/api/files/${mine.ideas}/duplicate`, { id: uuid(), into: theirs.prop }, 400);
    expect(await listed(theirs.prop)).toEqual([theirs.ideas, theirs.a]);
  });

  test("a picture pasted onto a board is linked and goes with the board", async () => {
    const w = await lantern(), board = uuid(), pic = uuid();
    await put(board, { type: "board", project_id: project }, 201);
    await addPhoto(u.token, project, pic, { internal_of: board });
    await change(w.prop, [{ op: "add", to: w.ideas, files: [pic] }]);
    await post("/api/files/bin", { ids: [board] });
    expect((await get(w.ideas)).refs.map((r) => [r.to, r.missing])).toEqual([[w.shapes, false], [w.a, false], [pic, true]]);
  });
});
