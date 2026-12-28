import { test } from "node:test";
import assert from "node:assert/strict";
import "./types.ts";
import { evaluate, evaluateRule, filterError, propertyField, stateInList, type Filterable } from "./filters.ts";

const P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b";
const shot = (values: Record<string, unknown>, more: Partial<Filterable> = {}): Filterable => ({ name: "Shot 4", type: "shot", created_at: "2026-11-24T10:00:00Z", updated_at: "2026-11-24T10:00:00Z", container: null, valueOf: (id) => values[id], belongsTo: () => [], entriesOf: () => [], ...more });

test("rules per kind, groups nest", () => {
  const f = { match: "all" as const, rules: [{ field: `p:${P}`, op: "is" as const, value: "ext" }, { match: "any" as const, rules: [{ field: "name", op: "contains" as const, value: "shot" }, { field: "type", op: "is" as const, value: "photo" }] }] };
  assert.ok(evaluate(f, shot({ [P]: "ext" })));
  assert.ok(!evaluate(f, shot({ [P]: "int" })));
  assert.ok(!evaluate(f, shot({ [P]: "ext" }, { name: "Wide" })));
  assert.ok(evaluate({ match: "all", rules: [] }, shot({})));
});

test("empty values, sets, numbers, dates", () => {
  assert.ok(evaluate({ match: "all", rules: [{ field: `p:${P}`, op: "empty" }] }, shot({})));
  assert.ok(evaluate({ match: "all", rules: [{ field: `p:${P}`, op: "is_not", value: "x" }] }, shot({})));
  assert.ok(evaluate({ match: "all", rules: [{ field: `p:${P}`, op: "in", value: ["pan", "tilt"] }] }, shot({ [P]: ["tilt", "static"] })));
  assert.ok(evaluate({ match: "all", rules: [{ field: `p:${P}`, op: "between", value: [10, 20] }] }, shot({ [P]: 15 })));
  assert.ok(evaluate({ match: "all", rules: [{ field: "created", op: "after", value: "2026-11-01" }] }, shot({})));
  assert.ok(evaluate({ match: "all", rules: [{ field: `p:${P}`, op: "is", value: "yes" }] }, shot({ [P]: true })));
  assert.ok(evaluate({ match: "all", rules: [{ field: "name", op: "is", value: "shot 4" }] }, shot({})));
});

test("filter bodies are checked", () => {
  assert.equal(filterError({ match: "all", rules: [{ field: `p:${P}`, op: "in", value: ["a"] }], types: ["shot"] }), null);
  assert.match(filterError({ match: "some", rules: [] })!, /match/);
  assert.match(filterError({ match: "all", rules: [{ field: "colour", op: "is" }] })!, /names a field/);
  assert.match(filterError({ match: "all", rules: [], extra: 1 })!, /no "extra"/);
});

test("a property becomes a field of its kind", () => {
  assert.equal(propertyField(P, "Movement", { field: "multi", options: [{ id: "pan", label: "Pan", color: 1 }], attached: [], order: 0 }).kind, "set");
  assert.deepEqual(propertyField(P, "Ready", { field: "yesno", attached: [], order: 0 }).options?.map((o) => o.id), ["yes", "no"]);
});

test("belongs to is a rule on every owner found on the way up", () => {
  const f = (op: "in" | "not_in", value: string[]) => ({ match: "all" as const, rules: [{ field: "belongs:set", op, value }] });
  const held = shot({}, { belongsTo: () => ["shot-1", "set-1"] });
  assert.ok(evaluate(f("in", ["set-1", "set-2"]), held));
  assert.ok(!evaluate(f("in", ["set-2"]), held));
  assert.ok(!evaluate(f("not_in", ["set-1"]), held));
  assert.ok(evaluate(f("not_in", ["set-1"]), shot({})), "a file that belongs to nothing");
  assert.ok(!evaluate(f("in", ["set-1"]), shot({})));
  assert.equal(filterError({ ...f("in", ["set-1"]) }), null);
  assert.match(filterError({ match: "all", rules: [{ field: "belongs:photo", op: "in" }] })!, /names a field/);
});

