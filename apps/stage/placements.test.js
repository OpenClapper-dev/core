import { test } from "node:test";
import assert from "node:assert/strict";
import { placement, refresh, packScene } from "./placements.js";
import { prop, readDocument } from "./model.js";
import lamp from "./examples/lamp.json" with { type: "json" };

test("placements share one saved source, while refresh preserves each placement", () => {
  const a = placement(lamp, "Lamp");
  const b = { ...a, position: [0, 0, 0], rotation: [25, 90, 0] };
  const doc = packScene([prop("Camera"), a, b]);
  assert.equal(Object.keys(doc.sources).length, 1);
  const items = readDocument(JSON.parse(JSON.stringify(doc)));
  assert.equal(items[1].source, items[2].source);
  const next = refresh(items, a.sourceId, {
    version: 1,
    type: "scene",
    items: [prop("Camera"), prop("Light"), prop("Stool"), prop("Table")],
  });
  assert.deepEqual(next[2].rotation, b.rotation);
  assert.deepEqual(
    next[1].source.map((o) => o.name),
    ["Stool", "Table"],
  );
  assert.equal(next[1].source, next[2].source);
  assert.equal(items[1].source.length, 1);
});
test("reject nested sources, missing sources and budget amplification", () => {
  const a = placement(lamp, "Lamp");
  const doc = packScene([prop("Camera"), a]);
  assert.throws(() => placement(doc, "Nested"));
  assert.throws(() => readDocument({ ...doc, sources: {} }));
  assert.throws(() =>
    readDocument(packScene([prop("Camera"), ...Array(200).fill(a)])),
  );
});
