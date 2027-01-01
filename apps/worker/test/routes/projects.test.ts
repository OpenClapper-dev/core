/**
 * A project's description and picture (#426, second round): the description goes with the project; the picture is
 * an image of its own (not a file of the project), JPEG, PNG or WebP, at most 5 MB and 4 megapixels.
 */
import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vitest";
import { api, newUser, ok, uuid, type User } from "./helpers.ts";

let u: User, other: User;
beforeAll(async () => { u = await newUser(); other = await newUser(); });

/** A PNG header that says it is w × h (the server reads the size from the header, never decodes). */
const pngOf = (w: number, h: number) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};
const putPicture = (token: string, id: string, bytes: Uint8Array) =>
  exports.default.fetch(new Request(`http://localhost/api/projects/${id}/picture`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "content-type": "application/octet-stream" }, body: bytes }));

describe("a project's description and picture", () => {
  test("the description is saved and kept; the picture is checked, read back, refused to others, and removed", async () => {
    const id = uuid();
    const made = await ok<{ project: { description: string; picture_at: string | null } }>(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}`, description: "Night train, two weeks in March" }), 201);
    expect(made.project).toMatchObject({ description: "Night train, two weeks in March", picture_at: null });
    const renamed = await ok<{ project: { description: string } }>(api(u.token, "PUT", `/api/projects/${id}`, { name: `Q ${id}` }));
    // A save of something else leaves the name as somebody made it meanwhile (#775); a new project needs one.
    expect(await ok(api(u.token, "PUT", `/api/projects/${id}`, { live: "gradual" }))).toMatchObject({ project: { name: `Q ${id}`, live: "gradual" } });
    await ok(api(u.token, "PUT", `/api/projects/${uuid()}`, { live: "gradual" }), 400);
    expect(renamed.project.description).toBe("Night train, two weeks in March");
    await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `Q ${id}`, description: "x".repeat(2001) }), 400);

    expect((await putPicture(u.token, id, pngOf(2100, 2100))).status).toBe(413);
    expect((await putPicture(u.token, id, new TextEncoder().encode("not an image"))).status).toBe(415);
    const set = await putPicture(u.token, id, pngOf(2000, 1500));
    expect(set.status).toBe(200);
    expect(((await set.json()) as { project: { picture_at: string | null } }).project.picture_at).toBeTruthy();
    const got = await api(u.token, "GET", `/api/projects/${id}/picture`);
    expect(got.status).toBe(200);
    expect(got.headers.get("content-type")).toBe("image/png");
    expect((await api(other.token, "GET", `/api/projects/${id}/picture`)).status).toBe(404);
    expect([403, 404]).toContain((await putPicture(other.token, id, pngOf(10, 10))).status);
    await ok(api(u.token, "DELETE", `/api/projects/${id}/picture`));
    expect((await api(u.token, "GET", `/api/projects/${id}/picture`)).status).toBe(404);
  });
});

describe("a root's live room (#426)", () => {
  test("a watcher of a project hears every write that changed its files; another workspace cannot watch", async () => {
    const id = uuid();
    await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `L ${id}` }), 201);
    const watch = (token: string) => api(token, "GET", `/api/live/root?project_id=${id}`, undefined, { Upgrade: "websocket" });
    expect([403, 404]).toContain((await watch(other.token)).status);
    const inbox: { type: string; files?: string[] }[] = [];
    const ws = (await watch(u.token)).webSocket!;
    ws.accept();
    ws.addEventListener("message", (e) => { inbox.push(JSON.parse(String(e.data)) as { type: string; files?: string[] }); });
    const folder = uuid();
    await ok(api(u.token, "PUT", `/api/files/${folder}`, { type: "folder", project_id: id, name: "New" }), 201);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [folder] }));
    await new Promise((r) => setTimeout(r, 200));
    const heard = inbox.filter((m) => m.type === "changed");
    expect(heard.length).toBe(2);
    // #599: a write of one file's own record names it; one that reaches further (the bin) names none.
    expect(heard[0].files).toEqual([folder]);
    expect(heard[1].files).toBeUndefined();
    ws.close(1000);
  });

  test("a change names its files only when nothing but their own records changed (#599)", async () => {
    const id = uuid();
    await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `N ${id}` }), 201);
    const inbox: { type: string; files?: string[] }[] = [];
    const ws = (await api(u.token, "GET", `/api/live/root?project_id=${id}`, undefined, { Upgrade: "websocket" })).webSocket!;
    ws.accept();
    ws.addEventListener("message", (e) => { inbox.push(JSON.parse(String(e.data)) as { type: string; files?: string[] }); });
    const next = async () => { await new Promise((r) => setTimeout(r, 100)); return inbox.splice(0).filter((m) => m.type === "changed"); };

    // A shortcut may point at a file that is not there yet: making that file changes the shortcut too (no longer missing).
    const target = uuid(), shortcut = uuid();
    await ok(api(u.token, "PUT", `/api/files/${shortcut}`, { type: "shortcut", project_id: id, name: "To it", body: { app: null }, refs: [{ kind: "target", to: target }] }), 201);
    expect(await next()).toEqual([{ type: "changed", files: [shortcut] }]);
    await ok(api(u.token, "PUT", `/api/files/${target}`, { type: "folder", project_id: id, name: "It" }), 201);
    expect(await next()).toEqual([{ type: "changed" }]);

    // A rename is the file's own; a move of several, and a duplicate, are not named.
    await ok(api(u.token, "PUT", `/api/files/${target}`, { name: "It, renamed" }));
    expect(await next()).toEqual([{ type: "changed", files: [target] }]);
    await ok(api(u.token, "POST", "/api/files/move", { ids: [shortcut], container: target }));
    expect(await next()).toEqual([{ type: "changed" }]);
    ws.close(1000);
  });
});
