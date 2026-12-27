import { test } from "node:test";
import assert from "node:assert/strict";
import { canReorder, duplicate, group, nextName, placeAt, reorder, ungroup, type Stacked } from "./stack.ts";

const o = (id: string, more: Partial<Stacked> = {}): Stacked => ({ id, kind: "rect", name: id.toUpperCase(), ...more });
const ids = (os: readonly Stacked[]) => os.map((x) => x.id).join(" ");
/** a, a group of b and c, d. */
const stack = [o("a"), o("b", { group: "g" }), o("c", { group: "g" }), o("g", { kind: "group" }), o("d")];
let n = 0;
const id = () => `n${n++}`;

test("the order: one step, all the way, a group as one, a member inside its group", () => {
  assert.equal(ids(reorder(stack, ["a"], "forward")), "b c g a d");
  assert.equal(ids(reorder(stack, ["a"], "front")), "b c g d a");
  assert.equal(ids(reorder(stack, ["g"], "back")), "b c g a d");
  assert.equal(ids(reorder(stack, ["c"], "backward")), "a c b g d");
  assert.equal(ids(reorder(stack, ["a", "g"], "front")), "d a b c g");
  assert.equal(canReorder(stack, ["d"], "front"), false);
  assert.equal(canReorder(stack, ["a", "d"], "front"), true);
});

test("a drag in the layer list puts an object or a group at a place among the others", () => {
  assert.equal(ids(placeAt(stack, "d", 0)), "d a b c g");
  assert.equal(ids(placeAt(stack, "g", 2)), "a d b c g");
  assert.equal(ids(placeAt(stack, "a", 99)), "b c g d a");
  assert.equal(ids(placeAt(stack, "b", 0)), ids(stack));
});

test("copies are numbered, never “copy copy”", () => {
  assert.equal(nextName("Blue", []), "Blue 2");
  assert.equal(nextName("Shot 7", ["Shot 7"]), "Shot 8");
  assert.equal(nextName("Blue", ["Blue 2", "Blue 3"]), "Blue 4");
});

test("a copy goes on top; a group with its members; a member alone leaves its group", () => {
  n = 0;
  const g = duplicate(stack, ["g", "b"], id);
  assert.equal(ids(g.copies), "n1 n2 n0");
  assert.deepEqual(g.copies.map((c) => c.group ?? null), ["n0", "n0", null]);
  assert.equal(g.copies[2].name, "G 2");
  const b = duplicate(stack, ["b"], id).copies;
  assert.deepEqual(b.map((c) => [c.name, c.group]), [["B 2", null]]);
  // One without a name stays without; two copies at once do not take the same number.
  assert.deepEqual(duplicate([o("x", { name: "" }), o("y", { name: "Y" }), o("z", { name: "Y" })], ["x", "y", "z"], id).copies.map((c) => c.name), ["", "Y 2", "Y 3"]);
});

test("a group stands where the topmost of its members stood, and back", () => {
  const made = group(stack, ["a", "d"], () => o("h", { kind: "group" }))!;
  assert.equal(ids(made.objs), "b c g a d h");
  assert.equal(made.id, "h");
  assert.equal(group(stack, ["a", "g"], () => o("h", { kind: "group" })), null, "a group is not put into a group");
  const apart = ungroup(made.objs, "h");
  assert.equal(ids(apart), "b c g a d");
  assert.ok(apart.slice(3).every((x) => !x.group));
});
