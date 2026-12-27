import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, namesIn, nearNames, planError, reviewOf, sceneMarks, type BreakdownState, type Choices, type ProjectFile, type Review, type ReviewRow } from "./breakdownReview.ts";
import type { ElementType } from "./breakdown.ts";
import { lockNumbers } from "./scriptEdit.ts";
import type { ScriptBody, ScriptElement, ScriptType } from "./script.ts";
import "./types.ts";

/** A project that takes breakdowns, as the server does: files with values, and what is remembered. */
const SCRIPT = "99999999-9999-4999-8999-999999999999";
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
class Project {
  files = new Map<string, ProjectFile & { values: Record<string, unknown> }>();
  state: BreakdownState | null = null; was: ScriptBody | null = null; n = 0; last: string | null = null; shots = new Map<string, number>();
  add(type: string, name: string, values: Record<string, unknown> = {}) { const id = uid(++this.n); this.files.set(id, { id, type, name, values }); return id; }
  review(now: ScriptBody, choices: Choices = {}): Review {
    const ids = new Map<string, string>();
    return reviewOf(compare({ script: { id: SCRIPT, name: "The quay" }, now, was: this.was, state: this.state, files: [...this.files.values()], shots: this.shots }), choices, (k) => { let id = ids.get(k); if (!id) ids.set(k, id = uid(1000 * (this.n + 1) + ids.size)); return id; }, { id: uid(++this.n + 900_000), after: this.last });
  }
  apply(now: ScriptBody, choices: Choices = {}): Review {
    const r = this.review(now, choices), p = r.plan;
    assert.equal(planError(JSON.parse(JSON.stringify(p))), null);
    if (p.folder?.name) this.files.set(p.folder.id, { id: p.folder.id, type: "folder", name: p.folder.name, values: {} });
    for (const m of p.make) { assert.ok(!this.files.has(m.id)); this.files.set(m.id, { ...m, values: {} }); }
    for (const x of p.rename) { assert.equal(this.files.get(x.id)!.name, x.from); this.files.get(x.id)!.name = x.to; }
    for (const id of p.restore) this.files.get(id)!.binned = false;
    for (const [id, v] of Object.entries(p.values)) for (const [k, x] of Object.entries(v)) {
      const f = this.files.get(id)!;
      if (p.saw[id]) assert.deepEqual(f.values[k] ?? null, p.saw[id][k]);
      for (const to of Array.isArray(x) ? x : []) assert.ok(to === SCRIPT || (this.files.get(to) && !this.files.get(to)!.binned), `${k} names a live file`);
      if (x === null) delete f.values[k]; else f.values[k] = x;
    }
    for (const id of p.bin) this.files.get(id)!.binned = true;
    this.state = p.state; this.was = now; this.last = p.id;
    return r;
  }
  named(name: string) { const f = [...this.files.values()].filter((x) => x.name === name && !x.binned); assert.equal(f.length, 1, `one file "${name}", there are ${f.length}`); return f[0]; }
  list(type: string) { return [...this.files.values()].filter((f) => f.type === type && !f.binned).map((f) => f.name); }
  names(scene: string, key: string) { return ((this.named(scene).values[key] as string[] | undefined) ?? []).map((id) => this.files.get(id)!.name); }
}
const e = (id: string, type: ScriptType, text: string, ...tags: [string, ElementType, string?][]): ScriptElement => ({ id: `id${id}`.padEnd(8, "0"), type, text, ...(tags.length ? { tags: tags.map(([w, as, file]) => ({ from: text.indexOf(w), to: text.indexOf(w) + w.length, as, file: file ?? null })) } : {}) });
const body = (...elements: ScriptElement[]): ScriptBody => ({ elements });
const BASE = [
  e("s1", "scene", "ext. quay - dawn"), e("y1", "synopsis", "Anna waits."), e("a1", "action", "Anna holds a rope.", ["rope", "prop"]), e("c1", "character", "Anna"), e("d1", "dialogue", "Six."),
  e("s2", "scene", "INT. BREWERY - DAY"), e("a2", "action", "Kettles."), e("c2", "character", "Ben (V.O.)"), e("d2", "dialogue", "No."), e("c3", "character", "ANNA (CONT'D)"), e("d3", "dialogue", "Yes."),
  e("s3", "scene", "EXT. QUAY - NIGHT"), e("a3", "action", "A rope, a boat.", ["rope", "prop"], ["boat", "vehicle"]),
];
/** What is proposed, in short: "scene 2 change". */
const said = (r: Review) => r.rows.filter((x) => x.kind !== "same").map((x) => `${x.kind} ${x.group === "scene" ? x.number ?? "" : x.group} ${x.kind === "conflict" ? x.changes[0].key : x.group === "scene" ? "" : x.title}`.replace(/ +/g, " ").trim());
const row = (r: Review, id: string): ReviewRow => { const x = r.rows.find((y) => y.id === id); assert.ok(x, `a row ${id} among ${r.rows.map((y) => y.id)}`); return x; };
const sceneRow = (r: Review, id: string) => row(r, `scene:${`id${id}`.padEnd(8, "0")}`);

