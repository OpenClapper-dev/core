import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultFolderAt, defaultFolderOf, defaultFolders, defaultKeyOf, fixedRank, isDefaultFolder, placeBeside, registerDefaultFolder } from "./defaultFolders.ts";
import "./types.ts";

test("one folder per type one makes, in the launcher's order, Breakdown's inside Breakdown", () => {
  const all = defaultFolders(), top = all.filter((d) => !d.in);
  assert.deepEqual(top.map((d) => d.name), ["Photos", "Shots", "Sets", "Locations", "Team", "Sketches", "Compositions", "Templates", "Stages", "Boards", "Shot lists", "Timelines", "Scripts", "Breakdown"]);
  assert.deepEqual(all.filter((d) => d.in).map((d) => [d.in, d.name]).slice(0, 3), [["breakdown", "Scenes"], ["breakdown", "Characters"], ["breakdown", "Extras"]]);
  for (const d of all) if (d.in) assert.ok(all.findIndex((x) => x.key === d.in) < all.indexOf(d), "what holds another is made first");
  assert.ok(fixedRank("photo") < fixedRank("shot") && fixedRank("script") < fixedRank("desktop") && fixedRank("desktop") < fixedRank("settings"));
});

test("a type's folder; a collection lies with the photos, a folder and a shortcut have none", () => {
  assert.deepEqual(["shot", "collection", "character", "folder", "shortcut", "progression", "preset"].map((t) => defaultKeyOf(t)), ["shot", "photo", "character", null, null, null, null]);
  assert.deepEqual(["breakdown", "photo", "collection", "desktop", "settings", null].map(isDefaultFolder), [true, true, false, false, false, false]);
  assert.equal(defaultKeyOf("t-flow"), null);
  registerDefaultFolder("t-flow", "t-ext");
  assert.equal(defaultKeyOf("t-flow"), "t-flow");
  assert.equal(defaultFolders().at(-1)?.extension, "t-ext");
});

test("a home has one per type one makes there, and the folders are found in either root", () => {
  assert.deepEqual(defaultFolders("home").map((d) => d.name), ["Photos", "Sketches", "Compositions", "Templates", "Boards", "Scripts", "Optics presets", "Camera layouts"]);
  assert.deepEqual(["photo", "collection", "preset", "layout", "shot", "device", "t-flow"].map((t) => defaultKeyOf(t, "home")), ["photo", "photo", "preset", "layout", null, null, null]);
  registerDefaultFolder("t-remote", "t-ext", "home");
  assert.deepEqual([defaultKeyOf("t-remote"), defaultKeyOf("t-remote", "home"), defaultFolders("home").at(-1)?.extension], [null, "t-remote", "t-ext"]);
  assert.deepEqual(["preset", "layout", "t-remote", "device"].map(isDefaultFolder), [true, true, true, false]);
  assert.ok(fixedRank("script") < fixedRank("preset") && fixedRank("layout") < fixedRank("desktop"));
});

const f = (id: string, container: string | null = null, fixed: string | null = null) => ({ id, container, fixed });
const FILES = new Map([f("photos", null, "photo"), f("refs", "photos"), f("sketches", null, "sketch"), f("desk", null, "desktop"), f("day1"), f("unit", "day1")].map((x) => [x.id, x]));
test("a file made from another lies beside it in a folder of one's own, else in its type's folder", () => {
  assert.equal(defaultFolderOf(FILES.values(), "sketch")?.id, "sketches");
  assert.equal(defaultFolderOf(FILES.values(), "board"), null);
  assert.equal(defaultFolderAt(FILES, "refs")?.id, "photos");
  assert.deepEqual(["photos", "refs", null, "unit", "desk", "gone"].map((at) => placeBeside(FILES, at, "sketch")), ["sketches", "sketches", "sketches", "unit", "desk", "sketches"]);
});
