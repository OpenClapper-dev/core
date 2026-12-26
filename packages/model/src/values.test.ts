import { test } from "node:test";
import assert from "node:assert/strict";
import { definitionError, definitionsAmong, fitValue, shownAsAmong, valueError, type FieldType, type Named, type PropertyDef } from "./properties.ts";
import type { Pattern, PatternPart } from "./pattern.ts";
import { bySortKey, composedProblems, CONTRACT, dateAs, fillPattern, letters, partName, patternFromText, propertyReader, shownAsProblem, valueText, type PropertyFile } from "./values.ts";
import "./types.ts";

const uid = (n: number) => `${String(n).padStart(8, "0")}-1a2b-4c3d-8e4f-5a6b7c8d9e0f`;
const SCENE = uid(1), SIZE = uid(2), SET = uid(3), CODE = uid(4), LENS = uid(5), DAY = uid(6), READY = uid(7), TAGS = uid(8), LIGHT = uid(9), POS = uid(10), NOTES = uid(11), ID = uid(20), OUTER = uid(21);
const def = (field: FieldType, more: Partial<PropertyDef> = {}): PropertyDef => ({ field, attached: [{ type: "shot" }], order: 0, ...more });
const base: Named[] = [
  { id: SCENE, name: "Scene", def: def("text") },
  { id: SIZE, name: "Shot size", def: def("choice", { options: [{ id: "cu", label: "Close-up", color: 1, short: "CU" }, { id: "wide", label: "Wide", color: 2 }] }) },
  { id: SET, name: "Set", def: def("reference", { targets: ["set"] }) },
  { id: CODE, name: "Code", def: def("text", { attached: [{ type: "set" }] }) },
  { id: LENS, name: "Lens", def: def("number", { unit: "mm" }) },
  { id: DAY, name: "Day", def: def("date") },
  { id: READY, name: "Ready", def: def("yesno") },
  { id: TAGS, name: "Tags", def: def("multi", { options: [{ id: "a", label: "Alpha", color: 0, short: "A" }, { id: "b", label: "Beta", color: 0 }] }) },
  { id: LIGHT, name: "Light", def: def("light") },
  { id: POS, name: "Position", def: def("position") },
  { id: NOTES, name: "Notes", def: def("long") },
];
const composed = (pattern: Pattern, more: Partial<PropertyDef> = {}, id = ID, name = "ID"): Named => ({ id, name, def: def("composed", { pattern, ...more }) });
let n = 0;
const file = (name: string, values: Record<string, unknown> = {}, more: Partial<PropertyFile> = {}): PropertyFile => ({ id: `f${++n}`, name, type: "shot", created_at: `2026-12-01T10:00:${String(n % 60).padStart(2, "0")}Z`, values, ...more });
/** What a pattern gives on each of these files. */
const give = (pattern: Pattern, files: PropertyFile[], more: Named[] = []) => { const d = composed(pattern), r = propertyReader([...base, ...more, d], files); return files.filter((f) => f.type === "shot").map((f) => r.text(f, d)); };

test("the contract: every field type reads as text, short, and sorts by one kind of key", () => {
  const read = (id: string, v: unknown) => { const d = base.find((x) => x.id === id)!.def, c = CONTRACT[d.field], names = (x: string) => (x === "s" ? "Pier" : undefined); return [c.text(d, v, names), c.short(d, v, names), c.sort(d, v, names)]; };
  assert.deepEqual(read(SCENE, "4"), ["4", "4", "4"]);
  assert.deepEqual(read(SIZE, "cu"), ["Close-up", "CU", 0]);
  assert.deepEqual(read(SIZE, "wide"), ["Wide", "Wide", 1]);
  assert.deepEqual(read(TAGS, ["b", "a"]), ["Beta, Alpha", "Beta,A", "000,001"]);
  assert.deepEqual(read(LENS, 35), ["35 mm", "35", 35]);
  assert.deepEqual(read(DAY, "2026-12-22"), ["Tue 22 Dec 2026", "2026-12-22", "2026-12-22"]);
  assert.deepEqual(read(READY, false), ["No", "N", 0]);
  assert.deepEqual(read(LIGHT, "golden"), ["Golden hour", "Golden", 1]);
  assert.deepEqual(read(SET, ["s", "gone"]), ["Pier, Missing file", "Pier, Missing file", "Pier, Missing file"]);
  assert.deepEqual(read(POS, { lat: 52.5, lng: 13.4 }), ["52.50000, 13.40000", "52.500, 13.400", 52.5]);
  assert.deepEqual(read(NOTES, "One\ntwo"), ["One\ntwo", "One", "One\ntwo"]);
  assert.equal(valueText(def("text"), undefined), "");
});

