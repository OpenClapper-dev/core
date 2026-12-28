import assert from "node:assert/strict";
import test from "node:test";
import { inPage, learn, pageAt, zoomOf } from "./across.ts";

/** A window with a title bar of 35 px and borders of 8 px at the sides and below. */
const win = (o: Partial<Parameters<typeof pageAt>[0]> = {}) => ({ screenX: 900, screenY: 100, outerWidth: 616, outerHeight: 543, innerWidth: 600, innerHeight: 500, ...o });

test("without an event the page's place is worked out from the window's borders", () => {
  assert.deepEqual(pageAt(win()), { x: 908, y: 135, zoom: 1 });
  assert.deepEqual(pageAt(win({ outerWidth: 600, outerHeight: 535 })), { x: 900, y: 135, zoom: 1 });
});

test("an event tells it exactly, also after the window was moved, until its borders change", () => {
  const known = learn(win(), { screenX: 1007, screenY: 236, clientX: 100, clientY: 100 });
  assert.deepEqual(pageAt(win(), known), { x: 907, y: 136, zoom: 1 });
  assert.deepEqual(pageAt(win({ screenX: -1200, screenY: 40 }), known), { x: -1193, y: 76, zoom: 1 });
  assert.deepEqual(pageAt(win({ outerWidth: 600, outerHeight: 535 }), known), { x: 900, y: 135, zoom: 1 });
});

test("the browser's zoom is one of its steps, whatever the borders add", () => {
  assert.equal(zoomOf(win()), 1);
  assert.equal(zoomOf(win({ innerWidth: 400 })), 1.5);
  assert.equal(zoomOf(win({ innerWidth: 667 })), 0.9);
  const zoomed = win({ innerWidth: 400, innerHeight: 1000 / 3 });
  assert.deepEqual(inPage({ x: 908 + 150, y: 135 + 75 }, pageAt(zoomed), zoomed), { x: 100, y: 50 });
});

test("a point outside the page is not in it", () => {
  const at = pageAt(win());
  assert.deepEqual(inPage({ x: 908, y: 135 }, at, win()), { x: 0, y: 0 });
  assert.equal(inPage({ x: 907, y: 300 }, at, win()), null);
  assert.equal(inPage({ x: 1508, y: 300 }, at, win()), null);
  assert.equal(inPage({ x: 1000, y: 120 }, at, win()), null, "its title bar is no part of it");
});
