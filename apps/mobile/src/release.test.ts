import { test } from "node:test";
import assert from "node:assert/strict";
import { behind, otherRelease, stillOther } from "./release.ts";

test("only exactly the same version is the same release", () => {
  assert.equal(otherRelease({ ok: true, version: "0.25.0" }, "0.25.0"), null);
  assert.deepEqual(otherRelease({ ok: true, version: "0.25.1" }, "0.25.0"), { server: "0.25.1" });
  assert.deepEqual(otherRelease({ ok: true, version: "0.24.0" }, "0.25.0"), { server: "0.24.0" });
});
test("a server that does not say its version is another release", () => {
  for (const body of [{ ok: true }, { ok: true, version: "" }, { ok: true, version: 25 }, null]) assert.deepEqual(otherRelease(body, "0.25.0"), { server: "unknown" });
});
test("what was seen stays in force until the app is on that version", () => {
  assert.deepEqual(stillOther({ server: "0.25.0" }, "0.24.0"), { server: "0.25.0" });
  assert.equal(stillOther({ server: "0.25.0" }, "0.25.0"), null, "the app was updated");
  assert.deepEqual(stillOther({ server: "0.25.0" }, "0.26.0"), { server: "0.25.0" }, "updated past the server");
  assert.equal(stillOther(null, "0.24.0"), null);
});
test("which one is behind", () => {
  assert.equal(behind("0.25.0", "0.24.9"), "app");
  assert.equal(behind("0.9.0", "0.10.0"), "server", "by number, not by letter");
  assert.equal(behind("0.25.0", "0.25.0"), null);
  assert.equal(behind("unknown", "0.25.0"), null);
});
