import assert from "node:assert/strict";
import { test } from "node:test";
import { propertyGraphError } from "./propertyGraph.ts";
import { SETTINGS } from "./types.ts";

test("the kept graph has places and folded nodes, nothing else", () => {
  assert.equal(propertyGraphError({ at: {}, folded: [] }), null);
  assert.equal(propertyGraphError({ at: { shot: { x: -10.5, y: 4 }, "*": { x: 0, y: 0 }, "-": { x: 1, y: 1 } }, folded: ["shot"] }), null);
  for (const bad of [null, [], {}, { at: {} }, { at: {}, folded: [], zoom: 1 }, { at: { Shot: { x: 0, y: 0 } }, folded: [] }, { at: { shot: { x: 0 } }, folded: [] }, { at: { shot: { x: NaN, y: 0 } }, folded: [] }, { at: { shot: { x: 1e9, y: 0 } }, folded: [] }, { at: {}, folded: ["shot", "shot"] }, { at: {}, folded: [1] }]) assert.ok(propertyGraphError(bad), JSON.stringify(bad));
});

test("only the settings page Properties keeps a graph", () => {
  const graph = { at: {}, folded: [] };
  assert.equal(SETTINGS.check({ page: "properties" }, []), null);
  assert.equal(SETTINGS.check({ page: "properties", graph }, []), null);
  assert.match(SETTINGS.check({ page: "general", graph }, [])!, /no "graph"/);
  assert.match(SETTINGS.check({ page: "properties", graph: { at: 1 } }, [])!, /graph/);
});
