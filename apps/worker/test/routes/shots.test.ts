/**
 * Shots, sets and locations (step B6, #378; progressions as files, #426 feedback 4): content lists,
 * progressions inside a shot and what they may show, internal files,
 * the migration from a shot's body, the places in the template.
 */
import { beforeAll, describe, expect, test } from "vitest";
import { drawnClip, emptyTracks, fileClip, placeholderClip, STARTERS, type Clip } from "@openclapper/model";
import { addPhoto, api, newUser, ok, png, putRender, uuid, type User } from "./helpers.ts";

let u: User;
let project: string;
beforeAll(async () => { u = await newUser(); });

async function newProject() { const id = uuid(); await ok(api(u.token, "PUT", `/api/projects/${id}`, { name: `P ${id}` }), 201); return (project = id); }
type F = { id: string; name: string; type: string; body: Record<string, unknown>; body_version: number; refs: { kind: string; to: string; data: unknown; missing: boolean }[]; internal_of: string | null; updated_at: string; error: string };
const put = (id: string, body: unknown, status: number | number[] = [200, 201], headers: Record<string, string> = {}) => ok<{ file: F; error: string }>(api(u.token, "PUT", `/api/files/${id}`, body, headers), status);
const get = async (id: string) => (await ok<{ file: F }>(api(u.token, "GET", `/api/files/${id}`))).file;
const post = (path: string, body: unknown, status: number | number[] = [200, 201, 204]) => ok<Record<string, unknown>>(api(u.token, "POST", path, body), status);
const prog = emptyTracks() as unknown as Record<string, unknown>;
/** A body with these clips on one track, and what it refers to. */
const tracks = (...clips: Clip[]) => ({ body: { ...prog, tracks: [{ id: "t1", name: "Track 1", clips }] }, refs: [...new Set(clips.flatMap((c) => (c.file ? [c.file] : [])))].map((to) => ({ kind: "clip", to })) });
const other = { ...prog, stage: { aspect: 1, color: "#000000" } };
const sketch = (extra: Record<string, unknown> = {}) => ({ type: "sketch", project_id: project, body: { surface: { kind: "blank", aspect: 1.5, color: 0 }, objects: [], comments: [] }, ...extra });
/** A shot with one progression inside it, listed in its content. */
async function shotWithProgression(body: Record<string, unknown> = prog) {
  const s = uuid(), p = uuid();
  await put(s, { type: "shot", project_id: project }, 201);
  await put(p, { type: "progression", project_id: project, name: "Progression 1", internal_of: s, body }, 201);
  await put(s, { refs: [{ kind: "content", to: p }] });
  return { s, p };
}

