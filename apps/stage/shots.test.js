import { test } from "node:test";
import assert from "node:assert/strict";
import { readShots, shotFromCamera } from "./shots.js";
import { prop } from "./model.js";
import { applyPreset, formats } from "./optics.js";

test("shot keeps framing and focus independently of its source camera", () => {
  const cam = { ...prop("Camera"), focus: 4, aperture: 2, dof: true };
  applyPreset(cam, formats[5]);
  const shot = shotFromCamera(cam, 1);
  cam.position[0] = 10;
  cam.rotation[0] = 80;
  cam.focus = 7;
  cam.preset.body.format[0] = 52;
  const [saved] = readShots(JSON.parse(JSON.stringify([shot])));
  assert.equal(saved.camera.position[0], 0);
  assert.equal(saved.camera.rotation[0], 0);
  assert.equal(saved.camera.focus, 4);
  assert.deepEqual(saved.camera.preset.body, formats[5].body);
  assert.deepEqual(saved, shot);
});
test("reject ambiguous identities and invalid cameras", () => {
  const shot = shotFromCamera(prop("Camera"), 1);
  assert.throws(() => readShots([shot, shot]));
  assert.throws(() => readShots([{ ...shot, camera: prop("Box") }]));
  assert.deepEqual(readShots(), []);
});
