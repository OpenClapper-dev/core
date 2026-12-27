import assert from "node:assert/strict";
import { test } from "node:test";
import { SYSTEM_PROPERTIES, systemError } from "./breakdown.ts";
import { definitionError, type PropertyDef } from "./properties.ts";
import { belongings } from "./relations.ts";
import { fileType } from "./files.ts";
import "./types.ts";

const def = (key: string): PropertyDef => ({ ...structuredClone(SYSTEM_PROPERTIES.find((p) => p.key === key)!.def), system: key, order: 1 });
const err = (d: unknown) => definitionError(d as Record<string, unknown>);

test("the app's properties are valid definitions on types that exist", () => {
  assert.equal(new Set(SYSTEM_PROPERTIES.map((p) => p.key)).size, SYSTEM_PROPERTIES.length);
  for (const p of SYSTEM_PROPERTIES) {
    assert.equal(err(def(p.key)), null, p.key);
    for (const t of [...p.def.attached.map((a) => a.type), ...(p.def.targets ?? [])]) assert.ok(fileType(t), t);
  }
});

test("what the app relies on in them is fixed, the rest is the project's", () => {
  const time = def("scene.time"), set = def("scene.set");
  assert.equal(err({ ...time, section: "Mine", options: [...time.options!.map((o) => ({ ...o, label: `x${o.label}`, color: 1 })), { id: "magic", label: "Magic hour", color: 2 }], attached: [{ type: "scene", hidden: true }, { type: "shot" }] }), null);
  assert.match(err({ ...time, options: time.options!.slice(1) })!, /options/);
  assert.match(err({ ...time, attached: [{ type: "shot" }] })!, /belongs on/);
  assert.match(err({ ...set, targets: ["location"] })!, /refers to/);
  assert.match(err({ ...set, many: true })!, /refers to/);
  assert.match(systemError({ system: "scene.number", field: "number", attached: [{ type: "scene" }] })!, /field type/);
  assert.match(systemError({ system: "nothing" })!, /names a property/);
});

test("a shot belongs to its scene, the scene to its set, and what a scene needs to the scene", () => {
  const defs = SYSTEM_PROPERTIES.map((p) => ({ id: p.key, name: p.name, def: def(p.key) }));
  const of = belongings(defs, [
    { id: "shot", type: "shot", values: { "shot.scene": ["scene"] } }, { id: "scene", type: "scene", values: { "scene.set": ["set"], "scene.prop": ["gun"], "scene.script": ["script"] } },
    { id: "set", type: "set" }, { id: "gun", type: "prop" }, { id: "script", type: "script" },
  ]);
  assert.deepEqual([...of("shot")], ["scene", "set"]);
  assert.deepEqual([...of("gun")], ["scene", "set"]);
  assert.deepEqual([...of("scene")], ["set"]);
});
