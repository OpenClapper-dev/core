import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowHead, STROKE_UNIT, taper, type DrawObject, type DrawPoint } from "@openclapper/model";
import { roomOf } from "./box.ts";

const obj = (kind: DrawObject["kind"], more: Partial<DrawObject> = {}): DrawObject => ({ id: "o", kind, name: "", x: 0.2, y: 0.3, w: 0.4, h: 0.2, stroke: 1, width: 10, opacity: 1, visible: true, locked: false, ...more });
const inside = (d: string, b: ReturnType<typeof roomOf>) => { const n = d.match(/-?[\d.]+/g)!.map(Number); for (let i = 0; i < n.length; i += 2) assert.ok(n[i] >= b.x && n[i] <= b.x + b.w && n[i + 1] >= b.y && n[i + 1] <= b.y + b.h, `${n[i]}, ${n[i + 1]}`); };

test("an object's room holds its strokes and keeps its middle", () => {
  for (const o of [obj("rect"), obj("pen", { pen: "highlighter" }), obj("arrow"), obj("stencil")]) {
    const b = roomOf(o, 1000, 500);
    assert.deepEqual([Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2)], [400, 200], o.kind);
    assert.ok(b.w > 400 && b.h > 100);
  }
  assert.ok(roomOf(obj("rect"), 1000, 500).w < 403, "a border lies inside");
});

test("a brush and an arrow's head fit, also on a line shorter than the head", () => {
  const q: DrawPoint[] = [[200, 150], [400, 150], [600, 250]];
  inside(taper(q, 10 * STROKE_UNIT * 4), roomOf(obj("pen", { pen: "brush" }), 1000, 500));
  for (const end of [[600, 250], [205, 150]] as DrawPoint[]) inside(arrowHead([200, 150], end, 10 * STROKE_UNIT), roomOf(obj("arrow", { w: (end[0] - 200) / 1000, h: (end[1] - 150) / 500 }), 1000, 500));
});

test("a text's room is as high as its lines", () => {
  const b = roomOf(obj("text", { size: 40, width: 0, h: 0.9, lines: ["One", "Two"] }), 1000, 500), over = 1 + 40 * 0.3;
  assert.deepEqual([b.y, b.h], [150 - over, 40 * 3 + 2 * over]);
});