describe("shots", () => {
  test("a new shot has an empty body; content points at any file, a missing one stays in its place", async () => {
    await newProject();
    const s = uuid(), photo = await addPhoto(u.token, project), folder = uuid(), gone = uuid();
    await put(folder, { type: "folder", project_id: project, name: "Refs" }, 201);
    const made = (await put(s, { type: "shot", project_id: project }, 201)).file;
    expect(made.body).toEqual({});
    expect(made.body_version).toBe(3);
    const f = (await put(s, { refs: [{ kind: "content", to: photo }, { kind: "content", to: folder }, { kind: "content", to: gone }] })).file;
    expect(f.refs.map((r) => [r.to, r.missing])).toEqual([[photo, false], [folder, false], [gone, true]]);
    // Items belong to a progression, not to the shot.
    expect((await put(s, { refs: [{ kind: "item", to: photo, data: { ms: 1000 } }] }, 400)).error).toMatch(/keeps no "item" references/);
  });

  test("a progression is made inside a shot only, and stays there", async () => {
    await newProject();
    const set = uuid(), lone = uuid(), inSet = uuid();
    await put(set, { type: "set", project_id: project }, 201);
    expect((await put(lone, { type: "progression", project_id: project, body: prog }, 400)).error).toMatch(/made inside a shot/);
    expect((await put(inSet, { type: "progression", project_id: project, internal_of: set, body: prog }, 400)).error).toMatch(/made inside a shot/);
    const { p } = await shotWithProgression();
    expect((await post(`/api/files/${p}/release`, {}, 400)).error).toMatch(/lives inside its shot/);
    const listed = await ok<{ files: { id: string }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=progression`));
    expect(listed.files).toHaveLength(0);
  });

  test("a progression shows photos, sketches and drawn objects; a file that is gone for good leaves its clip", async () => {
    await newProject();
    const photo = await addPhoto(u.token, project), c = uuid(), folder = uuid(), gone = uuid();
    await put(c, sketch(), 201);
    await put(folder, { type: "folder", project_id: project, name: "F" }, 201);
    const { s, p } = await shotWithProgression();
    const text = drawnClip({ id: "text", kind: "text", name: "", x: 0, y: 0, w: 0.2, h: 0.1, stroke: 0, width: 0, text: "Dawn", opacity: 1, visible: true, locked: false }, 2300, 500);
    await put(p, tracks(fileClip("a", photo, 0, 1500), fileClip("b", c, 1500, 800), text));
    expect((await get(p)).refs.map((r) => r.to)).toEqual([photo, c]);
    for (const type of [folder, s]) expect((await put(p, tracks(fileClip("a", type, 0, 1000)), 400)).error).toMatch(/clip of a progression is a photo or sketch or composition, not a/);
    expect((await put(p, tracks(placeholderClip("a", "Insert", 0, 1000)), 400)).error).toMatch(/a timeline's/);
    expect((await put(p, tracks(fileClip("a", photo, 0, 1500), fileClip("b", c, 1000, 800)), 400)).error).toMatch(/do not overlap/);
    expect((await put(p, { ...tracks(fileClip("a", photo, 0, 1500)), refs: [] }, 400)).error).toMatch(/references are the files/);
    const kept = (await put(p, tracks(fileClip("a", gone, 0, 1500)))).file as unknown as { refs: unknown[]; body: { tracks: { clips: Clip[] }[] } };
    expect([kept.refs, kept.body.tracks[0].clips[0].file]).toEqual([[], null]);
  });

  test("a progression's picture is stored under its shot's lock", async () => {
    await newProject();
    const { s, p } = await shotWithProgression();
    await ok(api(u.token, "POST", `/api/files/${s}/lock`, { holder: "wholder00001" }));
    await ok(putRender(u.token, p, "thumbnail", png()), 423);
    await ok(putRender(u.token, p, "thumbnail", png(), { "x-lock-holder": "wholder00001" }));
    const { files } = await ok<{ files: { id: string; rendered?: boolean }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&internal=1`));
    expect(files.find((f) => f.id === p)?.rendered).toBe(true);
    expect(files.find((f) => f.id === s)).not.toHaveProperty("rendered");
  });

  test("a progression is edited under its shot's lock, and a save marks the shot changed", async () => {
    await newProject();
    const { s, p } = await shotWithProgression();
    const before = (await get(s)).updated_at;
    await ok(api(u.token, "POST", `/api/files/${s}/lock`, { holder: "wholder00001" }));
    await put(p, { body: other }, 423);
    await put(p, { body: other }, 200, { "x-lock-holder": "wholder00001" });
    expect((await get(s)).updated_at > before).toBe(true);
    // A new progression inside a shot someone else edits is refused too.
    await put(uuid(), { type: "progression", project_id: project, internal_of: s, body: prog }, 423);
  });

  test("under someone else's lock a sketch can still be made inside a shot, but neither listed nor a progression made (#595)", async () => {
    const { s, p } = await shotWithProgression();
    await ok(api(u.token, "POST", `/api/files/${s}/lock`, { holder: "wholder00001" }));
    const c = uuid(), refs = [{ kind: "content", to: p }, { kind: "content", to: c }];
    // A sketch has a lock of its own, so making one does not ask for the shot's; listing it changes the shot.
    await put(c, sketch({ internal_of: s }), 201);
    expect((await put(s, { refs }, 423)).error).toMatch(/someone else is editing/);
    expect((await get(s)).refs.map((r) => r.to)).toEqual([p]);
    await put(uuid(), { type: "progression", project_id: project, internal_of: s, body: prog }, 423);
    // The client that was refused can take its sketch away again: the shot's lock does not hold it.
    await post("/api/files/bin", { ids: [c] });
    await post("/api/files/purge", { ids: [c] });
    await ok(api(u.token, "GET", `/api/files/${c}`), 404);
    // The window that edits lists one.
    const own = uuid();
    await put(own, sketch({ internal_of: s }), 201);
    await put(s, { refs: [{ kind: "content", to: p }, { kind: "content", to: own }] }, 200, { "x-lock-holder": "wholder00001" });
  });

  test("files made inside a shot are internal: hidden, binned and copied with it, nested ones too", async () => {
    await newProject();
    const { s, p } = await shotWithProgression();
    const c = uuid(), o = uuid();
    await put(c, sketch({ internal_of: p }), 201);
    await put(o, sketch({ internal_of: p }), 201);
    await put(p, { ...tracks(fileClip("a", c, 0, 1000), fileClip("b", o, 1000, 1000)) });
    const listed = await ok<{ files: { id: string }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=sketch`));
    expect(listed.files.map((f) => f.id)).not.toContain(c);
    const all = await ok<{ files: { id: string }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=sketch,progression&internal=1`));
    expect(all.files.map((f) => f.id).sort()).toEqual([c, o, p].sort());
    // A copy of the shot takes a copy of its progression and of the progression's sketches, each pointing at the copies.
    const copy = uuid();
    await post(`/api/files/${s}/duplicate`, { id: copy });
    const cs = await get(copy);
    const [cp] = (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&internal_of=${copy}`))).files;
    expect(cp.type).toBe("progression");
    expect(cs.refs.map((r) => r.to)).toEqual([cp.id]);
    const inner = (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&internal_of=${cp.id}`))).files;
    expect(inner).toHaveLength(2);
    const copied = (await get(cp.id)) as unknown as { refs: { to: string }[]; body: { tracks: { clips: Clip[] }[] } };
    expect(copied.refs.map((r) => r.to).sort()).toEqual(inner.map((f) => f.id).sort());
    expect(copied.body.tracks[0].clips.map((x) => x.file)).toEqual(copied.refs.map((r) => r.to));
    // A copy of the progression alone stays inside the same shot.
    const dup = uuid();
    await post(`/api/files/${p}/duplicate`, { id: dup });
    expect((await get(dup)).internal_of).toBe(s);
    // Binning the shot takes its progression and its sketches along.
    await post("/api/files/bin", { ids: [s] });
    for (const id of [p, c, o, dup]) expect((await get(id) as unknown as { deleted_at: string | null }).deleted_at).toBeTruthy();
  });

});

