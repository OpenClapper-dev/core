import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedOptions, definitionError, fitValue, fold, matchesSearch, matchingValue, matchRanges, optionId, patternProblems, renderName, STARTERS, valueError, withDependents, type PropertyDef } from "./properties.ts";
import { valueText } from "./values.ts";

const PARENT = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b";
const line: PropertyDef = { field: "choice", options: [{ id: "u1", label: "U1", color: 1 }, { id: "u4", label: "U4", color: 2 }], attached: [{ type: "location" }], order: 0 };
const station: PropertyDef = {
  field: "choice", options: [{ id: "kudamm", label: "Kurfürstendamm", color: 0 }, { id: "nolle", label: "Nollendorfplatz", color: 0 }], attached: [{ type: "location" }], order: 1,
  dependsOn: { property: PARENT, map: { u1: ["kudamm"], u4: ["nolle"] } },
};

test("the properties a view offers are valid", () => {
  for (const t of Object.values(STARTERS)) assert.equal(definitionError({ ...t.def, order: 0 } as unknown as Record<string, unknown>), null, t.name);
});

test("definitions: unknown keys, options only on choices, dependsOn maps to own options", () => {
  assert.match(definitionError({ field: "text", attached: [], order: 0, extra: 1 })!, /no "extra"/);
  assert.match(definitionError({ field: "text", options: [], attached: [], order: 0 })!, /only a choice/);
  assert.match(definitionError({ ...station, dependsOn: { property: PARENT, map: { u1: ["nope"] } } } as unknown as Record<string, unknown>)!, /maps the parent/);
  assert.match(definitionError({ field: "choice", options: [{ id: "a", label: "A", color: 9 }], attached: [], order: 0 })!, /colour/);
  assert.match(definitionError({ field: "text", attached: [{ type: "shot" }, { type: "shot" }], order: 0 })!, /twice/);
  assert.equal(definitionError({ field: "reference", targets: ["set"], many: true, attached: [{ type: "shot" }], order: 0 }), null);
});

test("values per field type", () => {
  const d = (field: PropertyDef["field"], more: Partial<PropertyDef> = {}): PropertyDef => ({ field, attached: [], order: 0, ...more });
  assert.equal(valueError(d("text"), "Scene 4"), null);
  assert.ok(valueError(d("text"), "two\nlines"));
  assert.equal(valueError(d("long"), "two\nlines"), null);
  assert.equal(valueError(d("number"), 3.5), null);
  assert.ok(valueError(d("number"), "3"));
  assert.equal(valueError(d("yesno"), false), null);
  assert.equal(valueError(d("date"), "2026-11-24"), null);
  assert.ok(valueError(d("date"), "24.11.2026"));
  assert.ok(valueError(d("date"), "2026-02-31"));
  assert.equal(valueError(d("position"), { lat: 52.5, lng: 13.4 }), null);
  assert.ok(valueError(d("position"), { lat: 95, lng: 0 }));
  assert.equal(valueError(d("reference"), [PARENT]), null);
  assert.ok(valueError(d("reference"), [PARENT, "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c"]), "one file unless many");
  assert.equal(valueError(d("reference", { many: true }), [PARENT, "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c"]), null);
  assert.equal(valueError(line, "u4"), null);
  assert.ok(valueError(line, "u9"));
  assert.equal(valueError({ ...line, field: "multi" }, ["u1", "u4"]), null);
  assert.ok(valueError({ ...line, field: "multi" }, ["u1", "u1"]));
});

test("a dependent choice offers what its parent's value allows", () => {
  assert.deepEqual(allowedOptions(station, "u4").map((o) => o.id), ["nolle"]);
  assert.deepEqual(allowedOptions(station, null), []);
  assert.equal(valueError(station, "nolle", "u4"), null);
  assert.ok(valueError(station, "nolle", "u1"));
  assert.equal(fitValue(station, "nolle", "u1"), null, "a parent change clears what no longer fits");
});

test("a choice that changed takes what depends on it along, to the end of the chain", () => {
  const on = (property: string, map: Record<string, string[]>, ...ids: string[]): PropertyDef => ({ field: "choice", options: ids.map((id) => ({ id, label: id, color: 0 })), attached: [], order: 0, dependsOn: { property, map } });
  const defs = [{ id: "c", def: on("b", { x: ["p"], y: ["q"] }, "p", "q") }, { id: "b", def: on("a", { u1: ["x"], u4: ["y", "x"] }, "x", "y") }, { id: "a", def: line }], values = { a: "u4", b: "y", c: "q" };
  assert.deepEqual(withDependents(defs, values, "a", "u1"), { a: "u1", b: null, c: null });
  assert.deepEqual(withDependents(defs, { ...values, b: "x", c: "p" }, "a", "u1"), { a: "u1" });
  assert.deepEqual(withDependents(defs, values, "c", null), { c: null });
});

test("fitting a value to a changed definition keeps what still fits", () => {
  const multi: PropertyDef = { ...line, field: "multi" };
  assert.deepEqual(fitValue({ ...multi, options: [line.options![0]] }, ["u1", "u4"]), ["u1"]);
  assert.equal(fitValue({ field: "number", attached: [], order: 0 }, "x"), null);
  assert.equal(fitValue({ field: "reference", attached: [], order: 0 }, [PARENT, PARENT.replace(/b$/, "c")]), null, "which of several files stays is not chosen here");
});

