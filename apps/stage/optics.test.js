import { test } from "node:test";
import assert from "node:assert/strict";
import { readPreset, applyPreset, framing, focusModel } from "./optics.js";
import { readDocument, prop } from "./model.js";
const body = {
  format: [36, 24],
  formatName: null,
  multiplier: 2,
  squeeze: 2,
  delivery: 2,
  lenses: { kind: "primes", primes: [50, 24] },
  archived: false,
};
test("apply squeeze, crop and multiplier once, then preserve the preset on reopen", () => {
  const cam = prop("Camera");
  applyPreset(cam, { name: "Kit", id: "a", body, extra: "ignore" });
  assert.equal(cam.lens, 24);
  assert.equal(cam.width, 24);
  assert.equal(cam.aspect, 2);
  const [copy] = readDocument({ type: "object", version: 1, item: cam });
  assert.deepEqual(copy.preset, { name: "Kit", id: "a", body });
  assert.throws(() => framing(cam.preset, 42));
});
test("zoom and delivery crop keep an available focal and trim height", () => {
  const cam = prop("Camera");
  applyPreset(cam, {
    ...body,
    delivery: 4,
    lenses: { kind: "zoom", from: 40, to: 75 },
  });
  assert.equal(cam.lens, 40);
  assert.equal(cam.width, 36);
  assert.throws(() => applyPreset(cam, { ...body, archived: true }));
  assert.throws(() =>
    readPreset({ ...body, lenses: { kind: "primes", primes: [] } }),
  );
});
test("focus plane lies inside the sharp interval, which widens when stopped down", () => {
  const cam = { ...prop("Camera"), focus: 3, aperture: 2, lens: 50 };
  const a = focusModel(cam);
  const b = focusModel({ ...cam, aperture: 8 });
  assert.ok(b.near < a.near && a.near < 3 && a.far > 3 && b.far > a.far);
  assert.equal(b.blur * 4, a.blur);
  assert.equal(focusModel({ ...cam, focus: 200 }).far, Infinity);
  assert.throws(() => focusModel({ ...cam, focus: 0.05 }));
});
