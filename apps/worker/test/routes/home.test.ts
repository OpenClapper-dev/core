/**
 * An account's home as a place of its own (#748): what can be made there and where it starts, "Copy to a project…", and a
 * preset of one's own used for a photo in a project. That a home is its owner's alone is in tenancy.test.ts.
 */
import { env } from "cloudflare:workers";
import { fileTypes } from "@openclapper/model";
import { beforeAll, describe, expect, test } from "vitest";
import { addPhoto, api, jpeg, newUser, ok, png, putImage, putRender, uuid, type User } from "./helpers.ts";

interface F { id: string; name: string; type: string; home: boolean; project_id: string | null; container: string | null; internal_of: string | null; fixed: string | null; body: Record<string, unknown>; refs: { kind: string; to: string; missing: boolean }[]; photo: { frame: { preset?: string } | null; frames: { preset?: string }[]; stored: Record<string, number | null> }; rendered?: boolean }
let u: User;
beforeAll(async () => { u = await newUser(); });
const HOME = { home: true };
const put = (by: User, id: string, body: unknown, status: number | number[] = [200, 201]) => ok<{ file: F; error: string }>(api(by.token, "PUT", `/api/files/${id}`, body), status);
const get = async (id: string, by = u) => (await ok<{ file: F }>(api(by.token, "GET", `/api/files/${id}`))).file;
const all = async (root: string, by = u) => (await ok<{ files: F[] }>(api(by.token, "GET", `/api/files?${root}&body=1&refs=1&internal=1`))).files;
const folder = async (root: string, key: string, by = u) => (await all(root, by)).find((f) => f.fixed === key)!.id;
const newProject = async (by = u) => { const id = uuid(); await ok(api(by.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return id; };
const atHome = async (type: string, extra: Record<string, unknown> = {}, by = u) => { const id = uuid(); await put(by, id, { type, ...HOME, ...extra }, 201); return id; };
const copyTo = (id: string, project: string, extra: Record<string, unknown> = {}, status = 201, by = u) => ok<{ file: F; along: { id: string; type: string; name: string }[]; error: string }>(api(by.token, "POST", `/api/files/${id}/copy-to`, { id: uuid(), project_id: project, ...extra }), status);
const placed = (id: string, file: string | null) => ({ id, kind: "file", name: "", file, x: 0, y: 0, w: 0.32, h: 0.27, stroke: 0, width: 0, opacity: 1, visible: true, locked: false });
const preset = (primes: number[]) => ({ format: [24, 18], formatName: null, multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes }, archived: false });

describe("what a home holds", () => {
  test("the types one makes without a production, each starting in its folder; what plans a shoot is refused", async () => {
    const w = await newUser();
    // The first thing that happens in a new home is a photo from the phone: its folders are made with it.
    const photo = uuid();
    await ok(api(w.token, "PUT", `/api/photos/${photo}`, { ...HOME, origin: "capture", width: 10, height: 10 }), 201);
    await ok(putImage(w.token, photo, "thumbnail", jpeg()), 201);
    expect(await get(photo, w)).toMatchObject({ home: true, project_id: null, name: expect.stringMatching(/\S/), container: await folder("home=1", "photo", w) });
    for (const type of ["sketch", "composition", "template", "board", "script", "preset", "layout", "remote"]) {
      const id = await atHome(type, {}, w);
      expect((await get(id, w)).container, type).toBe(await folder("home=1", type, w));
    }
    expect((await get(await atHome("collection", {}, w), w)).container).toBe(await folder("home=1", "photo", w));
    for (const type of ["filter", "folder"]) expect((await get(await atHome(type, {}, w), w)).container).toBeNull();
    await atHome("shortcut", { body: { app: "files" } }, w);
    for (const t of fileTypes().filter((x) => !x.roots.includes("home") && !x.made)) expect((await put(w, uuid(), { type: t.type, ...HOME }, 400)).error, t.type).toMatch(/project|inside|internal/);
    for (const type of ["layout", "remote"]) await put(w, uuid(), { type, project_id: await newProject(w) }, 400);
    // Names are counted per home; asking for the next one uses up none.
    const next = () => ok<{ name: string }>(api(w.token, "GET", "/api/home/next-name?type=sketch")).then((r) => r.name);
    expect([await next(), await next()]).toEqual(["Sketch 002", "Sketch 002"]);
    await ok(api(w.token, "GET", "/api/home/next-name?type=shot"), 400);
    // A script at home is for writing: checkpoints, and no breakdown.
    const script = await atHome("script", {}, w), point = uuid();
    await ok(api(w.token, "PUT", `/api/files/${script}/checkpoints/${point}`, { name: "Draft" }), 201);
    await ok(api(w.token, "GET", `/api/files/${script}/breakdown`), 400);
  });

  test("two first requests at once make each folder once; without the feature there is none for remotes", async () => {
    const w = await newUser({ features: [] });
    await Promise.all([1, 2, 3].map(() => ok(api(w.token, "GET", "/api/files?home=1"))));
    const fixed = (await all("home=1", w)).filter((f) => f.fixed).map((f) => f.fixed);
    expect(fixed.sort()).toEqual(["board", "composition", "desktop", "layout", "photo", "preset", "script", "settings", "sketch", "template"]);
    expect((await all("home=1", w)).filter((f) => f.type === "settings").length).toBe(6);
  });
});

describe("Copy to a project", () => {
  test("a board comes with what is on it, its pictures and nothing that points back; the home is as it was", async () => {
    const project = await newProject(), photo = await addPhoto(u.token, project).then(() => uuid());
    await ok(api(u.token, "PUT", `/api/photos/${photo}`, { ...HOME, origin: "import", width: 10, height: 10, name: "Pier" }), 201);
    for (const part of ["thumbnail", "preview", "original"] as const) await ok(putImage(u.token, photo, part, jpeg(part)));
    const inner = await atHome("composition", { name: "Lamp" }), sketch = await atHome("sketch", { name: "Rig", body: { surface: { kind: "photo" }, objects: [{ ...placed("o", inner), view: [0, 0, 1, 1] }], comments: [] }, refs: [{ kind: "base", to: photo }, { kind: "placed", to: inner }] });
    const gone = await atHome("sketch", { name: "Binned" }), body = { surface: { color: null }, objects: [placed("a", sketch), placed("b", photo), placed("c", gone)] };
    const board = await atHome("board", { name: "Mood", body, refs: [sketch, photo, gone].map((to) => ({ kind: "placed", to })) });
    await ok(putRender(u.token, sketch, "thumbnail", png("drawn")));
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [gone] }));
    const before = (await all("home=1")).map((f) => JSON.stringify(f)).sort();

    const said = await ok<{ along: { name: string }[]; checkpoints: number }>(api(u.token, "GET", `/api/files/${board}/copy-to`));
    expect([said.along.map((f) => f.name).sort(), said.checkpoints]).toEqual([["Lamp", "Pier", "Rig"], 0]);
    const made = await copyTo(board, project), by = (name: string) => made.along.find((f) => f.name === name)!.id, root = `project_id=${project}`;
    expect(made.file).toMatchObject({ name: "Mood", home: false, project_id: project, container: await folder(root, "board") });
    expect((made.file.body.objects as { file: string | null }[]).map((o) => o.file)).toEqual([by("Rig"), by("Pier"), null]);
    expect(made.file.refs.map((r) => [r.to, r.missing])).toEqual([[by("Rig"), false], [by("Pier"), false]]);
    expect(await get(by("Rig"))).toMatchObject({ container: await folder(root, "sketch"), refs: [{ kind: "base", to: by("Pier"), missing: false }, { kind: "placed", to: by("Lamp"), missing: false }] });
    const text = JSON.stringify(await all(root));
    expect([board, sketch, photo, inner, gone].filter((id) => text.includes(id))).toEqual([]);
    for (const path of [`/api/photos/${by("Pier")}/image?size=original`, `/api/files/${by("Rig")}/render?size=thumbnail`]) { const r = await api(u.token, "GET", path); await r.arrayBuffer(); expect(r.status, path).toBe(200); }
    expect((await all("home=1")).map((f) => JSON.stringify(f)).sort()).toEqual(before);

    // The copy can be saved as it came, and a second one is another file with a name of its own.
    await put(u, made.file.id, { body: made.file.body, refs: made.file.refs.map(({ kind, to }) => ({ kind, to })) });
    expect((await copyTo(board, project)).file.name).toBe("Mood copy");
    // Detached: the home's photo deleted for good, the project's keeps its images.
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [board, sketch, photo] }));
    await ok(api(u.token, "DELETE", "/api/bin?home=1"));
    const kept = await api(u.token, "GET", `/api/photos/${by("Pier")}/image`);
    await kept.arrayBuffer();
    expect(kept.status).toBe(200);
  });

  test("a script with its checkpoints; a template with its composition; a folder with what a project can hold of it", async () => {
    const project = await newProject(), script = await atHome("script", { name: "Harbour" }), point = uuid();
    await ok(api(u.token, "PUT", `/api/files/${script}/checkpoints/${point}`, { name: "Draft 1" }), 201);
    const copied = await copyTo(script, project);
    const points = (await ok<{ checkpoints: { id: string; name: string }[] }>(api(u.token, "GET", `/api/files/${copied.file.id}/checkpoints`))).checkpoints;
    expect([points.map((c) => c.name), points[0].id === point]).toEqual([["Draft 1"], false]);

    const template = await atHome("template", { name: "Car" }), one = await atHome("composition", { name: "Red", body: { of: template, values: {} }, refs: [{ kind: "target", to: template }] });
    const inst = await copyTo(one, project);
    expect([inst.along.map((f) => f.name), (inst.file.body as { of: string }).of]).toEqual([["Car"], inst.along[0].id]);

    const dir = await atHome("folder", { name: "Looks" }), sub = await atHome("folder", { name: "Night", container: dir });
    const lens = await atHome("preset", { name: "Set A", container: sub }), remote = await atHome("remote", { name: "Mine", container: dir });
    await atHome("shortcut", { name: "To A", container: dir, body: { app: null }, refs: [{ kind: "target", to: lens }] });
    await atHome("shortcut", { name: "To a remote", container: dir, body: { app: null }, refs: [{ kind: "target", to: remote }] });
    const looks = await copyTo(dir, project, { container: null, name: "Looks I keep" }), files = new Map((await all(`project_id=${project}`)).map((f) => [f.name, f]));
    expect([looks.file.name, looks.along.map((f) => f.name).sort()]).toEqual(["Looks I keep", ["Night", "Set A", "To A"]]);
    expect([files.get("Night")!.container, files.get("Set A")!.container, files.get("To A")!.refs[0].to]).toEqual([looks.file.id, files.get("Night")!.id, files.get("Set A")!.id]);
  });

  test("sent again it is made once; refused where one may only look, for what a project cannot hold, and for a project's file", async () => {
    const project = await newProject(), sketch = await atHome("sketch", { name: "Once" }), id = uuid();
    await copyTo(sketch, project, { id });
    await copyTo(sketch, project, { id }, 200);
    expect((await all(`project_id=${project}`)).filter((f) => f.type === "sketch").length).toBe(1);
    await copyTo(sketch, await newProject(), { id }, 409);
    const other = await newUser(), theirs = await newProject(other);
    await copyTo(sketch, theirs, {}, 400);
    await ok(api(other.token, "POST", `/api/projects/${theirs}/members`, { email: u.email, role: "viewer" }), 201);
    await copyTo(sketch, theirs, {}, 403);
    await ok(api(other.token, "POST", `/api/projects/${theirs}/members`, { email: u.email, role: "editor" }));
    await copyTo(sketch, theirs);
    await copyTo(sketch, theirs, {}, 404, other);
    for (const type of ["layout", "remote"]) await copyTo(await atHome(type), project, {}, 400);
    await copyTo(await folder("home=1", "photo"), project, {}, 400);
    await copyTo((await all(`project_id=${project}`)).find((f) => f.type === "sketch")!.id, await newProject(), {}, 400);
    await copyTo(sketch, project, { container: await folder(`project_id=${project}`, "settings") }, 400);
  });

  test("a photo still on its way is copied as it is, and nobody of the project adds an image to the one at home", async () => {
    const project = await newProject(), photo = uuid();
    await ok(api(u.token, "PUT", `/api/photos/${photo}`, { ...HOME, origin: "capture", width: 10, height: 10 }), 201);
    await ok(putImage(u.token, photo, "thumbnail", jpeg("small")), 201);
    const copy = (await copyTo(photo, project)).file;
    expect(copy.photo.stored).toMatchObject({ preview: null, original: null });
    expect(copy.photo.stored.thumbnail).toBeGreaterThan(0);
    await ok(putImage(u.token, copy.id, "original", jpeg("somebody else's")), 201);
    expect((await get(photo)).photo.stored.original).toBeNull();
    await ok(putImage(u.token, photo, "original", jpeg("mine")), 201);
    expect(await (await api(u.token, "GET", `/api/photos/${photo}/image?size=original`)).text()).toContain("mine");
  });
});

