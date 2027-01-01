/**
 * Sketches and optics presets: a sketch on paper and on a photo, the additive rule of presets with the frames of
 * photos, the edit lock, renders, copies and purges.
 */
import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, test } from "vitest";
import { addPhoto, api, newUser, ok, png, putRender, uuid, type User } from "./helpers.ts";

let u: User, other: User;
let project: string;
beforeAll(async () => { u = await newUser(); other = await newUser(); });

async function newProject() { const id = uuid(); await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return (project = id); }
const put = (id: string, body: unknown, status: number | number[] = [200, 201], headers: Record<string, string> = {}) => ok<{ file: { body: Record<string, unknown>; lock: unknown; updated_at: string }; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body, headers), status);
const preset = { format: [36, 24], formatName: "Full frame (135)", multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes: [24, 35, 50] }, archived: false };
const frame = (p: string, focal: number, id = `f${focal}`) => ({ id, name: `${focal} mm`, color: 1, kind: "preset", preset: p, focal, portrait: false, cx: 0.5, cy: 0.5, visible: true });
const paper = { surface: { kind: "blank", aspect: 1.5, color: null }, objects: [], comments: [] };

test("a preset's lens a photo's frame uses cannot go, the preset cannot be binned, only archived", async () => {
  await newProject();
  const p = uuid(), photo = await addPhoto(u.token, project);
  const frames = (list: unknown[]) => ok(api(u.token, "PUT", `/api/photos/${photo}/frames`, { frames: list }));
  await put(p, { type: "preset", project_id: project, name: "FF primes", body: preset }, 201);
  await frames([frame(p, 35), frame(p, 24)]);
  const rows = (await env.DB.prepare("SELECT frame_id, preset_id, focal FROM frames WHERE photo_id = ?1 ORDER BY focal").bind(photo).all()).results;
  expect(rows).toEqual([{ frame_id: "f24", preset_id: p, focal: 24 }, { frame_id: "f35", preset_id: p, focal: 35 }]);
  expect((await put(p, { body: { ...preset, lenses: { kind: "primes", primes: [24, 50] } } }, 400)).error).toMatch(/35 mm is used/);
  await put(p, { body: { ...preset, lenses: { kind: "primes", primes: [24, 35, 85] } } }, 200);
  expect((await put(p, { body: { ...preset, squeeze: 2 } }, 400)).error).toMatch(/cannot change/);
  expect((await ok<{ error: string }>(api(u.token, "POST", "/api/files/bin", { ids: [p] }), 409)).error).toMatch(/archive it instead/);
  await put(p, { body: { ...preset, lenses: { kind: "primes", primes: [24, 35, 85] }, archived: true } }, 200);
  // Without the frame the lens is free again.
  await frames([frame(p, 24)]);
  await put(p, { body: { ...preset, lenses: { kind: "primes", primes: [24] }, archived: true } }, 200);
});

test("a new sketch is a transparent paper; one on a photo keeps it as its reference; frames and placed files are refused", async () => {
  await newProject();
  const photo = await addPhoto(u.token, project), body = { ...paper, surface: { kind: "photo" } }, refs = [{ kind: "base", to: photo }];
  expect((await put(uuid(), { type: "sketch", project_id: project }, 201)).file.body).toMatchObject({ surface: { kind: "blank", color: null }, objects: [] });
  await put(uuid(), { type: "sketch", project_id: project, body, refs }, 201);
  expect((await put(uuid(), { type: "sketch", project_id: project, body }, 400)).error).toMatch(/base reference/);
  expect((await put(uuid(), { type: "sketch", project_id: project, body: { ...body, frames: [] }, refs }, 400)).error).toMatch(/no "frames"/);
  const placed = { id: "o1", kind: "file", name: "", file: photo, x: 0, y: 0, w: 1, h: 1, stroke: 0, width: 1, opacity: 1, visible: true, locked: false };
  expect((await put(uuid(), { type: "sketch", project_id: project, body: { ...paper, objects: [placed] } }, 400)).error).toMatch(/compositions placed/);
  expect((await put(uuid(), { type: "sketch", project_id: project, body: { ...paper, objects: [placed] }, refs: [{ kind: "placed", to: photo }] }, 400)).error).toMatch(/is a composition, not a photo/);
  expect((await put(uuid(), { type: "canvas", project_id: project }, 400)).error).toBeTruthy();
});

