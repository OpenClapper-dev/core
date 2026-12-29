import assert from "node:assert/strict";
import { test } from "node:test";
import { caret, copy, cutOut, enter, enterSame, findText, hitAt, joinAt, landing, moveScene, offerAt, plainText, replace, setType, tab, take, type, type Edited, type Span } from "./scriptEdit.ts";
import type { ScriptElement, ScriptType } from "./script.ts";

const el = (id: string, type: ScriptType, text: string, more: Partial<ScriptElement> = {}): ScriptElement => ({ id, type, text, ...more });
const show = (els: readonly ScriptElement[]) => els.map((e) => `${e.type}: ${e.text}`);
const span = (i: number, at: number, j: number, to: number): Span => ({ from: { i, at }, to: { i: j, at: to } });
const old = (els: readonly ScriptElement[], ...ids: string[]) => els.map((e) => (ids.includes(e.id) ? e.id : "new"));

test("a scene is written with the keyboard alone", () => {
  let d: Edited = { elements: [el("a", "scene", "")], sel: caret(0, 0) };
  const put = (t: string) => { for (const c of t) d = type(d.elements, d.sel, c); }, press = (f: typeof enter) => { d = f(d.elements, d.sel); };
  put("int. kitchen - day"); press(enter); put("Anna waits."); press(tab); put("anna"); press(enter); put("Hello."); press(tab); put("softly"); press(enter); put("Is it you?");
  press(enter); press(enter); put("Nobody."); press(enter); put("CUT TO:"); press(enter); put("ext. quay - night");
  assert.deepEqual(show(d.elements), ["scene: int. kitchen - day", "action: Anna waits.", "character: anna", "dialogue: Hello.", "parenthetical: (softly)", "dialogue: Is it you?", "action: Nobody.", "transition: CUT TO:", "scene: ext. quay - night"]);
});

test("INT. at the start of an action line makes it a heading; the word innen does not", () => {
  const typed = (t: string) => { let d: Edited = { elements: [el("a", "action", "")], sel: caret(0, 0) }; for (const c of t) d = type(d.elements, d.sel, c); return d.elements[0].type; };
  assert.deepEqual(["int.", "INT ", "Innen ", "INNEN ", "INT./EXT.", "Into ", "ext "].map(typed), ["scene", "scene", "action", "scene", "scene", "action", "action"]);
});

test("Tab and Shift + Tab go round the types of an empty line; brackets come and go", () => {
  let d: Edited = { elements: [el("a", "action", "")], sel: caret(0, 0) };
  const round: string[] = [];
  for (let i = 0; i < 4; i++) { d = tab(d.elements, d.sel); round.push(d.elements[0].type); }
  assert.deepEqual(round, ["character", "transition", "scene", "action"]);
  d = tab([el("a", "dialogue", "")], caret(0, 0));
  assert.deepEqual([show(d.elements), d.sel.from.at], [["parenthetical: ()"], 1]);
  assert.deepEqual(show(joinAt(d.elements, d.sel.from, -1)!.elements), ["dialogue: "]);
  assert.deepEqual(show(tab([el("a", "dialogue", "Yes. No.")], caret(0, 5)).elements), ["dialogue: Yes. ", "parenthetical: ()", "dialogue: No."]);
  assert.deepEqual(tab([el("a", "transition", "x")], caret(0, 1), true).elements[0].type, "character");
});

test("split: the first part keeps the id; at the start the text does", () => {
  const els = [el("a", "action", "One two", { tags: [{ from: 0, to: 3, as: "prop", file: null }, { from: 4, to: 7, as: "sound", file: null }] })];
  let d = enter(els, caret(0, 4));
  assert.deepEqual([show(d.elements), old(d.elements, "a")], [["action: One ", "action: two"], ["a", "new"]]);
  assert.deepEqual(d.elements.map((e) => e.tags), [[{ from: 0, to: 3, as: "prop", file: null }], [{ from: 0, to: 3, as: "sound", file: null }]]);
  // And joined again it is what it was.
  d = joinAt(d.elements, { i: 1, at: 0 }, -1)!;
  assert.deepEqual([d.elements, d.sel], [els, caret(0, 4)]);
  d = enter(els, caret(0, 0));
  assert.deepEqual([show(d.elements), old(d.elements, "a")], [["action: ", "action: One two"], ["new", "a"]]);
  // A heading split in two gives what happens in it; its number stays with it.
  d = enter([el("a", "scene", "INT. A - DAY", { number: "7" })], caret(0, 6));
  assert.deepEqual([d.elements[0].number, d.elements[1].type, d.elements[1].number], ["7", "action", undefined]);
  assert.deepEqual(show(enterSame([el("a", "dialogue", "Yes.")], caret(0, 4)).elements), ["dialogue: Yes.", "dialogue: "]);
});

