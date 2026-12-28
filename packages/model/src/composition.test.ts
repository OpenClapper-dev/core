import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boxOfDrawn, compositionRefs, detached, drawings, frameAround, gathered, holdsComposition, inView, newInstance, pictureOnBoard, placedAt, registerCompositionPart, seat, seated, seatMark, showCompositionParts, symbolsOf, takeParts, templateOf,
  type CompositionBody, type CompositionFile, type CompositionPart, type InstanceValue, type Rect, type TemplateBody,
} from "./composition.ts";
import { checkFile, fileType } from "./files.ts";
import type { DrawObject } from "./objects.ts";
import { sketchError, sketchRefs, emptySketch } from "./sketch.ts";
import "./types.ts";

const ID = (n: number) => `0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a${String(n).padStart(2, "0")}`;
const A = ID(1), B = ID(2), T = ID(3), C = ID(4), D = ID(5);
const obj = (id: string, x: number, y: number, w: number, h: number, more: Partial<DrawObject> = {}): DrawObject => ({ id, kind: "rect", name: id, x, y, w, h, stroke: 1, width: 2, opacity: 1, visible: true, locked: false, ...more });
const put = (id: string, file: string | null, x: number, y: number, w: number, h: number, more: Partial<DrawObject> = {}) => obj(id, x, y, w, h, { kind: "file", name: "", file, width: 0, ...more });
const file = (type: string, body: object): CompositionFile => ({ type, body: body as Record<string, unknown>, refs: compositionRefs(body as CompositionBody) });
const check = (type: string, body: object, refs = compositionRefs(body as CompositionBody)) => { const r = checkFile(fileType(type)!, body, undefined, refs); return r.ok ? null : r.error; };
const close = (a: number, b: number, what = "") => assert.ok(Math.abs(a - b) < 1e-6, `${what} ${a} is not ${b}`);
const same = (a: Partial<DrawObject>, b: Partial<Record<"x" | "y" | "w" | "h" | "rot" | "width" | "size", number>>) => { for (const [k, v] of Object.entries(b)) close((a as Record<string, number>)[k] ?? 0, v, k); };

const TEMPLATE: TemplateBody = {
  objects: [obj("body", 0, 0, 0.4, 0.2, { fill: 1 }), obj("no", 0.1, 0.05, 0.05, 0.075, { kind: "text", text: "1", size: 50, width: 0 }), obj("rack", 0.4, 0, 0.1, 0.1), put("bar", A, 0.1, 0.1, 0.1, 0.1)],
  exposed: [{ id: "paint", name: "Paint", object: "body", what: "colour" }, { id: "num", name: "Number", object: "no", what: "text" }, { id: "rack", name: "Rack", object: "rack", what: "shown" }, { id: "bar", name: "Light bar", object: "bar", what: "swap" }],
};
const FILES = new Map<string, CompositionFile>([
  [A, file("composition", { objects: [obj("a", 0, 0, 0.1, 0.1)] })],
  [B, file("composition", { objects: [obj("b", 0, 0, 0.1, 0.2)] })],
  [T, file("template", TEMPLATE)],
]);
const instance = (values: Record<string, InstanceValue>, extra: [string, CompositionFile][] = []) => drawings(new Map([...FILES, [C, file("composition", { of: T, values })], ...extra])).of(C)!;

test("new ones are empty and valid, edited under a lock, with a picture", () => {
  for (const type of ["composition", "template"]) { const t = fileType(type)!; assert.equal(check(type, t.empty()), null); assert.ok(t.lockable && t.rendered); }
  assert.equal(templateOf({ type: "composition", body: { ...newInstance(T) } }), T);
  assert.equal(templateOf({ type: "composition", body: { objects: [] } }), null);
});

