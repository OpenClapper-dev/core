import { test } from "node:test";
import assert from "node:assert/strict";
import { addOnce, registersHere, type RunModule } from "./registry.ts";

/** A module as the phone's development server runs it: again after a change, with what it asked for before that. */
const metro = () => {
  let before: (() => void) | null = null;
  const m: RunModule = { hot: { dispose: (f) => { before = f; } } };
  return { run: (code: () => void) => { const d = before; before = null; d?.(); registersHere(m); code(); } };
};

test("two definitions under one name are refused, the same object again is not", () => {
  const all = new Map<string, object>(), a = {};
  registersHere(undefined);
  addOnce(all, "a", a, "thing");
  addOnce(all, "a", a, "thing");
  assert.throws(() => addOnce(all, "a", {}, "thing"), /thing "a" is registered twice/);
  assert.equal(all.get("a"), a);
});

test("a module that runs again replaces what it registered, as often as it does, and nothing of another one", () => {
  const all = new Map<string, { v: number }>(), types = metro(), remote = metro();
  types.run(() => { addOnce(all, "folder", { v: 1 }, "type"); addOnce(all, "photo", { v: 1 }, "type"); });
  remote.run(() => addOnce(all, "remote", { v: 1 }, "type"));
  for (const v of [2, 3]) types.run(() => { addOnce(all, "folder", { v }, "type"); addOnce(all, "photo", { v }, "type"); });
  assert.deepEqual([...all].map(([k, x]) => [k, x.v]), [["folder", 3], ["photo", 3], ["remote", 1]]);
  // A second definition that came with the change, within the module or against another one's.
  assert.throws(() => types.run(() => { addOnce(all, "folder", { v: 4 }, "type"); addOnce(all, "folder", { v: 5 }, "type"); }), /"folder" is registered twice/);
  assert.throws(() => types.run(() => addOnce(all, "remote", { v: 4 }, "type")), /"remote" is registered twice/);
  // A run that broke off does not stand in the way of the next.
  types.run(() => { addOnce(all, "folder", { v: 6 }, "type"); addOnce(all, "photo", { v: 6 }, "type"); });
  assert.deepEqual([...all.values()].map((x) => x.v), [6, 6, 1]);
});

test("without a development server a module that registers the same names again is refused", () => {
  const all = new Map<string, object>();
  const run = () => { registersHere(undefined); addOnce(all, "a", {}, "thing"); };
  run();
  assert.throws(run, /registered twice/);
});
