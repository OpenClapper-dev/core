import { test } from "node:test";
import assert from "node:assert/strict";
import { canGroup, canLane, changedLast, editTargets, filesBelow, groupFiles, holdersOf, lanesOf, NO_VALUE, sortFiles, stackCollections } from "./browse.ts";
import type { Named, PropertyDef } from "./properties.ts";
import { propertyReader } from "./values.ts";

const at = (id: string, type: string, container: string | null = null) => ({ id, type, container });
const TREE = [at("moves", "folder"), at("old", "folder", "moves"), at("empty", "folder"), at("coll", "collection", "old"), at("photo", "photo", "coll"), at("shot", "shot", "moves"), at("top", "shot")];

test("the tree narrowed to a type keeps the folders that hold it at any depth", () => {
  assert.deepEqual([...holdersOf(TREE, (f) => f.type === "photo")].sort(), ["coll", "moves", "old"]);
  assert.deepEqual([...holdersOf(TREE, (f) => f.type === "shot")], ["moves"]);
  assert.equal(holdersOf(TREE, (f) => f.type === "set").size, 0);
});

test("below a folder is everything inside it, not the folder itself", () => {
  const ids = (folder: string | null) => filesBelow(TREE, folder).map((f) => f.id);
  assert.deepEqual(ids("moves"), ["old", "coll", "photo", "shot"]);
  assert.deepEqual(ids("empty"), []);
  assert.equal(ids(null).length, TREE.length);
  assert.deepEqual(filesBelow([at("a", "folder", "b"), at("b", "folder", "a")], "x"), [], "a ring of folders ends");
});

let n = 0;
const file = (name: string, type = "shot", values: Record<string, unknown> = {}, created_at = "2026-12-01T00:00:00Z") => ({ id: `f${++n}`, name, type, created_at, values });
const prop = (id: string, def: Partial<PropertyDef>): Named => ({ id, name: id, def: { field: "text", attached: [{ type: "shot" }], order: 0, ...def } });
const STATUS = prop("Status", { field: "choice", options: [{ id: "w", label: "Wanted", color: 1 }, { id: "a", label: "Approved", color: 2 }] });
const SET = prop("Set", { field: "reference", targets: ["set"], many: false });
const NIGHT = prop("Night", { field: "yesno" });

test("one key, then name and age, whichever the direction; without a value last", () => {
  const list = [file("Shot 10"), file("Shot 2"), file("Same", "shot", {}, "2026-12-03T00:00:00Z"), file("Same", "shot", {}, "2026-12-02T00:00:00Z")];
  const keys: Record<string, number | null> = { [list[0].id]: 1, [list[1].id]: 1, [list[2].id]: null, [list[3].id]: null };
  const order = (dir: 1 | -1) => sortFiles(list, (f) => keys[f.id], dir).map((f) => `${f.name} ${f.created_at.slice(9, 10)}`);
  assert.deepEqual(order(1), ["Shot 2 1", "Shot 10 1", "Same 2", "Same 3"]);
  assert.deepEqual(order(-1), order(1));
  assert.deepEqual(sortFiles(list, (f) => f.name, -1).map((f) => f.name), ["Shot 10", "Shot 2", "Same", "Same"]);
});

test("a start screen lists what was changed last first, a file never changed by when it was made", () => {
  const f = (id: string, created_at: string, updated_at: string | null = null) => ({ id, created_at, updated_at });
  assert.deepEqual(changedLast([f("a", "2026-12-01"), f("b", "2026-12-02"), f("c", "2026-11-01", "2026-12-03")]).map((x) => x.id), ["c", "b", "a"]);
});

