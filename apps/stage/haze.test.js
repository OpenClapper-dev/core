import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Vector3 } from "three";
import { hazeSampler, maxVolumes } from "./haze.js";
import { bunker } from "./bunker.js";
import { readDocument, prop } from "./model.js";
test("bunker haze is confined to the building with clear approach and porch", () => {
  const v = bunker().find((o) => o.kind === "haze");
  const inverse = new Matrix4()
    .makeScale(...v.scale)
    .setPosition(...v.position)
    .invert()
    .toArray();
  const density = hazeSampler([{ ...v, inverse }]);
  assert.equal(density(new Vector3(0, 1.52, 10.6)), 0);
  assert.equal(density(new Vector3(0, 1.52, 4.4)), 0);
  assert.equal(density(new Vector3(-1.65, 1.44, -1.69)), 1);
  assert.equal(hazeSampler()(new Vector3()), 1);
});
test("overlaps use the stronger density and soften at the edge", () => {
  const box = { inverse: new Matrix4().toArray(), edge: 0.2, density: 0.8 };
  const sample = hazeSampler([box, { ...box, density: 0.7 }]);
  assert.equal(sample(new Vector3()), 0.8);
  assert.ok(Math.abs(sample(new Vector3(0.4, 0, 0)) - 0.4) < 1e-6);
  const doc = {
    version: 1,
    type: "scene",
    items: [prop("Camera"), ...Array(maxVolumes).fill(prop("Haze volume"))],
  };
  assert.equal(readDocument(doc).length, maxVolumes + 1);
  doc.items.push(prop("Haze volume"));
  assert.throws(() => readDocument(doc));
});
