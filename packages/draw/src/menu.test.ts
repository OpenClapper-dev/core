import { test } from "node:test";
import assert from "node:assert/strict";
import { can, menuFor, type DrawMenuEntry } from "./menu.ts";
import type { Obj } from "./units.ts";

const o = (id: string, more: Partial<Obj> = {}): Obj => ({ id, kind: "rect", name: id, x: 0, y: 0, w: 1, h: 1, stroke: 1, width: 1, opacity: 1, visible: true, locked: false, ...more });
const stack = [o("a"), o("b", { group: "g" }), o("c", { group: "g" }), o("g", { kind: "group" }), o("d"), o("x", { locked: true })];
const menu = (ids: string[], objs = stack) => menuFor(objs, ids, (k) => k, () => {});
const named = (es: DrawMenuEntry[]) => es.flatMap((e) => ("id" in e ? [e] : []));
const on = (ids: string[], objs = stack) => named(menu(ids, objs)).filter((e) => !e.disabled).map((e) => e.id).join(" ");

test("one object: everything but Group", () => {
  assert.equal(named(menu(["a"])).map((e) => e.label).join(", "), "Bring to front, Bring forward, Send backward, Send to back, Duplicate, Group, Lock, Hide, Delete");
  assert.equal(on(["a"]), "front forward duplicate lock hide remove");
});

test("several can be grouped, a group taken apart", () => {
  assert.equal(on(["a", "d"]), "front forward backward back duplicate group lock hide remove");
  assert.ok(on(["g"]).includes("ungroup"));
  assert.equal(can(stack, ["a", "g"], "group"), false);
});

test("a member moves inside its group and is not copied by itself", () => {
  assert.equal(on(["b"]), "front forward lock hide remove");
  assert.equal(can(stack, ["b", "g"], "duplicate"), true);
});

test("a locked object has only the way out, and no command works on it", () => {
  assert.deepEqual(named(menu(["x"])).map((e) => e.label), ["Unlock"]);
  for (const k of ["front", "back", "duplicate", "remove"] as const) assert.equal(can(stack, ["x"], k), false);
  const held = stack.map((s) => (s.id === "g" ? { ...s, locked: true } : s));
  assert.deepEqual(named(menu(["b"], held)).map((e) => e.label), ["Unlock the group"]);
  // With others selected they are what the menu is about.
  assert.ok(on(["a", "x"]).startsWith("front forward"));
  assert.equal(can(stack, ["a", "x"], "group"), false);
});

test("a hidden object can be shown", () => {
  assert.ok(on(["a"], [o("a", { visible: false })]).includes("show"));
});

test("what stands once has no copy and goes into no group, nor does a group that holds it", () => {
  const os = [o("a"), o("b"), o("c", { group: "g" }), o("g", { kind: "group" })], once = (x: Obj) => x.id === "a" || x.id === "c";
  assert.equal(can(os, ["a"], "duplicate", once), false);
  assert.equal(can(os, ["a", "b"], "group", once), false);
  assert.equal(can(os, ["g"], "duplicate", once), false);
  assert.equal(can(os, ["b"], "duplicate", once), true);
  assert.equal(can(os, ["a"], "remove", once), true);
});
