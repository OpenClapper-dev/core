import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { GLYPHS, glyphPaths, TABLER_VERSION } from "@openclapper/design/glyphs";
import { canvasObjectError, STENCILS_KEPT } from "@openclapper/model";
import { placedStencil } from "./make.ts";
import { COMMON_STENCILS, matchedTag, searchStencils, stencilOf, swapped, usedLast, type Stencil, type StencilRow } from "./stencils.ts";
import { toEdit, toStore } from "./units.ts";

const file = JSON.parse(readFileSync(new URL("./stencil-set.json", import.meta.url), "utf8")) as { tabler: string; stencils: StencilRow[] };
const set = file.stencils.map(stencilOf), byName = new Map(set.map((s) => [s.name, s]));
const paper = { w: 1600, h: 900 }, put = (s: Stencil) => placedStencil(s, [0.5, 0.5], paper, { id: "s", stroke: 0, width: 3 });
const s = (name: string, tags = ""): Stencil => ({ name, tags, path: "M0 0h1" });

test("the set is the one the design system's glyphs come from; every drawing may be stored", () => {
  assert.equal(file.tabler, TABLER_VERSION);
  assert.equal(byName.size, file.stencils.length);
  for (const x of set) assert.equal(canvasObjectError(toStore(put(x)), new Set(), new Set()), null, x.name);
});

test("the common row is in the set, and so is everything that could be placed before it", () => {
  assert.equal(COMMON_STENCILS.length, 20);
  for (const n of COMMON_STENCILS) assert.ok(byName.has(n), n);
  const before = ["camera", "video", "light-fixture", "bulb", "sun", "moon", "user", "users", "flag", "microphone", "drone", "slate", "practical", "battery", "plug", "antenna", "pin", "building", "trees", "mountain", "wind", "cloud", "umbrella", "star", "lock", "eye"] as const;
  const now: Record<string, string> = { practical: "bulb", pin: "map-pin" };
  for (const n of before) assert.equal(byName.get(now[n] ?? n)?.path, glyphPaths(GLYPHS[n][1]).path, n);
});

test("a search puts the name itself first, then its parts, then anywhere in it, then only its tags", () => {
  const list = [s("scar", "wound"), s("bus", "car vehicle"), s("car-crane"), s("car"), s("tree", "wood")];
  assert.deepEqual(searchStencils(list, "Car ").map((x) => x.name), ["car", "car-crane", "scar", "bus"]);
  assert.deepEqual(searchStencils(list, "zebra"), []);
  assert.equal(searchStencils(list, "  "), list);
  assert.equal(searchStencils(set, "traffic lights")[0].name, "traffic-lights");
  assert.equal(searchStencils(set, "traffic-lights")[0].name, "traffic-lights");
  assert.equal(matchedTag(list[1], "car"), "car");
  assert.equal(matchedTag(list[3], "car"), null);
});

test("the ones used last: the newest in front, each once, no more than an account keeps", () => {
  assert.deepEqual(usedLast(["a", "b", "c"], "c"), ["c", "a", "b"]);
  assert.equal(usedLast(Array.from({ length: STENCILS_KEPT }, (_, i) => `x${i}`), "new").length, STENCILS_KEPT);
});

test("a placed stencil keeps its drawing; another drawing leaves the rest and a name of its own", () => {
  const a = { ...put(byName.get("car")!), rot: 30 }, dice = byName.get("dice-1")!, b = toStore(swapped(a, dice));
  assert.equal(a.path, byName.get("car")!.path);
  assert.ok(b.solid);
  assert.deepEqual([b.x, b.y, b.w, b.h, b.rot, b.stroke, b.icon, b.name], [a.x, a.y, a.w, a.h, 30, a.stroke, "dice-1", "Stencil: dice-1"].map((v, i) => (i < 4 ? Number((v as number).toFixed(6)) : v)));
  assert.ok(!("solid" in toStore(swapped(toEdit(b), byName.get("car")!))));
  assert.equal(swapped({ ...a, name: "Van" }, dice).name, "Van");
});

test("a stencil from before that has only a name gets the glyph's drawing", () => {
  const { path: _p, ...old } = toStore(put(s("slate")));
  assert.equal(toEdit(old).path, byName.get("slate")!.path);
  assert.ok(toEdit({ ...old, icon: "gone" }).path);
});