test("groups stand in the order of the property, No value last", () => {
  const front = file("Front", "set"), back = file("Back", "set");
  const files = [
    file("1", "shot", { Status: "a", Set: [front.id], Night: true }), file("2", "shot", {}), file("3", "shot", { Status: "w", Set: [back.id], Night: false }),
    file("4", "shot", { Status: "a", Set: ["gone"] }), file("5", "photo", { Status: "w" }),
  ];
  const read = propertyReader([STATUS, SET, NIGHT], [...files, front, back]);
  const groups = (by: Named) => groupFiles(files, by, read).map((g) => `${g.label}: ${g.files.map((f) => f.name).join()}`);
  assert.deepEqual(groups(STATUS), ["Wanted: 3", "Approved: 1,4", "No value: 2,5"], "the options' order, not the alphabet's; a photo does not carry it");
  assert.deepEqual(groups(SET), ["Back: 3", "Front: 1", "Missing file: 4", "No value: 2,5"]);
  assert.deepEqual(groups(NIGHT), ["No: 3", "Yes: 1", "No value: 2,4,5"]);
  assert.equal(groupFiles(files, STATUS, read).at(-1)!.id, NO_VALUE);
});

test("two sets of one name are two groups", () => {
  const a = file("Front", "set"), b = file("Front", "set"), files = [file("1", "shot", { Set: [a.id] }), file("2", "shot", { Set: [b.id] })];
  assert.equal(groupFiles(files, SET, propertyReader([SET], [...files, a, b])).length, 2);
});

test("a choice, a reference to one file and yes / no group a list", () => {
  assert.deepEqual([STATUS, SET, NIGHT].map((d) => canGroup(d.def)), [true, true, true]);
  for (const d of [{ field: "multi" }, { field: "text" }, { field: "reference", many: true }, { field: "date" }] as Partial<PropertyDef>[]) assert.equal(canGroup(prop("x", d).def), false);
});

test("lanes of a reference: every file it may refer to by its label, also empty ones, No value last", () => {
  const sets = [file("Set 10", "set"), file("Set 2", "set"), file("Attic", "set")];
  const binned = { ...file("Binned", "set"), deleted_at: "2026-12-02" }, internal = { ...file("Inside", "set"), internal_of: "x" };
  const shots = [file("1", "shot", { Set: [sets[0].id] }), file("2"), file("3", "shot", { Set: ["gone"] }), file("4", "photo")];
  const all = [...shots, ...sets, binned, internal, file("Not a set", "location")], read = propertyReader([SET, STATUS], all);
  const lanes = lanesOf(shots, SET, read, all);
  assert.deepEqual(lanes.map((l) => `${l.label}: ${l.files.map((f) => f.name).join()}`), ["Attic: ", "Missing file: 3", "Set 2: ", "Set 10: 1", "No value: 2"], "a photo does not carry it");
  assert.deepEqual(lanes.map((l) => l.target?.name), ["Attic", undefined, "Set 2", "Set 10", undefined]);
  assert.equal(lanes.at(-1)!.value, null);
  assert.deepEqual(lanesOf(shots, SET, read, all, { hideEmpty: true }).map((l) => l.label), ["Missing file", "Set 10", "No value"]);
  assert.deepEqual(lanesOf([shots[0]], SET, read, all, { hideEmpty: true }).map((l) => l.label), ["Set 10"]);
});

test("lanes of a choice stand in the order of its options; a reference to any type has lanes for what is named", () => {
  const shots = [file("1", "shot", { Status: "a" }), file("2")], read = propertyReader([STATUS], shots);
  assert.deepEqual(lanesOf(shots, STATUS, read, shots).map((l) => [l.value, l.files.length]), [["w", 0], ["a", 1], [null, 1]]);
  const any = prop("Any", { field: "reference", many: false }), pier = file("Pier", "location"), shot = file("3", "shot", { Any: [pier.id] }), all = [shot, pier, ...shots];
  assert.deepEqual(lanesOf([shot], any, propertyReader([any], all), all).map((l) => l.label), ["Pier", "No value"]);
});

test("a choice and a reference to one file make lanes", () => {
  assert.deepEqual([STATUS, SET, NIGHT, prop("x", { field: "multi" }), prop("y", { field: "reference", many: true })].map((d) => canLane(d.def)), [true, true, false, false, false]);
});

const HELD: Record<string, string[]> = { c1: ["p1", "p2"], c2: ["p3"], empty: [] };
const item = (id: string) => ({ id, type: id.startsWith("p") ? "photo" : id.startsWith("s") ? "shot" : "collection" });
const photosOf = (c: { id: string }) => HELD[c.id].map(item);

