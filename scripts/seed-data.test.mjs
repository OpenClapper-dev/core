// The root seed's data (seeds/ruinenlust) without a server and without its pictures, which are Git LFS pointers in CI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localApi, SeedError, uuid } from "./seed/client.mjs";
import { afterContent, boardLinks } from "../packages/model/src/index.ts";
import { readSeed } from "./seed/data.mjs";
import { kindOf, metadataOf, readPictures } from "./seed/pictures.mjs";

const dir = fileURLToPath(new URL("../seeds/ruinenlust", import.meta.url)), seed = readSeed(dir, { today: new Date(2026, 11, 29) });

test("every file of the seed is valid, and the same on every run", () => {
  // `readSeed` checks each body, reference and value with the model's own rules, and throws.
  const again = readSeed(dir, { today: new Date(2026, 11, 29) });
  assert.deepEqual(again.files, seed.files);
  const ids = [...seed.photos, ...seed.files, seed.script].map((f) => f.id);
  assert.equal(new Set(ids).size, ids.length);
});

test("the seed has something for every part of the app", () => {
  const types = new Set(seed.files.map((f) => f.type));
  for (const t of ["folder", "collection", "property", "preset", "set", "location", "person", "shot", "progression", "sketch", "composition", "template", "board", "flow", "timeline", "shotlist", "filter", "shortcut"]) assert.ok(types.has(t), t);
  const made = new Set(seed.script.plan.make.map((m) => m.type));
  for (const t of ["scene", "character", "extra", "prop", "vehicle", "costume", "makeup", "animal", "sound", "effect", "dressing"]) assert.ok(made.has(t), t);
  assert.ok(!made.has("set"), "the headings name the sets that are there");
});

test("props have a content with folders, and a board shows it as it is", () => {
  const files = new Map([...seed.photos.map((p) => ({ ...p, type: "photo" })), ...seed.files].map((f) => [f.id, f]));
  for (const m of seed.script.plan.make) files.set(m.id, { id: m.id, type: m.type, refs: [] });
  for (const c of seed.contents) { const after = afterContent(c.ops, (id) => files.get(id), (id, name, inside) => ({ id, type: "content-folder", name, internal_of: inside, refs: [] })); assert.ok(after.size, c.key); for (const [id, f] of after) files.set(id, f); }
  assert.deepEqual(seed.contents.map((c) => c.key), ["prop:torch", "content-folder:torch-brainstorming", "content-folder:torch-light", "prop:field-recorder", "content-folder:recorder-found"]);
  const board = seed.files.find((f) => f.key === "board:props"), state = boardLinks(board.body.objects, { files, defs: [] });
  assert.deepEqual([...state.objects], [], "nothing lacks a link or stands outside of its area");
  assert.ok([...state.areas.values()].every((a) => !a.problem && !a.notPlaced.length), "everything linked is on it");
});

test("days are counted from today", () => {
  assert.deepEqual(seed.files.filter((f) => f.type === "shotlist").map((f) => f.body.date), ["2026-12-29", "2027-01-05"]);
});

test("the data names no account, address or device", () => {
  // Mail addresses of invented people are in the one domain nobody can have.
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && !e.name.endsWith(".jpg")).map((e) => join(e.parentPath, e.name));
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    assert.doesNotMatch(text, /[\w.+-]+@(?!(?:[\w-]+\.)*example\b)[\w-]+(?:\.\w+)+|\b(?:\d{1,3}\.){3}\d{1,3}\b|(?:[0-9a-f]{2}:){5}[0-9a-f]{2}/i, f);
    assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}-/i, `${f}: files are named by their keys, never by an id`);
  }
});

test("a key that names nothing is said with the file it is in", () => {
  const at = mkdtempSync(join(tmpdir(), "seed-"));
  writeFileSync(join(at, "project.json"), JSON.stringify({ key: "x", name: "X" }));
  writeFileSync(join(at, "photos.json"), JSON.stringify({ date: "2026-01-01", camera: {}, photos: [] }));
  mkdirSync(join(at, "files"));
  const file = (o) => writeFileSync(join(at, "files", "a.json"), JSON.stringify([o]));
  file({ key: "set:hall", name: "Hall", content: ["photo:gone"] });
  assert.throws(() => readSeed(at), { message: 'set:hall: there is no "photo:gone"' });
  file({ key: "sketch:a", name: "A", paper: { aspect: 1 }, objects: [{ kind: "rect", x: "left", y: 0, w: 1, h: 1 }] });
  assert.throws(() => readSeed(at), /sketch:a: an object's box/);
});

test("pictures that git-lfs did not fetch are told from pictures", () => {
  const at = mkdtempSync(join(tmpdir(), "seed-"));
  assert.throws(() => readPictures(at, ["a"]), (e) => e instanceof SeedError && /git lfs pull/.test(e.message));
  writeFileSync(join(at, "a.jpg"), "version https://git-lfs.github.com/spec/v1\noid sha256:0\nsize 1\n");
  assert.throws(() => readPictures(at, ["a"]), /only Git LFS pointers/);
  writeFileSync(join(at, "a.jpg"), "hello");
  assert.throws(() => readPictures(at, ["a"]), /no JPEG/);
});

test("anything in a JPEG besides the picture is found", () => {
  const segment = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  const jpeg = (...middle) => Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")), ...middle, segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 0xff, 0, 2, 0xff, 0xd0, 3, 0xff, 0xd9])]);
  assert.equal(kindOf(jpeg()), "jpeg");
  assert.deepEqual(metadataOf(jpeg()), []);
  assert.match(metadataOf(jpeg(segment(0xe1, Buffer.from("Exif\0\0")))).join(), /APP1/);
  assert.match(metadataOf(jpeg(segment(0xfe, Buffer.from("a note")))).join(), /COM/);
  assert.match(metadataOf(Buffer.concat([jpeg(), Buffer.from("more")])).join(), /4 bytes after the end/);
});

test("a seed goes to this machine only, and ids follow from names", () => {
  assert.throws(() => localApi("https://openclapper.example"), SeedError);
  assert.equal(localApi("http://localhost:9000"), "http://localhost:9000");
  assert.equal(uuid("photo:0"), uuid("photo:0"));
});
