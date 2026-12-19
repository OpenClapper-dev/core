// INTERIM (#617): the shot list through the general file route: its body, its shots in order with their ticks,
// its one location, and what its references may point at.
import { beforeAll, describe, expect, test } from "vitest";
import { api, newUser, ok, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => {
  u = await newUser();
  project = uuid();
  await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}` }), 201);
});

type F = { id: string; body: Record<string, unknown>; refs: { kind: string; to: string; data: Record<string, unknown> | null; missing: boolean }[] };
const put = (id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body), status);

describe("shot lists", () => {
  test("a new list is today; shots in order with their ticks, one location; saved again in another order", async () => {
    const list = uuid(), a = uuid(), b = uuid(), loc = uuid();
    await put(a, { type: "shot", project_id: project }, 201);
    await put(b, { type: "shot", project_id: project }, 201);
    await put(loc, { type: "location", project_id: project }, 201);
    const made = (await put(list, { type: "shotlist", project_id: project }, 201)).file;
    expect(made.body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const refs = [{ kind: "item", to: a, data: { done: true } }, { kind: "item", to: b }, { kind: "target", to: loc }];
    const f = (await put(list, { body: { date: "2026-12-22", notes: "Crane at 10" }, refs })).file;
    expect(f.body).toEqual({ date: "2026-12-22", notes: "Crane at 10" });
    expect(f.refs.map((r) => [r.kind, r.to, r.data])).toEqual([["item", a, { done: true }], ["item", b, null], ["target", loc, null]]);
    const again = (await put(list, { refs: [refs[1], refs[0], refs[2]] })).file;
    expect(again.refs.map((r) => r.to)).toEqual([b, a, loc]);
    expect(again.body.date).toBe("2026-12-22");
  });

  test("shots are shots and the location a location; a removed shot stays as missing", async () => {
    const list = uuid(), shot = uuid(), set = uuid(), gone = uuid();
    await put(shot, { type: "shot", project_id: project }, 201);
    await put(set, { type: "set", project_id: project }, 201);
    await put(list, { type: "shotlist", project_id: project, body: { date: "2026-12-23" } }, 201);
    expect((await put(list, { refs: [{ kind: "item", to: set }] }, 400)).error).toMatch(/is a shot, not a set/);
    expect((await put(list, { refs: [{ kind: "target", to: shot }] }, 400)).error).toMatch(/is a location, not a shot/);
    expect((await put(list, { refs: [{ kind: "item", to: shot }, { kind: "item", to: shot }] }, 400)).error).toMatch(/once/);
    expect((await put(list, { body: { date: "2026-13-01" } }, 400)).error).toMatch(/date/);
    const f = (await put(list, { refs: [{ kind: "item", to: shot }, { kind: "item", to: gone }] })).file;
    expect(f.refs.map((r) => r.missing)).toEqual([false, true]);
  });
});