test("a change of properties goes to a collection's photos, each once", () => {
  const t = editTargets(["p1", "c1", "p9", "c2", "s1", "empty"].map(item), photosOf);
  assert.deepEqual(t.files.map((f) => f.id), ["p1", "p9", "s1", "p2", "p3"]);
  assert.deepEqual([t.through, t.collections.length], [2, 3], "p1 is selected itself");
  assert.deepEqual(editTargets([item("p1")], photosOf), { files: [item("p1")], collections: [], through: 0 });
});

test("a list shows a collection as one card or as its photos, each photo once", () => {
  const files = ["c1", "empty", "p1", "p2", "p9"].map(item);
  const ids = (o: Partial<Parameters<typeof stackCollections<ReturnType<typeof item>>>[1]>) => stackCollections(files, { photosOf, matches: () => true, ...o }).map((f) => f.id);
  assert.deepEqual(ids({}), ["c1", "empty", "p9"]);
  assert.deepEqual(ids({ spread: true }), ["p1", "p2", "empty", "p9"], "an empty one has nothing to spread");
  assert.deepEqual(ids({ matches: (f) => f.id === "p1" || f.id === "p2" }), ["c1"], "all of its photos match");
  assert.deepEqual(ids({ matches: (f) => f.id === "p1" }), ["p1"], "one card would stand for a photo that does not match");
  assert.deepEqual(ids({ matches: (f) => f.id === "p1", whole: true }), ["p1"], "listed itself; the collection adds nothing");
  assert.deepEqual(ids({ matches: (f) => f.id === "c1" }), ["c1"], "found by its own name");
  assert.deepEqual(ids({ together: () => false }), ["p1", "p2", "empty", "p9"]);
});

test("a collection stands in the group of its photos", () => {
  const photo = file("p", "photo", { Mood: "a" }), coll = file("c", "collection"), mood = prop("Mood", { field: "choice", options: STATUS.def.options, attached: [{ type: "photo" }] });
  const read = propertyReader([mood], [photo, coll]);
  assert.deepEqual(groupFiles([coll], mood, read, () => photo).map((g) => g.label), ["Approved"]);
});

test("scenes are called by their number and name, and stand in the script's order", () => {
  const NUMBER = prop("Number", { attached: [{ type: "scene" }], system: "scene.number" }), SCENE = prop("Scene", { field: "reference", targets: ["scene"], many: false });
  const scenes = ["13", "2", "A2", "12A", "12", ""].map((x) => file(`EXT. ${x || "NOWHERE"}`, "scene", x ? { Number: x } : {})), read = propertyReader([NUMBER, SCENE], [...scenes]);
  assert.deepEqual(sortFiles(scenes, read.nameOrder).map((f) => read.label(f)), ["A2 · EXT. A2", "2 · EXT. 2", "12 · EXT. 12", "12A · EXT. 12A", "13 · EXT. 13", "EXT. NOWHERE"]);
  assert.equal(read.ownName(scenes[0]), null, "the name is in the label");
  const shots = [file("S1", "shot", { Scene: [scenes[0].id] }), file("S2", "shot", { Scene: [scenes[2].id] })], all = [...scenes, ...shots], of = propertyReader([NUMBER, SCENE], all);
  assert.deepEqual(lanesOf(shots, SCENE, of, all).map((l) => l.label).slice(0, 3), ["A2 · EXT. A2", "2 · EXT. 2", "12 · EXT. 12"]);
  assert.deepEqual(groupFiles(shots, SCENE, of).map((g) => g.label), ["A2 · EXT. A2", "13 · EXT. 13"]);
  assert.deepEqual(sortFiles(scenes, (f) => read.sort(f, NUMBER)).map((f) => f.name).slice(0, 2), ["EXT. A2", "EXT. 2"]);
  const shown = propertyReader([NUMBER], scenes, { scene: "Number" });
  assert.deepEqual([shown.label(scenes[1]), shown.ownName(scenes[1])], ["2", "EXT. 2"], "what the project shows scenes as goes first");
});
