import assert from "node:assert/strict";
import { test } from "node:test";
import { CREW_LIST, crewListError, crewListOf, crewListOptions, crewPages, type CrewTable } from "./crewList.ts";
import { fileType } from "./files.ts";
import { planStarters, startersFor, teamOf, type TeamFile, type TeamStarter } from "./people.ts";
import type { Named } from "./properties.ts";
import "./types.ts";
import { propertyReader } from "./values.ts";

let n = 0;
const defs: Named[] = planStarters("person", startersFor("person", []), [], () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`).make.map((m, i) => ({ id: m.id, name: m.name, def: { ...m.def, order: i } }));
const person = (name: string, values: Partial<Record<TeamStarter, unknown>> = {}): TeamFile => ({ id: name, type: "person", name, created_at: "2027-01-01", values: Object.fromEntries(Object.entries(values).map(([k, v]) => [defs.find((d) => d.def.starter === k)!.id, v])) });
const files: TeamFile[] = [
  { id: "elsa", type: "character", name: "ELSA", created_at: "2027-01-01" }, person("Zoe", { group: "crew", department: "direction", position: "director", phone: "110" }), person("Adam", { group: "crew", department: "sound", position: "boom-operator" }),
  person("Kim", { group: "crew" }), person("Mara", { group: "cast", department: "cast", position: "lead", plays: ["elsa"], agency: "Nordwind", agencyphone: "112" }), person("Olga", { group: "extra" }), person("New"),
];
const read = propertyReader(defs, files), team = teamOf(read, files), list = (o = {}) => crewListOf(team, read, { ...CREW_LIST, ...o });
const shape = (t: CrewTable<TeamFile>) => t.sections.map((s) => [s.label, s.rows.map((r) => r.person.name)]);

test("the crew by department in the job list's order, then the cast with role and agency; who is in no group is counted", () => {
  const { tables, ungrouped } = list();
  assert.deepEqual(tables.map(shape), [[["Direction", ["Zoe"]], ["Sound", ["Adam"]], ["No department", ["Kim"]]], [["Cast", ["Mara"]]]]);
  assert.deepEqual(tables.map((t) => t.columns.map((c) => c.label)), [["Position", "Name", "Phone", "E-mail"], ["Role", "Name", "Phone", "E-mail", "Agency"]]);
  assert.deepEqual([tables[1].sections[0].rows[0].cells.role, tables[1].sections[0].rows[0].cells.agency], [["ELSA"], ["Nordwind", "112"]]);
  assert.equal(ungrouped, 1);
});

test("the options: groups, columns, by name", () => {
  const { tables } = list({ groups: ["crew", "extra"], columns: ["phone"], order: "name" });
  assert.deepEqual(tables.map(shape), [[["", ["Adam", "Kim", "Zoe"]]], [["Extras", ["Olga"]]]]);
  assert.deepEqual(tables.map((t) => t.columns.map((c) => c.key)), [["name", "phone"], ["role", "name", "phone"]]);
  assert.deepEqual(list({ groups: [] }).tables, []);
});

test("they are kept on the settings page General, and what is not valid is as at first", () => {
  const page = fileType("settings")!;
  assert.equal(page.check({ page: "general", crewList: { title: "Unit list", paper: "letter" } }, []), null);
  assert.match(page.check({ page: "general", crewList: { paper: "a3" } }, [])!, /crewList\.paper/);
  assert.match(page.check({ page: "naming", crewList: {} }, [])!, /no "crewList"/);
  assert.match(crewListError({ rate: 1 })!, /rate/);
  assert.deepEqual(crewListOptions({ title: "Unit list" }), { ...CREW_LIST, title: "Unit list" });
  assert.deepEqual(crewListOptions({ paper: "a3" }), CREW_LIST);
});

test("pages: a heading never ends one, a section that goes on says so, a table starts a new one", () => {
  const rows = (k: string, m: number) => Array.from({ length: m }, (_, i) => ({ person: `${k}${i}`, cells: {} })), table = (id: "crew" | "cast", ...sections: [string, number][]): CrewTable<string> => ({ id, columns: [], sections: sections.map(([label, m]) => ({ id: label, label, rows: rows(label, m) })) });
  // A page of 100 with a head of 10: four rows of 20, or a heading of 15 and three.
  const pages = crewPages([table("crew", ["A", 3], ["B", 5]), table("cast", ["C", 1])], 100, (_t, s, r) => (r ? 20 : s ? 15 : 10));
  assert.deepEqual(pages.map((p) => p[0].sections.map((s) => [s.label, s.rows.length])), [[["A", 3]], [["B", 3]], [["B, continued", 2]], [["C", 1]]]);
  const few = (...s: [string, number][]) => crewPages([table("crew", ...s)], 100, (_t, x, r) => (r ? 10 : x ? 10 : 10)).map((p) => p[0].sections.map((x) => [x.label, x.rows.length]));
  // A page of 90: nine lines, a heading and a row each one.
  assert.deepEqual(few(["A", 5], ["B", 3]), [[["A", 5]], [["B", 3]]], "a section that fits on a page is not split");
  assert.deepEqual(few(["A", 3], ["B", 3], ["C", 1]), [[["A", 3]], [["B", 3], ["C", 1]]], "one row alone on the last page takes the section before it along");
  assert.deepEqual(few(["A", 1], ["B", 5], ["C", 1]), [[["A", 1], ["B", 5]], [["C", 1]]], "not where the page before would be left nearly empty");
  assert.equal(crewPages([table("crew", ["A", 2])], 5, () => 20).length, 2, "what fits nowhere still gets a page");
});
