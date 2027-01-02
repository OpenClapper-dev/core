import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { assertReadOnly, exportProject, originOf, pickProject, withPaths } from "./export-project.mjs";

test("nothing but GET and the sign-in leaves", () => {
  assert.doesNotThrow(() => { assertReadOnly("GET", "/api/files"); assertReadOnly("POST", "/api/auth/login"); });
  for (const [m, p] of [["PUT", "/api/files/x"], ["POST", "/api/files/bin"], ["DELETE", "/api/bin"], ["POST", "/api/auth/logout"], ["PUT", "/api/auth/login"]]) assert.throws(() => assertReadOnly(m, p), /would write/);
});
test("the password goes over https only, or to this machine", () => {
  assert.equal(originOf("https://staging.example.org/#/files"), "https://staging.example.org");
  assert.equal(originOf("http://localhost:8787"), "http://localhost:8787");
  assert.throws(() => originOf("http://staging.example.org"), /https/);
  assert.throws(() => originOf("staging"), /no address/);
});
test("one project by name or id", () => {
  const a = { id: "a", name: "Film" }, b = { id: "b", name: "film " }, c = { id: "c", name: "Other" };
  assert.equal(pickProject([a, c], "FILM"), a);
  assert.equal(pickProject([a, b, c], "b"), b);
  assert.throws(() => pickProject([a, b, c], "Film"), /ask by id: a, b/);
  assert.throws(() => pickProject([c], "Film"), /it has: Other/);
});
test("where each file is", () => {
  const f = (id, name, container = null, internal_of = null) => ({ id, name, container, internal_of });
  assert.deepEqual(withPaths([f("1", "Day"), f("2", "Unit", "1"), f("3", "Shot", "2"), f("4", "Drawing", null, "3"), f("5", "Lost", "gone")]).map((x) => x.path), [[], ["Day"], ["Day", "Unit"], ["Day", "Unit", "Shot"], []]);
});

test("a project is read whole, with GET alone, and a second run fetches no photo again", async () => {
  let factor = null;
  const P = "11111111-1111-4111-8111-111111111111", asked = [], photo = Buffer.from("a photo"), pic = Buffer.from("drawn");
  const file = (id, type, more = {}) => ({ id, type, name: id, container: null, internal_of: null, lock: null, body_version: 1, body: { of: id }, refs: [], values: {}, ...more });
  const files = [file("folder", "folder"), file("p1", "photo", { container: "folder", photo: { stored: { thumbnail: 7, preview: 7, original: null } } }), file("p2", "photo", { photo: { stored: { thumbnail: 99, preview: null, original: null } } }), file("c1", "canvas"), file("c2", "canvas")];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x"), json = (v, s = 200) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(v)); }, image = (b) => { res.writeHead(200, { "content-type": "image/jpeg" }); res.end(b); };
    asked.push(`${req.method} ${u.pathname}`);
    if (u.pathname === "/api/ping") return json({ ok: true, version: "0.24.0", commit: "abc" });
    if (u.pathname === "/api/auth/login") return json(factor ? { step: { ask: factor, to: "e•••@example.org", token: "step-token" } } : { token: "secret-token" });
    if (u.pathname === "/api/auth/step") { let b = ""; req.on("data", (d) => { b += d; }); req.on("end", () => { const { step, code } = JSON.parse(b); return step === "step-token" && code === "482913" ? json({ token: "secret-token" }) : json({ error: "not the right code" }, 403); }); return; }
    if (req.headers.authorization !== "Bearer secret-token") return json({ error: "unauthorized" }, 401);
    if (u.pathname === "/api/projects") return json({ projects: [{ id: P, name: "Film", picture_at: null }] });
    // Two pages, as a large project has them.
    if (u.pathname === "/api/files") { const at = Number(u.searchParams.get("offset")); return json({ files: files.slice(at, at + 3), more: at + 3 < files.length }); }
    if (u.pathname.startsWith("/api/photos/")) return image(photo);
    if (u.pathname === "/api/canvases/c1/image") return image(pic);
    return json({ error: "not made yet" }, 404);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const out = mkdtempSync(join(tmpdir(), "export-")), run = (more = {}) => exportProject({ ...more, url: `http://127.0.0.1:${server.address().port}`, email: "e@example.org", password: "the-password", project: "film", out });
  try {
    const r = await run(), kept = JSON.parse(readFileSync(join(out, "files.json"), "utf8")), about = readFileSync(join(out, "project.json"), "utf8");
    assert.deepEqual(kept.map((f) => f.id), files.map((f) => f.id));
    assert.deepEqual([kept[1].path, kept[1].images, kept[3].images, kept[4].images], [["folder"], { thumbnail: "photos/p1/thumbnail.jpg", preview: "photos/p1/preview.jpg" }, { render: "renders/c1/render.jpg", thumbnail: "renders/c1/thumbnail.jpg" }, undefined]);
    assert.deepEqual(readFileSync(join(out, "photos/p1/preview.jpg")), photo);
    // One that came in shorter than the server says is not kept; a drawing without a picture is no fault.
    assert.deepEqual(r.missing.map((m) => [m.id, m.error]), [["p2", "7 of 99 bytes"]]);
    assert.equal(existsSync(join(out, "photos/p2/thumbnail.jpg.part")), false);
    assert.deepEqual([...new Set(asked.map((a) => a.split(" ")[0]))], ["GET", "POST"]);
    assert.deepEqual(asked.filter((a) => a.startsWith("POST")), ["POST /api/auth/login"]);
    assert.doesNotMatch(about + readFileSync(join(out, "files.json"), "utf8"), /secret-token|the-password|e@example\.org/);
    asked.length = 0;
    assert.equal((await run()).had, 2);
    factor = "mail";
    assert.equal((await run({ askCode: async (by, to) => (by === "mail" && to === "e•••@example.org" ? "482913" : "") })).had, 2);
    await assert.rejects(run({ askCode: async () => "000000" }), /not the right code/);
    await assert.rejects(run(), /cannot sign in/);
    factor = null;
    assert.equal(asked.some((a) => a.includes("/api/photos/p1/")), false);
  } finally { server.close(); rmSync(out, { recursive: true, force: true }); }
});
