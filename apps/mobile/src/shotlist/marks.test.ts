import { test } from "node:test";
import assert from "node:assert/strict";
import { readShotList } from "@openclapper/model";
import { changesOf, marked, withMark, withoutSent, type Pending } from "./marks.ts";

test("a mark made while one is being sent is not dropped with it", () => {
  let all: Pending = withMark(withMark({}, "l", "a", "done"), "l", "b", "skipped");
  const sent = all.l;
  all = withMark(all, "l", "a", "left");
  assert.deepEqual(withoutSent(all, "l", sent), { l: { a: "left" } });
  assert.deepEqual(withoutSent({ l: sent, other: { c: "done" } }, "l", sent), { other: { c: "done" } });
  assert.deepEqual(withoutSent({}, "l", sent), {});
});

test("marks go out by state, skipped ones and those taken back too", () => {
  assert.deepEqual(changesOf({ a: "done", "block:m": "done", b: "skipped", c: "left" }), [
    { entries: ["a", "block:m"], values: { state: "done" } }, { entries: ["b"], values: { state: "skipped" } }, { entries: ["c"], values: { state: "left" } },
  ]);
});

test("a list shows its marks before the server has them, its durations kept", () => {
  const { rows } = readShotList({ date: "2026-12-28", blocks: [{ id: "m", name: "Meal", at: 1, minutes: 30 }] }, [{ kind: "item", to: "a", data: { minutes: 20 } }, { kind: "item", to: "b", data: { state: "done" } }]);
  assert.deepEqual(marked(rows, { a: "skipped", "block:m": "done", b: "left", gone: "done" }).map((r) => [r.state, r.minutes]), [["skipped", 20], ["done", 30], ["left", null]]);
  assert.equal(marked(rows, undefined), rows);
});