test("the first breakdown makes a file of everything the script names", () => {
  const p = new Project(), r = p.apply(body(...BASE));
  assert.deepEqual(said(r), ["new 1", "new 2", "new 3", "new set QUAY", "new set BREWERY", "new character ANNA", "new character BEN", "new prop Rope", "new vehicle Boat"]);
  assert.deepEqual(r.counts, { made: 9, changed: 0, binned: 0, restored: 0, skipped: 0, conflicts: 0 });
  assert.deepEqual([r.plan.folder?.name, r.plan.saw], ["The quay – breakdown", {}]);
  const one = p.named("EXT. QUAY - DAWN").values;
  assert.deepEqual([one["scene.number"], one["scene.side"], one["scene.time"], one["scene.synopsis"], one["scene.script"]], ["1", "ext", "dawn", "Anna waits.", [SCRIPT]]);
  assert.deepEqual([p.names("EXT. QUAY - DAWN", "scene.set"), p.names("EXT. QUAY - NIGHT", "scene.set")], [["QUAY"], ["QUAY"]]);
  assert.deepEqual([p.names("INT. BREWERY - DAY", "scene.character"), p.names("EXT. QUAY - NIGHT", "scene.prop"), p.names("EXT. QUAY - NIGHT", "scene.vehicle")], [["ANNA", "BEN"], ["Rope"], ["Boat"]]);
  assert.equal(row(r, "character:anna").uses, 2);
  // Broken down again as it is: nothing.
  const again = p.review(body(...BASE));
  assert.deepEqual([said(again), again.counts.made + again.counts.changed, again.plan.values], [[], 0, {}]);
});

test("what the project has by that name is linked; a hand-made scene is, and what differs on it is asked", () => {
  const p = new Project(), anna = p.add("character", "Anna"), quay = p.add("set", "Quay"), scene = p.add("scene", "Ext. Quay - Dawn", { "scene.time": "night", "scene.prop": [p.add("prop", "Lamp")] });
  p.add("character", "Boat");
  const other = p.add("scene", "INT. BREWERY - DAY", { "scene.script": [uid(77)] });
  const r = p.apply(body(...BASE));
  assert.deepEqual([row(r, "character:anna"), row(r, "set:quay"), sceneRow(r, "s1")].map((x) => [x.kind, x.file]), [["link", anna], ["link", quay], ["link", scene]]);
  assert.equal(row(r, "vehicle:boat").kind, "new", "a character called Boat is no vehicle");
  assert.notEqual(sceneRow(r, "s2").file, other, "a scene of another script is not taken");
  assert.deepEqual(row(r, "scene:ids10000:scene.time").changes, [{ key: "scene.time", from: "night", to: "dawn" }]);
  assert.equal(p.files.get(scene)!.values["scene.time"], "night", "kept until the reviewer says otherwise");
  assert.deepEqual(p.names("Ext. Quay - Dawn", "scene.prop"), ["Lamp", "Rope"]);
  // Kept once, it is not asked again.
  assert.deepEqual(said(p.review(body(...BASE))), []);
});