test("a body: objects and compositions, or a template and values; the references name each once", () => {
  assert.equal(check("composition", { objects: [obj("a", 0, 0, 1, 1), put("p", A, 0, 0, 1, 1, { view: [0, 0, 1, 1] }), put("q", A, 0, 0, 1, 1)] }), null);
  assert.match(check("composition", { objects: [put("p", A, 0, 0, 1, 1)] }, [])!, /references/);
  assert.match(check("composition", { objects: [obj("a", 0, 0, 1, 1, { kind: "area" })] })!, /board only/);
  assert.match(check("composition", { objects: [], exposed: [] })!, /no "exposed"/);
  assert.equal(check("composition", { of: T, values: { paint: { colour: "#112233" }, bar: { file: B } } }), null);
  assert.deepEqual(compositionRefs({ of: T, values: { bar: { file: B } } }), [{ kind: "placed", to: B }, { kind: "target", to: T }]);
  assert.match(check("composition", { of: T, values: {}, objects: [] })!, /an instance has no "objects"/);
  assert.match(check("composition", { of: T, values: { paint: { colour: 12 } } })!, /colour/);
  assert.match(check("composition", { of: T, values: { paint: { shown: true, colour: 1 } } })!, /an instance sets/);
});

/** What a test extension puts on a composition: lamps, each at a point; an instance only counts them. */
interface Lamp { id: string; x: number; y: number; rot?: number }
const LAMPS: CompositionPart = {
  id: "lamps", label: "Lamps", check: (d, at) => (Array.isArray(d) && at !== "instance" ? null : "lamps are a list"),
  marks: (own, base) => ((base === undefined ? own : base) as Lamp[] | null ?? []).map((l) => ({ ...l, data: l.id })),
  symbol: (m, how) => [obj(`${m.id}.s`, m.x, m.y, how.letters ?? 0.01, 0.01)],
  leave: (_own, base) => base, split: (d) => [d, undefined],
  take: (d, marks, newId) => [...((d as Lamp[] | undefined) ?? []), ...marks.map((m) => ({ id: newId("l"), x: m.x, y: m.y }))],
};
test("marks of a shown extension are read through nesting, moved, turned and scaled, and never count for the size", () => {
  registerCompositionPart(LAMPS);
  const files = new Map([
    [A, file("composition", { objects: [obj("r", 0, 0, 0.2, 0.1)], ext: { lamps: [{ id: "l", x: 0.2, y: 0.05 }] } })],
    [B, file("composition", { objects: [put("p", A, 1, 1, 0.4, 0.2, { rot: 90 }), put("q", A, 2, 2, 0.2, 0.1, { bare: true })] })],
  ]);
  showCompositionParts([]);
  assert.deepEqual(drawings(files).of(B)!.marks, [], "an extension that is off shows nothing");
  showCompositionParts(["lamps"]);
  const d = drawings(files).of(B)!, [m, hidden] = d.marks;
  assert.deepEqual([m.id, m.k, m.rot, m.bare, hidden.id, hidden.bare], ["p.l", 2, 90, false, "q.l", true]);
  // The lamp stood at the middle of the right edge; turned by 90° it is below the middle.
  close(m.x, 1.2); close(m.y, 1.3);
  assert.deepEqual(d.box, drawings(new Map([...files, [A, file("composition", { objects: [obj("r", 0, 0, 0.2, 0.1)] })]])).of(B)!.box);
  assert.equal(symbolsOf(d).length, 1, "the hidden one is not drawn");
  assert.equal(inView(d, d.box!, null).length, d.objects.length);
  const taken = takeParts(undefined, [seatMark(m, d.box!, { x: 0, y: 0, w: d.box![2], h: d.box![3] }, 1)], (p = "") => `${p}1`);
  assert.equal((taken!.lamps as Lamp[])[0].id, "l1");
  showCompositionParts([]);
});

test("a template exposes what an object of it has, each once, with a name", () => {
  const t = (exposed: object[]) => check("template", { ...TEMPLATE, exposed }), e = TEMPLATE.exposed[0];
  assert.equal(check("template", TEMPLATE), null);
  assert.match(t([{ ...e, object: "gone" }])!, /object of the template/);
  assert.match(t([{ ...e, what: "text" }])!, /object of the template/);
  assert.match(t([e, { ...e, id: "x" }])!, /once/);
  assert.match(t([{ ...e, name: " " }])!, /name/);
});

test("what an extension adds is checked by it, and nobody else's is taken", () => {
  assert.match(check("composition", { objects: [], ext: { horns: [] } })!, /no extension adds "horns"/);
  registerCompositionPart(LAMPS);
  assert.equal(check("composition", { objects: [], ext: { lamps: [1] } }), null);
  assert.equal(check("template", { objects: [], exposed: [], ext: { lamps: [1] } }), null);
  assert.match(check("composition", { of: T, values: {}, ext: { lamps: [1] } })!, /lamps are/);
});