test("sort keys: numbers as numbers, texts with their numbers, no value last in both directions", () => {
  assert.deepEqual([10, 9, null, 2].sort((a, b) => bySortKey(a, b)), [2, 9, 10, null]);
  assert.deepEqual(["A10", null, "a2"].sort((a, b) => bySortKey(a, b)), ["a2", "A10", null]);
  assert.deepEqual([2, null, 10].sort((a, b) => bySortKey(a, b, -1)), [10, 2, null]);
});

test("a definition: its pattern's form is checked, its value is never set", () => {
  const err = (pattern: unknown, more = {}) => definitionError({ field: "composed", pattern, attached: [{ type: "shot" }], order: 0, ...more });
  assert.equal(err([]), null);
  assert.equal(err([{ property: SCENE, digits: 3, case: "upper", fallback: { text: "?" } }, "-", { property: SET, of: CODE }, { fact: "created", date: "compact" }, { counter: "letter", groupBy: SCENE, orderBy: "name", when: "several" }], { unique: true }), null);
  assert.match(err(undefined)!, /pattern/);
  assert.match(err(`{${SCENE}}`)!, /pattern/);
  assert.match(err(["a{b"])!, /brace/);
  assert.match(err(["a\nb"])!, /one line/);
  assert.match(err([{ property: "Scene" }])!, /by its id/);
  assert.match(err([{ property: SCENE, fact: "name" }])!, /a property, a fact or a counter/);
  assert.match(err([{ fact: "size" }])!, /a fact is one of/);
  assert.match(err([{ fact: "name", of: CODE }])!, /no "of"/);
  assert.match(err([{ counter: "roman" }])!, /number or a letter/);
  assert.match(err([{ counter: "number", when: "never" }])!, /several/);
  assert.match(err([{ property: SCENE, digits: 7 }])!, /digits/);
  assert.match(err([{ property: SCENE, date: "us" }])!, /date is one of/);
  assert.match(err([{ property: SCENE, fallback: { text: "" } }])!, /fallback/);
  assert.match(err(Array.from({ length: 41 }, () => ({ fact: "name" })))!, /at most 40/);
  assert.match(err([], { unique: "yes" })!, /unique/);
  assert.match(definitionError({ field: "text", pattern: [], attached: [], order: 0 })!, /only a composed/);
  assert.match(definitionError({ field: "text", unique: true, attached: [], order: 0 })!, /only a composed/);
  assert.match(definitionError({ field: "choice", options: [{ id: "a", label: "A", color: 0, short: "x".repeat(13) }], attached: [], order: 0 })!, /abbreviation/);
  assert.match(valueError(def("composed", { pattern: [] }), "4A")!, /not set/);
  assert.equal(fitValue(def("composed", { pattern: [] }), "4A"), null);
});

test("definitions among files: in catalogue order, unknown field types left out", () => {
  const f = (id: string, field: string, order: number) => ({ id, name: id, type: "property", body: { field, attached: [], order } });
  assert.deepEqual(definitionsAmong([f("b", "text", 2), f("x", "hologram", 0), f("a", "composed", 1), { id: "s", name: "s", type: "shot", body: {} }]).map((d) => d.id), ["a", "b"]);
});

