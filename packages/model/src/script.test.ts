import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPT } from "./types.ts";
import { checkFile } from "./files.ts";
import { charactersOf, emptyScript, placesOf, sceneNumbers, scenesOf, scriptError, scriptLength, scriptRefs, type ScriptElement, type ScriptType } from "./script.ts";
import { parseHeading, isHeading, placeKey } from "./heading.ts";

let n = 0;
const el = (type: ScriptType, text: string, more: Partial<ScriptElement> = {}): ScriptElement => ({ id: `elem${String(++n).padStart(4, "0")}`, type, text, ...more });
const FILE = "11111111-1111-4111-8111-111111111111";

test("a scene heading says INT or EXT, the place and the time, however it is written", () => {
  const cases: [string, string | null, string, string, string | null][] = [
    ["INT. KITCHEN - DAY", "int", "KITCHEN", "DAY", "day"],
    ["ext. warehouse – hall – night", "ext", "warehouse – hall", "night", "night"],
    ["INT./EXT. CAR — DUSK", "intext", "CAR", "DUSK", "dusk"],
    ["I/E CAR - CONTINUOUS", "intext", "CAR", "CONTINUOUS", "continuous"],
    ["EXT. / INT. PORCH - LATER", "intext", "PORCH", "LATER", "later"],
    ["INT KITCHEN, NIGHT", "int", "KITCHEN", "NIGHT", "night"],
    ["INT. KITCHEN - NIGHT (FLASHBACK)", "int", "KITCHEN", "NIGHT (FLASHBACK)", "night"],
    ["INT. KITCHEN - NIGHT - LATER", "int", "KITCHEN", "NIGHT - LATER", "night"],
    ["INT. KITCHEN - DAY 2", "int", "KITCHEN", "DAY 2", "day"],
    ["EXT. BEACH - MAGIC HOUR", "ext", "BEACH", "MAGIC HOUR", null],
    ["INNEN. KÜCHE – TAG", "int", "KÜCHE", "TAG", "day"],
    ["AUSSEN - HAFEN - NACHT", "ext", "HAFEN", "NACHT", "night"],
    ["INNEN/AUSSEN AUTO - ABENDDÄMMERUNG", "intext", "AUTO", "ABENDDÄMMERUNG", "dusk"],
    ["KÜCHE – INNEN/TAG", "int", "KÜCHE", "TAG", "day"],
    ["KÜCHE - INNEN - TAG", "int", "KÜCHE", "TAG", "day"],
    ["HAFEN, KAI 3 - AUSSEN", "ext", "HAFEN, KAI 3", "", null],
    ["INT. HOUSE - KITCHEN", "int", "HOUSE - KITCHEN", "", null],
    ["INT. DAY-CARE - DAY", "int", "DAY-CARE", "DAY", "day"],
    ["INT. KITCHEN - ", "int", "KITCHEN", "", null],
    ["INT. ", "int", "", "", null],
    ["The hall", null, "The hall", "", null],
    [".MONTAGE", null, "MONTAGE", "", null],
    ["INTERNATIONAL AIRPORT - DAY", null, "INTERNATIONAL AIRPORT", "DAY", "day"],
    ["", null, "", "", null],
  ];
  for (const [text, side, place, time, timeId] of cases) assert.deepEqual(parseHeading(text), { side, place, time, timeId }, text);
  assert.equal(placeKey("Warehouse – Hall"), placeKey("WAREHOUSE - HALL"));
  assert.deepEqual(["INT. HALL", "int hall", "I/E CAR", "Interesting", "INNEN HALLE", "INT"].map(isHeading), [true, true, true, false, true, false]);
});

