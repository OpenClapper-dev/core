import assert from "node:assert/strict";
import { test } from "node:test";
import type { ScriptElement, ScriptType } from "./script.ts";
import { changeTexts, cueRenames, knownCharacters, mentionsOf } from "./scriptNames.ts";
import { namesIn } from "./breakdownReview.ts";

let n = 0;
const el = (type: ScriptType, text: string, more: Partial<ScriptElement> = {}): ScriptElement => ({ id: `elem${++n}`, type, text, ...more });
const said = (els: readonly ScriptElement[], names: Parameters<typeof cueRenames>[1], was: string, name: string) => cueRenames(els, names, { file: "ben", was, name }).map((c) => `${c.from} > ${c.to}`);

test("a renamed character: every cue of it, what stands in brackets stays", () => {
  const els = [el("character", "BEN"), el("action", "Ben runs."), el("character", "ben (V.O.)"), el("character", "BENNY (CONT'D)"), el("character", "BEN ^"), el("character", "ANNA"), el("character", "YOUNG BEN")];
  assert.deepEqual(said(els, undefined, "Ben", "Benjamin"), ["BEN > Benjamin", "ben (V.O.) > Benjamin (V.O.)", "BEN ^ > Benjamin ^"]);
  const linked = { "character:benny": { file: "ben", name: "BENNY" }, "character:ben": { file: "ben", name: "BEN" } };
  assert.deepEqual(said(els, linked, "Whoever", "BENJAMIN").length, 4, "by what the breakdown linked, whatever the file was called");
  assert.deepEqual(said(els, { "character:ben": { file: "other", name: "BEN" } }, "BEN", "BENJAMIN"), [], "another file's cues");
  assert.deepEqual(said(els, undefined, "Ben", "BEN"), [], "the same name");
  assert.deepEqual(said(els, undefined, "Ben", "Ben (old)"), [], "a cue would read as BEN again");
});

test("renaming goes there and back, and leaves what was changed since", () => {
  const els = [el("character", "BEN (O.S.)"), el("character", "BEN")], c = cueRenames(els, undefined, { file: "ben", was: "BEN", name: "SAM" }), to = changeTexts(els, c);
  assert.deepEqual(to.map((e) => e.text), ["SAM (O.S.)", "SAM"]);
  assert.deepEqual(changeTexts(to, c, true).map((e) => e.text), ["BEN (O.S.)", "BEN"]);
  assert.deepEqual(changeTexts([to[0], { ...to[1], text: "SAMMY" }], c, true).map((e) => e.text), ["BEN (O.S.)", "SAMMY"]);
});

test("mentions: whole words of the action with a capital, the longer name first, tagged ones not", () => {
  const els = [el("character", "OLD MAN"), el("character", "MAN"), el("character", "JOSÉ"), el("action", "The Old Man nods. A man passes, Mankind. Man! JOSE's hat."), el("dialogue", "Man, I say."), el("action", "José waits.", { tags: [{ from: 0, to: 4, as: "character", file: null }] })];
  const at = mentionsOf(els, knownCharacters(namesIn(els), [{ name: "Lea", label: "LEA M." }]));
  assert.deepEqual(at.map((m) => [els[m.i].text.slice(m.from, m.to), m.key]), [["Old Man", "character:old man"], ["Man", "character:man"], ["JOSE", "character:jose"]]);
  assert.deepEqual(mentionsOf(els, []), []);
  assert.deepEqual(mentionsOf([el("action", "Lea M. is here")], ["LEA M."]).length, 1);
});
