import { test } from "node:test";
import assert from "node:assert/strict";
import { browsable, cardLines, folderArt, listed, type Listed } from "./listing.ts";

const f = (id: string, type: string, container: string | null = null, taken?: string, internal_of: string | null = null): Listed => ({ id, type, name: id, container, internal_of, created_at: "2026-12-01T00:00:00Z", photo: taken ? { taken_at: `2026-12-${taken}T00:00:00Z` } : null });
const FILES = browsable([
  f("Night", "folder"), f("Deep", "folder", "Night"), f("Notes", "folder"),
  f("Shot 10", "shot", "Deep"), f("Shot 2", "shot"), f("Set 1", "set", "Notes"),
  f("Coll", "collection", "Night"), f("p1", "photo", "Coll", "02"), f("p2", "photo", "Coll", "04"), f("p3", "photo", null, "03"),
  f("inside", "sketch", null, undefined, "Shot 2"), f("Status", "property"),
]);
const ids = (o: Parameters<typeof listed>[1]) => listed(FILES, o).map((x) => x.id);

test("a place lists what lies in it, folders first; nothing internal, no settings", () => {
  assert.deepEqual(ids({ folder: null }), ["Night", "Notes", "p3", "Shot 2"]);
  assert.deepEqual(ids({ folder: "Night" }), ["Coll", "Deep"]);
});

test("the default folders stand before one's own, in their own order", () => {
  const at = (id: string, fixed: string, container: string | null = null): Listed => ({ ...f(id, "folder", container), fixed });
  const files = [f("Boats", "folder"), at("Shots", "shot"), at("Desktop", "desktop"), at("Photos", "photo"), at("Breakdown", "breakdown"), f("Loose", "shot")];
  assert.deepEqual(listed(files, { folder: null }).map((x) => x.id), ["Photos", "Shots", "Breakdown", "Desktop", "Boats", "Loose"]);
});

test("narrowed to a type only the folders that hold it at any depth are left", () => {
  assert.deepEqual(ids({ folder: null, type: "shot" }), ["Night", "Shot 2"]);
  assert.deepEqual(ids({ folder: "Night", type: "shot" }), ["Deep"]);
  assert.deepEqual(ids({ folder: null, type: "photo" }), ["Night", "p3"]);
  assert.deepEqual(ids({ folder: null, type: "location" }), []);
});

test("without folders everything of the type is one list; a collection is one of the photos, by its newest", () => {
  assert.deepEqual(ids({ folder: null, type: "shot", flat: true }), ["Shot 2", "Shot 10"]);
  assert.deepEqual(ids({ folder: null, type: "photo", flat: true }), ["Coll", "p3"]);
  assert.deepEqual(ids({ folder: "Coll", type: "photo", flat: true }), ["p2", "p1"]);
});

test("a search looks through everything below the place", () => {
  const find = (word: string) => (x: Listed) => x.name.includes(word);
  assert.deepEqual(ids({ folder: null, matches: find("Shot") }), ["Shot 2", "Shot 10"]);
  assert.deepEqual(ids({ folder: "Night", type: "shot", matches: find("Shot") }), ["Shot 10"]);
  assert.deepEqual(ids({ folder: "Notes", matches: find("Shot") }), []);
  assert.deepEqual(ids({ folder: null, matches: find("p1") }), ["p1"]);
});

test("a folder's text never reaches its icon, whatever the card's size and the font's", () => {
  for (const h of [90, 110, 124, 150, 190, 240]) for (const scale of [0.85, 1, 1.3, 1.6, 2]) {
    const name = 18 * scale, count = 16 * scale, l = cardLines(h, name, count), { top, size } = folderArt(h);
    assert.ok(l.name >= 1);
    if (l.count) assert.ok(top + size + l.name * name + l.count * count <= h, `${h} at ${scale}`);
  }
  assert.deepEqual([cardLines(240, 18, 16), cardLines(150, 23.4, 20.8), cardLines(110, 18, 16), cardLines(90, 36, 32)], [{ name: 2, count: 2 }, { name: 1, count: 2 }, { name: 1, count: 1 }, { name: 1, count: 0 }]);
});
