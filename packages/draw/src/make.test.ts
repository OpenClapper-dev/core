import { test } from "node:test";
import assert from "node:assert/strict";
import { canvasObjectError } from "@openclapper/model";
import { emptyGroup, newId, objectFromDraft, newText, placedStencil } from "./make.ts";
import { toStore } from "./units.ts";
import type { P } from "./geom.ts";

const with_ = { id: "a", pen: "pen" as const, stroke: 1, width: 3, minStep: 0.01 };
const valid = (o: Parameters<typeof toStore>[0]) => assert.equal(canvasObjectError(toStore(o), new Set(), new Set()), null);

test("a drag makes the shape it spans, whichever way it went", () => {
  const o = objectFromDraft("rect", [[0.5, 0.5], [0.2, 0.3]], with_)!;
  assert.deepEqual([o.x, o.y, o.w, o.h], [0.2, 0.3, 0.3, 0.2]);
  assert.ok(!("pts" in o));
  valid(o);
  const l = objectFromDraft("arrow", [[0.5, 0.5], [0.2, 0.3]], with_)!;
  assert.deepEqual(l.pts, [[1, 1], [0, 0]]);
});

test("a click makes a shape of a default size, smaller on a larger paper; a pen tap nothing", () => {
  const at: P[] = [[0.1, 0.1], [0.1, 0.1]];
  assert.ok(Math.abs(objectFromDraft("rect", at, with_)!.w - 0.16) < 1e-9);
  assert.ok(Math.abs(objectFromDraft("rect", at, { ...with_, scale: 2 })!.w - 0.08) < 1e-9);
  assert.equal(objectFromDraft("pen", at, with_), null);
});

test("a stroke keeps its ends and a point every so far", () => {
  const pts = Array.from({ length: 101 }, (_, i): P => [i / 1000, 0.5]);
  assert.equal(objectFromDraft("pen", pts, with_)!.pts!.length, 2);
  assert.equal(objectFromDraft("pen", pts, { ...with_, minStep: 0.0005 })!.pts!.length, 101);
});

test("a stencil is placed around the point, square on the paper; a text starts at it, without a name", () => {
  const s = placedStencil({ name: "camera", tags: "", path: "M5 7h1" }, [0.5, 0.5], { w: 1600, h: 800 }, { id: "s", stroke: 0, width: 3 });
  assert.ok(Math.abs(s.w * 1600 - s.h * 800) < 1e-9 && Math.abs(s.x + s.w / 2 - 0.5) < 1e-9);
  valid(s);
  const t = newText([0.5, 0.5], { w: 1600, h: 800 }, { id: "t", stroke: "#ff0000", size: 25 });
  assert.equal(t.name, "");
  // 40 px letters: their box starts a quarter of that before the click.
  assert.ok(Math.abs(t.x * 1600 - 790) < 1e-9 && Math.abs(t.y * 800 - 365) < 1e-9);
  valid(t);
  valid(emptyGroup("g"));
});

test("ids are the model's kind and differ", () => {
  const ids = Array.from({ length: 500 }, () => newId());
  assert.equal(new Set(ids).size, 500);
  assert.ok(ids.every((i) => /^[a-z0-9_-]{1,40}$/.test(i)));
});