test("scenes are counted until a number is fixed; then new ones take letters", () => {
  const nums = (...l: (string | undefined)[]) => sceneNumbers(l.map((number) => ({ number })));
  assert.deepEqual(nums(undefined, undefined, undefined), ["1", "2", "3"]);
  assert.deepEqual(nums("11", "12", undefined, undefined, "13"), ["11", "12", "12A", "12B", "13"]);
  assert.deepEqual(nums(undefined, "1", undefined), ["A1", "1", "2"]);
  assert.deepEqual(nums("12", undefined, "12A"), ["12", "12B", "12A"]);
  assert.deepEqual(nums("3", "12A", undefined, undefined), ["3", "12A", "13", "14"]);
  const els = [el("action", "FADE IN"), el("scene", "INT. A - DAY"), el("action", "x"), el("scene", "EXT. B - NIGHT")];
  assert.deepEqual(scenesOf(els).map((s) => [s.at, s.end, s.number, s.heading.place]), [[1, 3, "1", "A"], [3, 4, "2", "B"]]);
});

test("characters and places are found once each, however they are written", () => {
  const els = [el("character", "Anna (V.O.)"), el("character", "ANNA (CONT'D)"), el("character", "Jörg"), el("scene", "INT. Hall – Day"), el("scene", "EXT. HALL - NIGHT"), el("character", "")];
  assert.deepEqual(charactersOf(els), [{ name: "ANNA", count: 2 }, { name: "JÖRG", count: 1 }]);
  assert.deepEqual(placesOf(els), [{ name: "HALL", count: 2 }]);
});

test("pages are counted as printed; the writer's own lines are on none", () => {
  assert.deepEqual(scriptLength([el("action", "")]), { words: 0, pages: 0 });
  assert.deepEqual(scriptLength([el("action", "two words"), el("note", "not these ones")]), { words: 2, pages: 1 });
  // A line of action and the empty one before it: 27 to a page.
  assert.equal(scriptLength(Array.from({ length: 27 }, () => el("action", "A line."))).pages, 1);
  assert.equal(scriptLength(Array.from({ length: 28 }, () => el("action", "A line."))).pages, 2);
});

test("a script's body is checked: elements, ids, numbers, tags and what they refer to", () => {
  assert.equal(checkFile(SCRIPT, SCRIPT.empty(), 1, []).ok, true);
  const bad = (elements: unknown, refs: { kind: "target"; to: string }[] = []) => scriptError({ elements }, refs);
  assert.match(bad([])!, /1 to/);
  assert.match(bad([el("action", "a\nb")])!, /one paragraph/);
  assert.match(bad([{ id: "elem00001", type: "lyric", text: "" }])!, /its type is one of/);
  const twice = el("action", "a");
  assert.match(bad([twice, twice])!, /used twice/);
  assert.match(bad([el("action", "a", { number: "1" })])!, /only a scene heading/);
  assert.equal(bad([el("scene", "a", { number: "12A" })]), null);
  const tag = { from: 4, to: 7, as: "prop", file: FILE } as const;
  const e = el("action", "The gun.", { tags: [tag, { from: 7, to: 8, as: "sound", file: null }] });
  assert.equal(bad([e], [{ kind: "target", to: FILE }]), null);
  assert.match(bad([e])!, /references are the files/);
  assert.match(bad([el("action", "The gun.", { tags: [{ ...tag, to: 20 }] })], [{ kind: "target", to: FILE }])!, /in order, inside/);
  assert.match(bad([el("action", "The gun.", { tags: [{ ...tag, as: "scene" as never }] })], [{ kind: "target", to: FILE }])!, /a type and a file/);
  assert.match(scriptError({ elements: emptyScript().elements, title: { titel: "x" } }, [])!, /has no "titel"/);
  const body = { elements: [e] } as unknown as Record<string, unknown>;
  assert.deepEqual(scriptRefs(SCRIPT.forget!(body, new Set([FILE])) as never), []);
  assert.deepEqual(scriptRefs(SCRIPT.remap!(body, new Map([[FILE, "x"]])) as never), [{ kind: "target", to: "x" }]);
});
