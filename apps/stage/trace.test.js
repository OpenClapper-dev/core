import test from "node:test";
import assert from "node:assert/strict";
import { Vector3, Matrix4 } from "three";
import { geometry } from "./trace/geometry.js";
import { tracer } from "./trace/integrator.js";

function plane(z, photo = false) {
  return {
    shape: "triangle",
    world: new Matrix4().makeTranslation(0, 0, z).elements,
    transforms: new Matrix4().elements,
    colors: new Float32Array([1, 1, 1]),
    tex: -1,
    photo,
  };
}
function scene(batches) {
  return {
    shapes: { triangle: { vertices: [-1, -1, 0, 1, -1, 0, 0, 1, 0] } },
    batches,
    camera: new Matrix4().elements,
    aspect: 1,
    tan: 1,
    far: 100,
    maps: [],
    lights: [],
    direction: [0, 0, 1],
    sun: [1, 1, 1],
    sky: [0, 0, 1],
    ambient: [0, 0, 0],
    bounces: 0,
  };
}
test("nearest transformed triangle, clipping and decal shadow exclusion", () => {
  const { intersect } = geometry(
    scene([
      plane(-2, true),
      ...Array.from({ length: 12 }, (_, i) => plane(-15 + i)),
    ]),
  );
  const origin = new Vector3(),
    dir = new Vector3(0, 0, -1);
  assert.equal(intersect(origin, dir).distance, 2);
  assert.equal(intersect(origin, dir, 1), null);
  assert.equal(intersect(origin, dir, 3, true), null);
  assert.ok(intersect(origin, dir, 5, true));
  assert.equal(intersect(origin, dir.negate()), null);
});
test("camera rays see illuminated geometry or sky and repeat with the same seed", () => {
  const input = scene([plane(-2)]);
  const engine = tracer(input);
  const center = engine.trace(0.5, 0.5, 42).toArray();
  assert.ok(center.every((x) => x > 0.3));
  assert.deepEqual(engine.trace(0.95, 0.5, 42).toArray(), input.sky);
  assert.deepEqual(engine.trace(0.5, 0.5, 42).toArray(), center);
  input.direction = [0, 0, -1];
  assert.deepEqual(tracer(input).trace(0.5, 0.5, 42).toArray(), [0, 0, 0]);
});
test("indirect light adds energy separately from direct light", () => {
  const input = scene([plane(-2)]);
  input.ambient = [1, 1, 1];
  input.bounces = 1;
  const engine = tracer(input);
  const result = engine.trace(0.5, 0.5, 42);
  assert.ok(result.x > engine.primary.x);
});
