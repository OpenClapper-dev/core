import { test } from "node:test";
import assert from "node:assert/strict";
import { lightModels, modelParams, toggleParam } from "./lightParams.ts";

test("the light models: one's own first, each once, nothing but lights", () => {
  const all = lightModels([]);
  assert.deepEqual([...all].sort(), ["aputure-mc", "neewer-fs230b", "neewer-fs300b"]);
  assert.deepEqual(lightModels(["neewer-fs300b", "bmd-pocket-6k", "neewer-fs300b", "gone"]), ["neewer-fs300b", ...all.filter((x) => x !== "neewer-fs300b")]);
  assert.ok(modelParams("neewer-fs300b").includes("gm") && !modelParams("neewer-fs230b").includes("gm"));
});

test("hiding a parameter and showing it again leaves the other models alone", () => {
  const one = toggleParam({ "aputure-mc": ["effect"] }, "neewer-fs300b", "gm");
  assert.deepEqual(one, { "aputure-mc": ["effect"], "neewer-fs300b": ["gm"] });
  assert.deepEqual(toggleParam(one, "neewer-fs300b", "curve")["neewer-fs300b"], ["gm", "curve"]);
  assert.deepEqual(toggleParam(one, "neewer-fs300b", "gm"), { "aputure-mc": ["effect"] });
});