test("a copy names the copies; what is gone for good leaves its place", () => {
  const t = fileType("composition")!, b = { objects: [put("p", A, 0, 0, 1, 1), obj("r", 0, 0, 1, 1)] };
  assert.equal((t.remap!(b as never, new Map([[A, B]])).objects as DrawObject[])[0].file, B);
  assert.equal((t.forget!(b as never, new Set([A])).objects as DrawObject[])[0].file, null);
  assert.deepEqual(t.forget!({ of: T, values: { bar: { file: B } } }, new Set([T, B])), { of: null, values: { bar: { file: null } } });
});

test("a circle is found through nesting, a template and what is swapped in", () => {
  const files = new Map([...FILES, [C, file("composition", { of: T, values: { bar: { file: B } } })], [D, file("composition", { objects: [put("c", C, 0, 0, 1, 1)] })]]);
  assert.ok(holdsComposition(D, D, files));
  assert.ok(holdsComposition(D, B, files), "a swap");
  assert.ok(holdsComposition(D, A, files), "the template's own, swapped away");
  assert.ok(holdsComposition(C, T, files));
  assert.ok(!holdsComposition(A, D, files));
});

test("one that holds itself after all is read as missing there, not for ever", () => {
  const files = new Map([[A, file("composition", { objects: [obj("a", 0, 0, 1, 1), put("b", B, 0, 0, 1, 1)] })], [B, file("composition", { objects: [put("a", A, 0, 0, 1, 1)] })]]);
  assert.ok(drawings(files).of(A)!.objects.some((o) => o.kind === "file"));
});

test("an instance shows its template with its values; the rest is the template's", () => {
  const plain = instance({}), set = instance({ paint: { colour: 5 }, num: { text: "27", em: 2 }, rack: { shown: false }, gone: { shown: false } });
  assert.deepEqual(plain.objects.map((o) => o.id), ["body", "no", "rack", "bar.a"]);
  assert.deepEqual(set.objects.map((o) => o.id), ["body", "no", "bar.a"]);
  assert.equal(set.objects[0].fill, 5);
  assert.equal(set.objects[0].stroke, 1);
  assert.equal(set.objects[1].text, "27");
  same(set.objects[1], { x: 0.1, y: 0.05, w: 0.1 });
  close(plain.box![2], 0.5); close(set.box![2], 0.4);
});

test("a swapped composition takes the place of the other in its own shape", () => {
  const b = instance({ bar: { file: B } }).objects.at(-1)!;
  same(b, { x: 0.1, y: 0.05, w: 0.1, h: 0.2 });
});

test("without its template an instance is missing, like a deleted composition", () => {
  const files = new Map([...FILES, [T, { ...FILES.get(T)!, deleted_at: "2026-01-01" }], [C, file("composition", newInstance(T))]] as [string, CompositionFile][]);
  assert.equal(drawings(files).of(C), null);
  assert.equal(drawings(files).of(T), null);
});

test("the size is what is drawn: turned boxes by their corners, lines with their width, hidden ones not", () => {
  const box = boxOfDrawn([obj("a", 0, 0, 0.2, 0.1, { rot: 90 })])!;
  [0.05, -0.05, 0.1, 0.2].forEach((v, i) => close(box[i], v));
  const line = boxOfDrawn([obj("l", 0, 0, 0.1, 0, { kind: "line", pts: [0, 0, 1, 0], width: 10 })])!;
  close(line[3], 0.013);
  assert.equal(boxOfDrawn([]), null);
  const d = drawings(new Map([[A, file("composition", { objects: [obj("a", 0, 0, 0.1, 0.1), obj("b", 5, 5, 1, 1, { visible: false }), obj("c", 7, 7, 1, 1, { group: "g" }), obj("g", 0, 0, 0, 0, { kind: "group", visible: false })] })]])).of(A)!;
  close(d.box![2], 0.1);
});

test("a placed one keeps the size and the place of what is drawn when its original grows", () => {
  const was: Rect = [0, 0, 0.2, 0.1], now: Rect = [-0.1, 0, 0.3, 0.2], aspect = 2, part = obj("p", 0.05, 0.02, 0.1, 0.05, { rot: 10 });
  const at = { x: 0.3, y: 0.3, w: 0.4, h: 0.4, rot: 30, view: was }, to = seated(at, now, aspect);
  assert.deepEqual(to.view, now);
  same(seat(part, now, to, aspect), Object.fromEntries((["x", "y", "w", "h", "rot", "width"] as const).map((k) => [k, seat(part, was, at, aspect)[k]!])));
  assert.equal(seated(to, now, aspect), to, "nothing to do is the same object");
});

