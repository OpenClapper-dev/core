import assert from "node:assert/strict";
import test from "node:test";
import { openMessage, opensHere, setOutside } from "./elsewhere.ts";

test("on the desktop everything opens; in the phone app what it has a page for", () => {
  assert.equal(opensHere("timeline"), true);
  setOutside({ types: ["photo", "shot"], open: () => {} });
  assert.deepEqual([opensHere("photo"), opensHere("timeline")], [true, false]);
  // An app from before names none.
  setOutside({ types: [], open: () => {} });
  assert.equal(opensHere("photo"), false);
  setOutside(null);
});

test("the message to the app is one it can tell from “closed”", () => { assert.deepEqual(JSON.parse(openMessage("a")), { open: "a" }); });
