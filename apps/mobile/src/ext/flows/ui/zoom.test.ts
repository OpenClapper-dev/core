import assert from "node:assert/strict";
import { test } from "node:test";
import { kept, NO_ZOOM, pinched, ZOOM_MOST } from "./zoom.ts";

test("a pinch keeps what lies between the fingers there", () => {
  const v = pinched(NO_ZOOM, [50, 0], [150, 0], [0, 0], [200, 0]);
  assert.deepEqual(v, { z: 2, x: -100, y: 0 });
  // The point under the fingers' middle, 100 right of the centre, is still there: 100 = x + z * 100.
  assert.equal(v.x + v.z * 100, 100);
  assert.equal(pinched(NO_ZOOM, [0, 0], [10, 0], [0, 0], [1000, 0]).z, ZOOM_MOST);
  assert.deepEqual(pinched(NO_ZOOM, [-50, 0], [50, 0], [-10, 0], [10, 0]), { z: 1, x: 0, y: 0 });
});

test("moved no further than the paper reaches; what fits stays in the middle", () => {
  const paper = { w: 800, h: 450 }, room = { w: 800, h: 1000 };
  assert.deepEqual(kept({ z: 1, x: 300, y: 50 }, paper, room), NO_ZOOM);
  assert.deepEqual(kept({ z: 2, x: 900, y: 80 }, paper, room), { z: 2, x: 400, y: 0 });
  assert.deepEqual(kept({ z: 4, x: 0, y: -900 }, paper, room), { z: 4, x: 0, y: -400 });
});
