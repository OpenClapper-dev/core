import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReviewRow } from "@openclapper/model";
import { changeWords, doneWords, optionWords, planWords, rowWords, type Words } from "./reviewText.ts";

const w: Words = { file: (id) => ({ a: "ANNA", b: "BEN", q: "QUAY" })[id] ?? id, scene: (id) => (id === "s3" ? "3" : null) };
const row = (r: Partial<ReviewRow>): ReviewRow => ({ id: "x", group: "scene", kind: "change", title: "QUAY", at: null, choice: "take", options: [], file: null, makes: false, changes: [], ...r });

test("a change in words", () => {
  assert.equal(changeWords({ key: "scene.time", from: "day", to: "night" }, w), "Time of day: Day → Night");
  assert.equal(changeWords({ key: "scene.set", from: null, to: ["q"] }, w), "Plays in: QUAY");
  assert.equal(changeWords({ key: "scene.time", from: "day", to: null }, w), "Time of day: Day → nothing");
  assert.equal(changeWords({ key: "scene.character", added: ["a"], removed: ["b"] }, w), "Characters: + ANNA, − BEN");
});

test("a row says what happens with what is chosen", () => {
  const said = (r: Partial<ReviewRow>) => rowWords(row(r), w).join(" · ");
  assert.equal(said({ kind: "new", choice: "make", makes: true, scene: "s3", changes: [{ key: "scene.number", to: "4" }, { key: "scene.set", to: ["q"] }, { key: "scene.character", added: ["a", "b"], removed: [] }] }), "Split from scene 3 · A new scene · Plays in: QUAY · Characters: ANNA, BEN");
  assert.equal(said({ group: "set", kind: "new", choice: "make", makes: true }), "A new set");
  assert.equal(said({ group: "set", kind: "new", choice: "with:set:hall", makes: true, file: "q" }), "The same as “QUAY”");
  assert.equal(said({ group: "character", kind: "rename", choice: "rename", was: "ANNA", title: "ANNE", file: "a" }), "Was “ANNA” · Its file is renamed to “ANNE”");
  assert.equal(said({ group: "character", kind: "rename", choice: "file:b", was: "ANNA", file: "b" }), "Was “ANNA” · The same file, still called “BEN”");
  assert.equal(said({ group: "prop", kind: "link", choice: "file:q", file: "q" }), "Linked to “QUAY”");
  assert.equal(said({ group: "prop", kind: "missing", choice: "skip", binned: true }), "Its file was deleted · Nothing now, asked again next time");
  assert.equal(said({ group: "prop", kind: "gone", choice: "keep" }), "The script names it no more · Its file stays");
  assert.equal(said({ kind: "cut", choice: "omit", shots: 1, scene: "s3" }), "Its text is in scene 3 now · 1 shot names it · Its file stays, marked as omitted");
  assert.equal(said({ kind: "conflict", both: false, changes: [{ key: "scene.time", from: "dusk", to: "night" }] }), "Time of day: “Dusk” in the project, “Night” in the script · changed in the project only");
  assert.equal(said({ kind: "renumber", numbers: [{ id: "a", from: "2", to: "3" }] }), "2 → 3");
  assert.equal(optionWords(row({ kind: "conflict" }), "keep"), "Keep the project’s");
});

test("what applying does, before and after", () => {
  const n = { made: 1, changed: 2, binned: 0, restored: 0, skipped: 3, conflicts: 0 };
  assert.equal(planWords(n), "Makes 1 file, changes 2, leaves 3 for later");
  assert.equal(doneWords(n), "1 file made, 2 changed");
  assert.equal(planWords({ ...n, made: 0, changed: 0, skipped: 0 }), "Changes nothing");
});