describe("sets and locations", () => {
  test("they hold a content list; the properties their views offer link shots to sets and sets to locations", async () => {
    await newProject();
    const set = uuid(), loc = uuid(), photo = await addPhoto(u.token, project);
    expect((await put(set, { type: "set", project_id: project }, 201)).file.name).toMatch(/^Set/);
    await put(loc, { type: "location", project_id: project, refs: [{ kind: "content", to: photo }] }, 201);
    await put(loc, { refs: [{ kind: "item", to: photo, data: { ms: 1000 } }] }, 400);
    // A new project has none of them; the Studio adds them from STARTERS, in Settings.
    const settings = (await ok<{ files: F[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=folder`))).files.find((f) => f.name === "Settings")!.id;
    const ids: Record<string, string> = {};
    for (const [k, t] of Object.entries(STARTERS)) { ids[k] = uuid(); await put(ids[k], { type: "property", project_id: project, name: t.name, container: settings, body: { ...t.def, order: 0 } }, 201); }
    const shot = uuid();
    await put(shot, { type: "shot", project_id: project }, 201);
    const values = (v: Record<string, unknown>, id: string) => ok<{ values: Record<string, unknown> }>(api(u.token, "PUT", `/api/files/${id}/properties`, { values: v }));
    expect((await values({ [ids.set]: [set] }, shot)).values).toEqual({ [ids.set]: [set] });
    expect((await values({ [ids.locations]: [loc] }, set)).values).toEqual({ [ids.locations]: [loc] });
    expect((await values({ [ids.position]: { lat: 52.5, lng: 13.4 } }, loc)).values).toEqual({ [ids.position]: { lat: 52.5, lng: 13.4 } });
  });
});

describe("timelines", () => {
  test("clips show photos, sketches and shots, or are placeholders; the project keeps the master order", async () => {
    await newProject();
    const t = uuid(), photo = await addPhoto(u.token, project), folder = uuid(), { s: shot, p: played } = await shotWithProgression();
    await put(folder, { type: "folder", project_id: project, name: "F" }, 201);
    const cut = tracks({ ...fileClip("c1", photo, 0, 2000), chapter: { title: "Arrival", color: 3 } }, placeholderClip("c2", "Insert", 2000, 1500), { ...fileClip("c3", shot, 3500, 3000), progression: played, from: 200 });
    const made = (await put(t, { type: "timeline", project_id: project, ...cut, refs: [...cut.refs, { kind: "target", to: played }] }, 201)).file;
    expect(made.refs.map((r) => [r.kind, r.to])).toEqual([["clip", photo], ["clip", shot], ["target", played]]);
    expect((await put(t, tracks(fileClip("c1", folder, 0, 1000)), 400)).error).toMatch(/clip of a timeline is a photo or sketch or composition or shot/);
    await ok(putRender(u.token, t, "render", png()));
    // The lock: a timeline is edited by one window at a time.
    await ok(api(u.token, "POST", `/api/files/${t}/lock`, { holder: "wholder00001" }));
    await put(t, { name: "Scene 12" }, 423);
    // The master timeline.
    const p = await ok<{ project: { master: string[] } }>(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}`, master: [t] }));
    expect(p.project.master).toEqual([t]);
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `P ${project}`, master: [t, t] }), 400);
  });
});
