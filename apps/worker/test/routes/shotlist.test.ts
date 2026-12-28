// The shot list (docs/features/shot-list.md): its body, its shots in order and what its references may point at through the
// general file route, and the values of its entries through their own (#622): a mark never undoes an edit of the list, nor
// an edit a mark.
import { beforeAll, describe, expect, test } from "vitest";
import { api, newUser, ok, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => {
  u = await newUser();
  project = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}` }), 201);
});

type F = { id: string; updated_at: string | null; body: Record<string, unknown>; refs: { kind: string; to: string; data: Record<string, unknown> | null; missing: boolean }[] };
const put = (id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body), status);
const set = (id: string, changes: unknown, status = 200) => ok<{ file: F; missing: string[]; error: string }>(api(u.token, "POST", `/api/files/${id}/entries`, { changes }), status);
const shots = async (n: number) => { const ids = Array.from({ length: n }, uuid); for (const id of ids) await put(id, { type: "shot", project_id: project }, 201); return ids; };
const items = (f: F) => f.refs.filter((r) => r.kind === "item").map((r) => [r.to, r.data]);

describe("shot lists", () => {
  test("a new list is today; shots in order with their values, one location; saved again in another order", async () => {
    const list = uuid(), loc = uuid(), [a, b] = await shots(2);
    await put(loc, { type: "location", project_id: project }, 201);
    const made = (await put(list, { type: "shotlist", project_id: project }, 201)).file;
    expect(made.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const refs = [{ kind: "item", to: a, data: { state: "done" } }, { kind: "item", to: b }, { kind: "target", to: loc }];
    const f = (await put(list, { body: { date: "2026-12-22", notes: "Crane at 10" }, refs })).file;
    expect(f.body).toEqual({ date: "2026-12-22", notes: "Crane at 10" });
    expect(f.refs.map((r) => [r.kind, r.to, r.data])).toEqual([["item", a, { state: "done" }], ["item", b, null], ["target", loc, null]]);
    const again = (await put(list, { refs: [refs[1], refs[0], refs[2]] })).file;
    expect(again.refs.map((r) => r.to)).toEqual([b, a, loc]);
    expect(again.body.date).toBe("2026-12-22");
  });

  test("shots are shots and the location a location; a removed shot stays as missing", async () => {
    const list = uuid(), set = uuid(), gone = uuid(), [shot] = await shots(1);
    await put(set, { type: "set", project_id: project }, 201);
    await put(list, { type: "shotlist", project_id: project, body: { date: "2026-12-23" } }, 201);
    expect((await put(list, { refs: [{ kind: "item", to: set }] }, 400)).error).toMatch(/is a shot, not a set/);
    expect((await put(list, { refs: [{ kind: "target", to: shot }] }, 400)).error).toMatch(/is a location, not a shot/);
    expect((await put(list, { refs: [{ kind: "item", to: shot }, { kind: "item", to: shot }] }, 400)).error).toMatch(/once/);
    expect((await put(list, { refs: [{ kind: "item", to: shot, data: { done: true } }] }, 400)).error).toMatch(/no "done"/);
    expect((await put(list, { body: { date: "2026-13-01" } }, 400)).error).toMatch(/date/);
    const f = (await put(list, { refs: [{ kind: "item", to: shot }, { kind: "item", to: gone }] })).file;
    expect(f.refs.map((r) => r.missing)).toEqual([false, true]);
  });
});

describe("the values of a list's entries", () => {
  const blocks = [{ id: "am", name: "Morning", at: 0 }, { id: "meal", name: "Meal", at: 1, minutes: 45 }];
  async function made() {
    const list = uuid(), ids = await shots(3);
    await put(list, { type: "shotlist", project_id: project, body: { date: "2026-12-22", blocks }, refs: ids.map((to, i) => ({ kind: "item", to, data: i === 0 ? { minutes: 20 } : null })) }, 201);
    return { list, ids };
  }

  test("set on one or several at once, shots and blocks; what is not kept is not stored", async () => {
    const { list, ids: [a, b, c] } = await made();
    const f = (await set(list, [{ entries: [a, "block:meal"], values: { state: "done" } }, { entries: [b], values: { state: "skipped", minutes: 15 } }])).file;
    expect(items(f)).toEqual([[a, { minutes: 20, state: "done" }], [b, { state: "skipped", minutes: 15 }], [c, null]]);
    expect(f.body.blocks).toEqual([blocks[0], { ...blocks[1], state: "done" }]);
    const back = (await set(list, [{ entries: [a, b, "block:meal"], values: { state: "left", minutes: null } }])).file;
    expect(items(back)).toEqual([[a, null], [b, null], [c, null]]);
    expect(back.body.blocks).toEqual([blocks[0], { id: "meal", name: "Meal", at: 1 }]);
    expect(back.updated_at).not.toBe(null);
  });

  test("an entry that is gone is named and does not stop the others", async () => {
    const { list, ids: [a] } = await made(), gone = uuid();
    const r = await set(list, [{ entries: [gone, a, "block:none"], values: { state: "done" } }]);
    expect(r.missing).toEqual([gone, "block:none"]);
    expect(items(r.file)[0]).toEqual([a, { minutes: 20, state: "done" }]);
  });

  test("a save of the list that does not know of a mark leaves it, and takes the values of new entries", async () => {
    const { list, ids: [a, b, c] } = await made(), [d] = await shots(1);
    await set(list, [{ entries: [a, "block:meal"], values: { state: "done" } }, { entries: [b], values: { minutes: 30 } }]);
    // Another client reorders, renames a block, removes a shot and adds one, with everything as it was before the marks.
    const f = (await put(list, {
      body: { date: "2026-12-24", blocks: [{ id: "meal", name: "Lunch", at: 0, minutes: 45 }, { id: "new", name: "Pause", at: 2, minutes: 5, state: "done" }] },
      refs: [{ kind: "item", to: b }, { kind: "item", to: a, data: { minutes: 20 } }, { kind: "item", to: d, data: { state: "skipped" } }],
    })).file;
    expect(items(f)).toEqual([[b, { minutes: 30 }], [a, { minutes: 20, state: "done" }], [d, { state: "skipped" }]]);
    expect(f.body).toEqual({ date: "2026-12-24", blocks: [{ id: "meal", name: "Lunch", at: 0, minutes: 45, state: "done" }, { id: "new", name: "Pause", at: 2, minutes: 5, state: "done" }] });
    // A shot that left the list comes back as it is sent.
    expect(items((await put(list, { refs: [{ kind: "item", to: c, data: { minutes: 5 } }], body: { date: "2026-12-24" } })).file)).toEqual([[c, { minutes: 5 }]]);
  });

  test("a save of the body alone, or of the references alone, keeps every value too", async () => {
    const { list, ids: [a, b, c] } = await made();
    await set(list, [{ entries: [a, "block:am"], values: { state: "done" } }]);
    const f = (await put(list, { body: { date: "2026-12-25", blocks } })).file;
    expect(items(f)[0]).toEqual([a, { minutes: 20, state: "done" }]);
    expect(f.body.blocks).toEqual([{ ...blocks[0], state: "done" }, blocks[1]]);
    const g = (await put(list, { refs: [c, b, a].map((to) => ({ kind: "item", to })) })).file;
    expect(items(g)).toEqual([[c, null], [b, null], [a, { minutes: 20, state: "done" }]]);
    expect(g.body.blocks).toEqual(f.body.blocks);
  });

  test("what is wrong is refused and changes nothing", async () => {
    const { list, ids: [a] } = await made();
    expect((await set(list, [{ entries: ["block:meal"], values: { state: "skipped" } }], 400)).error).toMatch(/state of a block/);
    expect((await set(list, [{ entries: [a], values: { minutes: 721 } }], 400)).error).toMatch(/0 to 720/);
    expect((await set(list, [{ entries: [a], values: { state: "done" } }, { entries: [a], values: { done: true } }], 400)).error).toMatch(/no "done"/);
    expect((await set(list, [], 400)).error).toMatch(/changes/);
    expect((await set(list, [{ entries: ["nope"], values: {} }], 400)).error).toBeTruthy();
    expect((await set(a, [{ entries: [list], values: { state: "done" } }], 400)).error).toMatch(/no entries with values/);
    expect(items((await ok<{ file: F }>(api(u.token, "GET", `/api/files/${list}`))).file)[0]).toEqual([a, { minutes: 20 }]);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [list] }));
    await set(list, [{ entries: [a], values: { state: "done" } }], 409);
  });

  test("a copy has the values of its entries", async () => {
    const { list, ids: [a] } = await made(), copy = uuid();
    await set(list, [{ entries: [a], values: { state: "skipped" } }]);
    const f = (await ok<{ file: F }>(api(u.token, "POST", `/api/files/${list}/duplicate`, { id: copy }), 201)).file;
    expect(items(f)[0]).toEqual([a, { minutes: 20, state: "skipped" }]);
  });
});
