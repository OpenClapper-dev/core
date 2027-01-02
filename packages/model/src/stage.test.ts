import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFile } from "./files.ts";
import { STAGE } from "./types.ts";
import { emptyStage, stageError } from "./stage.ts";

test("a Stage is a project document with a camera", () => {
  const scene = emptyStage();
  assert.deepEqual(STAGE.roots, ["project"]);
  assert.ok(checkFile(STAGE, scene, 1, []).ok);
  assert.ok(!checkFile(STAGE, { ...scene, items: [] }, 1, []).ok);
  assert.ok(stageError({ ...scene, shots: [{ id: "a", name: "Test", camera: {} }] }));
  assert.ok(stageError({ ...scene, lighting: { preset: "Overcast", haze: 3 } }));
});
test("stages enforce budgets after instancing and reject nested sources", () => {
  const camera = (emptyStage().items as object[])[0];
  const instance = { ...camera, kind: "instance", sourceId: "x" };
  const prop = { ...camera, kind: "prop", parts: [{ shape: "box", position: [0, 0, 0], size: [1, 1, 1], color: "#aaaaaa" }] };
  const scene = { ...emptyStage(), items: [camera, instance], sources: { x: [prop] } };
  assert.equal(stageError(scene), null);
  assert.ok(stageError({ ...scene, sources: { x: [instance] } }));
  assert.ok(stageError({ ...scene, items: [camera, ...Array(150).fill(instance)] }));
});
