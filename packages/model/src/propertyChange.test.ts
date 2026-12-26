import { test } from "node:test";
import assert from "node:assert/strict";
import { changeRules, conflictGroups, convertValue, planChange, suggestValue } from "./propertyChange.ts";
import { MAX_TEXT, type FieldType, type PropertyDef } from "./properties.ts";

const A = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", B = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c";
const d = (field: FieldType, more: Partial<PropertyDef> = {}): PropertyDef => ({ field, attached: [], order: 0, ...more });
const options = [{ id: "day", label: "Day", color: 1 }, { id: "night", label: "Night", color: 2 }, { id: "late", label: "Über Nacht", color: 3 }];
const choice = d("choice", { options }), multi = d("multi", { options });
const text = d("text"), long = d("long"), number = d("number", { unit: "mm" }), date = d("date"), yesno = d("yesno");

test("what loses nothing converts", () => {
  assert.equal(convertValue(multi, choice, ["day"]), "day");
  assert.deepEqual(convertValue(choice, multi, "day"), ["day"]);
  assert.equal(convertValue(text, long, "one"), "one");
  assert.equal(convertValue(long, text, "one"), "one");
  assert.equal(convertValue(number, text, 3.5), "3.5");
  assert.equal(convertValue(number, long, 0), "0");
  assert.equal(convertValue(date, text, "2026-12-04"), "2026-12-04");
  assert.equal(convertValue(text, number, " 35 "), 35);
  assert.equal(convertValue(text, number, "-3.5"), -3.5);
  assert.equal(convertValue(text, date, "2026-12-04"), "2026-12-04");
  assert.equal(convertValue(text, choice, "uber nacht"), "late");
  assert.deepEqual(convertValue(text, multi, "NIGHT"), ["night"]);
  assert.equal(convertValue(choice, text, "late"), "Über Nacht", "the label, not the option's id");
  assert.equal(convertValue(multi, text, ["night", "day"]), "Night, Day");
  assert.equal(convertValue(d("light"), text, "golden"), "Golden hour");
  assert.deepEqual(convertValue(d("reference", { many: true }), d("reference"), [A]), [A]);
  assert.equal(convertValue(yesno, yesno, false), false, "no is a value");
});

test("what would lose something is a conflict", () => {
  assert.equal(convertValue(multi, choice, ["day", "night"]), null);
  assert.equal(convertValue(long, text, "two\nlines"), null);
  assert.equal(convertValue(long, text, "x".repeat(MAX_TEXT + 1)), null);
  for (const t of ["35 mm", "007", "35.0", "1e3", "NaN", "Infinity", "  "]) assert.equal(convertValue(text, number, t), null, t);
  assert.equal(convertValue(text, date, "2026-02-31"), null);
  assert.equal(convertValue(text, choice, "Dusk"), null);
  assert.equal(convertValue(yesno, choice, true), null, "yes and no have no option of their own");
  assert.equal(convertValue(choice, yesno, "day"), null);
  assert.equal(convertValue(d("reference", { many: true }), d("reference"), [A, B]), null, "never the first in silence");
  assert.equal(convertValue(multi, { ...multi, options: options.slice(1) }, ["day", "night"]), null, "an option of several gone");
  assert.equal(convertValue(choice, { ...choice, options: options.slice(1) }, "day"), null);
  const dependent = { ...choice, dependsOn: { property: A, map: { x: ["day"], y: ["night"] } } };
  assert.equal(convertValue(multi, dependent, ["day"], "x"), "day");
  assert.equal(convertValue(multi, dependent, ["day"], "y"), null, "the parent does not allow it");
});

test("the dry run: values that stay or convert, and conflicts", () => {
  const plan = planChange(multi, choice, [{ id: "a", value: ["day"] }, { id: "b", value: ["day", "night"] }, { id: "c", value: undefined }]);
  assert.deepEqual([...plan.values], [["a", "day"]]);
  assert.deepEqual(plan.conflicts.map((c) => c.id), ["b"]);
});

test("a suggestion is only what the old value says itself", () => {
  assert.equal(suggestValue(text, number, "35 mm"), 35);
  assert.equal(suggestValue(text, number, "3,5"), 3.5);
  assert.equal(suggestValue(text, number, "1,250 m"), 1250);
  assert.equal(suggestValue(text, number, "4-5"), null, "two numbers: a rule picks");
  assert.equal(suggestValue(text, date, "22.12.2026"), "2026-12-22");
  assert.equal(suggestValue(text, date, "22 dec"), null, "no year");
  assert.equal(suggestValue(text, date, "today"), null);
  assert.equal(suggestValue(long, text, "two\n lines"), "two lines");
  assert.equal(suggestValue(yesno, text, false), "No");
  assert.equal(suggestValue(text, yesno, "yes"), true);
  assert.deepEqual(suggestValue(text, multi, "day, Night"), ["day", "night"]);
  assert.equal(suggestValue(text, multi, "day, dusk"), null);
  assert.deepEqual(suggestValue(multi, { ...multi, options: options.slice(1) }, ["day", "night"]), ["night"]);
  assert.equal(suggestValue(multi, choice, ["day", "night"]), null);
  assert.equal(suggestValue(d("reference"), text, [A], undefined, (id) => (id === A ? "Hall" : undefined)), "Hall");
  assert.equal(suggestValue(d("reference"), text, [B]), null);
  assert.equal(suggestValue(text, d("composed"), "x"), null);
});

test("rules for all conflicts at once", () => {
  const by = (was: PropertyDef, to: PropertyDef, v: unknown) => Object.fromEntries(changeRules(was, to).map((r) => [r.id, r.pick(v)]));
  assert.deepEqual(by(multi, choice, ["late", "day", "night"]), { first: "late", last: "night", order: "day" });
  assert.deepEqual(by(multi, { ...choice, options: options.slice(0, 2) }, ["late", "night"]), { first: "night", last: "night", order: "night" });
  assert.deepEqual(by(d("reference", { many: true }), d("reference"), [A, B]), { first: [A], last: [B] });
  assert.deepEqual(by(text, number, "Scene 4-5"), { number: 4 });
  assert.deepEqual(by(text, number, "A -5.5"), { number: -5.5 });
  assert.deepEqual(by(text, number, "none"), { number: null });
  assert.deepEqual(changeRules(yesno, choice), []);
});

test("conflicts grouped by their old value, multiple choices by the option that is gone", () => {
  assert.deepEqual(conflictGroups(yesno, choice, [{ id: "a", value: false }, { id: "b", value: true }, { id: "c", value: true }]).map((g) => [g.old, g.ids]), [[true, ["b", "c"]], [false, ["a"]]]);
  assert.deepEqual(conflictGroups(multi, { ...multi, options: options.slice(1) }, [{ id: "a", value: ["day", "late"] }, { id: "b", value: ["day"] }]).map((g) => [g.old, g.ids]), [[["day"], ["a", "b"]]]);
});
