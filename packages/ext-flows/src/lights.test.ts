import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFile, compositionRefs, drawings, drawObjectError, fileType, leaveParts, showCompositionParts, splitParts, symbolsOf, takeParts, type CompositionFile } from "@openclapper/model";
import { compositionLightsError, lightSymbol, type CompLight, type LightData } from "./index.ts";

const T = "11111111-1111-4111-8111-111111111111", I = "22222222-2222-4222-8222-222222222222", N = "33333333-3333-4333-8333-333333333333", D1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", D2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const light = (id: string, more: Partial<CompLight> = {}): CompLight => ({ id, name: id, model: "aputure-mc", color: 1, x: 0.1, y: 0.05, rot: 0, ...more });
const file = (type: string, body: Record<string, unknown>): CompositionFile => ({ type, body, refs: compositionRefs(body as never) });

test("a composition's light has a device, a template's is a slot, an instance sets devices", () => {
  assert.equal(compositionLightsError({ lights: [light("a", { device: D1 }), light("b", { device: null, mount: "ceiling", angle: 90 })], removed: [light("c")] }, "composition"), null);
  assert.equal(compositionLightsError({ lights: [light("a")] }, "template"), null);
  assert.match(compositionLightsError({ lights: [light("a", { device: D1 })] }, "template")!, /slot/);
  assert.equal(compositionLightsError({ devices: { a: D1 } }, "instance"), null);
  assert.match(compositionLightsError({ lights: [light("a")] }, "instance")!, /instance sets the devices/);
  for (const wrong of [light("a", { model: "bmd-pocket-6k" }), light("a", { name: " " }), light("a", { rot: 400 }), light("a", { color: 9 }), { ...light("a"), size: 2 }]) assert.ok(compositionLightsError({ lights: [wrong] }, "composition"));
  assert.match(compositionLightsError({ lights: [light("a")], removed: [light("a")] }, "composition")!, /own id/);
  // Through the file's own check, as the Worker runs it.
  assert.equal(checkFile(fileType("composition")!, { objects: [], ext: { flows: { lights: [light("a", { device: D1 })] } } }, 1, []).ok, true);
  assert.equal(checkFile(fileType("template")!, { objects: [], exposed: [], ext: { flows: { lights: [light("a", { device: D1 })] } } }, 1, []).ok, false);
});

test("read with devices: an instance's own, a nested composition's its own", () => {
  showCompositionParts(["flows"]);
  const nested = { id: "p", kind: "file", name: "", file: N, x: 0, y: 0, w: 0.1, h: 0.1, stroke: 0, width: 0, opacity: 1, visible: true, locked: false };
  const r = { id: "r", kind: "rect", name: "", x: 0, y: 0, w: 0.1, h: 0.1, stroke: 0, width: 1, opacity: 1, visible: true, locked: false };
  const files = new Map([
    [N, file("composition", { objects: [r], ext: { flows: { lights: [light("n", { device: D2 })] } } })],
    [T, file("template", { objects: [r, nested], exposed: [], ext: { flows: { lights: [light("a"), light("b")] } } })],
    [I, file("composition", { of: T, values: {}, ext: { flows: { devices: { a: D1 } } } })],
  ]);
  const got = (id: string) => drawings(files).of(id)!.marks.map((m) => [m.id, (m.data as LightData).device]);
  assert.deepEqual(got(I), [["a", D1], ["b", null], ["p.n", D2]]);
  assert.deepEqual(got(T), [["a", null], ["b", null], ["p.n", D2]]);
  showCompositionParts([]);
});

test("a template made of a composition keeps the slots, its first instance the devices; leaving it puts them together again", () => {
  const ext = { flows: { lights: [light("a", { device: D1 }), light("b", { device: null })], removed: [light("c", { device: D2 })] } };
  const { template, instance } = splitParts(ext);
  assert.deepEqual(template, { flows: { lights: [light("a"), light("b")], removed: [light("c")] } });
  assert.deepEqual(instance, { flows: { devices: { a: D1, c: D2 } } });
  assert.deepEqual(leaveParts(instance, template), ext);
  assert.deepEqual(splitParts(undefined), { template: undefined, instance: undefined });
});

test("lights of a composition taken apart in another one are that one's own, with their devices", () => {
  const got = takeParts({ flows: { lights: [light("a")] } }, [{ id: "p.n", part: "flows", x: 0.5, y: 0.25, rot: 90, k: 2, bare: false, data: { ...light("n"), device: D2 } }], (p = "") => `${p}new`);
  assert.deepEqual((got!.flows as { lights: CompLight[] }).lights[1], light("lnew", { name: "n", x: 0.5, y: 0.25, rot: 90, device: D2 }));
});

test("a symbol is made of objects every renderer draws; its name keeps its size and stands upright", () => {
  const mark = (k: number) => ({ id: "a", part: "flows", x: 0.1, y: 0.05, rot: 30, k, bare: false, data: { ...light("Key"), device: null } });
  for (const model of ["aputure-mc", "neewer-fs230b"]) for (const mount of [undefined, "ceiling"] as const) {
    const ids = new Set<string>();
    for (const o of lightSymbol({ ...mark(1), id: "a", data: { ...light("Key", { model, ...(mount ? { mount } : {}) }), device: null } }, {})) assert.equal(drawObjectError({ ...o, id: o.id.replace(".", "-") }, ids, new Set(), { reach: 40 }), null);
  }
  const [small, , tag] = lightSymbol(mark(1), { letters: 0.01, turn: 30 }), [large, , tag3] = lightSymbol(mark(3), { letters: 0.01, turn: 30 });
  assert.ok(Math.abs(large.w - 3 * small.w) < 1e-9);
  assert.equal(tag3.size, tag.size);
  assert.equal(tag.rot, 330, "turned back by as much as its place is turned");
  assert.equal(symbolsOf({ marks: [{ ...mark(1), bare: true }] }).length, 0);
});