test("a part without a value goes with its separator", () => {
  const fill = (text: string, v: Record<string, string>) => {
    const pattern = text.split(/(\{\w+\})/).filter(Boolean).map((x): string | PatternPart => (x[0] === "{" ? { property: x.slice(1, -1) } : x));
    return fillPattern(pattern, (p) => ("property" in p ? v[p.property] ?? "" : ""));
  };
  assert.equal(fill("{A}-{B}-{C}", { A: "1", B: "2", C: "3" }), "1-2-3");
  assert.equal(fill("{A}-{B}-{C}", { A: "1", C: "3" }), "1-3");
  assert.equal(fill("{A}-{B}-{C}", { B: "2", C: "3" }), "2-3");
  assert.equal(fill("{A}-{B}-{C}", { A: "1", B: "2" }), "1-2");
  assert.equal(fill("{A}-{B}-{C}", { A: "1" }), "1");
  assert.equal(fill("{A}-{B}-{C}", { B: "2" }), "2");
  assert.equal(fill("{A}-{B}-{C}", { C: "3" }), "3");
  assert.equal(fill("{A}{B}", { A: "1" }), "1");
  assert.equal(fill("{A}{B}-{C}", { A: "1", C: "3" }), "1-3");
  assert.equal(fill("{A} - {B}/{C}", { A: "1", C: "3" }), "1 - 3");
  assert.equal(fill("{A} ({B})", { A: "1" }), "1");
  assert.equal(fill("{A} ({B}) {C}", { A: "1", C: "3" }), "1 3");
  assert.equal(fill("S{A}-T{B}", { A: "1" }), "S1-T", "letters stay as typed");
  assert.equal(fill("S{A}-{B}", { B: "2" }), "S-2");
  assert.equal(fill("{A}.{B}.", { A: "1" }), "1.", "the end typed stays");
  assert.equal(fill("{A}-{B}", {}), null, "no part with a value: no value");
  assert.equal(fill("fixed", {}), null);
});

test("parts of every type, with their formats", () => {
  const pier = file("Pier", { [CODE]: "PR" }, { type: "set" });
  const f = file("Shot 1", { [SCENE]: "4a", [SIZE]: "cu", [SET]: [pier.id], [LENS]: 7.5, [DAY]: "2026-12-04", [READY]: true, [TAGS]: ["a", "b"], [LIGHT]: "dusk", [POS]: { lat: 1, lng: 2 }, [NOTES]: "Low\n  and wide" });
  const one = (p: PatternPart) => give([p], [f, pier])[0];
  assert.equal(one({ property: SCENE, case: "upper" }), "4A");
  assert.equal(one({ property: SIZE }), "Close-up");
  assert.equal(one({ property: SIZE, short: true }), "CU");
  assert.equal(one({ property: SIZE, short: true, case: "lower" }), "cu");
  assert.equal(one({ property: SET }), "Pier");
  assert.equal(one({ property: SET, of: CODE }), "PR");
  assert.equal(one({ property: LENS }), "7.5 mm");
  assert.equal(one({ property: LENS, short: true, digits: 3 }), "007.5");
  assert.equal(one({ property: DAY }), "Fri 4 Dec 2026");
  assert.equal(one({ property: DAY, date: "day" }), "04.12.");
  assert.equal(one({ property: READY }), "Yes");
  assert.equal(one({ property: TAGS, short: true }), "A,Beta");
  assert.equal(one({ property: LIGHT }), "Dusk");
  assert.equal(one({ property: POS }), "1.00000, 2.00000");
  assert.equal(one({ property: NOTES }), "Low and wide", "one line");
  assert.equal(one({ fact: "name" }), "Shot 1");
  assert.equal(one({ fact: "type" }), "Shot");
  assert.equal(one({ fact: "created", date: "iso" }), "2026-12-01");
  assert.equal(one({ fact: "taken" }), "");
  assert.equal(give([{ fact: "taken", date: "dayyear" }], [{ ...f, photo: { taken_at: "2026-11-30T09:00:00Z" } }])[0], "30.11.2026");
  assert.deepEqual([dateAs("2026-12-04", "compact"), dateAs("2026-12-04")], ["20261204", "Fri 4 Dec 2026"]);
});