test("a tag split by Enter is one again when the halves are joined", () => {
  const els = [el("a", "action", "The gun", { tags: [{ from: 4, to: 7, as: "prop", file: null }] })], d = enter(els, caret(0, 5));
  assert.deepEqual(joinAt(d.elements, { i: 1, at: 0 }, -1)!.elements, els);
});

test("joined: the upper one stays; an empty one gives way to the lower", () => {
  const els = [el("a", "character", "ANNA"), el("b", "dialogue", ""), el("c", "action", "She goes.")];
  assert.deepEqual(old(joinAt(els, { i: 1, at: 0 }, -1)!.elements, "a", "b", "c"), ["a", "c"]);
  const d = joinAt(els, { i: 2, at: 0 }, -1)!;
  assert.deepEqual([show(d.elements), old(d.elements, "a", "b", "c")], [["character: ANNA", "action: She goes."], ["a", "c"]]);
  const over = replace(els, span(0, 2, 2, 4));
  assert.deepEqual([show(over.elements), old(over.elements, "a")], [["character: ANgoes."], ["a"]]);
  assert.equal(joinAt([el("a", "action", "x")], { i: 0, at: 0 }, -1), null);
  assert.deepEqual(show(joinAt([el("a", "scene", "x")], { i: 0, at: 0 }, -1)!.elements), ["action: x"]);
});

test("a tag follows its words", () => {
  const e = [el("a", "action", "The old gun", { tags: [{ from: 4, to: 11, as: "prop", file: null }] })], at = (d: Edited) => d.elements[0].tags?.map((t) => d.elements[0].text.slice(t.from, t.to));
  assert.deepEqual(at(type(e, caret(0, 0), "Oh. ")), ["old gun"]);
  assert.deepEqual(at(type(e, caret(0, 7), "er")), ["older gun"]);
  assert.deepEqual(at(type(e, caret(0, 11), "s")), ["old gun"]);
  assert.deepEqual(at(replace(e, span(0, 0, 0, 8))), ["gun"]);
  assert.deepEqual(at(replace(e, span(0, 4, 0, 11))), undefined);
  assert.deepEqual(at(type(e, span(0, 2, 0, 6), "x")), ["d gun"]);
});

test("cut and pasted a paragraph keeps its id, copied it gets a new one, in another script it loses its links", () => {
  const els = [el("a", "scene", "INT. A - DAY", { number: "3" }), el("b", "action", "One"), el("c", "action", "Two", { tags: [{ from: 0, to: 3, as: "prop", file: "f" }] })];
  const held = copy(els, span(1, 0, 2, 3)), cut = cutOut(els, span(1, 0, 2, 3));
  assert.deepEqual(show(cut.elements), ["scene: INT. A - DAY", "action: "]);
  const moved = replace(cut.elements, caret(1, 0), landing(held, cut.elements, true));
  assert.deepEqual([show(moved.elements), old(moved.elements, "a", "b", "c")], [show(els), ["a", "b", "c"]]);
  const again = landing(held, els, true);
  assert.deepEqual([old(again, "a", "b", "c"), again[1].tags?.length], [["new", "new"], 1]);
  assert.equal(landing(held, [], false)[1].tags, undefined);
  assert.equal(copy(els, span(1, 1, 1, 3))[0].id === "b", false);
});