test("near names are pointed out and can be merged; the choice is remembered", () => {
  assert.deepEqual([["HALL", "MAIN HALL"], ["Anna", "ANNE"], ["The quay", "QUAY"], ["Küche", "kuche"], ["MAN 1", "MAN 2"], ["HALL", "WALL"], ["ANNA", "BEN"], ["BAR", "CAR"]].map(([a, b]) => nearNames(a, b)), [true, true, true, true, false, true, false, false]);
  const p = new Project(), main = p.add("set", "MAIN HALL");
  const script = body(e("s1", "scene", "INT. HALL - DAY"), e("s2", "scene", "INT. GREAT KITCHEN - DAY"), e("s3", "scene", "INT. KITCHEN - DAY"));
  const r = p.review(script);
  assert.deepEqual([row(r, "set:hall").like, row(r, "set:kitchen").like], [{ value: `file:${main}`, name: "MAIN HALL", file: true }, { value: "with:set:great kitchen", name: "GREAT KITCHEN", file: false }]);
  assert.equal(row(r, "set:hall").choice, "make", "never merged unasked");
  p.apply(script, { "set:hall": `file:${main}`, "set:kitchen": "with:set:great kitchen" });
  assert.deepEqual(p.list("set"), ["MAIN HALL", "GREAT KITCHEN"]);
  assert.deepEqual(p.names("INT. KITCHEN - DAY", "scene.set"), ["GREAT KITCHEN"]);
  assert.deepEqual(said(p.review(script)), []);
  // Two each said to be the other are one, not none and not two.
  const q = new Project();
  const both = q.apply(script, { "set:hall": "with:set:kitchen", "set:kitchen": "with:set:hall" });
  assert.equal(both.plan.make.filter((m) => m.type === "set").length, 2);
  // Known names can be given another file later, or one of their own.
  assert.equal(p.review(script, { "set:hall": "make" }).plan.make.length, 1);
});

test("skipped is asked again, skipped by default; a choice that is gone falls back", () => {
  const p = new Project();
  const r = p.apply(body(...BASE), { "character:ben": "skip", "scene:ids30000": "skip", "prop:rope": `file:${uid(5)}` });
  assert.deepEqual([p.list("character"), p.list("scene").length, p.list("prop"), r.counts.skipped], [["ANNA"], 2, ["Rope"], 2]);
  assert.deepEqual(p.names("INT. BREWERY - DAY", "scene.character"), ["ANNA"]);
  const again = p.review(body(...BASE));
  assert.deepEqual([said(again), row(again, "character:ben").choice, row(again, "character:ben").again], [["new 3", "new character BEN"], "skip", true]);
  p.apply(body(...BASE), { "character:ben": "make", "scene:ids30000": "make" });
  assert.deepEqual(p.names("INT. BREWERY - DAY", "scene.character"), ["ANNA", "BEN"]);
});

test("the second breakdown: exactly what changed, and the conflict", () => {
  const p = new Project();
  p.apply(body(...BASE));
  const night = p.named("EXT. QUAY - NIGHT");
  night.values["scene.time"] = "dusk";
  night.values["scene.prop"] = [...(night.values["scene.prop"] as string[]), p.add("prop", "Lamp")];
  p.named("ANNA").values.note = "mine";
  const now = body(
    e("s1", "scene", "EXT. OLD QUAY - DAWN"), BASE[1], BASE[2], e("c1", "character", "Anne"), BASE[4],
    e("n1", "scene", "INT. BOAT - DAY"), e("n2", "action", "A bucket.", ["bucket", "prop"]),
    e("s3", "scene", "EXT. QUAY - NIGHT"), BASE[12],
  );
  const r = p.review(now);
  assert.deepEqual(said(r), ["change 1", "cut 2", "new 2", "conflict 3 scene.time", "new set OLD QUAY", "new set BOAT", "rename character Anne".replace("Anne", "ANNE"), "gone character BEN", "new prop Bucket"]);
  assert.equal(row(r, "scene:ids30000:scene.time").both, false);
  assert.deepEqual([row(r, "character:anne").was, row(r, "character:anne").choice], ["ANNA", "rename"]);
  assert.deepEqual(sceneRow(r, "s1").changes.map((c) => c.key), ["scene.set", "name"]);
  const anna = p.named("ANNA").id, cutFile = p.named("INT. BREWERY - DAY").id;
  p.apply(now);
  assert.equal(p.files.get(anna)!.name, "ANNE");
  assert.equal(p.files.get(cutFile)!.binned, true);
  assert.deepEqual([night.values["scene.time"], p.names("EXT. QUAY - NIGHT", "scene.prop")], ["dusk", ["Rope", "Lamp"]]);
  assert.deepEqual(p.names("INT. BOAT - DAY", "scene.prop"), ["Bucket"]);
  assert.ok(p.list("character").includes("BEN"), "a character cut from the script stays unless said otherwise");
  assert.deepEqual(said(p.review(now)), []);
});

test("a place retitled everywhere is asked about; a near one is taken to be the same set", () => {
  const p = new Project();
  p.apply(body(...BASE));
  const as = (place: string) => p.review(body(e("s1", "scene", `EXT. ${place} - DAWN`), ...BASE.slice(1, 11), e("s3", "scene", `EXT. ${place} - NIGHT`), BASE[12]));
  assert.deepEqual([row(as("OLD QUAY"), "set:old quay").choice, row(as("GARDEN"), "set:garden").choice, row(as("GARDEN"), "set:garden").was], ["rename", "make", "QUAY"]);
  const id = p.named("QUAY").id;
  p.files.get(id)!.name = "Pier 7";
  assert.equal(row(as("OLD QUAY"), "set:old quay").choice, `file:${id}`, "a name a person gave stays");
});