describe("a preset of one's own on a photo in a project", () => {
  const frame = (id: string, focal: number) => ({ kind: "preset", preset: id, focal, presetName: "Mine", portrait: false });
  const onPhoto = (id: string, focal: number) => ({ id: "f1", name: "35", color: 1, kind: "preset", preset: id, focal, portrait: false, cx: 0.5, cy: 0.5, visible: true });
  const shoot = async (by: User, root: Record<string, unknown>, f: unknown) => (await ok<{ file: F }>(api(by.token, "PUT", `/api/photos/${uuid()}`, { ...root, origin: "capture", width: 4000, height: 3000, frame: f }), 201)).file;
  const presets = async (project: string) => (await all(`project_id=${project}`)).filter((f) => f.type === "preset");

  test("is copied into it once, for photos and for frames put on one; at home it stays one's own", async () => {
    const project = await newProject(), p = { project_id: project }, mine = await atHome("preset", { name: "Mine", body: preset([24, 35]) });
    expect((await shoot(u, HOME, frame(mine, 35))).photo.frame!.preset).toBe(mine);
    const first = await shoot(u, p, frame(mine, 35)), [copy] = await presets(project);
    expect(copy).toMatchObject({ name: "Mine", container: null, body: preset([24, 35]) });
    expect(first.photo.frame).toEqual({ ...frame(mine, 35), preset: copy.id });
    // Renamed there, it is still the same one; a lens added at home meanwhile is added when it is used.
    await put(u, copy.id, { name: "A-cam" });
    await put(u, mine, { body: preset([24, 35, 50]) });
    await shoot(u, p, frame(mine, 50));
    const framed = (await ok<{ file: F }>(api(u.token, "PUT", `/api/photos/${first.id}/frames`, { frames: [onPhoto(mine, 24)] }))).file;
    expect(framed.photo.frames[0].preset).toBe(copy.id);
    expect((await presets(project)).map((f) => [f.name, f.body])).toEqual([["A-cam", preset([24, 35, 50])]]);
    // It is in use there now, as any preset of the project.
    await ok(api(u.token, "POST", "/api/files/bin", { ids: [copy.id] }), 409);
    // A photo copied from home brings the preset its frame names in the same way.
    const kept = await shoot(u, HOME, frame(mine, 24));
    expect((await copyTo(kept.id, project)).file.photo.frame!.preset).toBe(copy.id);
    expect((await presets(project)).length).toBe(1);
  });

  test("only one's own: another person's preset is neither read nor copied", async () => {
    const other = await newUser(), theirs = await atHome("preset", { name: "SECRET", body: preset([24]) }, other), project = await newProject();
    const photo = await shoot(u, { project_id: project }, frame(theirs, 24));
    expect([photo.photo.frame!.preset, (await presets(project)).length]).toEqual([theirs, 0]);
  });
});

test("photos at home count with the personal workspace", async () => {
  const w = await newUser(), id = uuid(), { snapshotStorage } = await import("../../src/storage-stats.ts");
  await ok(api(w.token, "PUT", `/api/photos/${id}`, { ...HOME, origin: "import", width: 10, height: 10 }), 201);
  await ok(putImage(w.token, id, "thumbnail", jpeg("12345")), 201);
  await snapshotStorage(env, "2026-01-09");
  expect(await env.DB.prepare("SELECT objects, bytes FROM storage_daily WHERE day = '2026-01-09' AND workspace_id = ?1").bind(w.workspace).first()).toEqual({ objects: 1, bytes: 9 });
});
