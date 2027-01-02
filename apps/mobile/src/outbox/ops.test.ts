import { test } from "node:test";
import assert from "node:assert/strict";
import { addEdit, addMake, addRemove, isUnmade, movesFrom, nextOp, overlaid, rebased, repointed, waitingOf, withoutFields, type Edit, type Make, type NewOp, type Op, type Remove } from "./ops.ts";

const root = { project_id: "p" }, common = { type: "shot", root, user: "u", at: "2026-12-28T10:00:00Z" };
const edit = (id: string, fields: Edit["fields"], more: Partial<Edit> = {}): NewOp<Edit> => ({ ...common, id, name: id, fields, ...more });
const make = (id: string, file: Make["file"] = {}): NewOp<Make> => ({ ...common, id, name: id, file });
const remove = (id: string, rev: string | null = "r1"): NewOp<Remove> => ({ ...common, id, name: id, rev });
const g = { user: "u" };
/** Everything in the order it would go, each one sent at once. */
const order = (ops: Op[], gate = {}) => { const out: string[] = []; for (let o; (o = nextOp(ops, { ...g, ...gate })); ops = ops.filter((x) => x !== o)) out.push(`${o.kind} ${o.id}`); return out; };

test("changes of one file gather in one, with what the server had first", () => {
  let ops = addEdit([], edit("a", { name: { from: "A", to: "B" } }), null);
  ops = addEdit(ops, edit("b", { name: { from: "X", to: "Y" } }), null);
  ops = addEdit(ops, edit("a", { name: { from: "B", to: "C" }, "value:v": { from: null, to: 1 } }), null);
  assert.equal(ops.length, 2);
  assert.deepEqual((ops[0] as Edit).fields, { name: { from: "A", to: "C" }, "value:v": { from: null, to: 1 } });
  assert.deepEqual(waitingOf(ops, "a"), { name: "C", "value:v": 1 });
  // Back at what it was: nothing to send.
  ops = addEdit(ops, edit("a", { name: { from: "C", to: "A" } }), null);
  assert.deepEqual(waitingOf(ops, "a"), { "value:v": 1 });
  assert.deepEqual(order(addEdit(ops, edit("a", { "value:v": { from: 1, to: null } }), null)), ["edit b"]);
});

test("a content folder is moved and deleted here as it will be there", () => {
  const list = (id: string, ...to: string[]) => ({ id, type: "prop", name: id, container: null, refs: to.map((t) => ({ kind: "content", to: t })) });
  const files = [list("prop", "ideas", "p1"), { ...list("ideas", "p2"), type: "content-folder", internal_of: "prop" }, { ...list("final"), type: "content-folder", internal_of: "prop" }] as never[];
  let ops = addEdit([], { ...edit("ideas", { inside: { from: "prop", to: "final" } }), type: "content-folder" }, null);
  ops = addEdit(ops, edit("prop", { content: { from: ["ideas", "p1"], to: ["p1"] } }), null);
  const seen = overlaid(files, ops, root, "u", () => null as never) as unknown as { id: string; internal_of?: string; refs: { to: string }[] }[];
  assert.deepEqual([seen[1].internal_of, seen[0].refs.map((r) => r.to)], ["final", ["p1"]]);
  // Deleted it is no file to miss in the content it lay in.
  const gone = overlaid(files, addRemove([], { ...remove("ideas", null), type: "content-folder" }, null), root, "u", () => null as never) as unknown as typeof seen;
  assert.deepEqual(gone.map((f) => [f.id, f.refs.map((r) => r.to)]), [["prop", ["p1"]], ["final", []]]);
});

test("a change made while one is under way is not lost with it", () => {
  let ops = addEdit([], edit("a", { "entry:x:state": { from: "left", to: "done" } }), null);
  const sending = ops[0].n;
  ops = addEdit(ops, edit("a", { "entry:x:state": { from: "done", to: "left" } }), sending);
  assert.equal(ops.length, 2);
  ops = withoutFields(ops, sending, ["entry:x:state"]);
  assert.deepEqual(waitingOf(ops, "a"), { "entry:x:state": "left" });
});

test("what was sent once goes again also when it is back at the start", () => {
  const ops = addEdit([], edit("a", { name: { from: "A", to: "B" } }), null).map((o) => ({ ...o, tried: true as const }));
  assert.deepEqual(waitingOf(addEdit(ops, edit("a", { name: { from: "B", to: "A" } }), null), "a"), { name: "A" });
});

test("a photo moved into a folder made after its last change goes after the folder", () => {
  let ops = addEdit([], edit("photo", { name: { from: "1", to: "2" } }), null);
  ops = addMake(ops, make("folder"));
  ops = addEdit(ops, edit("photo", { container: { from: null, to: "folder" } }), null);
  assert.deepEqual(order(ops), ["edit photo", "make folder", "edit photo"]);
});

