import test from "node:test";
import assert from "node:assert/strict";
import { nightBunker, bunker } from "./bunker.js";
import { readDocument } from "./model.js";
import { bulbLevel } from "./practical.js";

test("night rig survives scene export without changing the atlas", () => {
  const scene = { version: 1, type: "scene", items: nightBunker() };
  const panels = readDocument(JSON.parse(JSON.stringify(scene))).filter(
    (o) => o.fixture === "mc",
  );
  assert.equal(panels.length, 4);
  assert.equal(panels.filter((o) => o.effect === "faulty_bulb").length, 3);
  assert.deepEqual(
    panels.map((o) => o.diffuser),
    [false, true, true, true],
  );
  assert.ok(!bunker().some((o) => o.fixture));
  for (const invalid of [{ speed: 0 }, { frequency: 12 }, { diffuser: 1 }]) {
    assert.throws(() =>
      readDocument({ ...scene, items: [{ ...panels[0], ...invalid }] }),
    );
  }
});

test("bulbs dip independently and recover while fill remains constant", () => {
  const levels = (index, effect) =>
    Array.from({ length: 600 }, (_, i) =>
      bulbLevel({ effect, speed: 5, frequency: 5 }, i / 30, index),
    );
  const first = levels(1, "faulty_bulb");
  assert.ok(Math.min(...first) < 0.1);
  assert.equal(Math.max(...first), 1);
  assert.notDeepEqual(first, levels(2, "faulty_bulb"));
  assert.ok(levels(1, "steady").every((v) => v === 1));
});

import { coneLimits, coneGain, aimAt } from "./practical.js";
import { prop } from "./model.js";
test("spotlights aim along local Z and fade inside the full beam", () => {
  assert.deepEqual(aimAt([0, 2, 0], [0, 1, 1]), [45, 0, 0]);
  const cone = coneLimits(60, 0.5);
  assert.equal(coneGain(cone, 1), 1);
  assert.equal(coneGain(cone, Math.cos(Math.PI / 6)), 0);
  assert.ok(coneGain(cone, 0.9) > 0 && coneGain(cone, 0.9) < 1);
  assert.throws(() =>
    readDocument({
      type: "object",
      version: 1,
      item: { ...prop("Spotlight"), beam: 180 },
    }),
  );
});
