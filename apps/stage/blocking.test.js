import test from "node:test";
import assert from "node:assert/strict";
import { prop, readDocument } from "./model.js";
import { eyeDistance, eyesOf, poses } from "./blocking.js";
const reopen = (item) => readDocument({ version: 1, type: "object", item })[0];
test("actor geometry regenerates from pose, height and wardrobe", () => {
  const actor = prop("Actor");
  actor.actor.height = 1.94;
  actor.actor.shirt = "#223344";
  for (const pose of poses) {
    actor.actor.pose = pose;
    const o = reopen(actor);
    assert.ok(o.parts.some((p) => p.color === actor.actor.shirt));
    assert.ok(o.parts.every((p) => p.position.every(Number.isFinite)));
    assert.deepEqual(reopen(o), o);
    const { eye, direction } = eyesOf(o);
    if (pose === "Lying") {
      assert.ok(eye.y < 0.3);
      assert.equal(direction.y, 1);
    }
    if (pose === "Standing") assert.ok(eye.y > 1.8 && eye.y < 1.94);
  }
});
test("focus uses axial distance and mark positions survive export", () => {
  const o = prop("Actor");
  o.position = [4, 0, 0];
  o.rotation[1] = 90;
  const cam = prop("Camera");
  assert.equal(eyeDistance(o, cam), 3);
  o.actor.marks.push({
    position: [1, 0, 0],
    rotation: [0, 40, 0],
    pose: "Walking",
    gaze: 10,
  });
  assert.deepEqual(reopen(o).actor, o.actor);
  o.actor.marks[0].position[0] = NaN;
  assert.throws(() => reopen(o));
});