test("detached, a turned and scaled one comes out where it stood, also what is nested and turned in it", () => {
  // In D the composition A stands turned by 90° and twice as large.
  const files = new Map([[A, file("composition", { objects: [obj("a", 0, 0, 0.1, 0.05, { width: 3 })] })], [D, file("composition", { objects: [put("n", A, 0, 0, 0.2, 0.1, { rot: 90, view: [0, 0, 0.1, 0.05] }), obj("r", 0, 0, 0.2, 0.2)] })]]);
  const d = drawings(files).of(D)!, box = d.box!;
  let n = 0;
  const out = detached(d, { x: 0.2, y: 0.2, w: box[2] * 0.5, h: box[3] * 0.5, rot: 90, opacity: 0.5 }, 1, "Set", (p = "o") => `${p}${n++}`);
  assert.deepEqual(out.map((o) => o.kind), ["rect", "rect", "group"]);
  assert.ok(out.slice(0, 2).every((o) => o.group === out[2].id && o.opacity === 0.5));
  assert.equal(out[2].name, "Set");
  same(out[0], { w: 0.1, h: 0.05, rot: 180, width: 3 });
  // The whole turned by 90° around its middle: the nested one's middle, (0.1, 0.05) in the drawing, goes with it.
  const [cx, cy] = [0.2 + box[2] * 0.25, 0.2 + box[3] * 0.25], [dx, dy] = [(0.1 - box[0] - box[2] / 2) * 0.5, (0.05 - box[1] - box[3] / 2) * 0.5];
  close(out[0].x + out[0].w / 2, cx - dy); close(out[0].y + out[0].h / 2, cy + dx);
});

test("made of a selection it stands where that was, on a paper of any shape", () => {
  const aspect = 16 / 9, on = [obj("a", 0.2, 0.3, 0.1, 0.2, { width: 4 }), obj("t", 0.5, 0.5, 0.1, 0.05, { kind: "text", text: "x", size: 20, group: "elsewhere" })];
  const g = gathered(on, 1920, aspect), d = { objects: g.objects, box: boxOfDrawn(g.objects), marks: [] };
  same(g.objects[0], { w: 0.192, h: (0.2 * 1080) / 1000, width: 7.68 });
  assert.equal(g.objects[1].group, undefined);
  d.box!.forEach((v, i) => close(v, g.place.view[i]));
  const back = detached(d, { ...g.place, opacity: 1 }, aspect, "", (p = "o") => `${p}${Math.random()}`);
  on.forEach((o, i) => same(back[i], { x: o.x, y: o.y, w: o.w, h: o.h, width: o.width, ...(o.size ? { size: o.size } : {}) }));
});

test("put down at its own size, and drawn into a box of its own", () => {
  const p = placedAt([0, 0, 0.192, 0.108], [0.5, 0.5], 1920, 16 / 9);
  same(p, { x: 0.45, y: 0.45, w: 0.1, h: 0.1 });
  same(inView({ objects: [obj("a", 0.1, 0.1, 0.1, 0.1, { width: 2 })], box: null, marks: [] }, [0, 0, 0.2, 0.4])[0], { x: 0.5, y: 0.25, w: 0.5, h: 0.25, width: 10 });
});

test("a frame on a board around a picture, and back", () => {
  const p = { x: 0.1, y: 0.2, w: 0.3, h: 0.15 }, f = frameAround(p);
  same(pictureOnBoard(f, 2), p);
});

test("a sketch holds compositions beside its photo", () => {
  const b = { ...emptySketch(), objects: [put("p", A, 0, 0, 0.5, 0.5, { view: [0, 0, 1, 1] })] };
  assert.equal(sketchError(b as never, sketchRefs(null, b.objects)), null);
  assert.match(sketchError(b as never, [])!, /compositions placed/);
  assert.match(sketchError({ ...b, objects: [put("p", A, 0, 0, 1, 1, { view: [0, 0, 0, 1] })] } as never, sketchRefs(null, b.objects))!, /part of its plane/);
});
