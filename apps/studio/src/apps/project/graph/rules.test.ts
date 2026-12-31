import assert from "node:assert/strict";
import { test } from "node:test";
import { ANY_FILE, ON_NO_TYPE, type Named, type PropertyDef } from "@openclapper/model";
import { attach, detach, dropOn, flipHidden, freeName, refer, referInstead, reorder } from "./rules.ts";

const base = (more: Partial<PropertyDef> = {}): PropertyDef => ({ field: "reference", targets: ["set"], many: false, attached: [{ type: "shot" }], order: 0, ...more });
const defs = (...orders: number[]): Named[] => orders.map((order, i) => ({ id: "abcdefgh"[i], name: "abcdefgh"[i], def: base({ order }) }));
/** The catalogue's order after the changes. */
const after = (list: Named[], changed: { id: string; order: number }[]) => list.map((d) => ({ id: d.id, order: changed.find((c) => c.id === d.id)?.order ?? d.def.order })).sort((x, y) => x.order - y.order).map((d) => d.id).join("");

test("types it is on, hidden there, what it refers to", () => {
  assert.deepEqual(attach("set")(base()).attached, [{ type: "shot" }, { type: "set" }]);
  const same = base();
  assert.equal(attach("shot")(same), same);
  assert.deepEqual(detach("shot")(base()).attached, []);
  assert.deepEqual(flipHidden("shot")(base()).attached, [{ type: "shot", hidden: true }]);
  assert.deepEqual(flipHidden("shot")(flipHidden("shot")(base())).attached, [{ type: "shot" }]);
  assert.deepEqual(refer("location", true)(base()).targets, ["set", "location"]);
  assert.deepEqual(refer("set", false)(base()).targets, []);
  assert.deepEqual(refer(ANY_FILE, true)(base()).targets, []);
  assert.deepEqual(referInstead("set", "location")(base({ targets: ["shot", "set"] })).targets, ["shot", "location"]);
  assert.deepEqual(referInstead(ANY_FILE, "location")(base({ targets: [] })).targets, ["location"]);
  assert.deepEqual(referInstead("set", ANY_FILE)(base()).targets, []);
});

test("a free name", () => {
  assert.equal(freeName("Set", ["Location"]), "Set");
  assert.equal(freeName("Set", ["Set", "Set 2"]), "Set 3");
});

test("another place changes the one property, beside what it passed", () => {
  const list = defs(0, 1, 2, 3, 4);
  // b, d and e are on the node; a and c are elsewhere.
  const down = reorder(list, ["b", "d", "e"], 0, 1);
  assert.equal(down.length, 1);
  assert.equal(after(list, down), "acdbe");
  assert.equal(after(list, reorder(list, ["b", "d", "e"], 2, 0)), "aebcd");
  assert.equal(after(list, reorder(list, ["b", "d", "e"], 0, 2)), "acdeb");
  assert.equal(after(list, reorder(list, ["a", "d"], 1, 0)), "dabce");
});

test("without a number between two they are numbered afresh", () => {
  const list = defs(1, 1, 1, 5), changed = reorder(list, ["a", "b", "c"], 2, 1);
  assert.equal(after(list, changed), "acbd");
  assert.ok(changed.length > 1);
});

test("a drop says what it does, and is not taken where it would change nothing", () => {
  const own: Named = { id: "own", name: "Scene", def: base({ system: "shot.scene", targets: ["scene"] }) }, all = [...defs(0), own], named = (t: string) => (t === ANY_FILE ? "any file" : `${t}s`), on = (d: Parameters<typeof dropOn>[0], t: string) => dropOn(d, t, all, named)?.says ?? null;
  assert.equal(on({ kind: "row", id: "a", from: "shot" }, "set"), "Add to sets");
  assert.equal(on({ kind: "row", id: "a", from: "shot" }, "shot"), null);
  assert.equal(on({ kind: "row", id: "a", from: "shot" }, ANY_FILE), null);
  assert.equal(on({ kind: "row", id: "own", from: "shot" }, "photo"), "Add to photos");
  assert.equal(on({ kind: "new", from: "shot" }, "shot"), "New reference to shots");
  assert.equal(on({ kind: "new", from: "shot" }, ANY_FILE), "New reference to any file");
  assert.equal(on({ kind: "new", from: "shot" }, ON_NO_TYPE), null);
  assert.equal(on({ kind: "end", id: "a", was: "set" }, "location"), "Refer to locations instead");
  assert.equal(on({ kind: "end", id: "a", was: "set" }, "set"), null);
  assert.equal(on({ kind: "end", id: "own", was: "scene" }, "set"), null);
});
