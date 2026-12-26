import { test } from "node:test";
import assert from "node:assert/strict";
import { belongings, type RelatedFile } from "./relations.ts";
import type { Named } from "./properties.ts";

const def = (id: string, type: string, target: string, many = false): Named => ({ id, name: id, def: { field: "reference", targets: [target], many, attached: [{ type }], order: 0 } });
const DEFS = [def("Set", "shot", "set"), def("Locations", "set", "location", true), def("Follows", "shot", "shot")];
const f = (id: string, type: string, more: Partial<RelatedFile> = {}): RelatedFile => ({ id, type, ...more });
const content = (...ids: string[]) => ids.map((to) => ({ kind: "content", to }));

const FILES = [
  f("harbour", "location"), f("town", "location"),
  f("pier", "set", { values: { Locations: ["harbour"] }, refs: content("moodboard") }),
  f("s1", "shot", { values: { Set: ["pier"], Follows: ["s2"] }, refs: content("p1", "prog") }),
  f("s2", "shot", { refs: content("p2") }),
  f("prog", "progression", { internal_of: "s1", refs: [{ kind: "item", to: "p3" }, { kind: "item", to: "p2" }, { kind: "overlay", to: "marks" }] }),
  f("marks", "canvas", { internal_of: "prog" }), f("sketch", "canvas", { internal_of: "s1" }),
  f("p1", "photo"), f("p2", "photo"), f("p3", "photo"), f("moodboard", "photo"), f("loose", "photo"),
  f("list", "shotlist", { refs: [{ kind: "item", to: "s2" }, { kind: "target", to: "harbour" }] }),
];
const of = (files: RelatedFile[], id: string) => [...belongings(DEFS, files)(id)].sort();

test("the chain goes from a file to its shot, the shot's set and the set's location", () => {
  assert.deepEqual(of(FILES, "p1"), ["harbour", "pier", "s1"]);
  assert.deepEqual(of(FILES, "s1"), ["harbour", "pier"]);
  assert.deepEqual(of(FILES, "pier"), ["harbour"]);
  assert.deepEqual(of(FILES, "harbour"), []);
  assert.deepEqual(of(FILES, "loose"), []);
});

test("what a progression shows belongs to its shot, internal files too", () => {
  assert.deepEqual(of(FILES, "p3"), ["harbour", "pier", "s1"]);
  assert.deepEqual(of(FILES, "p2"), ["harbour", "pier", "s1", "s2"], "in one shot's content and shown by another's progression");
  assert.deepEqual(of(FILES, "marks"), ["harbour", "pier", "s1"]);
  assert.deepEqual(of(FILES, "sketch"), ["harbour", "pier", "s1"]);
  assert.deepEqual(of(FILES, "prog"), ["harbour", "pier", "s1"]);
});

test("a set's own content belongs to it; a shot list and a shot that is followed hold nothing", () => {
  assert.deepEqual(of(FILES, "moodboard"), ["harbour", "pier"]);
  assert.deepEqual(of(FILES, "s2"), []);
});

test("a timeline holds what its clips show, and what those hold", () => {
  const files = [...FILES, f("cut", "timeline", { refs: [{ kind: "clip", to: "loose" }, { kind: "clip", to: "s2" }] })];
  assert.deepEqual(of(files, "loose"), ["cut"]);
  assert.deepEqual(of(files, "p2"), ["cut", "harbour", "pier", "s1", "s2"]);
  assert.deepEqual(of(files, "harbour"), []);
});

test("a binned file ends the chain, and a way back to itself does too", () => {
  assert.deepEqual(of(FILES.map((x) => (x.id === "pier" ? { ...x, deleted_at: "2026-12-26" } : x)), "p1"), ["s1"]);
  assert.deepEqual(of([f("a", "shot", { refs: content("b") }), f("b", "shot", { refs: content("a") })], "a"), ["b"]);
});