test("a sketch says whether its picture is stored: naming it is not saving it", async () => {
  await newProject();
  const c = uuid(), folder = uuid(), read = async () => (await ok<{ file: { rendered?: boolean } }>(api(u.token, "GET", `/api/files/${c}`))).file.rendered;
  await put(c, { type: "sketch", project_id: project }, 201);
  await put(folder, { type: "folder", project_id: project }, 201);
  await put(c, { name: "Named" }, 200);
  expect(await read()).toBe(false);
  await ok(putRender(u.token, c, "thumbnail", png()));
  expect(await read()).toBe(true);
  const { files } = await ok<{ files: { id: string; rendered?: boolean }[] }>(api(u.token, "GET", `/api/files?project_id=${project}`));
  expect(files.find((f) => f.id === c)?.rendered).toBe(true);
  expect(files.find((f) => f.id === folder)).not.toHaveProperty("rendered");
});

describe("the edit lock", () => {
  test("one window at a time: others cannot save while it holds the lock; it can be renewed and let go", async () => {
    await newProject();
    const c = uuid();
    await put(c, { type: "sketch", project_id: project }, 201);
    const lock = (holder: string, status = 200) => ok<{ lock: { by: string; until: string } }>(api(u.token, "POST", `/api/files/${c}/lock`, { holder }), status);
    expect((await lock("window-aaaa")).lock.by).toBe(u.id);
    await lock("window-aaaa");
    await lock("window-bbbb", 423);
    expect((await put(c, { name: "Mine" }, 423, { "x-lock-holder": "window-bbbb" })).error).toMatch(/someone else/);
    await put(c, { name: "Mine" }, 200, { "x-lock-holder": "window-aaaa" });
    expect((await ok<{ file: { lock: { by: string } } }>(api(u.token, "GET", `/api/files/${c}`))).file.lock.by).toBe(u.id);
    expect((await putRender(u.token, c, "render", png(), { "x-lock-holder": "window-bbbb" })).status).toBe(423);
    // Another window cannot let go of it; its holder can.
    expect((await api(u.token, "DELETE", `/api/files/${c}/lock?holder=window-bbbb`)).status).toBe(204);
    await lock("window-bbbb", 423);
    expect((await api(u.token, "DELETE", `/api/files/${c}/lock?holder=window-aaaa`)).status).toBe(204);
    await lock("window-bbbb");
  });

  test("a lock that ran out is free", async () => {
    await newProject();
    const c = uuid();
    await put(c, { type: "sketch", project_id: project }, 201);
    await env.DB.prepare("UPDATE files SET lock_by = ?2, lock_holder = 'gone-window', lock_until = ?3 WHERE id = ?1").bind(c, u.id, new Date(Date.now() - 1000).toISOString()).run();
    await put(c, { name: "Free" }, 200);
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "window-cccc" }), 200);
  });

  test("the answer says whether the window held it all along: not when it ran out, was let go or taken in between (#775)", async () => {
    await newProject();
    const c = uuid();
    await put(c, { type: "sketch", project_id: project }, 201);
    const lock = async (holder: string, more = {}) => (await ok<{ renewed: boolean }>(api(u.token, "POST", `/api/files/${c}/lock`, { holder, ...more }))).renewed;
    expect([await lock("window-aaaa"), await lock("window-aaaa")]).toEqual([false, true]);
    await env.DB.prepare("UPDATE files SET lock_until = ?2 WHERE id = ?1").bind(c, new Date(Date.now() - 1000).toISOString()).run();
    expect([await lock("window-aaaa"), await lock("window-aaaa")]).toEqual([false, true]);
    expect(await lock("window-bbbb", { take_over: true })).toBe(false);
    await api(u.token, "DELETE", `/api/files/${c}/lock?holder=window-bbbb`);
    expect(await lock("window-aaaa")).toBe(false);
  });

  test("take over: from another window of the same person (#556)", async () => {
    await newProject();
    const c = uuid();
    await put(c, { type: "sketch", project_id: project }, 201);
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "window-left-open" }));
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "window-here-01" }), 423);
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "window-here-01", take_over: true }));
    await put(c, { name: "Taken" }, 423, { "x-lock-holder": "window-left-open" });
    await put(c, { name: "Taken" }, 200, { "x-lock-holder": "window-here-01" });
    // The other window's renewal is refused: it learns it lost the lock.
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "window-left-open" }), 423);
  });

  test("what somebody else edits is neither binned nor moved, nor what it lies in or holds (#775)", async () => {
    await newProject();
    const folder = uuid(), b = uuid(), shot = uuid(), prog = uuid(), mate = await newUser();
    await env.DB.prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (?1, ?2, 'editor')").bind(project, mate.id).run();
    await env.DB.prepare("UPDATE users SET name = 'Lena' WHERE id = ?1").bind(mate.id).run();
    await put(folder, { type: "folder", project_id: project, name: "Plans" }, 201);
    await put(b, { type: "board", project_id: project, name: "Quay", container: folder }, 201);
    await put(shot, { type: "shot", project_id: project, name: "Wide" }, 201);
    await put(prog, { type: "progression", project_id: project, internal_of: shot }, 201);
    const hold = (id: string, by: User) => ok(api(by.token, "POST", `/api/files/${id}/lock`, { holder: "window-lena-1" }));
    const free = (id: string, by: User) => api(by.token, "DELETE", `/api/files/${id}/lock?holder=window-lena-1`);
    const bin = (id: string, status: number, by = u) => ok<{ error: string }>(api(by.token, "POST", "/api/files/bin", { ids: [id] }), status);
    const move = (id: string, status: number) => ok<{ error: string }>(api(u.token, "POST", "/api/files/move", { ids: [id], container: null }), status);
    await hold(b, mate); await hold(shot, mate);
    for (const id of [b, folder]) expect((await bin(id, 423)).error).toBe("Lena is editing “Quay”");
    for (const id of [shot, prog]) expect((await bin(id, 423)).error).toBe("Lena is editing “Wide”");
    expect((await move(b, 423)).error).toBe("Lena is editing “Quay”");
    await ok(api(u.token, "GET", `/api/files/${b}`));
    // The folder around it may move, and who edits may do both.
    await move(folder, 200);
    await bin(b, 200, mate);
    await free(shot, mate);
    await bin(shot, 200);
  });

  test("only lockable types take a lock", async () => {
    await newProject();
    const f = uuid();
    await put(f, { type: "folder", project_id: project }, 201);
    await ok(api(u.token, "POST", `/api/files/${f}/lock`, { holder: "window-aaaa" }), 400);
  });
});