test("what is pasted joins the text around it, which stays what it is", () => {
  const els = [el("a", "dialogue", "Hello there")], two = [el("x", "action", "One"), el("y", "action", "Two")];
  let d = replace(els, caret(0, 6), two);
  assert.deepEqual([show(d.elements), d.sel], [["dialogue: Hello One", "action: Twothere"], caret(1, 3)]);
  d = replace(els, caret(0, 0), two);
  assert.deepEqual([show(d.elements), old(d.elements, "a", "x")], [["action: One", "dialogue: TwoHello there"], ["x", "a"]]);
  d = replace([el("a", "character", "")], caret(0, 0), [el("x", "action", "word")], true);
  assert.deepEqual(show(d.elements), ["character: word"]);
  d = replace([el("a", "character", "")], caret(0, 0), two);
  assert.deepEqual(old(d.elements, "x", "y"), ["x", "y"]);
});

test("a scene moves with everything in it", () => {
  const els = [el("0", "action", "before"), el("a", "scene", "A"), el("a1", "action", "in a"), el("b", "scene", "B"), el("c", "scene", "C"), el("c1", "action", "in c")];
  assert.deepEqual(moveScene(els, 0, 2).map((e) => e.id), ["0", "b", "c", "c1", "a", "a1"]);
  assert.deepEqual(moveScene(els, 2, 0).map((e) => e.id), ["0", "c", "c1", "a", "a1", "b"]);
  assert.equal(moveScene(els, 1, 1), els);
});

test("what can be written next: characters, places and times of the script", () => {
  const els = [el("a", "scene", "INT. HALL - DAY"), el("b", "character", "ANNA"), el("c", "dialogue", "x"), el("d", "character", "BEN"), el("e", "dialogue", "y"), el("f", "character", "")];
  const offer = (type: ScriptType, text: string) => offerAt([...els.slice(0, 5), el("f", type, text)], { i: 5, at: text.length });
  assert.deepEqual(offer("character", ""), { from: 0, items: ["ANNA", "BEN"], goesOn: true, typed: false });
  assert.deepEqual(offer("character", "b")!.items, ["BEN"]);
  assert.equal(offer("character", "BEN"), null);
  assert.deepEqual(offer("scene", "")!.items, ["INT. ", "EXT. ", "INT./EXT. "]);
  assert.deepEqual(offer("scene", "e")!.items, ["EXT. "]);
  assert.deepEqual(offer("scene", "ext. "), { from: 5, items: ["HALL - "], goesOn: false, typed: false });
  assert.deepEqual(offer("scene", "EXT. HALL - n"), { from: 12, items: ["NIGHT"], goesOn: true, typed: true });
  assert.deepEqual(offerAt([el("a", "scene", "INNEN. HALLE – TAG"), el("b", "scene", "AUSSEN. HOF – NA")], { i: 1, at: 16 })!.items, ["NACHT"]);
  const at = [...els.slice(0, 5), el("f", "scene", "EXT. ha")], d = take(at, 5, offerAt(at, { i: 5, at: 7 })!, "HALL - ");
  assert.deepEqual([d.elements[5].text, d.sel], ["EXT. HALL - ", caret(5, 12)]);
  assert.equal(offer("action", "A"), null);
});

test("the current match stays with its place while the matches change", () => {
  const hits = [{ i: 1, from: 0 }, { i: 1, from: 40 }, { i: 4, from: 7 }];
  assert.equal(hitAt(hits, { i: 1, at: 40 }), 1);
  assert.equal(hitAt(hits, { i: 1, at: 33 }), 1, "text before it was typed or taken away: the nearest");
  assert.equal(hitAt(hits, { i: 2, at: 0 }), 2, "it is gone: the next one");
  assert.equal(hitAt(hits, { i: 9, at: 0 }), 0, "nothing after it: from the top");
  assert.equal(hitAt([], { i: 1, at: 0 }), -1);
});

test("find, plain text, the type of several paragraphs", () => {
  const els = [el("a", "character", "Jörg"), el("b", "dialogue", "Über die Straße, über"), el("c", "action", "x")];
  assert.deepEqual(findText(els, "uber"), [{ i: 1, from: 0, to: 4 }, { i: 1, from: 17, to: 21 }]);
  assert.deepEqual(findText(els, "strasse"), [{ i: 1, from: 9, to: 15 }]);
  assert.equal(plainText(els), "JÖRG\nÜber die Straße, über\n\nx");
  assert.deepEqual(show(setType(els, span(0, 1, 2, 0), "note").elements).map((x) => x.split(":")[0]), ["note", "note", "note"]);
});