test("the ready filter Skipped leaves out what is done in another list", () => {
  const s = (...states: (string | null)[]) => shot({}, { entriesOf: () => states.map((state, i) => ({ list: `l${i}`, type: "shotlist", data: state ? { state } : {} })) });
  assert.ok(evaluate(stateInList("skipped"), s("skipped")));
  assert.ok(evaluate(stateInList("skipped"), s("skipped", null)), "left in a later list: not shot yet");
  assert.ok(!evaluate(stateInList("skipped"), s("skipped", "done")));
  assert.ok(!evaluate(stateInList("skipped"), s("done", "skipped")), "whichever came first");
  assert.ok(evaluate(stateInList("skipped", "l0"), s("skipped", null)));
  assert.ok(!evaluate(stateInList("skipped", "l0"), s("skipped", "done")), "asked of one list, done in another");
  assert.ok(!evaluate(stateInList("skipped", "l1"), s("skipped", null)));
  assert.ok(evaluate(stateInList("left"), s(null, "done")), "Left and Done are taken as they stand");
  assert.ok(evaluate(stateInList("done"), s("skipped", "done")));
  assert.equal(filterError({ ...stateInList("skipped", "l0") }), null);
});

test("a shot's state in a shot list, in any or in one", () => {
  const rule = (op: "in" | "not_in", value: string[], list?: string) => ({ match: "all" as const, rules: [{ field: "entry:shotlist:state", op, value, ...(list ? { list } : {}) }] });
  const s = shot({}, { entriesOf: () => [{ list: "one", type: "shotlist", data: { state: "skipped" } }, { list: "two", type: "shotlist", data: {} }, { list: "x", type: "other", data: { state: "done" } }] });
  assert.ok(evaluate(rule("in", ["skipped"]), s));
  assert.ok(evaluate(rule("in", ["left"]), s), "nothing stored is left");
  assert.ok(!evaluate(rule("in", ["done"]), s), "another type's entries do not count");
  assert.ok(evaluate(rule("in", ["skipped"], "one"), s));
  assert.ok(!evaluate(rule("in", ["skipped"], "two"), s));
  assert.ok(!evaluate(rule("not_in", ["skipped"]), s));
  assert.ok(!evaluate(rule("in", ["left"]), shot({})), "in no list");
  assert.ok(evaluate(rule("not_in", ["left", "done", "skipped"]), shot({})));
  assert.equal(filterError(rule("in", ["skipped"], "one")), null);
  assert.match(filterError({ match: "all", rules: [{ field: "entry:shotlist:minutes", op: "in" }] })!, /names a field/);
  assert.match(filterError({ match: "all", rules: [{ field: "entry:shotlist:state", op: "in", list: 3 }] })!, /one list/);
});

test("in the last so many days counts from now, to the minute where it is known", () => {
  const at = (updated_at: string) => shot({}, { updated_at }), now = Date.parse("2026-12-26T12:00:00Z");
  const r = (value: number) => ({ field: "updated", op: "within" as const, value });
  assert.ok(evaluateRule(r(1), at("2026-12-25T13:00:00Z"), now));
  assert.ok(!evaluateRule(r(1), at("2026-12-25T11:00:00Z"), now));
  assert.ok(evaluateRule(r(7), at("2026-12-20T11:00:00Z"), now));
  assert.ok(!evaluateRule({ field: `p:${P}`, op: "within", value: 7 }, shot({ [P]: "2026-12-30" }), now), "a day still to come");
  assert.ok(!evaluateRule(r(1), { ...at(""), updated_at: "" }, now));
  assert.equal(filterError({ match: "all", rules: [r(1)] }), null);
});
