import assert from "node:assert/strict";
import { test } from "node:test";
import { SYSTEM_PROPERTIES } from "./breakdown.ts";
import { fileType, placementError } from "./files.ts";
import "./types.ts";
import { accountFor, JOBS, planStarters, startersFor, TEAM_STARTERS, teamOf, type TeamFile, type TeamStarter } from "./people.ts";
import { allowedOptions, definitionError, type Named } from "./properties.ts";
import { propertyReader } from "./values.ts";

let n = 0;
const newId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
/** The catalogue with these types' starters, and the breakdown's own properties. */
function catalogue(...types: string[]): Named[] {
  let defs: Named[] = SYSTEM_PROPERTIES.map((p, i) => ({ id: p.key, name: p.name, def: { ...p.def, system: p.key, order: i } }));
  for (const t of types) {
    const plan = planStarters(t, startersFor(t, defs), defs, newId);
    defs = [...defs.map((d) => { const a = plan.attach.find((x) => x.id === d.id); return a ? { ...d, def: a.def } : d; }), ...plan.make.map((m, i) => ({ id: m.id, name: m.name, def: { ...m.def, order: 100 + i } }))];
  }
  return defs;
}

test("the job list: every position once, each option with an id of its own", () => {
  assert.equal(JOBS.length, 17);
  assert.equal(TEAM_STARTERS.position.def.options.length, 79);
  assert.equal(new Set(TEAM_STARTERS.position.def.options.map((o) => o.id)).size, 79);
});

test("starters: valid definitions, each choice behind the one before it", () => {
  const defs = catalogue("person", "extra"), by = (k: string) => defs.find((d) => d.def.starter === k)!;
  for (const d of defs) assert.equal(definitionError(d.def as unknown as Record<string, unknown>), null, d.name);
  assert.equal(by("department").def.dependsOn!.property, by("group").id);
  assert.deepEqual(allowedOptions(by("department").def, "cast").map((o) => o.label), ["Cast"]);
  assert.deepEqual(allowedOptions(by("position").def, "sound").map((o) => o.label), ["Production Sound Mixer", "Boom Operator", "Sound Utility"]);
  assert.deepEqual(startersFor("person", defs), []);
});

test("one property for people and locations: offered on the second it is attached there", () => {
  const defs = catalogue("person");
  assert.deepEqual(startersFor("location", defs), ["unavailable"]);
  const plan = planStarters("location", ["unavailable"], defs, newId);
  assert.equal(plan.make.length, 0);
  assert.deepEqual(plan.attach[0].def.attached, [{ type: "person" }, { type: "location" }]);
  assert.deepEqual(planStarters("location", ["unavailable"], [], newId).make[0].def.attached, [{ type: "location" }]);
});

const defs = catalogue("person", "extra"), key = (k: TeamStarter) => defs.find((d) => d.def.starter === k)!.id;
const file = (id: string, type: string, name: string, values: Record<string, unknown> = {}, more: Partial<TeamFile> = {}): TeamFile => ({ id, type, name, created_at: "2027-01-01", values, ...more });
const files = [
  file("elsa", "character", "ELSA"), file("jakob", "character", "JAKOB"), file("ferry", "character", "FERRYMAN"), file("pilgrims", "extra", "PILGRIMS", { [key("headcount")]: 6, [key("people")]: ["henrik"] }),
  file("s1", "scene", "Chapel", { "scene.number": "1", "scene.character": ["elsa", "jakob"], "scene.extra": ["pilgrims"] }), file("s2", "scene", "River", { "scene.number": "2", "scene.character": ["ferry"] }),
  file("a", "shot", "A", { "shot.scene": ["s1"] }), file("b", "shot", "B", { "shot.scene": ["s2"] }), file("c", "shot", "C"),
  file("mara", "person", "Mara", { [key("group")]: "cast", [key("department")]: "cast", [key("position")]: "lead", [key("plays")]: ["elsa"] }),
  file("lotte", "person", "Lotte", { [key("department")]: "cast", [key("plays")]: ["elsa"] }),
  file("jonas", "person", "Jonas", { [key("group")]: "crew", [key("department")]: "camera", [key("position")]: "gaffer" }),
  file("henrik", "person", "Henrik"), file("gone", "person", "Gone", { [key("plays")]: ["ferry"] }, { deleted_at: "x" }),
  file("day", "shotlist", "Day 1", {}, { refs: [{ kind: "item", to: "a" }, { kind: "item", to: "b", data: { state: "skipped" } }, { kind: "item", to: "c" }] }),
];
const team = teamOf(propertyReader(defs, files), files), of = (id: string) => files.find((f) => f.id === id)!, names = (l: readonly TeamFile[]) => l.map((f) => f.name);

