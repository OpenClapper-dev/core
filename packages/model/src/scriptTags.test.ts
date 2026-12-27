import assert from "node:assert/strict";
import { test } from "node:test";
import { scriptError, sceneNumbers, scriptRefs, type ScriptElement, type ScriptType } from "./script.ts";
import { lockNumbers, unlockNumbers } from "./scriptEdit.ts";
import { changeTags, sameTags, setTag, tagAll, tagAt, tagSpan, untagged } from "./scriptTags.ts";

const el = (id: string, type: ScriptType, text: string, more: Partial<ScriptElement> = {}): ScriptElement => ({ id: `elem${id}0`, type, text, ...more });
const tags = (els: readonly ScriptElement[]) => els.map((e) => (e.tags ?? []).map((t) => `${t.as}:${e.text.slice(t.from, t.to)}`));
const at = (e: ScriptElement, words: string) => { const from = e.text.indexOf(words); return { from, to: from + words.length }; };
const FILE = "11111111-1111-4111-8111-111111111111";

test("what a selection means to tag: its words without the edges, at a caret the word", () => {
  const of = (text: string, from: number, to = from) => { const s = tagSpan(text, from, to); return s && text.slice(s.from, s.to); };
  assert.equal(of("the “old gun”, loaded", 3, 14), "old gun");
  assert.equal(of("Anna's rope", 0, 6), "Anna");
  assert.equal(of("The rope lies", 6), "rope");
  assert.equal(of("a T-shirt.", 4), "T-shirt");
  assert.equal(of("  . ", 0, 4), null);
  assert.equal(of("x", 5), null);
  assert.equal(of("a".repeat(130), 0, 130), null);
});

test("a new tag takes the place of those it touches; neighbours stay two", () => {
  let els = [el("a1", "action", "The old police car waits.")];
  els = setTag(els, 0, at(els[0], "police"), "extra");
  els = setTag(els, 0, at(els[0], "car"), "vehicle");
  assert.deepEqual(tags(els), [["extra:police", "vehicle:car"]]);
  assert.equal(scriptError({ elements: els }, scriptRefs({ elements: els })), null);
  els = setTag(els, 0, at(els[0], "ice c"), "sound");
  assert.deepEqual(tags(els), [["sound:ice c"]]);
  els = setTag(els, 0, at(els[0], "old police car"), "vehicle", FILE);
  assert.deepEqual(tags(els), [["vehicle:old police car"]]);
  assert.equal(tagAt(els, { i: 0, at: 6 })?.file, FILE);
  assert.equal(tagAt(els, { i: 0, at: 18 })?.as, "vehicle");
  assert.equal(tagAt(els, { i: 0, at: 1 }), null);
});

test("the same words everywhere: whole words, in what can be tagged, not over a tag", () => {
  const els = [el("a1", "scene", "INT. ROPE STORE - DAY"), el("a2", "action", "A rope. The ROPE burns; ropes do."), el("a3", "character", "Rope"), el("a4", "dialogue", "My rope!", { tags: [{ from: 3, to: 7, as: "dressing", file: null }] }), el("a5", "action", "Rope and rope.")];
  assert.equal(untagged(els, "rope").length, 4);
  const all = tagAll(els, "rope", "prop");
  assert.deepEqual(tags(all), [[], ["prop:rope", "prop:ROPE"], [], ["dressing:rope"], ["prop:Rope", "prop:rope"]]);
  assert.equal(untagged(all, "rope").length, 0);
  const same = sameTags(all, "prop", "Rope");
  assert.equal(same.length, 4);
  assert.ok(changeTags(all, same, { file: FILE })[4].tags!.every((t) => t.file === FILE));
  assert.equal(changeTags(changeTags(all, same, { file: FILE }), same, { as: "sound" })[1].tags![0].file, null);
  const none = changeTags(all, same, null);
  assert.deepEqual([tags(none), "tags" in none[1]], [[[], [], [], ["dressing:rope"], []], false]);
});

test("numbers are locked where they stand, and a scene between them gets a letter", () => {
  const els = [el("a1", "scene", "a"), el("a2", "action", "x"), el("a3", "scene", "b")], locked = lockNumbers(els);
  assert.deepEqual(locked.map((e) => e.number), ["1", undefined, "2"]);
  assert.deepEqual(sceneNumbers([locked[0], el("a9", "scene", "new"), locked[2]]), ["1", "1A", "2"]);
  assert.deepEqual(unlockNumbers(locked), els);
});