test("a part without a value: a text or another property instead; a gone file or property is no value", () => {
  assert.deepEqual(give([{ property: SCENE, fallback: { text: "??" } }, "-", { property: LENS, short: true, fallback: { property: SIZE } }], [file("a", { [SIZE]: "cu" }), file("b", { [SCENE]: "2", [LENS]: 35 }), file("c")]), ["??-CU", "2-35", "??"]);
  assert.deepEqual(give([{ property: SCENE, case: "upper", fallback: { text: "x" } }], [file("a")]), ["x"], "a typed text stays as typed");
  assert.deepEqual(give([{ property: SET }, "-", { property: SCENE }], [file("a", { [SET]: ["gone"], [SCENE]: "2" })]), ["2"]);
  assert.deepEqual(give([{ property: uid(99) }, "-", { property: SCENE }], [file("a", { [SCENE]: "2" })]), ["2"]);
});

test("the counter: grouped by a property, a letter only if there are several", () => {
  const files = [file("a", { [SCENE]: "1" }), file("b", { [SCENE]: "2" }), file("c", { [SCENE]: "2" }), file("d"), file("e", { [SCENE]: "2" }, { deleted_at: "2026-12-02T00:00:00Z" }), file("f", { [SCENE]: "2" }, { type: "photo" })];
  assert.deepEqual(give([{ property: SCENE }, { counter: "letter", groupBy: SCENE, when: "several" }], files), ["1", "2A", "2B", "", "2"], "one shot in a scene is 1; the bin and other types do not count; no scene, no group");
  assert.deepEqual(give([{ property: SCENE }, "-", { counter: "number", digits: 2, groupBy: SCENE }], files).slice(0, 3), ["1-01", "2-01", "2-02"]);
  assert.deepEqual(give([{ counter: "number" }], files).slice(0, 4), ["1", "2", "3", "4"], "without a group: all of the type");
  const sets = [file("x", { [SET]: ["p", "q"] }), file("y", { [SET]: ["q", "p"] })];
  assert.deepEqual(give([{ counter: "letter", groupBy: SET }], sets), ["A", "B"], "the same files in another order are the same value");
  assert.deepEqual(give([{ counter: "letter", groupBy: uid(99) }], files)[0], "", "a missing group property counts nothing");
});

test("the counter's order: created, name, a property, those without its value last", () => {
  const files = [file("Shot 10", { [LENS]: 50 }, { created_at: "2026-12-03T00:00:00Z" }), file("Shot 9", { [LENS]: 35 }, { created_at: "2026-12-04T00:00:00Z" }), file("Shot 1", {}, { created_at: "2026-12-02T00:00:00Z" })];
  assert.deepEqual(give([{ counter: "letter" }], files), ["B", "C", "A"]);
  assert.deepEqual(give([{ counter: "letter", orderBy: "name" }], files), ["C", "B", "A"]);
  assert.deepEqual(give([{ counter: "letter", orderBy: LENS }], files), ["B", "A", "C"]);
});

test("letters run on past Z", () => assert.deepEqual([1, 26, 27, 52, 53, 702, 703].map(letters), ["A", "Z", "AA", "AZ", "BA", "ZZ", "AAA"]));

test("composed in composed; a cycle is found, and reads as an empty part should one exist", () => {
  const inner = composed([{ property: SCENE }, "/", { property: LENS, short: true }]), outer = composed([{ property: ID }, "-", { property: SIZE, short: true }], {}, OUTER, "Slate");
  const f = file("a", { [SCENE]: "4", [SIZE]: "cu" }), r = propertyReader([...base, inner, outer], [f]);
  assert.equal(r.text(f, outer), "4-CU");
  assert.deepEqual(composedProblems(outer, outer.def, [...base, inner, outer]), { unknown: [], cycle: null });
  const back = composed([{ property: SCENE, fallback: { property: OUTER } }, "x"]);
  assert.deepEqual(composedProblems(back, back.def, [...base, inner, outer]).cycle, ["ID", "Slate", "ID"]);
  const own = composed([{ counter: "number", groupBy: ID }]);
  assert.deepEqual(composedProblems(own, own.def, [...base, own]), { unknown: [], cycle: ["ID", "ID"] });
  assert.deepEqual(composedProblems(own, def("composed", { pattern: [{ property: uid(99) }] }), base).unknown, [uid(99)]);
  const loop = propertyReader([...base, back, outer], [f]);
  assert.equal(loop.text(f, outer), "4x-CU");
  assert.equal(propertyReader([...base, back, outer], [file("b")]).text(file("b"), outer), "");
});

