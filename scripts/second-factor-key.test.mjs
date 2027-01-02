import assert from "node:assert/strict";
import test from "node:test";
import { keyToPut } from "./second-factor-key.mjs";

const list = (...names) => JSON.stringify(names.map((name) => ({ name, type: "secret_text" })));

test("one that is there is never replaced by a random one", () => {
  assert.equal(keyToPut("", list("RESEND_API_KEY", "SECOND_FACTOR_KEY")), null);
  assert.equal(keyToPut(undefined, list("SECOND_FACTOR_KEY")), null);
});
test("none yet: a random one, each time another", () => {
  const a = keyToPut("", list("RESEND_API_KEY")), b = keyToPut("", list());
  assert.ok(a.made && a.key.length >= 32);
  assert.notEqual(a.key, b.key);
});
test("the deployment's own, unless it is too short", () => {
  const own = "x".repeat(32);
  assert.deepEqual(keyToPut(own, ""), { key: own, made: false });
  assert.throws(() => keyToPut("short", ""), /32/);
});
test("a list that cannot be read stops the run", () => {
  for (const bad of ["", "null", "{}", "no secrets", "[1]"]) assert.throws(() => keyToPut("", bad), bad);
});
