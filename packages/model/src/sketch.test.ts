import { test } from "node:test";
import assert from "node:assert/strict";
import { textDrawing } from "./drawing.ts";
import { sketchError, drawObjectError, sketchRefs, emptySketch, focalsOf, keepColour, KEPT_COLOURS, paperSize, resizePaper, presetChangeError, presetError, remapSketch, type SketchBody, type PresetBody } from "./sketch.ts";

const P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", Q = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c";
const obj = (more: Record<string, unknown> = {}) => ({ id: "o1", kind: "rect", name: "Box", x: 0.1, y: 0.1, w: 0.2, h: 0.2, stroke: 1, width: 2, opacity: 1, visible: true, locked: false, ...more });
const asBody = (b: SketchBody) => b as unknown as Record<string, unknown>;

test("an empty sketch is valid", () => {
  assert.equal(sketchError(asBody(emptySketch()), []), null);
});

test("frames only on a photo; the picture is one of them; references match the surface and the placed pictures", () => {
  const blank = { ...emptySketch(), frames: [{ id: "f1", name: "24", color: 1, kind: "aspect", aspect: 2.39, size: 0.8, portrait: false, cx: 0.5, cy: 0.5, visible: true }] };
  assert.match(sketchError(asBody(blank as SketchBody), [])!, /only a sketch with a base photo/);
  const photo = { ...blank, surface: { kind: "photo" } as const, picture: "f1" } as SketchBody;
  assert.equal(sketchError(asBody(photo), [{ kind: "base", to: P }]), null);
  assert.match(sketchError(asBody(photo), [])!, /one base reference/);
  assert.match(sketchError(asBody({ ...photo, picture: "nope" }), [{ kind: "base", to: P }])!, /picture/);
  const withPic = { ...emptySketch(), objects: [obj({ kind: "picture", photo: Q })] } as unknown as SketchBody;
  assert.match(sketchError(asBody(withPic), [])!, /placed reference/);
  assert.equal(sketchError(asBody(withPic), sketchRefs(withPic, null)), null);
});

test("objects are checked: ids, kinds, groups, pens, looks", () => {
  const b = (objects: unknown[]) => sketchError({ ...asBody(emptySketch()), objects }, []);
  assert.match(b([obj(), obj()])!, /own id/);
  assert.match(b([obj({ kind: "blob" })])!, /kind/);
  assert.match(b([obj({ group: "g1" })])!, /group that is not there/);
  assert.equal(b([obj({ id: "g1", kind: "group" }), obj({ id: "o2", group: "g1" })]), null);
  assert.match(b([obj({ kind: "pen", pts: [0, 0, 1] })])!, /pairs/);
  assert.match(b([obj({ look: { exposure: 0, contrast: 0, saturation: 0 } })])!, /only a placed picture/);
  assert.equal(b([obj({ keepRatio: true }), obj({ id: "g1", kind: "group", keepRatio: false })]), null);
  assert.match(b([obj({ keepRatio: 1 })])!, /keepRatio/);
});

test("a copy's placed pictures follow the copied photos", () => {
  const b = { ...emptySketch(), objects: [obj({ kind: "picture", photo: P })] };
  const out = remapSketch(asBody(b as unknown as SketchBody), new Map([[P, Q]])) as unknown as SketchBody;
  assert.equal(out.objects[0].photo, Q);
});

const preset: PresetBody = { format: [36, 24], formatName: "Full frame (135)", multiplier: 1, squeeze: 1, delivery: null, lenses: { kind: "primes", primes: [24, 35, 50] }, archived: false };

test("presets: valid shapes, focal lengths", () => {
  assert.equal(presetError(preset as unknown as Record<string, unknown>), null);
  assert.match(presetError({ ...preset, lenses: { kind: "zoom", from: 35, to: 18 } } as unknown as Record<string, unknown>)!, /shorter to a longer/);
  assert.match(presetError({ ...preset, lenses: { kind: "primes", primes: [24, 24] } } as unknown as Record<string, unknown>)!, /twice/);
  assert.deepEqual(focalsOf({ kind: "zoom", from: 18, to: 21 }), [18, 19, 20, 21]);
});

test("presets change additively only", () => {
  assert.equal(presetChangeError(preset, { ...preset, lenses: { kind: "primes", primes: [24, 35, 50, 85] } }, [35]), null);
  assert.equal(presetChangeError(preset, { ...preset, archived: true }, [35]), null);
  assert.match(presetChangeError(preset, { ...preset, lenses: { kind: "primes", primes: [24, 50] } }, [35])!, /35 mm is used/);
  assert.equal(presetChangeError(preset, { ...preset, lenses: { kind: "primes", primes: [24, 35] } }, [35]), null);
  assert.match(presetChangeError(preset, { ...preset, squeeze: 2 }, [])!, /cannot change/);
  assert.match(presetChangeError(preset, { ...preset, format: [24.89, 18.66], formatName: null }, [])!, /format/);
  const zoom: PresetBody = { ...preset, lenses: { kind: "zoom", from: 18, to: 35 } };
  assert.equal(presetChangeError(zoom, { ...zoom, lenses: { kind: "zoom", from: 16, to: 50 } }, [18, 35]), null);
  assert.match(presetChangeError(zoom, { ...zoom, lenses: { kind: "zoom", from: 20, to: 35 } }, [18])!, /18 mm/);
});

