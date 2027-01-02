import { test } from "node:test";
import assert from "node:assert/strict";
import { fieldOf, listChanges, mergeFields, withFields, type FieldsFile } from "./fields.ts";
import { mergeOrder, sameContent } from "./order.ts";
import { newBlockRow, readShotList } from "./shotlist.ts";

const shot: FieldsFile = { type: "shot", name: "Shot 1", container: null, body: {}, refs: [{ kind: "content", to: "a" }, { kind: "content", to: "b" }], values: { p: "x" } };
const list: FieldsFile = {
  type: "shotlist", name: "Day 1", container: null, body: { date: "2026-12-28", blocks: [{ id: "m", name: "Meal", at: 1, minutes: 30 }] },
  refs: [{ kind: "item", to: "a", data: { minutes: 20 } }, { kind: "item", to: "b", data: null }, { kind: "target", to: "loc", data: null }],
};

test("fields are read and laid over a file", () => {
  assert.equal(fieldOf(shot, "value:p"), "x");
  assert.equal(fieldOf(shot, "value:q"), null);
  const f = withFields(shot, { name: "Two", container: "c", "value:p": null, "value:q": 3, content: ["b", "n"] });
  assert.deepEqual([f.name, f.container, f.values, fieldOf(f, "content")], ["Two", "c", { q: 3 }, ["b", "n"]]);
  assert.equal(shot.name, "Shot 1");
  const l = withFields({ type: "layout", name: "L", container: null, body: { look: { a: 1, b: 2 } } }, { "body:look.a": 5, "body:look.b": null });
  assert.deepEqual(l.body, { look: { a: 5 } });
  assert.equal(withFields(shot, {}), shot);
});

test("a shot list by its rows, blocks and entries", () => {
  assert.deepEqual(fieldOf(list, "rows"), ["a", "block:m", "b"]);
  assert.deepEqual([fieldOf(list, "entry:block:m:minutes"), fieldOf(list, "entry:a:state"), fieldOf(list, "block:m"), fieldOf(list, "location"), fieldOf(list, "call")], [30, "left", "Meal", "loc", null]);
  const f = withFields(list, { rows: ["b", "block:n", "a", "new"], "block:n": "Travel", "entry:block:n:minutes": 10, "entry:new:state": "done", call: "07:00", location: null });
  const d = readShotList(f.body, f.refs);
  assert.deepEqual(d.rows.map((r) => [r.kind === "shot" ? r.shot : r.name, r.minutes, r.state]), [["b", null, "left"], ["Travel", 10, "left"], ["a", 20, "left"], ["new", null, "done"]]);
  assert.deepEqual([d.call, d.location, d.date], ["07:00", null, "2026-12-28"]);
});

test("what was changed in a list, as fields, gives the same list again", () => {
  const was = readShotList(list.body, list.refs), block = { ...newBlockRow("Travel"), id: "t" };
  const now = { ...was, call: "08:00", rows: [was.rows[2], block, { ...was.rows[0], minutes: null, state: "skipped" as const }] };
  const c = listChanges(was, now as typeof was);
  assert.deepEqual(c, { call: "08:00", rows: ["b", "block:t", "a"], "block:t": "Travel", "entry:a:minutes": null, "entry:a:state": "skipped" });
  const f = withFields(list, c);
  assert.deepEqual(readShotList(f.body, f.refs), now);
  assert.deepEqual(listChanges(was, was), {});
});

test("two orders of a list come together", () => {
  const m = (b: string, mine: string, theirs: string) => { const r = mergeOrder([...b], [...mine], [...theirs]); return r.list.join("") + (r.clash ? "!" : ""); };
  assert.equal(m("abc", "cab", "abc"), "cab");
  assert.equal(m("abc", "abc", "bca"), "bca");
  // Moved here, one added there: it stands after what it stood after.
  assert.equal(m("abc", "cab", "abxc"), "cabx");
  // Added here, moved there.
  assert.equal(m("abc", "abxc", "cba"), "cbxa");
  assert.equal(m("abc", "ab", "abcx"), "abx");
  assert.equal(m("abc", "cba", "ab"), "ba");
  assert.equal(m("abc", "xabc", "yabc"), "yxabc");
  // Moved on both sides: mine, and it is said.
  assert.equal(m("abc", "cab", "bac"), "cab!");
});

test("per field the last change wins, and says what it replaced", () => {
  const server = { ...shot, name: "Theirs", values: { p: "y", q: 1 } };
  const r = mergeFields(server, { name: { from: "Shot 1", to: "Mine" }, "value:q": { from: null, to: 1 }, "value:r": { from: null, to: 2 }, "value:p": { to: "z" } });
  assert.deepEqual(r.write, { name: "Mine", "value:r": 2, "value:p": "z" });
  assert.deepEqual(r.overwritten, [{ field: "name", theirs: "Theirs", mine: "Mine" }]);
});

test("a shot added in the Studio stays when the list was put in order on set, and a mark on a removed one is passed over", () => {
  const server: FieldsFile = { ...list, refs: [{ kind: "item", to: "a", data: { minutes: 20 } }, { kind: "item", to: "x", data: null }] };
  const r = mergeFields(server, { rows: { from: ["a", "block:m", "b"], to: ["block:m", "a", "b"] }, "entry:b:state": { from: "left", to: "done" }, "entry:a:state": { from: "left", to: "done" } });
  assert.deepEqual(r.write, { rows: ["block:m", "x", "a"], "entry:a:state": "done" });
  assert.deepEqual([r.overwritten, r.gone], [[], ["entry:b:state"]]);
});

test("equal as stored", () => {
  assert.ok(sameContent({ lat: 1, lng: 2 }, { lng: 2, lat: 1 }));
  assert.ok(sameContent(undefined, null) && sameContent({ a: undefined }, {}));
  assert.ok(!sameContent([1, 2], [2, 1]) && !sameContent([], {}));
});