test("who is who: the group also by the department, the roles for the cast, the position for the crew", () => {
  assert.deepEqual(names(team.people), ["Henrik", "Jonas", "Lotte", "Mara"]);
  assert.equal(team.groupOf(of("lotte")), "cast");
  assert.equal(team.groupOf(of("henrik")), null);
  assert.equal(team.roleOf(of("mara")), "ELSA");
  assert.equal(team.roleOf(of("jonas")), "Gaffer");
});

test("played by is Plays read backwards; who is in the recycle bin plays nobody", () => {
  assert.deepEqual(names(team.playedBy("elsa")), ["Lotte", "Mara"]);
  assert.deepEqual(team.playedBy("ferry"), []);
});

test("what a scene, a shot and a day need", () => {
  const a = team.needs(of("a"));
  assert.deepEqual(a.cast.map((c) => [c.character.name, names(c.people)]), [["ELSA", ["Lotte", "Mara"]], ["JAKOB", []]]);
  assert.deepEqual(a.extras.map((x) => [x.extra.name, x.count, names(x.people)]), [["PILGRIMS", 6, ["Henrik"]]]);
  assert.equal(team.heads(a.extras), 6);
  assert.deepEqual(team.needs(of("s1")).cast.map((c) => c.character.id), ["elsa", "jakob"]);
  const day = team.needs(of("day"));
  assert.deepEqual(day.cast.map((c) => [c.character.id, c.shots.map((s) => s.id)]), [["elsa", ["a"]], ["jakob", ["a"]]], "a skipped shot needs nobody");
  assert.deepEqual(team.needs(of("mara")), { cast: [], extras: [] });
});

test("a shot that names its characters itself is asked before its scene", () => {
  const own: Named = { id: "own", name: "In the picture", def: { field: "reference", targets: ["character"], many: true, attached: [{ type: "shot" }], order: 999 } };
  const list = files.map((f) => (f.id === "a" ? { ...f, values: { ...f.values, own: ["jakob"] } } : f)), t = teamOf(propertyReader([...defs, own], list), list);
  assert.deepEqual(t.needs(list.find((f) => f.id === "a")!).cast.map((c) => c.character.id), ["jakob"]);
});

test("the crew of a day: everyone of it, or those the shot list names", () => {
  assert.deepEqual(names(team.crewOf(of("day"))), ["Jonas"]);
  const own: Named = { id: "crew", name: "Crew", def: { field: "reference", targets: ["person"], many: true, attached: [{ type: "shotlist" }], order: 999 } };
  const list = files.map((f) => (f.id === "day" ? { ...f, values: { crew: ["henrik"] } } : f)), t = teamOf(propertyReader([...defs, own], list), list);
  assert.deepEqual(names(t.crewOf(list.find((f) => f.id === "day")!)), ["Henrik"]);
});

test("a project without any of the properties has people all the same", () => {
  const t = teamOf(propertyReader([], files), files);
  assert.equal(t.people.length, 4);
  assert.equal(t.roleOf(of("mara")), "");
  assert.deepEqual(t.needs(of("day")), { cast: [], extras: [] });
});

test("a person is a project's file with a content list and, at most, an account", () => {
  const t = fileType("person")!;
  assert.match(placementError(t, null, "home")!, /belongs to a project/);
  assert.equal(t.check({ account: newId() }, [{ kind: "content", to: newId() }]), null);
  assert.match(t.check({ account: "me" }, [])!, /account/);
  assert.match(t.check({ rate: 1 }, [])!, /no "rate"/);
});

test("the account offered is the one with the same address, unless somebody has it", () => {
  const m = [{ user_id: "1", email: "Lena@Film.example" }, { user_id: "2", email: "tom@film.example" }];
  assert.equal(accountFor(["lena@film.example "], m)?.user_id, "1");
  assert.equal(accountFor(["lena@film.example"], m, ["1"]), null);
  assert.equal(accountFor(["nobody@film.example"], m), null);
});