describe("live updates", () => {
  test("a project's sketches are watched in realtime unless it says every 5 seconds; another value is refused", async () => {
    await newProject();
    const live = async () => (await ok<{ projects: { id: string; live: string }[] }>(api(u.token, "GET", "/api/projects"))).projects.find((p) => p.id === project)!.live;
    expect(await live()).toBe("realtime");
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}`, live: "gradual" }));
    expect(await live()).toBe("gradual");
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `Q ${project}` }));
    expect(await live()).toBe("gradual");
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `Q ${project}`, live: "often" }), 400);
  });

  test("the live socket: the lock's window is the editor, others watch; what the editor sends reaches them", async () => {
    await newProject();
    const c = uuid();
    await put(c, { type: "sketch", project_id: project, body: paper }, 201);
    const live = (holder: string) => api(u.token, "GET", `/api/files/${c}/live?holder=${holder}`, undefined, { Upgrade: "websocket" });
    expect((await api(u.token, "GET", `/api/files/${c}/live?holder=wviewer000001`)).status).toBe(426);
    expect((await api(other.token, "GET", `/api/files/${c}/live?holder=wviewer000001`, undefined, { Upgrade: "websocket" })).status).toBe(404);
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "weditor000001" }));
    const inbox: unknown[] = [];
    const viewer = (await live("wviewer000001")).webSocket!;
    viewer.accept();
    viewer.addEventListener("message", (e) => { inbox.push(JSON.parse(String(e.data))); });
    const editor = (await live("weditor000001")).webSocket!;
    editor.accept();
    const body = paper;
    editor.send(JSON.stringify({ type: "doc", body, refs: [] }));
    viewer.send(JSON.stringify({ type: "doc", body: { forged: true }, refs: [] }));
    editor.send(JSON.stringify({ type: "draft", draft: null }));
    await new Promise((r) => setTimeout(r, 200));
    // The lock was taken before the viewer came: it hears who holds it at once (#426).
    expect(inbox).toMatchObject([{ type: "editor", by: u.id, until: expect.any(String) }, { type: "editor", by: u.id }, { type: "doc", body, refs: [] }, { type: "draft", draft: null }]);
    editor.close(1000); viewer.close(1000);
    // A project that watches the content every 5 seconds still gets the lock live.
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}`, live: "gradual" }));
    expect((await live("wviewer000002")).status).toBe(101);
  });

  test("the lock is live without an editor's socket: taken, saved and let go reach every watcher (#426)", async () => {
    await newProject();
    const c = uuid();
    const body = paper;
    await put(c, { type: "sketch", project_id: project, body }, 201);
    const inbox: unknown[] = [];
    const viewer = (await api(u.token, "GET", `/api/files/${c}/live?holder=wviewer000003`, undefined, { Upgrade: "websocket" })).webSocket!;
    viewer.accept();
    viewer.addEventListener("message", (e) => { inbox.push(JSON.parse(String(e.data))); });
    await ok(api(u.token, "POST", `/api/files/${c}/lock`, { holder: "wdevice000001" }));
    await ok(api(u.token, "PUT", `/api/files/${c}`, { body }, { "x-lock-holder": "wdevice000001" }));
    expect((await api(u.token, "DELETE", `/api/files/${c}/lock?holder=wdevice000001`)).status).toBe(204);
    await new Promise((r) => setTimeout(r, 200));
    expect(inbox).toEqual([{ type: "editor", by: null }, { type: "editor", by: u.id, until: expect.any(String), holder: "wdevice000001" }, { type: "saved" }, { type: "editor", by: null }]);
    viewer.close(1000);
  });
});

