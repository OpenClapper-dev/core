import assert from "node:assert/strict";
import { test } from "node:test";
import { sheetShare, sheetsFor } from "./sheets.ts";

test("a phone and an upright tablet get sheets, a tablet on its side its panels", () => {
  assert.equal(sheetsFor(407, { width: 407, height: 904 }), "below");
  assert.equal(sheetsFor(823, { width: 823, height: 1317 }), "below");
  assert.equal(sheetsFor(800, { width: 904, height: 407 }), "side");
  assert.equal(sheetsFor(1220, { width: 1317, height: 823 }), undefined);
  assert.equal(sheetsFor(900, { width: 900, height: 1400 }), undefined);
});

test("the middle and a sheet both keep some room", () => {
  assert.equal(sheetShare(300, 600), 0.5);
  assert.equal(sheetShare(20, 600), 0.25);
  assert.equal(sheetShare(600, 600), 0.85);
  assert.equal(sheetShare(100, 0), 0.25);
});