test("what cannot go holds back its own file and what names it, nothing else", () => {
  let ops = addMake([], make("list"));
  ops = addEdit(ops, edit("list", { name: { to: "x" } }), null);
  ops = addEdit(ops, edit("other", { content: { to: ["photo"] } }), null);
  ops = addEdit(ops, edit("third", { name: { to: "y" } }), null);
  assert.deepEqual(order(ops, { waiting: new Set(["photo"]) }), ["make list", "edit list", "edit third"]);
  assert.deepEqual(order(ops, { skip: new Set([1]) }), ["edit other", "edit third"]);
  // A photo the server refused: only its own changes wait.
  assert.deepEqual(order(ops, { parked: new Set(["photo"]) }), ["make list", "edit list", "edit other", "edit third"]);
  assert.deepEqual(order(ops, { parked: new Set(["third"]) }), ["make list", "edit list", "edit other"]);
  // A refused making is not waited for.
  const refused = addEdit(ops.map((o) => (o.kind === "make" ? { ...o, error: "no" } : o)), edit("fourth", { content: { to: ["list"] } }), null);
  assert.deepEqual(order(refused), ["edit other", "edit third", "edit fourth"]);
  assert.equal(isUnmade(ops, "list"), true);
  assert.equal(isUnmade(refused, "list"), false);
});

test("another account's changes and those of a project the server does not know wait", () => {
  let ops = addEdit([], { ...edit("a", { name: { to: "x" } }), user: "other" }, null);
  ops = addEdit(ops, { ...edit("b", { name: { to: "x" } }), user: null }, null);
  ops = addEdit(ops, { ...edit("c", { name: { to: "x" } }), root: { project_id: "new" } }, null);
  assert.deepEqual(order(ops, { projects: new Set(["p"]) }), ["edit b"]);
  assert.deepEqual(order(repointed(ops, "new", "p"), { projects: new Set(["p"]) }), ["edit b", "edit c"]);
});

test("a file made and removed here was never there; a removal is asked about when the file was changed elsewhere", () => {
  let ops = addEdit(addMake([], make("a")), edit("a", { name: { to: "x" } }), null);
  assert.deepEqual(addRemove(ops, remove("a"), null), []);
  // Under way: the server may have it.
  assert.deepEqual(order(addRemove(ops, remove("a"), 1)), ["make a", "edit a", "remove a"]);
  // This phone's own save before it is no change of someone else's.
  ops = addRemove(addEdit([], edit("b", { name: { to: "x" } }), null), remove("b", "r1"), null);
  assert.equal((rebased(ops.slice(1), { ...file("b"), name: "x" }, "r2", "r1")[0] as Remove).rev, "r2");
  assert.equal((rebased(ops.slice(1), { ...file("b"), name: "x" }, "r3", "r2")[0] as Remove).rev, "r1");
  assert.equal(addEdit(ops, edit("b", { name: { to: "y" } }), null).length, 2);
});

const file = (id: string) => ({ id, type: "shot", name: id, container: null as string | null, refs: [], values: {} as Record<string, unknown> });
const record = (o: Make) => ({ ...file(o.id), name: o.file.name ?? "New shot" });

test("the name the server gives a new file is not a change of someone else's", () => {
  const ops = addEdit(addMake([], make("a")), edit("a", { name: { from: "New shot", to: "Rain" } }), null);
  assert.deepEqual((rebased(ops.slice(1), { ...file("a"), name: "Shot 012" }, "r1", null, true)[0] as Edit).fields, { name: { from: "Shot 012", to: "Rain" } });
});

test("what waits lies over the files", () => {
  const files = [file("a"), file("b"), file("c")];
  assert.equal(overlaid(files, [], root, "u", record), files);
  let ops = addEdit([], edit("a", { name: { to: "A2" }, "value:v": { to: 1 } }), null);
  ops = addRemove(ops, remove("b"), null);
  ops = addEdit(addMake(ops, make("n")), edit("n", { container: { to: "f" } }), null);
  const all = overlaid(files, ops, root, "u", record);
  assert.deepEqual(all.map((f) => [f.id, f.name, f.container]), [["a", "A2", null], ["c", "c", null], ["n", "New shot", "f"]]);
  assert.equal(all[1], files[2]);
  assert.equal(overlaid(files, ops, { project_id: "q" }, "u", record), files);
  assert.equal(overlaid(files, ops, root, "someone", record), files);
});

test("many photos into one collection go together", () => {
  let ops = addMake([], make("coll"));
  for (const id of ["1", "2", "3"]) ops = addEdit(ops, edit(id, { container: { from: null, to: "coll" } }), null);
  ops = addEdit(ops, edit("4", { container: { from: null, to: "else" } }), null);
  const first = ops[1];
  assert.deepEqual(movesFrom(ops.slice(1), first, g).map((o) => o.id), ["1", "2", "3"]);
  assert.deepEqual(movesFrom(ops.slice(1), first, { ...g, waiting: new Set(["2"]) }).map((o) => o.id), ["1"]);
  assert.deepEqual(movesFrom(ops, ops[0], g), []);
});