test("a cut scene goes to the bin, or is kept as omitted when shots name it; back in the script, it comes back", () => {
  const p = new Project();
  p.apply(body(...BASE));
  const two = p.named("INT. BREWERY - DAY").id, three = p.named("EXT. QUAY - NIGHT").id, less = body(...BASE.slice(0, 5));
  p.shots.set(three, 2);
  const r = p.review(less);
  assert.deepEqual([row(r, "cut:ids20000").choice, row(r, "cut:ids30000").choice, row(r, "cut:ids30000").shots], ["bin", "omit", 2]);
  p.apply(less);
  assert.deepEqual([p.files.get(two)!.binned, p.files.get(three)!.values["scene.omitted"]], [true, true]);
  assert.deepEqual(said(p.review(less)), []);
  // Rolled back to the first text.
  const back = p.review(body(...BASE));
  assert.deepEqual([sceneRow(back, "s2").choice, sceneRow(back, "s3").kind, sceneRow(back, "s3").choice], ["restore", "back", "take"]);
  p.apply(body(...BASE));
  assert.deepEqual([p.files.get(two)!.binned, p.files.get(three)!.values["scene.omitted"], p.list("scene").length], [false, undefined, 3]);
  assert.deepEqual(said(p.review(body(...BASE))), []);
});

test("rolled back, a renamed character gets its old name back, asked once", () => {
  const p = new Project(), anne = body(...BASE.map((x) => (x.type === "character" && /anna/i.test(x.text) ? { ...x, text: "ANNE" } : x)));
  p.apply(body(...BASE));
  const id = p.named("ANNA").id;
  p.apply(anne);
  const r = p.review(body(...BASE));
  assert.deepEqual([said(r), row(r, "character:anna").choice, row(r, "character:anna").was], [["rename character ANNA"], "rename", "ANNE"]);
  p.apply(body(...BASE), { "character:anna": `file:${id}` });
  assert.deepEqual([p.files.get(id)!.name, said(p.review(body(...BASE)))], ["ANNE", []]);
  // Two names of one file, merged once: one of them gone renames nothing.
  const q = new Project(), hall = q.add("set", "HALL"), two = body(e("s1", "scene", "INT. HALL - DAY"), e("s2", "scene", "INT. MAIN HALL - DAY"));
  q.apply(two, { "set:main hall": `file:${hall}` });
  assert.deepEqual(said(q.review(body(two.elements[1]))).filter((x) => /set/.test(x)), []);
});

test("a file a person deleted is not made again unasked", () => {
  const p = new Project();
  p.apply(body(...BASE));
  p.named("BEN").binned = true; p.named("INT. BREWERY - DAY").binned = true;
  const r = p.review(body(...BASE));
  assert.deepEqual([said(r), row(r, "character:ben").choice, sceneRow(r, "s2").choice, r.plan.make], [["missing 2", "missing character BEN"], "skip", "skip", []]);
  p.apply(body(...BASE), { "character:ben": "restore", "scene:ids20000": "make" });
  assert.deepEqual(p.names("INT. BREWERY - DAY", "scene.character"), ["ANNA", "BEN"]);
});

test("numbers move with a scene between, in one row; locked they stay", () => {
  const p = new Project(), add = (els: ScriptElement[]) => body(...els.slice(0, 5), e("n1", "scene", "INT. X - DAY"), ...els.slice(5));
  p.apply(body(...BASE));
  const r = p.review(add(BASE));
  assert.deepEqual([said(r), row(r, "renumber").numbers], [["new 2", "renumber", "new set X"], [{ id: "ids20000", from: "2", to: "3" }, { id: "ids30000", from: "3", to: "4" }]]);
  assert.deepEqual(p.review(add(BASE), { renumber: "skip" }).plan.saw, {});
  const locked = p.review(add(lockNumbers(BASE)));
  assert.deepEqual([said(locked), sceneRow(locked, "n1").number], [["new 1A", "new set X"], "1A"]);
});

