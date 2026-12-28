import assert from "node:assert/strict";
import { test } from "node:test";
import { compositionBox, registerCompositionPart, type Drawing, type DrawObject } from "@openclapper/model";
import { clipRoom, compositionsIn, marksOn, runsOf, unitOn } from "./compositions.ts";

const obj = (id: string, kind: DrawObject["kind"] = "rect"): DrawObject => ({ id, kind, name: "", x: 0, y: 0, w: 0.4, h: 0.2, stroke: 1, width: 2, opacity: 1, visible: true, locked: false });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("a clip is laid out around the point it turns around, with room for all of it", () => {
  const d: Drawing = { objects: [], box: [0, 0, 0.4, 0.2], marks: [] }, room = clipRoom({ mid: [0.1, 0.1], size: 1, rot: 0 }, d);
  [room.x, room.y, room.w, room.h].forEach((v, i) => near(v, [-0.2, 0, 0.6, 0.2][i]));
  // As large on a stage of 960 dp as the Studio has it.
  near(0.4 * unitOn(960), compositionBox({ x: 0, y: 0, size: 1, rot: 0 }, d.box!, undefined, 16 / 9).w * 960);
  const none = clipRoom({ mid: [1, 1], size: 1, rot: 0 }, null);
  near(none.x + none.w / 2, 1);
});

test("stencils keep their place in the stack between runs of the rest", () => {
  assert.deepEqual(runsOf([obj("a"), obj("b"), obj("s", "stencil"), obj("c")]).map((x) => (Array.isArray(x) ? x.map((o) => o.id) : x.id)), [["a", "b"], "s", ["c"]]);
});

test("the reader stays until a composition changed, whatever else did", () => {
  const files = (at: string, photo: string) => new Map([["c", { id: "c", type: "composition", body: { objects: [obj("a")] }, updated_at: at }], ["p", { id: "p", type: "photo", updated_at: photo }]]);
  const one = compositionsIn(files("1", "1"));
  assert.equal(compositionsIn(files("1", "2")), one);
  assert.notEqual(compositionsIn(files("2", "2")), one);
  assert.equal(one.of("c")!.objects.length, 1);
});

test("a light's name is told apart from the light, with how it hangs under it", () => {
  registerCompositionPart({ id: "lamps", label: "Lamps", check: () => null, marks: () => [], symbol: (m, how) => [{ ...obj("body", "stencil"), x: m.x - 0.02, y: m.y - 0.02, w: 0.04, h: 0.04 }, { ...obj("name", "text"), x: m.x - 0.1, y: m.y + 0.03, w: 0.2, h: how.letters! }] });
  const mark = { id: "l", part: "lamps", x: 0.3, y: 0.1, rot: 0, k: 1, bare: false, data: {} }, { bodies, names } = marksOn({ objects: [], box: null, marks: [mark, { ...mark, id: "hidden", bare: true }] }, 0.02);
  assert.deepEqual([bodies.map((o) => o.id), names.map((n) => n.text.id)], [["body"], ["name"]]);
  near(names[0].reach, 0.02);
  // From the light's middle to its edge and on to the middle of the name.
  near(names[0].y + names[0].reach + names[0].down, names[0].text.y + names[0].text.h / 2);
});