test("value text", () => {
  assert.equal(valueText(line, "u4"), "U4");
  assert.equal(valueText({ field: "yesno", attached: [], order: 0 }, true), "Yes");
  assert.equal(valueText({ field: "date", attached: [], order: 0 }, "2026-12-22"), "Tue 22 Dec 2026");
  assert.equal(valueText({ field: "number", unit: "mm", attached: [], order: 0 }, 35), "35 mm");
});

test("option ids from labels", () => {
  assert.equal(optionId("Push in"), "push-in");
  assert.equal(optionId("Über"), "uber");
  assert.equal(optionId("Day", ["day"]), "day-2");
});

test("naming patterns: problems and names", () => {
  assert.deepEqual(patternProblems("{type} {counter}", "shot"), []);
  assert.deepEqual(patternProblems("{ddd}", "shot"), ["{ddd} is not a token."]);
  assert.deepEqual(patternProblems("{device} {counter}", "shot"), ["{device} only works on photos."]);
  assert.deepEqual(patternProblems("{type} {counter", "shot"), ["A brace without its partner."]);
  const at = new Date(2026, 10, 24, 9, 5);
  assert.equal(renderName("{type} {counter}", 3, { type: "shot", label: "Shot", counter: 12, at }), "Shot 012");
  assert.equal(renderName("{date}_{counter}", 4, { type: "photo", label: "Photo", counter: 7, at }), "2026-11-24_0007");
  assert.equal(renderName("{device} · {counter}", 2, { type: "photo", label: "Photo", counter: 3, at, device: null }), "03");
  assert.equal(renderName("{focal} {time}", 1, { type: "photo", label: "Photo", counter: 1, at, focal: 24 }), "24mm 09-05");
});

test("search folds case and accents, every word must match", () => {
  assert.equal(fold("Über"), "uber");
  assert.equal(fold("Straße"), "strasse");
  assert.ok(matchesSearch("uber", ["Über den Dächern"]));
  assert.ok(matchesSearch("über dach", ["Über den Dächern"]));
  assert.ok(matchesSearch("ext night", ["Shot 4", "EXT", "Night"]));
  assert.ok(!matchesSearch("ext day", ["Shot 4", "EXT", "Night"]));
});

test("what a search marks: every word, accents folded, in the text as written", () => {
  const marked = (text: string, query: string) => matchRanges(text, query).map(([a, b]) => text.slice(a, b));
  assert.deepEqual(marked("Über den Dächern", "uber"), ["Über"]);
  assert.deepEqual(marked("Night, EXT", "ext night"), ["Night", "EXT"]);
  assert.deepEqual(marked("Über der Straße", "strasse uber"), ["Über", "Straße"]);
  assert.deepEqual(marked("Straße 4", "ss"), ["ß"]);
  assert.deepEqual(marked("Side by side", "SIDE"), ["Side", "side"]);
  assert.deepEqual(matchRanges("Über", "uber"), [[0, 4]]);
  // Accents written as characters of their own stay with their letter, at the end of a match too.
  assert.deepEqual(matchRanges("U\u0308ber Cafe\u0301 1", "uber cafe"), [[0, 5], [6, 11]]);
  assert.deepEqual(matchRanges("🎬 Side", "side"), [[3, 7]]);
  assert.deepEqual(marked("ΟΔΟΣ", "οδος"), ["ΟΔΟΣ"]);
  // Words that overlap or touch are one mark.
  assert.deepEqual(matchRanges("Riverside", "rivers side"), [[0, 9]]);
  assert.deepEqual(matchRanges("abcd", "ab cd"), [[0, 4]]);
  assert.deepEqual(matchRanges("aaa", "aa"), [[0, 3]]);
  assert.deepEqual(matchRanges("Side", "  "), []);
  assert.deepEqual(matchRanges("Side", "x"), []);
  assert.deepEqual(matchRanges("", "x"), []);
});

test("the value that explains a hit holds a word the name lacks", () => {
  const values = [{ label: "Light", text: "Night" }, { label: "INT/EXT", text: "EXT" }];
  assert.equal(matchingValue("ext night", "Night shot", values)?.label, "INT/EXT");
  assert.equal(matchingValue("night", "Hall", values)?.label, "Light");
  assert.equal(matchingValue("night", "Night shot", values), null);
  assert.equal(matchingValue("", "Hall", values), null);
});

test("the light: fixed values, no options, read as their labels", () => {
  const light: PropertyDef = { field: "light", attached: [{ type: "shot" }], order: 0 };
  assert.equal(definitionError({ field: "light", attached: [{ type: "shot" }], order: 0 }), null);
  assert.match(definitionError({ field: "light", options: [], attached: [], order: 0 })!, /only a choice/);
  for (const v of ["dawn", "golden", "day", "dusk", "night"]) assert.equal(valueError(light, v), null);
  assert.match(valueError(light, "noon")!, /one of/);
  assert.equal(valueText(light, "golden"), "Golden hour");
  assert.equal(fitValue(light, "noon"), null);
  assert.equal(fitValue({ ...light, field: "text" }, "day"), "day");
});
