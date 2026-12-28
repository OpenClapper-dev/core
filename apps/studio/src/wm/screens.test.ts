import test from "node:test";
import assert from "node:assert/strict";
import { kept, monitorOf, placeNow, samePlace, type Monitor } from "./screens.ts";

const monitor = (label: string, left: number, top: number, width = 1920, height = 1080): Monitor => ({ label, left, top, width, height, availLeft: left, availTop: top, availWidth: width, availHeight: height - 40 });
const laptop = monitor("Built-in", 0, 0), dell = monitor("DELL", 1920, 0, 2560, 1440);
const box = { x: 2100, y: 100, w: 1200, h: 800 };

test("a place is kept with the monitor most of the window is on", () => {
  assert.equal(monitorOf({ x: 1800, y: 0, w: 1000, h: 500 }, [laptop, dell])?.label, "DELL");
  assert.deepEqual(kept(box, [laptop, dell]).on, { label: "DELL", left: 1920, top: 0, width: 2560, height: 1440 });
  assert.equal(kept(box, []).on, undefined);
  assert.ok(samePlace(kept(box, [dell]), kept(box, [dell])));
  assert.ok(!samePlace(kept(box, [dell]), kept({ ...box, x: 2101 }, [dell])));
});

test("with the same monitors it opens where it stood; without a list of them too", () => {
  assert.deepEqual(placeNow(kept(box, [laptop, dell]), [laptop, dell], laptop), box);
  assert.deepEqual(placeNow(kept(box, [laptop, dell]), [], undefined), box);
});

test("a monitor that was moved is found by its name", () => {
  const left = monitor("DELL", -2560, 200, 2560, 1440);
  assert.deepEqual(placeNow(kept(box, [laptop, dell]), [laptop, left], laptop), { x: -2380, y: 300, w: 1200, h: 800 });
});

test("of two alike the one at the same place counts", () => {
  const a = monitor("DELL", 1920, 0), b = monitor("DELL", 3840, 0), on = { x: 4000, y: 50, w: 600, h: 400 };
  assert.deepEqual(placeNow(kept(on, [laptop, a, b]), [laptop, a, b], laptop), on);
});

test("a monitor that is gone: the window comes to the main window's, where it can be seen", () => {
  const at = placeNow(kept({ x: 4000, y: 900, w: 1400, h: 1300 }, [laptop, dell]), [laptop], laptop);
  assert.deepEqual(at, { x: 520, y: 0, w: 1400, h: 1040 });
});