test("a paper's grid and kept colours are checked (#554, #551)", () => {
  const e = emptySketch();
  assert.equal(sketchError(asBody({ ...e, surface: { kind: "blank", aspect: 1.5, color: null, grid: 60 } }), []), null);
  assert.match(sketchError(asBody({ ...e, surface: { kind: "blank", aspect: 1.5, color: null, grid: 2 } }), [])!, /grid/);
  assert.equal(sketchError(asBody({ ...e, surface: { kind: "blank", aspect: 1.5, color: null, grid: 40, gridColor: "#336699" } }), []), null);
  assert.match(sketchError(asBody({ ...e, surface: { kind: "blank", aspect: 1.5, color: null, grid: 40, gridColor: "blue" } }), [])!, /grid's colour/);
  assert.equal(sketchError(asBody({ ...e, colours: ["#aabbcc"] }), []), null);
  assert.match(sketchError(asBody({ ...e, colours: ["red"] }), [])!, /colours/);
  assert.deepEqual(keepColour(["#111111", "#222222"], "#222222"), ["#222222", "#111111"]);
  assert.deepEqual(keepColour(["#111111"], 3), ["#111111"]);
  assert.equal(keepColour(Array.from({ length: 20 }, (_, i) => `#0000${String(i).padStart(2, "0")}`), "#ffffff")!.length, KEPT_COLOURS);
});

test("a paper resized keeps its top-left corner and its objects' size and place in pixels (#551)", () => {
  const b = { ...emptySketch(16 / 9), objects: [obj({ x: 0.25, y: 0.5, w: 0.1, h: 0.2, width: 4 })] } as unknown as SketchBody;
  assert.deepEqual(paperSize(b.surface as { aspect: number }), [1920, 1080]);
  const out = resizePaper(b, 3840, 1080);
  const o = out.objects[0];
  assert.ok(out.surface.kind === "blank" && out.surface.width === 3840 && Math.abs(out.surface.aspect - 3840 / 1080) < 1e-9);
  // 480 px from the left, 192 px wide: half the fractions on a paper twice as wide; the height is unchanged.
  assert.ok(Math.abs(o.x - 0.125) < 1e-9 && Math.abs(o.w - 0.05) < 1e-9 && o.y === 0.5 && o.h === 0.2);
  assert.equal(o.width, 2); // a stroke is a share of the paper's width, which doubled
  assert.equal(sketchError(asBody(out), []), null);
  assert.match(sketchError(asBody({ ...b, surface: { kind: "blank", aspect: 1, color: null, width: 5 } }), [])!, /pixels wide/);
});

test("a stencil keeps its drawing as path data, and nothing else does (#553)", () => {
  const err = (o: Record<string, unknown>) => drawObjectError(obj(o), new Set(), new Set());
  assert.equal(err({ kind: "stencil", icon: "car", path: "M5 17a2 2 0 1 0 4 0m-.5 1.5e", solid: undefined })?.includes("path data"), true);
  assert.equal(err({ kind: "stencil", icon: "car", path: "M5 17a2 2 0 1 0 4 0m-.5 1.5z", solid: "M1,2h+3" }), null);
  assert.equal(err({ kind: "stencil", icon: "car" }), null);
  for (const path of ["", "5 17", 'M0 0"/><script>', "M0 0" + "h1".repeat(3000), 5]) assert.match(err({ kind: "stencil", path })!, /path data/);
  assert.match(err({ kind: "rect", path: "M0 0h1" })!, /only a stencil/);
});

test("a text has a size, and lines that are its text wrapped (#571)", () => {
  const err = (o: Record<string, unknown>) => drawObjectError(obj(o), new Set(), new Set());
  assert.equal(err({ kind: "text", text: "one two", size: 25 }), null);
  assert.equal(err({ kind: "text", text: "one two", size: 25, lines: ["one", "two"], fill: "#000000" }), null);
  assert.match(err({ kind: "text", text: "one two", lines: ["one"] })!, /lines are its text/);
  assert.match(err({ kind: "text", text: "a", size: 0 })!, /size/);
  assert.match(err({ kind: "rect", size: 25 })!, /only a text/);
  // Its lines from the top, each on its baseline; its box as high as they need, whatever is stored.
  const d = textDrawing({ x: 0.1, y: 0.1, w: 0.2, text: "a\nb", size: 10 }, 1000, 500);
  assert.deepEqual([d.x, d.y, d.w, d.h, d.size, d.lines.map((l) => l.text)], [100, 50, 200, 30, 10, ["a", "b"]]);
  assert.ok(d.lines[0].x === 102.5 && Math.abs(d.lines[1].y - d.lines[0].y - 12.5) < 1e-9);
  // On a paper twice as wide its letters keep their size in pixels.
  const b = { ...emptySketch(16 / 9), objects: [obj({ kind: "text", text: "a", size: 20 })] } as unknown as SketchBody;
  assert.equal(resizePaper(b, 3840, 1080).objects[0].size, 10);
});
