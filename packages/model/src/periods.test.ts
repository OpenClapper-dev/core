import assert from "node:assert/strict";
import { test } from "node:test";
import { contactLink, isEmail, isPhone } from "./contact.ts";
import { nextPeriod, periodOn, periodsError, periodsFrom, periodsText, showPeriod, withPart, type Period } from "./periods.ts";
import { definitionError, valueError, type PropertyDef } from "./properties.ts";
import { changeRules, convertValue, suggestValue } from "./propertyChange.ts";
import { bySortKey, propertyReader } from "./values.ts";

const def = (field: PropertyDef["field"], more: Partial<PropertyDef> = {}): PropertyDef => ({ field, attached: [{ type: "person" }], order: 0, ...more });
const P: Period[] = [{ from: "2027-04-01", to: "2027-04-05" }, { from: "2027-03-27", to: "2027-03-27", start: "14:00", note: "Fitting" }];

test("periods: real days in order, times only where the property has them", () => {
  assert.equal(periodsError(P), null);
  assert.match(periodsError([{ from: "2027-03-02", to: "2027-03-01" }])!, /on or after/);
  assert.match(periodsError([{ from: "2027-02-30", to: "2027-03-01" }])!, /YYYY-MM-DD/);
  assert.match(periodsError([{ from: "2027-03-01", to: "2027-03-01", start: "14:00", end: "13:00" }])!, /ends after/);
  assert.equal(periodsError([{ from: "2027-03-01", to: "2027-03-02", start: "14:00", end: "13:00" }]), null, "on another day");
  assert.match(periodsError([{ from: "2027-03-01", to: "2027-03-01", day: 1 }])!, /no "day"/);
  assert.match(valueError(def("periods", { times: false }), P)!, /whole days/);
  assert.equal(valueError(def("periods"), P), null);
});

test("periods as they read: the earliest first, in full, short and by what they are sorted", () => {
  assert.equal(showPeriod({ from: "2027-03-17", to: "2027-03-19" }), "Wed 17 Mar 2027 – Fri 19 Mar 2027");
  assert.equal(showPeriod({ from: "2027-03-22", to: "2027-03-22", start: "08:00", end: "13:00" }), "Mon 22 Mar 2027, 08:00–13:00");
  assert.equal(periodsText(P), "Sat 27 Mar 2027, from 14:00 (Fitting); Thu 1 Apr 2027 – Mon 5 Apr 2027");
  const d = { id: "d", name: "Not available", def: def("periods") }, file = (id: string, v?: Period[]) => ({ id, name: id, type: "person", created_at: "2027-01-01", values: v ? { d: v } : {} });
  const a = file("a", P), b = file("b", [{ from: "2027-03-01", to: "2027-03-01" }]), c = file("c"), read = propertyReader([d], [a, b, c]);
  assert.deepEqual([a, b, c].sort((x, y) => bySortKey(read.sort(x, d), read.sort(y, d))).map((f) => f.id), ["b", "a", "c"]);
  assert.match(read.texts(a)[0].text, /Fitting/);
});

test("phone numbers and addresses: as people write them, one form for the link", () => {
  for (const ok of ["+49 (0)30 555 01-42", "030/5550142", "110"]) assert.ok(isPhone(ok), ok);
  for (const no of ["ask Lena", "12", "+49 30 x12", ""]) assert.ok(!isPhone(no), no);
  assert.equal(contactLink("phone", "+49 (0)30 555 01-42"), "tel:+49305550142");
  assert.equal(contactLink("phone", "030/555 0142"), "tel:0305550142");
  assert.ok(isEmail("mara@mail.example"));
  for (const no of ["mara", "mara @mail.example", "a@b, c@d", "Mara <m@mail.example>"]) assert.ok(!isEmail(no), no);
  assert.equal(contactLink("email", "a+b?x@mail.example"), "mailto:a%2Bb%3Fx@mail.example");
});

test("what a definition says of periods and where it came from", () => {
  const ok = (d: object) => definitionError(d as Record<string, unknown>);
  assert.equal(ok(def("periods", { means: "in", times: false, starter: "unavailable" })), null);
  assert.match(ok({ ...def("periods"), means: "maybe" })!, /only periods mean/);
  assert.match(ok(def("text", { times: true }))!, /only periods have times/);
  assert.match(ok({ ...def("text"), starter: 3 })!, /starter/);
});

test("changing a field's type: what says the same converts, the rest is asked", () => {
  assert.equal(convertValue(def("text"), def("phone"), " 030 555 0142 "), "030 555 0142");
  assert.equal(convertValue(def("text"), def("email"), "write to her"), null);
  assert.equal(convertValue(def("email"), def("text"), "a@b.example"), "a@b.example");
  assert.deepEqual(convertValue(def("date"), def("periods"), "2027-03-01"), [{ from: "2027-03-01", to: "2027-03-01" }]);
  assert.equal(suggestValue(def("text"), def("phone"), "Lena: 030 555 0142"), "030 555 0142");
  assert.equal(suggestValue(def("periods"), def("text"), P), periodsText(P));
  const whole = def("periods", { times: false });
  assert.equal(convertValue(def("periods"), whole, P), null, "its times would be lost");
  assert.deepEqual(changeRules(def("periods"), whole)[0].pick(P), [{ from: "2027-04-01", to: "2027-04-05" }, { from: "2027-03-27", to: "2027-03-27", note: "Fitting" }]);
});

test("entering periods: a new one follows the last, and a changed part takes the others along", () => {
  assert.deepEqual(nextPeriod([], "2027-03-10"), { from: "2027-03-10", to: "2027-03-10" });
  assert.deepEqual(nextPeriod([{ from: "2027-03-30", to: "2027-03-31" }], "2027-03-10"), { from: "2027-04-01", to: "2027-04-01" });
  const p = { from: "2027-03-10", to: "2027-03-12", start: "14:00", end: "09:00" };
  assert.deepEqual(withPart(p, { from: "2027-03-20" }), { from: "2027-03-20", to: "2027-03-20", start: "14:00" }, "on one day it cannot end before it starts");
  assert.deepEqual(withPart(p, { to: "2027-03-01" }), { from: "2027-03-01", to: "2027-03-01", start: "14:00" });
  assert.deepEqual(withPart(p, { start: undefined, end: undefined, note: "" }), { from: "2027-03-10", to: "2027-03-12" });
  for (const part of [{ from: "2027-03-20" }, { to: "2027-03-01" }, { start: "08:00" }]) assert.equal(periodsError([withPart(p, part)]), null);
});

test("the small calendar starts with the week of what is next", () => {
  const v = [{ from: "2027-04-07", to: "2027-04-08" }, { from: "2027-03-10", to: "2027-03-26" }];
  assert.equal(periodsFrom(v, "2027-01-01"), "2027-03-08");
  assert.equal(periodsFrom(v, "2027-03-24"), "2027-03-22", "one that is on: this week");
  assert.equal(periodsFrom(v, "2027-06-01"), "2027-04-05", "all over: the last one");
  assert.equal(periodOn(v, "2027-04-08")?.from, "2027-04-07");
});