describe("renders", () => {
  test("uploaded, read back, refused for another account, copied with the sketch and removed when purged", async () => {
    await newProject();
    const c = uuid();
    await put(c, { type: "sketch", project_id: project }, 201);
    expect((await api(u.token, "GET", `/api/files/${c}/render`)).status).toBe(404);
    expect((await putRender(u.token, c, "render", png("one"))).status).toBe(201);
    expect((await putRender(u.token, c, "thumbnail", png("thumb"))).status).toBe(201);
    expect((await putRender(other.token, c, "render", png("evil"))).status).toBe(404);
    expect((await putRender(u.token, c, "render", new TextEncoder().encode("not an image"))).status).toBe(415);
    const got = await api(u.token, "GET", `/api/files/${c}/render`);
    expect(got.status).toBe(200);
    expect(new TextDecoder().decode(new Uint8Array(await got.arrayBuffer())).endsWith("one")).toBe(true);
    const copy = uuid();
    await ok(api(u.token, "POST", `/api/files/${c}/duplicate`, { id: copy }), 201);
    expect((await api(u.token, "GET", `/api/files/${copy}/render?size=thumbnail`)).status).toBe(200);
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [c] }));
    await ok(api(u.token, "POST", "/api/files/purge", { ids: [c] }));
    expect(await env.SHOTS_BUCKET.get(`renders/${c}/render`)).toBeNull();
    expect(await env.SHOTS_BUCKET.get(`renders/${copy}/render`)).not.toBeNull();
  });
});

describe("the web view", () => {
  test("hands the bearer session over as a cookie and goes to a path of this site only", async () => {
    // Not followed: the redirect is what the web view gets.
    const res = await exports.default.fetch(new Request("http://openclapper.test/api/web?to=" + encodeURIComponent("/#/embed/sketch/abc"), { headers: { Authorization: `Bearer ${u.token}` }, redirect: "manual" }));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/#/embed/sketch/abc");
    expect(res.headers.get("set-cookie")).toContain(`openclapper_session=${u.token}`);
    expect((await api(u.token, "GET", "/api/web?to=" + encodeURIComponent("//evil.example/"))).status).toBe(400);
    expect((await api(u.token, "GET", "/api/web?to=https://evil.example/")).status).toBe(400);
    expect((await api(null, "GET", "/api/web?to=/")).status).toBe(401);
  });
});