test("the reader: value, text, sort and what a search sees, stored and composed alike", () => {
  const d = composed([{ property: SCENE }, { counter: "letter", groupBy: SCENE }]), a = file("a", { [SCENE]: "10", [READY]: false }), b = file("b", { [SCENE]: "9" });
  const r = propertyReader([...base, d], [a, b]);
  assert.equal(r.value(a, d), "10A");
  assert.equal(r.value(a, base[1]), undefined);
  assert.deepEqual(r.texts(a), [{ id: SCENE, label: "Scene", text: "10" }, { id: READY, label: "Ready", text: "No" }, { id: ID, label: "ID", text: "10A" }]);
  assert.ok(bySortKey(r.sort(a, d), r.sort(b, d)) > 0, "9A before 10A");
  assert.equal(r.sort(b, base[4]), null);
  assert.equal(r.value(file("set", {}, { type: "set" }), d), undefined, "only on the types it is on");
});

test("a file is labelled by what its type is shown as; empty, deleted, detached or of another type of field: its name", () => {
  const id = composed([{ property: SCENE }, { counter: "letter", groupBy: SCENE, when: "several" }]);
  const a = file("One", { [SCENE]: "4" }), b = file("Two"), pier = file("Pier", { [CODE]: "PR" }, { type: "set" }), c = file("Three", { [SCENE]: " 5 ", [SET]: [pier.id] });
  const all = [a, b, c, pier], labels = (defs: Named[], shownAs = {}) => { const r = propertyReader(defs, all, shownAs); return all.map((f) => [r.label(f), r.ownName(f)]); };
  const names = [["One", null], ["Two", null], ["Three", null], ["Pier", null]];
  assert.deepEqual(labels([...base, id]), names);
  assert.deepEqual(labels([...base, id], { shot: SCENE }), [["4", "One"], ["Two", null], ["5", "Three"], ["Pier", null]]);
  assert.deepEqual(labels([...base, id], { shot: ID, set: CODE }), [["4", "One"], ["Two", null], ["5", "Three"], ["PR", "Pier"]]);
  assert.deepEqual(labels(base, { shot: ID }), names, "deleted");
  assert.deepEqual(labels([...base, { ...id, def: { ...id.def, attached: [{ type: "set" }] } }], { shot: ID }), names, "detached");
  assert.deepEqual(labels(base, { shot: LENS }), names, "not a text");
  // A reference names a file by its label, as a value, in a pattern and for sorting; the fact Name stays the name.
  const outer = composed([{ property: SET }, "/", { fact: "name" }], {}, OUTER, "Slate"), r = propertyReader([...base, outer], all, { set: CODE });
  assert.equal(r.text(c, base[2]), "PR");
  assert.equal(r.sort(c, base[2]), "PR");
  assert.equal(r.text(c, outer), "PR/Three");
});

test("what a type is shown as is read from its naming files; the oldest counts", () => {
  const naming = (id: string, created_at: string, body: Record<string, unknown> | null) => ({ id, type: "naming", created_at, body });
  assert.deepEqual(shownAsAmong([naming("b", "2", { for: "shot", shownAs: SCENE }), naming("a", "1", { for: "shot", shownAs: ID }), naming("c", "1", { for: "set" }), naming("d", "2", { for: "set", shownAs: CODE }), naming("e", "1", null), { id: "f", type: "shot", created_at: "1", body: { for: "photo", shownAs: ID } }]), { shot: ID });
});

