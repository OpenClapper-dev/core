import assert from "node:assert/strict";
import test from "node:test";
import { edgeSpeed } from "./session.ts";

test("near an edge it scrolls, faster the nearer, also past it; in the middle it does not", () => {
  assert.equal(edgeSpeed(200, 100, 500), 0);
  assert.ok(edgeSpeed(135, 100, 500) < 0);
  assert.ok(edgeSpeed(102, 100, 500) < edgeSpeed(135, 100, 500));
  assert.ok(edgeSpeed(495, 100, 500) > edgeSpeed(465, 100, 500));
  assert.equal(edgeSpeed(900, 100, 500), 14);
});

test("a low box keeps a middle that does not scroll", () => assert.equal(edgeSpeed(130, 100, 160), 0));