test("a scene split in two, two made one: said so", () => {
  const p = new Project();
  p.apply(body(...BASE));
  const split = p.review(body(...BASE.slice(0, 7), e("n1", "scene", "INT. OFFICE - DAY"), ...BASE.slice(7)));
  assert.equal(sceneRow(split, "n1").scene, "ids20000");
  const one = p.review(body(...BASE.slice(0, 5), ...BASE.slice(6)));
  assert.equal(row(one, "cut:ids20000").scene, "ids10000");
  assert.deepEqual(sceneRow(one, "s1").changes.map((c) => [c.key, c.added?.length]), [["scene.character", 1]]);
});

test("both changed: the project's stays, or the script's is taken; what the script never said is not asked about", () => {
  const p = new Project();
  p.apply(body(...BASE));
  const two = p.named("INT. BREWERY - DAY");
  two.values["scene.time"] = "night"; two.values["scene.synopsis"] = "By hand"; two.name = "The brewery";
  const now = body(...BASE.slice(0, 5), e("s2", "scene", "INT. BREWERY - EVENING"), ...BASE.slice(6));
  const id = "scene:ids20000:scene.time", r = p.review(now);
  assert.deepEqual([said(r), row(r, id).both, row(r, id).changes[0]], [["conflict 2 scene.time"], true, { key: "scene.time", from: "night", to: "evening" }]);
  assert.deepEqual(p.review(now, { [id]: "take" }).plan.values, { [two.id]: { "scene.time": "evening" } });
  p.apply(now, { [id]: "skip" });
  assert.deepEqual(said(p.review(now)), ["conflict 2 scene.time"]);
  p.apply(now);
  assert.deepEqual([said(p.review(now)), two.name, two.values["scene.synopsis"]], [[], "The brewery", "By hand"]);
});

test("a list keeps what a person added and leaves out what a person took out", () => {
  const p = new Project();
  p.apply(body(...BASE));
  const two = p.named("INT. BREWERY - DAY"), ben = p.named("BEN").id, guard = p.add("character", "Guard");
  two.values["scene.character"] = [guard, ...(two.values["scene.character"] as string[]).filter((x) => x !== ben)];
  assert.deepEqual(said(p.review(body(...BASE))), []);
  // Anna speaks no more in it: only she goes.
  p.apply(body(...BASE.slice(0, 9), e("c3", "character", "Ben"), ...BASE.slice(10)));
  assert.deepEqual(p.names("INT. BREWERY - DAY", "scene.character"), ["Guard"]);
});

test("a tag linked by hand is that file; gone, its words count again", () => {
  const p = new Project(), knife = p.add("prop", "Big knife");
  const script = body(e("s1", "scene", "INT. X - DAY"), e("a1", "action", "A blade.", ["blade", "prop", knife]));
  const r = p.apply(script);
  assert.deepEqual([said(r), p.names("INT. X - DAY", "scene.prop")], [["new 1", "new set X"], ["Big knife"]]);
  p.files.get(knife)!.binned = true;
  assert.equal(row(p.review(script), "prop:blade").kind, "new");
});

test("the editor's marks: new, as broken down, changed since", () => {
  const p = new Project(), marks = (els: ScriptElement[]) => [...sceneMarks(els, p.state).values()];
  assert.deepEqual(marks(BASE), ["new", "new", "new"]);
  p.apply(body(...BASE));
  assert.deepEqual(marks(BASE), ["same", "same", "same"]);
  const more = [...BASE.slice(0, 4), e("d1", "dialogue", "Other words."), e("n1", "scene", "INT. X"), ...BASE.slice(5, 12), e("a3", "action", "A rope, a boat.", ["rope", "prop"])];
  assert.deepEqual(marks(more), ["same", "new", "same", "changed"]);
  assert.deepEqual([...sceneMarks(BASE, p.state, () => false).values()], ["new", "new", "new"]);
  assert.deepEqual(namesIn(BASE).map((n) => [n.key, n.at.length, n.lines]).slice(0, 3), [["set:quay", 2, 0], ["prop:rope", 2, 0], ["character:anna", 2, 2]]);
});

test("a plan is checked before anything is looked up", () => {
  const p = new Project(), plan = () => JSON.parse(JSON.stringify(p.review(body(...BASE)).plan));
  assert.equal(planError(plan()), null);
  for (const [change, wrong] of [[{ make: [{ id: uid(1), type: "shot", name: "x" }] }, /make lists/], [{ values: { [uid(1)]: { "shot.scene": [] } } }, /app's own/], [{ bin: ["x"] }, /lists of file ids/], [{ state: { scenes: {} } }, /state has/], [{ id: 4 }, /id names/], [{ rename: [{ id: uid(1), from: "a", to: "" }] }, /rename lists/]] as const) assert.match(planError({ ...plan(), ...change })!, wrong);
});