test("a label made from itself through a reference is refused, and ends at the name should one exist", () => {
  const BEFORE = uid(12), before: Named = { id: BEFORE, name: "Before", def: def("reference", { targets: ["shot"] }) }, id = composed([{ property: SCENE }, "<", { property: BEFORE }]);
  const defs = [...base, before, id];
  assert.match(shownAsProblem("shot", ID, defs, {})!, /ID → Before → ID/);
  assert.equal(shownAsProblem("shot", SCENE, defs, {}), null);
  // Only followed or grouped by, the reference gives no label.
  const followed = composed([{ property: BEFORE, of: SCENE }, { counter: "letter", groupBy: BEFORE }]);
  assert.equal(shownAsProblem("shot", ID, [...base, before, followed], {}), null);
  assert.deepEqual(composedProblems(before, before.def, defs, { shot: ID }).cycle, ["Before", "ID", "Before"]);
  assert.match(shownAsProblem("set", SCENE, defs, {})!, /not on sets/);
  assert.match(shownAsProblem("shot", LENS, defs, {})!, /neither a text/);
  assert.match(shownAsProblem("shot", uid(99), defs, {})!, /not in this project/);
  const a = file("One", { [SCENE]: "1" }), b = file("Two", { [SCENE]: "2", [BEFORE]: [a.id] });
  a.values = { ...a.values, [BEFORE]: [b.id] };
  assert.equal(propertyReader(defs, [a, b], { shot: ID }).label(a), "1<2<One");
});

test("a value that should be unique is marked on every file that has it", () => {
  const files = [file("a", { [SCENE]: "1" }), file("b", { [SCENE]: "1" }), file("c", { [SCENE]: "2" }), file("d"), file("e")];
  const marked = (unique: boolean) => { const d = composed([{ property: SCENE }], { unique }), r = propertyReader([...base, d], files); return files.map((f) => r.repeated(f, d)); };
  assert.deepEqual(marked(true), [true, true, false, false, false]);
  assert.deepEqual(marked(false), [false, false, false, false, false]);
});

test("typed braces become parts by name, a property before a fact; what names nothing is said", () => {
  assert.deepEqual(patternFromText("#{ scene }-{Set → Code}{Counter}", base), { pattern: ["#", { property: SCENE }, "-", { property: SET, of: CODE }, { counter: "number" }], unknown: [] });
  assert.deepEqual(patternFromText("{set > code}{Name}", base).pattern, [{ property: SET, of: CODE }, { fact: "name" }]);
  assert.deepEqual(patternFromText("{Name}", [{ id: uid(30), name: "Name", def: def("text") }]).pattern, [{ property: uid(30) }]);
  assert.deepEqual(patternFromText("a{Take}b", base), { pattern: ["a{Take}b"], unknown: ["{Take}"] });
  assert.deepEqual(patternFromText("a{b", base).unknown, ["a{b"]);
  assert.deepEqual([partName({ property: SET, of: CODE }, base), partName({ property: uid(99) }, base), partName({ fact: "created" }, base), partName({ counter: "letter" }, base)], ["Set → Code", "Missing property", "Created", "Counter"]);
});

test("a few thousand files: every ID, its group and its repeats in one pass", () => {
  const files = Array.from({ length: 5000 }, (_, i) => file(`Shot ${i}`, { [SCENE]: String(i % 400), [LENS]: i }));
  const d = composed([{ property: SCENE }, { counter: "letter", groupBy: SCENE, orderBy: LENS, when: "several" }], { unique: true }), r = propertyReader([...base, d], files);
  const from = performance.now();
  const ids = files.map((f) => [r.text(f, d), r.repeated(f, d)] as const);
  const took = performance.now() - from;
  assert.equal(new Set(ids.map((x) => x[0])).size, 5000);
  // Far above what it takes (tens of ms); quadratic work would not make it.
  assert.ok(took < 2000, `${took} ms`);
});
