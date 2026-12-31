import assert from "node:assert/strict";
import { test } from "node:test";
import { ANY_FILE, ON_NO_TYPE, type Named, type PropertyDef } from "@openclapper/model";
import { arrange, edgesOf, linksOf, makeRoom, nodesOf, place, type NodeAt, type Shown } from "./layout.ts";

const TYPES = ["shot", "photo", "set", "location", "scene", "folder"];
let order = 0;
const def = (id: string, on: string[], more: Partial<PropertyDef> = {}): Named => ({ id, name: id, def: { field: "text", attached: on.map((type) => ({ type })), order: order++, ...more } });
const ref = (id: string, on: string[], targets: string[], many = false) => def(id, on, { field: "reference", targets, many });
const show = (more: Partial<Shown> = {}): Shown => ({ look: "compact", folded: new Set(), orphans: false, ...more });
const CAT: Named[] = [ref("Set", ["shot", "photo"], ["set"]), ref("Locations", ["set"], ["location"], true), def("Notes", ["shot"]), def("Loose", [])];
const graph = (defs: Named[], more: Partial<Shown> = {}) => { const nodes = nodesOf(defs, TYPES, show(more)); return { nodes, links: linksOf(nodes, defs), of: (t: string) => nodes.find((n) => n.type === t)! }; };
const apart = (nodes: readonly NodeAt[]) => nodes.every((a) => nodes.every((b) => a === b || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));
const at = (nodes: readonly NodeAt[]) => Object.fromEntries(nodes.map((n) => [n.type, { x: n.x, y: n.y }]));

test("a node for every type that carries a property or is referred to; the orphans only when asked, marked", () => {
  assert.deepEqual(graph(CAT).nodes.map((n) => n.type), ["shot", "photo", "set", "location"]);
  const { nodes, of } = graph(CAT, { orphans: true });
  assert.deepEqual(nodes.map((n) => n.type), [...TYPES, ON_NO_TYPE]);
  assert.deepEqual(nodes.filter((n) => n.empty).map((n) => n.type), ["location", "scene", "folder"]);
  assert.deepEqual(of(ON_NO_TYPE).rows.map((r) => r.def.id), ["Loose"]);
});

test("a reference to any type has a node of its own; a type this client does not know is drawn", () => {
  assert.deepEqual(graph([ref("See", ["shot"], [])]).nodes.map((n) => n.type), ["shot", ANY_FILE]);
  assert.deepEqual(graph([ref("See", ["shot"], ["newer"])]).nodes.map((n) => n.type), ["shot", "newer"]);
});

test("folded, a node keeps its references and counts the rest; under headings the rows stand by section, none last", () => {
  const shot = graph(CAT, { folded: new Set(["shot"]) }).of("shot");
  assert.deepEqual([shot.rows.map((r) => r.def.id), shot.more], [["Set"], 1]);
  const defs = [def("a", ["shot"]), def("b", ["shot"], { section: "Camera" }), def("c", ["shot"], { section: "Camera" })];
  assert.deepEqual(graph(defs, { look: "sections" }).of("shot").groups.map((g) => [g.heading, g.rows.map((r) => r.def.id)]), [["Camera", ["b", "c"]], ["No section", ["a"]]]);
});

test("the lighter edges: what a choice depends on, what a composed property is made from, also through a reference", () => {
  const defs = [def("line", ["shot"], { field: "choice" }), def("station", ["shot"], { field: "choice", dependsOn: { property: "line", map: {} } }), ref("Scene", ["shot"], ["scene"]), def("No", ["scene"]),
    def("ID", ["shot"], { field: "composed", pattern: [{ property: "Scene", of: "No" }, ".", { counter: "letter", groupBy: "Scene" }] })];
  const { links } = graph(defs);
  assert.deepEqual(links.filter((l) => l.kind !== "ref").map((l) => [l.kind, l.def.id, l.other!.id, l.to]), [["dep", "station", "line", "shot"], ["made", "ID", "Scene", "shot"], ["made", "ID", "No", "scene"]]);
});

test("Arrange: references point right, also around a circle, and nothing overlaps", () => {
  const { nodes, links, of } = graph([...CAT, ref("Back", ["location"], ["shot"])], { orphans: true });
  arrange(nodes, links);
  assert.ok(of("shot").x < of("set").x && of("set").x < of("location").x);
  assert.ok(apart(nodes));
});

test("what stands stays: a new type goes to a free place beside what it is linked with, and only that is answered", () => {
  const first = graph(CAT), kept = place(first.nodes, first.links, {}, "compact");
  assert.deepEqual(Object.keys(kept).sort(), ["location", "photo", "set", "shot"]);
  const next = graph([...CAT, ref("Scene", ["shot"], ["scene"])], { orphans: true }), fresh = place(next.nodes, next.links, kept, "compact");
  for (const t of ["shot", "set", "location"]) assert.deepEqual({ x: next.of(t).x, y: next.of(t).y }, kept[t]);
  // Shots grew by a row: photos, under them, make room; their kept place is not changed.
  assert.ok(next.of("photo").x === kept.photo.x && next.of("photo").y > kept.photo.y);
  assert.deepEqual(Object.keys(fresh).sort(), [ON_NO_TYPE, "folder", "scene"]);
  assert.ok(next.of("scene").x > next.of("shot").x + next.of("shot").w);
  assert.ok(apart(next.nodes));
  // What is not drawn now keeps its place: nothing new goes there.
  const taken = place(graph(CAT).nodes, [], kept, "compact");
  assert.deepEqual(taken, {});
});

test("wider rows stand further apart in the same picture", () => {
  const a = graph(CAT), kept = place(a.nodes, a.links, {}, "compact"), b = graph(CAT, { look: "typed" });
  place(b.nodes, b.links, kept, "typed");
  assert.ok(apart(b.nodes) && b.of("set").x > kept.set.x);
});

test("a node that grew moves those under it out of its way, the one under the pointer nobody", () => {
  const { nodes, of } = graph(CAT);
  for (const n of nodes) { n.x = 0; n.y = 0; }
  of("set").y = 5; of("photo").y = 500;
  makeRoom(nodes, "location");
  assert.equal(of("photo").y, 500);
  assert.equal(of("location").y, 0);
  assert.ok(apart(nodes.filter((n) => n.type !== "location")));
  assert.deepEqual(at(nodes).shot, { x: 0, y: 0 });
});

test("a reference to several types is one line that parts, one per side, or a line each; to its own type a loop", () => {
  const defs = [ref("Plays", ["photo"], ["set", "location", "shot", "photo"])], { nodes, links, of } = graph(defs);
  for (const [t, x, y] of [["photo", 0, 0], ["set", 500, -100], ["location", 500, 100], ["shot", -500, 0]] as const) { of(t).x = x; of(t).y = y; }
  const parted = edgesOf(nodes, links, false);
  assert.deepEqual(parted.map((e) => e.ends.map((t) => t.type).sort().join()).sort(), ["location,set", "photo", "shot"]);
  assert.equal(parted.find((e) => e.ends.length === 2)!.paths.length, 3);
  assert.equal(edgesOf(nodes, links, true).length, 4);
  assert.ok(parted.find((e) => e.to === "photo")!.inside);
});

test("two lines of one property that meet have one label, labels of others move apart", () => {
  const { nodes, links } = graph([ref("A", ["shot"], ["set"]), ref("B", ["shot"], ["set"])]);
  arrange(nodes, links);
  const [a, b] = edgesOf(nodes, links, false);
  assert.ok(Math.abs(a.label!.y - b.label!.y) >= 20);
});
