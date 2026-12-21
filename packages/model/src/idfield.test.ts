// INTERIM (#617): the ID field type; composed properties (#609) replace it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { composeId, idOf, idPatternError, idTokens, patternFromNames, patternToNames } from "./idfield.ts";
import { definitionError, fitValue, valueError, type PropertyDef } from "./properties.ts";

const SCENE = "2f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", NO = "3f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", NOTE = "5f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", ID = "4f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
const on = [{ type: "shot" }];
const defs: { id: string; name: string; def: PropertyDef }[] = [
  { id: SCENE, name: "Scene", def: { field: "choice", options: [{ id: "s4", label: "4", color: 0 }], attached: on, order: 0 } },
  { id: NO, name: "Shot no.", def: { field: "text", attached: on, order: 1 } },
  { id: NOTE, name: "Notes", def: { field: "long", attached: on, order: 2 } },
  { id: ID, name: "ID", def: { field: "id", pattern: `{${SCENE}}.{${NO}}`, attached: on, order: 3 } },
];

test("composeId: tokens become values, empty and unknown parts nothing, literals stay; no value, no ID", () => {
  const v: Record<string, string> = { Scene: "4", "Shot no.": "2A" };
  assert.equal(composeId("{Scene}.{Shot no.}", (n) => v[n]), "4.2A");
  assert.equal(composeId("S{Scene}-{Take}", (n) => v[n]), "S4-");
  assert.equal(composeId("S{Take}", (n) => v[n]), null);
  assert.equal(composeId("fixed", () => "x"), null);
  assert.equal(composeId("{ Scene }", (n) => v[n]), "4");
  assert.deepEqual(idTokens("{a}.{ b }x"), ["a", "b"]);
});

test("an ID property: its pattern is checked, its value is never set and does not survive a change", () => {
  assert.equal(definitionError({ field: "id", pattern: `{${SCENE}}.{${NO}}`, attached: on, order: 0 }), null);
  assert.equal(definitionError({ field: "id", pattern: "", attached: on, order: 0 }), null);
  assert.match(definitionError({ field: "id", attached: on, order: 0 })!, /pattern/);
  assert.match(definitionError({ field: "id", pattern: "{Scene}", attached: on, order: 0 })!, /by its id/);
  assert.match(definitionError({ field: "id", pattern: `{${SCENE}}}`, attached: on, order: 0 })!, /brace/);
  assert.match(definitionError({ field: "text", pattern: "x", attached: on, order: 0 })!, /only an ID/);
  assert.equal(idPatternError("x".repeat(401)) !== null, true);
  assert.match(valueError(defs[3].def, "4.2")!, /not set/);
  assert.equal(fitValue(defs[3].def, "4.2"), null);
});

test("an ID from a file's values: text, number, choice and light parts; long texts and other IDs are not parts", () => {
  assert.equal(idOf(`{${SCENE}}.{${NO}}`, { [SCENE]: "s4", [NO]: "2" }, defs), "4.2");
  assert.equal(idOf(`{${NOTE}}`, { [NOTE]: "long" }, defs), null);
  assert.equal(idOf(`{${ID}}`, {}, defs), null);
});

test("the pattern as the editor shows it: names both ways, unknown names flagged", () => {
  assert.equal(patternToNames(`#{${SCENE}}.{${NO}}{nope}`, defs), "#{Scene}.{Shot no.}{nope}");
  assert.deepEqual(patternFromNames("#{scene}.{ Shot no. }", defs), { pattern: `#{${SCENE}}.{${NO}}`, unknown: [] });
  assert.deepEqual(patternFromNames("{Scene}{Notes}{ID}{Take}", defs).unknown, ["Notes", "ID", "Take"]);
});
