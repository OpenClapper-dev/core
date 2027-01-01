import { test } from "node:test";
import assert from "node:assert/strict";
import { registerCompositionPart } from "./composition.ts";
import { registerDeviceKind, registerExtension } from "./extensions.ts";
import { extensionOpen, keepShut, readFeatures, shutFor, withoutShut } from "./features.ts";
import { registerFileType } from "./files.ts";
import "./types.ts";

registerExtension({ id: "t-gated", name: "Gated", about: "", needs: [], brings: [], feature: "flows-hardware", apps: ["t-app"] });
registerExtension({ id: "t-free", name: "Free", about: "", needs: [], brings: [] });
registerFileType({ type: "t-cue", extension: "t-gated", label: "Cue", plural: "Cues", roots: ["project"], version: 1, empty: () => ({}), check: () => null });
registerDeviceKind({ kind: "t-lamp", extension: "t-gated", label: "Lamp", plural: "Lamps", check: () => null });
// Data of a part: { n } on a composition; an instance keeps { set }; leaving the template joins both, splitting parts them.
registerCompositionPart({ id: "t-gated", label: "Lights", check: () => null, marks: () => [], symbol: () => [], leave: (own, base) => ({ ...(base as object), ...(own as object) }), split: (d) => [{ n: (d as { n: number }).n }, { set: 1 }], take: (d) => d });

test("without the feature its extensions are shut, with their types, devices and apps; others are not", () => {
  const shut = shutFor([])!;
  assert.deepEqual([shut.extensions, shut.types, shut.kinds, shut.apps], [["t-gated"], ["t-cue"], ["t-lamp"], ["t-app"]]);
  assert.equal(shutFor(["flows-hardware"]), null);
  assert.deepEqual([extensionOpen("t-gated", []), extensionOpen("t-gated", ["flows-hardware"]), extensionOpen("t-free", []), extensionOpen("t-nobody", ["flows-hardware"])], [false, true, true, false]);
  assert.deepEqual([readFeatures('["flows-hardware","else"]'), readFeatures("nonsense"), readFeatures(null)], [["flows-hardware"], [], []]);
});

test("a composition is given without what a shut extension keeps in it, and saved without losing it", () => {
  const shut = shutFor([]), lit = { objects: [], ext: { "t-gated": { n: 2 } } };
  assert.deepEqual(withoutShut("composition", lit, shut), { objects: [] });
  assert.deepEqual(withoutShut("composition", lit, null), lit);
  assert.deepEqual(keepShut("composition", lit, { objects: [], colours: [] }, shut).body, { objects: [], colours: [], ext: { "t-gated": { n: 2 } } });
  // Nothing of it comes in by somebody who does not have the feature.
  assert.deepEqual(keepShut("composition", lit, { objects: [], ext: { "t-gated": { n: 9 } } }, shut).body, lit);
  assert.deepEqual(keepShut("composition", null, lit, shut).body, { objects: [] });
  assert.deepEqual(keepShut("sketch", null, lit, shut).body, lit);
});

test("made into an instance, and out of its template again, it keeps what it had", () => {
  const shut = shutFor([]), lit = { objects: [], ext: { "t-gated": { n: 2 } } }, inst = { of: "x", values: {} };
  assert.deepEqual(keepShut("composition", lit, inst, shut), { body: { ...inst, ext: { "t-gated": { set: 1 } } }, template: { "t-gated": { n: 2 } } });
  assert.deepEqual(keepShut("composition", { ...inst, ext: { "t-gated": { set: 1 } } }, { objects: [] }, shut, lit).body, { objects: [], ext: { "t-gated": { n: 2, set: 1 } } });
});
