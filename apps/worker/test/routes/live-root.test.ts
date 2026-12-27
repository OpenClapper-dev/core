/**
 * What a root's live room says a write changed (#599): a write that names files (`{ type: "changed", files }`)
 * promises that nothing but those files' own records changed, so a client reads them instead of the root. Every
 * kind of named write is checked against the whole root, read before and after; the writes that reach further
 * must stay unnamed.
 */
import { emptyTracks } from "@openclapper/model";
import { beforeAll, describe, expect, test } from "vitest";
import { api, jpeg, newUser, ok, png, putImage, putRender, uuid, type User } from "./helpers.ts";

let u: User;
beforeAll(async () => { u = await newUser(); });

type Heard = { type: string; files?: string[] };
const put = (id: string, body: unknown) => ok(api(u.token, "PUT", `/api/files/${id}`, body));
const post = (path: string, body: unknown) => ok(api(u.token, "POST", path, body), [200, 201, 204]);

describe("a root's live room names the files a write changed (#599)", () => {
  test("a named write changes nothing but the files it names; wider writes are not named", async () => {
    const project = uuid();
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `Named ${project}` }), 201);
    const p = { project_id: project };
    const inbox: Heard[] = [];
    const ws = (await api(u.token, "GET", `/api/live/root?project_id=${project}`, undefined, { Upgrade: "websocket" })).webSocket!;
    ws.accept();
    ws.addEventListener("message", (e) => { inbox.push(JSON.parse(String(e.data)) as Heard); });

    /** Every file of the root as a client keeps it, live and binned, by id. */
    const root = async () => {
      const q = `/api/files?project_id=${project}`;
      const live = (await ok<{ files: { id: string }[] }>(api(u.token, "GET", `${q}&body=1&refs=1&values=1&internal=1`))).files;
      const bin = (await ok<{ files: { id: string }[] }>(api(u.token, "GET", `${q}&bin=1`))).files;
      return new Map([...live, ...bin.map((f) => ({ ...f, binned: true }))].map((f) => [f.id, JSON.stringify(f)]));
    };
    /** Runs one write; says what the room told and which files of the root are different after it. */
    const step = async (run: () => Promise<unknown>) => {
      const before = await root();
      inbox.length = 0;
      await run();
      // The room was told before the write answered; the message only has to arrive.
      for (let i = 0; i < 200 && !inbox.some((m) => m.type === "changed"); i++) await new Promise((r) => setTimeout(r, 5));
      await new Promise((r) => setTimeout(r, 10));
      const heard = inbox.filter((m) => m.type === "changed");
      expect(heard.length).toBe(1);
      const after = await root();
      const changed = [...new Set([...before.keys(), ...after.keys()])].filter((id) => before.get(id) !== after.get(id));
      return { files: heard[0].files, changed };
    };
    /** A write of files' own records: named, and nothing else is different. */
    const named = async (what: string, ids: string[], run: () => Promise<unknown>) => {
      const { files, changed } = await step(run);
      expect(files, what).toBeDefined();
      expect([...files!].sort(), what).toEqual([...ids].sort());
      expect(changed.filter((id) => !files!.includes(id)), what).toEqual([]);
      return changed;
    };
    /** A write that reaches further: not named; `also` is a file it changed besides the one written. */
    const wide = async (what: string, run: () => Promise<unknown>, also?: string) => {
      const { files, changed } = await step(run);
      expect(files, what).toBeUndefined();
      if (also) expect(changed, what).toContain(also);
    };

    const settings = (await ok<{ files: { id: string; name: string }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=folder`))).files.find((f) => f.name === "Settings")!.id;
    const a = uuid(), link = uuid(), target = uuid(), shot = uuid(), shot2 = uuid(), prog = uuid(), def = uuid(), photo = uuid(), sketch = uuid();

    // A file's own record: made, renamed, put elsewhere.
    expect(await named("a new folder", [a], () => put(a, { type: "folder", ...p, name: "A" }))).toEqual([a]);
    await named("a rename", [a], () => put(a, { name: "A, renamed" }));
    await named("a shortcut to a file that is not there yet", [link], () => put(link, { type: "shortcut", ...p, name: "To it", body: { app: null }, refs: [{ kind: "target", to: target }] }));
    // The file the shortcut waits for: making it changes the shortcut (its reference is no longer missing).
    await wide("a new file something points at", () => put(target, { type: "folder", ...p, name: "It" }), link);
    await named("a move by its own record", [a], () => put(a, { container: target }));

    // A shot, and a progression inside it: saving the progression changes the shot's "changed" too.
    await named("a new shot", [shot], () => put(shot, { type: "shot", ...p }));
    await named("a new shot", [shot2], () => put(shot2, { type: "shot", ...p }));
    const body = emptyTracks() as unknown as Record<string, unknown>;
    await named("a progression made inside a shot", [prog, shot], () => put(prog, { type: "progression", ...p, name: "Progression 1", internal_of: shot, body }));
    await named("a shot's content", [shot], () => put(shot, { refs: [{ kind: "content", to: prog }] }));
    expect(await named("a progression saved", [prog, shot], () => put(prog, { body: { ...body, stage: { aspect: 1, color: "#000000" } } }))).toContain(shot);

    // Property values are the file's own; a changed definition refits the values of every file that has one.
    const choice = (...labels: string[]) => ({ field: "choice", attached: [{ type: "shot" }], order: 50, options: labels.map((label, i) => ({ id: label.toLowerCase(), label, color: i + 1 })) });
    await named("a new property", [def], () => put(def, { type: "property", ...p, name: "Mood", container: settings, body: choice("Calm", "Tense") }));
    expect(await named("a value on one file", [shot], () => ok(api(u.token, "PUT", `/api/files/${shot}/properties`, { values: { [def]: "calm" } })))).toEqual([shot]);
    await named("a value on several files", [shot, shot2], () => post("/api/properties/set", { ids: [shot, shot2], values: { [def]: "calm" } }));
    await named("a property renamed", [def], () => put(def, { name: "Mood of the scene" }));
    await wide("a changed definition", () => put(def, { body: choice("Tense"), values: { [shot]: null, [shot2]: "tense" } }), shot);

    // A photo and its images, a sketch and its render.
    await named("a photo", [photo], () => ok(api(u.token, "PUT", `/api/photos/${photo}`, { ...p, origin: "import", media_type: "image/jpeg", taken_at: "2026-11-01T10:00:00Z", width: 4000, height: 3000, exif: {}, readout: {} })));
    for (const part of ["thumbnail", "preview", "original"] as const) await named(`a photo's ${part}`, [photo], () => ok(putImage(u.token, photo, part, jpeg(`${photo}-${part}`))));
    await named("a sketch", [sketch], () => put(sketch, { type: "sketch", ...p, name: "Sketch" }));
    await named("a sketch's render", [sketch], () => ok(putRender(u.token, sketch, "render", png("render"))));

    // What moves, bins or copies files reaches further than one record.
    await wide("a move", () => post("/api/files/move", { ids: [a], container: null }));
    await wide("a copy", () => post(`/api/files/${sketch}/duplicate`, { id: uuid() }));
    await wide("the recycle bin", () => post("/api/files/bin", { ids: [target] }), link);
    await wide("a restore", () => post("/api/files/restore", { ids: [target] }), link);
    ws.close(1000);
  }, 30_000);

  test("more files than a client would read one by one are not named", async () => {
    const project = uuid();
    await ok(api(u.token, "PUT", `/api/projects/${project}`, { name: `Many ${project}` }), 201);
    const def = uuid(), shots = Array.from({ length: 17 }, () => uuid());
    const settings = (await ok<{ files: { id: string; name: string }[] }>(api(u.token, "GET", `/api/files?project_id=${project}&type=folder`))).files.find((f) => f.name === "Settings")!.id;
    await put(def, { type: "property", project_id: project, name: "Note", container: settings, body: { field: "text", attached: [{ type: "shot" }], order: 50 } });
    for (const s of shots) await put(s, { type: "shot", project_id: project });
    const inbox: Heard[] = [];
    const ws = (await api(u.token, "GET", `/api/live/root?project_id=${project}`, undefined, { Upgrade: "websocket" })).webSocket!;
    ws.accept();
    ws.addEventListener("message", (e) => { inbox.push(JSON.parse(String(e.data)) as Heard); });
    await post("/api/properties/set", { ids: shots.slice(0, 16), values: { [def]: "a" } });
    await post("/api/properties/set", { ids: shots, values: { [def]: "b" } });
    await new Promise((r) => setTimeout(r, 100));
    expect(inbox.filter((m) => m.type === "changed").map((m) => m.files?.length)).toEqual([16, undefined]);
    ws.close(1000);
  });
});
