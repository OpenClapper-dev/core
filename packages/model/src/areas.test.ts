import { test } from "node:test";
import assert from "node:assert/strict";
import { areaPlace, areaProblem, boardLinks, carriedBy, changesOf, firstLink, growArea, isLinked, linksFor, misfitOf, placesIn, planDrop, roomIn, type AreaObject, type LinkFile, type LinkWorld } from "./areas.ts";
import { contentTakes } from "./content.ts";
import { boardError, boardRefs, emptyBoard, forgetFiles, remapBoard, type BoardBody } from "./board.ts";
import type { AreaLink } from "./objects.ts";
import type { Named, PropertyDef } from "./properties.ts";
import "./types.ts";

// ---------- A small project ----------

const def = (id: string, d: Partial<PropertyDef>, ...types: string[]): Named => ({ id, name: id, def: { field: "text", order: 0, attached: types.map((type) => ({ type })), ...d } });
const DEFS = [
  def("set", { field: "reference", targets: ["set"] }, "shot"),
  def("places", { field: "reference", targets: ["location"], many: true }, "set"),
  def("status", { field: "choice", options: [{ id: "ok", label: "Approved", color: 3 }, { id: "no", label: "Archived", color: 1 }] }, "photo", "shot"),
  def("done", { field: "yesno" }, "shot"),
  { ...def("off", { field: "yesno" }), def: { field: "yesno", order: 0, attached: [{ type: "photo", hidden: true }] } as PropertyDef },
];
const file = (id: string, type: string, more: Partial<LinkFile> = {}): LinkFile => ({ id, type, ...more });
const refs = (kind: string, ...to: string[]) => to.map((t) => ({ kind, to: t }));
const world = (...files: LinkFile[]): LinkWorld => ({ defs: DEFS, files: new Map(files.map((f) => [f.id, f])) });
const FILES = [
  file("p1", "photo"), file("p2", "photo"), file("p3", "photo"), file("p4", "photo"), file("p5", "photo"),
  file("prog", "progression", { internal_of: "s1", refs: refs("clip", "p2") }), file("draft", "sketch", { internal_of: "s1", refs: refs("base", "p3") }),
  file("s1", "shot", { refs: refs("content", "p1", "p2", "p3", "p4", "prog", "draft"), values: { set: ["quay"] } }), file("s2", "shot"),
  file("quay", "set"), file("hall", "set"), file("harbour", "location"), file("pasted", "photo", { internal_of: "board" }),
];
const W = world(...FILES);

const at = (id: string, kind: AreaObject["kind"], x: number, y: number, w: number, h: number, more: Partial<AreaObject> = {}): AreaObject => ({ id, kind, x, y, w, h, visible: true, ...more });
const area = (id: string, link: AreaLink | undefined, x: number, y: number, w = 1, h = 1, more: Partial<AreaObject> = {}) => at(id, "area", x, y, w, h, { ...(link ? { link } : {}), ...more });
const put = (id: string, f: string, x: number, y: number, more: Partial<AreaObject> = {}) => at(id, "file", x, y, 0.2, 0.2, { file: f, ...more });
const content = (f: string): AreaLink => ({ kind: "content", file: f }), inSet = (f: string): AreaLink => ({ kind: "file", property: "set", file: f }), status = (value: string): AreaLink => ({ kind: "value", property: "status", value });
/** One object dropped somewhere else. */
const drop = (objs: AreaObject[], id: string, x: number, y: number, w = W) => planDrop(objs, objs.map((o) => (o.id === id ? { ...o, x, y } : o)), [id], [], w);

// ---------- What lies where ----------

test("in is the middle of the object, in a turned area too; every area counts, the smallest first", () => {
  const objs = [area("big", undefined, 0, 0, 4, 4), area("small", undefined, 1, 1), put("in", "p1", 1.85, 1.85), put("out", "p2", 1.95, 1.95)];
  const { areasOf } = placesIn(objs), of = (i: number) => areasOf(objs[i]).map((a) => a.id);
  assert.deepEqual(of(2), ["small", "big"], "it hangs over the edge, its middle is in");
  assert.deepEqual(of(3), ["big"]);
  assert.deepEqual(of(1), ["big"]);
  assert.deepEqual(of(0), [], "what is around an area does not lie in it, though its middle is there");
  const turned = [area("a", undefined, 0, 0, 2, 0.4, { rot: 90 }), put("above", "p1", 0.9, -0.8), put("beside", "p2", 1.6, 0.1)];
  assert.deepEqual(placesIn(turned).areasOf(turned[1]).length, 1);
  assert.deepEqual(placesIn(turned).areasOf(turned[2]).length, 0);
  const hidden = [area("a", undefined, 0, 0, 1, 1, { visible: false }), put("x", "p1", 0.4, 0.4)];
  assert.deepEqual(placesIn(hidden).areasOf(hidden[1]), []);
});

test("a group lies in an area as one object; inside the area's own group each counts", () => {
  const objs = [area("a", undefined, 0, 0), put("k1", "p1", 0.7, 0.4, { group: "g" }), put("k2", "p2", 1.5, 0.4, { group: "g" }), at("g", "group", 0, 0, 0, 0)];
  assert.deepEqual(placesIn(objs).areasOf(objs[1]), []);
  const own = [area("a", undefined, 0, 0, 1, 1, { group: "g" }), put("k1", "p1", 0.7, 0.4, { group: "g" }), put("k2", "p2", 1.5, 0.4, { group: "g" }), at("g", "group", 0, 0, 0, 0)];
  assert.deepEqual(own.slice(1, 3).map((o) => placesIn(own).areasOf(o).length), [1, 0]);
});

test("a moved area takes along what lies in it, areas and what lies in those too, but not its surroundings", () => {
  const objs = [at("backdrop", "rect", -1, -1, 5, 5), area("big", undefined, 0, 0, 3, 3), area("small", undefined, 1, 1), put("p", "p1", 1.2, 1.2), at("note", "text", 0.2, 0.2, 0.1, 0.1), put("far", "p2", 5, 5)];
  assert.deepEqual(carriedBy(objs, ["big"]).sort(), ["note", "p", "small"]);
  assert.deepEqual(carriedBy(objs, ["small"]), ["p"]);
  assert.deepEqual(carriedBy(objs, ["p"]), []);
  assert.deepEqual(carriedBy(objs, ["big", "p"]).sort(), ["note", "small"], "what is moved anyway is not named again");
});

test("a new area goes under what it is drawn around and over the area it lies in", () => {
  const objs = [put("p", "p1", 1.2, 1.2), area("big", undefined, 0, 0, 4, 4), put("q", "p2", 1.5, 1.5)];
  assert.equal(areaPlace(objs, area("new", undefined, 1, 1)), 2);
  assert.equal(areaPlace(objs, area("new", undefined, -1, -1, 9, 9)), 0);
});

// ---------- What an area can do ----------

test("what an area does for a file follows from its type and the project's properties", () => {
  const all = (id: string) => linksFor(W.files.get(id)!, DEFS);
  assert.deepEqual(all("s1"), [content("s1")]);
  assert.deepEqual(all("quay"), [content("quay"), inSet("quay")]);
  assert.deepEqual(all("p1"), []);
  assert.deepEqual(firstLink(W.files.get("s1")!, DEFS), content("s1"));
  assert.deepEqual(firstLink(W.files.get("quay")!, DEFS), inSet("quay"), "a set sets the shots' Set");
  assert.deepEqual(firstLink(W.files.get("quay")!, []), content("quay"), "without such a property it gathers content");
  assert.equal(firstLink(W.files.get("p1")!, DEFS), null);
  assert.ok(contentTakes("shot").join() === "photo,sketch" && contentTakes("set").includes("shot") && !contentTakes("set").includes("folder") && !contentTakes("photo").length);
});

test("an area whose file, property or value is gone does nothing", () => {
  assert.equal(areaProblem(content("s1"), W), null);
  assert.equal(areaProblem(content("gone"), W), "file");
  assert.equal(areaProblem({ kind: "content", file: null }, W), "file");
  assert.equal(areaProblem(content("p1"), W), "file");
  assert.equal(areaProblem({ kind: "file", property: "gone", file: "quay" }, W), "property");
  assert.equal(areaProblem({ kind: "file", property: "set", file: "harbour" }, W), "property", "the property refers to sets only");
  assert.equal(areaProblem(status("ok"), W), null);
  assert.equal(areaProblem(status("gone"), W), "value");
  assert.deepEqual(drop([area("a", content("gone"), 0, 0), put("x", "p5", 5, 5)], "x", 0.4, 0.4).edits, []);
});

test("what an area does not take", () => {
  const no = (l: AreaLink, id: string) => misfitOf(l, W.files.get(id)!, W);
  assert.equal(no(content("s1"), "p5"), null);
  assert.equal(no(content("s1"), "quay"), "type");
  assert.equal(no(content("s1"), "s1"), "self");
  assert.equal(no(content("s2"), "pasted"), "internal");
  assert.equal(no(content("s1"), "draft"), null, "its own internal sketch");
  assert.equal(no(status("ok"), "pasted"), null, "a value is the file's own, wherever it lives");
  assert.equal(no(inSet("quay"), "p1"), "property");
  assert.equal(no({ kind: "value", property: "off", value: true }, "p1"), "property", "hidden on photos");
  const station = def("station", { field: "choice", options: [{ id: "u1", label: "U1", color: 0 }], dependsOn: { property: "status", map: { ok: ["u1"] } } }, "photo");
  const w = { defs: [...DEFS, station], files: new Map([["a", file("a", "photo", { values: { status: "ok" } })], ["b", file("b", "photo")]]) }, l: AreaLink = { kind: "value", property: "station", value: "u1" };
  assert.deepEqual(["a", "b"].map((id) => misfitOf(l, w.files.get(id)!, w)), [null, "depends"]);
});

// ---------- What a drop changes ----------

test("dropped in it is linked, dragged out it is not; staying in changes nothing", () => {
  const objs = [area("a", content("s1"), 0, 0), put("in", "p4", 0.2, 0.2), put("new", "p5", 5, 5)];
  assert.deepEqual(drop(objs, "new", 0.5, 0.5).edits, [{ link: content("s1"), file: "p5", on: true }]);
  assert.deepEqual(drop(objs, "in", 5, 5).edits, [{ link: content("s1"), file: "p4", on: false }]);
  assert.deepEqual(drop(objs, "in", 0.5, 0.5).edits, []);
  const unlinked = [area("a", content("s2"), 0, 0), put("in", "p4", 0.2, 0.2)];
  assert.deepEqual(drop(unlinked, "in", 0.5, 0.5).edits, [], "one that is not linked is not linked by a nudge");
  assert.deepEqual(drop(unlinked, "in", 5, 5).edits, []);
  assert.deepEqual(planDrop([objs[0]], [objs[0], put("fresh", "p5", 0.3, 0.3)], ["fresh"], [], W).edits, [{ link: content("s1"), file: "p5", on: true }], "a new object");
});

test("every area an object lands in counts, and an area counts as the file it stands for", () => {
  const objs = [area("x", inSet("quay"), 0, 0, 4, 4), area("s", content("s2"), 1, 1), put("p", "p5", 9, 9), area("t", content("s2"), 7, 7)];
  const p = drop(objs, "p", 1.4, 1.4);
  assert.deepEqual([p.edits, p.misfits], [[{ link: content("s2"), file: "p5", on: true }], []], "the shot takes it, so nobody says that photos have no Set");
  assert.deepEqual(drop(objs, "t", 2.5, 2.5).edits, [{ link: inSet("quay"), file: "s2", on: true }]);
  const status2 = [area("x", status("ok"), 0, 0, 4, 4), area("s", content("s2"), 1, 1), put("p", "p5", 9, 9)];
  assert.equal(drop(status2, "p", 1.4, 1.4).edits.length, 2);
});

test("of two values for one property the inner area's counts; from one into the other is one change", () => {
  const w = world(...FILES.map((f) => (f.id === "p5" ? { ...f, values: { status: "ok" } } : f)));
  const nested = [area("o", status("ok"), 0, 0, 4, 4), area("i", status("no"), 1, 1), put("p", "p5", 9, 9)];
  assert.deepEqual(drop(nested, "p", 1.4, 1.4).edits, [{ link: status("no"), file: "p5", on: true }]);
  const beside = [area("a", status("ok"), 0, 0), area("b", status("no"), 2, 0), put("p", "p5", 0.4, 0.4)];
  const plan = drop(beside, "p", 2.4, 0.4, w);
  assert.equal(plan.edits.length, 2);
  assert.deepEqual(changesOf(plan.edits, w), { content: [], values: [{ file: "p5", property: "status", from: "ok", to: "no" }] });
});

test("one that does not fit changes nothing, and says why; what an area carries says nothing", () => {
  const objs = [area("x", inSet("quay"), 0, 0, 4, 4), put("p", "p5", 9, 9), area("s", content("s2"), 7, 7), put("in", "p4", 7.3, 7.3)];
  assert.deepEqual(drop(objs, "p", 1, 1), { edits: [], kept: [], misfits: [{ link: inSet("quay"), file: "p5", why: "property" }] });
  const moved = objs.map((o) => (o.id === "s" || o.id === "in" ? { ...o, x: o.x - 6, y: o.y - 6 } : o));
  assert.deepEqual(planDrop(objs, moved, ["s"], ["in"], W), { edits: [{ link: inSet("quay"), file: "s2", on: true }], kept: [], misfits: [] });
});

test("what the shot still uses stays linked: a progression, the thumbnail, the photo under its sketch, what lives in it", () => {
  const objs = [area("a", content("s1"), 0, 0), ...["p1", "p2", "p3", "p4", "draft"].map((f, i) => put(`o${i}`, f, 0.1 * i, 0.4))];
  const kept = (i: number, w = W) => { const p = drop(objs, `o${i}`, 5, 5, w); return p.edits.length ? "out" : p.kept[0].kept; };
  assert.deepEqual([0, 1, 2, 3, 4].map((i) => kept(i)), ["out", { why: "progression", by: "prog" }, { why: "sketch", by: "draft" }, "out", { why: "internal" }]);
  const bare = world(...FILES.map((f) => (f.id === "prog" ? { ...f, refs: [] } : f)));
  assert.deepEqual([0, 1].map((i) => kept(i, bare)), [{ why: "thumbnail" }, "out"], "an empty progression is not what the shot is shown by");
});

test("another place of the file in the area keeps the link; both dragged out let it go once", () => {
  const objs = [area("a", content("s1"), 0, 0), put("one", "p4", 0.1, 0.4), put("two", "p4", 0.5, 0.4)];
  assert.deepEqual(drop(objs, "one", 5, 5).kept, [{ link: content("s1"), file: "p4", kept: { why: "place" } }]);
  const out = objs.map((o) => (o.kind === "file" ? { ...o, x: 5 } : o));
  assert.deepEqual(planDrop(objs, out, ["one", "two"], [], W).edits, [{ link: content("s1"), file: "p4", on: false }]);
});

test("a reference that holds several gets one more, and loses only that one", () => {
  const l: AreaLink = { kind: "file", property: "places", file: "harbour" }, w = world(file("harbour", "location"), file("quay", "set", { values: { places: ["pier"] } }));
  const on = changesOf([{ link: l, file: "quay", on: true }], w).values[0];
  assert.deepEqual(on, { file: "quay", property: "places", from: ["pier"], to: ["pier", "harbour"] });
  const had = world(file("harbour", "location"), file("quay", "set", { values: { places: ["harbour"] } }));
  assert.equal(changesOf([{ link: l, file: "quay", on: false }], had).values[0].to, null);
});

// A prop with a folder in a folder, a crate; the areas of them inside each other.
const fold = (id: string, inside: string, ...to: string[]) => file(id, "content-folder", { internal_of: inside, refs: refs("content", ...to) });
const PROPS = world(file("p1", "photo"), file("p2", "photo"), file("p3", "photo"), file("p4", "photo"), file("lantern", "prop", { refs: refs("content", "ideas", "p1") }), fold("ideas", "lantern", "shapes", "p2"), fold("shapes", "ideas", "p3"),
  file("crate", "prop"), file("board", "board"), file("pasted", "photo", { internal_of: "board" }));
const NEST = [area("L", content("lantern"), 0, 0, 4, 4), area("I", content("ideas"), 1, 1, 2, 2), area("S", content("shapes"), 1.1, 1.6), area("C", content("crate"), 6, 0, 3, 3), put("x3", "p3", 1.3, 1.8), put("x2", "p2", 2.6, 1.2), put("x1", "p1", 0.2, 0.2), put("x4", "p4", 9.5, 9.5)];
const nest = (id: string, x: number, y: number) => { const p = drop(NEST, id, x, y, PROPS); return { ...p, change: changesOf(p.edits, PROPS).content }; };

test("what lies in the area of a content folder is that folder's alone", () => {
  assert.deepEqual(nest("x4", 2.2, 1.2).change, [{ op: "add", to: "ideas", files: ["p4"] }]);
  assert.deepEqual(nest("x4", 0.3, 3).change, [{ op: "add", to: "lantern", files: ["p4"] }]);
  assert.deepEqual(nest("x3", 2.2, 1.2).change, [{ op: "move", from: "shapes", to: "ideas", files: ["p3"] }], "from a folder into the one around it");
  assert.deepEqual(nest("x3", 0.3, 3).change, [{ op: "move", from: "shapes", to: "lantern", files: ["p3"] }], "out of every folder, still in the prop");
  assert.deepEqual(nest("x3", 7, 1).change, [{ op: "move", from: "shapes", to: "crate", files: ["p3"] }]);
  assert.deepEqual(nest("x3", 9.5, 5).change, [{ op: "remove", from: "shapes", files: ["p3"] }], "out of everything");
  assert.deepEqual(nest("x1", 2.2, 1.2).change, [{ op: "move", from: "lantern", to: "ideas", files: ["p1"] }]);
  const s = boardLinks(NEST, PROPS);
  assert.deepEqual([...s.objects], [], "nothing lacks a link");
  assert.deepEqual(["L", "I", "S"].map((a) => [s.areas.get(a)!.linked, s.areas.get(a)!.notPlaced]), [[2, []], [2, []], [1, []]]);
  assert.deepEqual(boardLinks(NEST.slice(0, 1), PROPS).areas.get("L")!.notPlaced, ["ideas", "p1"], "a folder is placed as an area");
});

test("the area of a content folder is that folder: into another content it goes there, out of it nothing changes", () => {
  const move = (x: number, y: number) => { const along = carriedBy(NEST, ["I"]), p = planDrop(NEST, NEST.map((o) => (o.id === "I" || along.includes(o.id) ? { ...o, x: o.x + x, y: o.y + y } : o)), ["I"], along, PROPS); return { ...p, change: changesOf(p.edits, PROPS).content }; };
  assert.deepEqual(move(5.4, -0.5).change, [{ op: "move", from: "lantern", to: "crate", files: ["ideas"] }], "with everything in it, which is not linked besides");
  assert.deepEqual([move(5, 8).change, move(5, 8).kept], [[], []]);
  assert.deepEqual(nest("S", 2.9, 2.9).change, [{ op: "move", from: "ideas", to: "lantern", files: ["shapes"] }]);
  assert.deepEqual(planDrop(NEST, [...NEST, area("I2", content("ideas"), 7, 1, 1, 1)], ["I2"], [], PROPS).edits, [], "a second area for it moves nothing");
  const own = [area("S", content("shapes"), 0, 0, 4, 4), area("I", content("ideas"), 9, 9)];
  assert.deepEqual(drop(own, "I", 1, 1, PROPS).misfits.map((m) => m.why), ["folder"], "a folder is not put into one that lies in it");
});

test("a picture of the board is linked into a content, and a file dragged out of a content it has by a folder stays", () => {
  const objs = [area("L", content("lantern"), 0, 0, 4, 4), put("n", "pasted", 9, 9), put("x3", "p3", 1, 1)];
  assert.deepEqual(changesOf(drop(objs, "n", 1, 1, PROPS).edits, PROPS).content, [{ op: "add", to: "lantern", files: ["pasted"] }]);
  assert.deepEqual(drop(objs, "x3", 9, 9, PROPS), { edits: [], kept: [{ link: content("lantern"), file: "p3", kept: { why: "folder", by: "shapes" } }], misfits: [] });
  assert.equal(areaProblem(content("shapes"), world(fold("shapes", "gone", "p3"))), "file", "its file is gone");
  assert.deepEqual(linksFor({ id: "ideas", type: "content-folder" }, [...DEFS, def("any", { field: "reference" }, "photo")]), [content("ideas")]);
});

// ---------- The states ----------

test("not linked, linked outside its area, and not placed are read from the files", () => {
  const objs = [area("a", content("s1"), 0, 0), put("ok", "p1", 0.1, 0.4), put("no", "p5", 0.5, 0.4), put("out", "p4", 5, 5), put("again", "p1", 6, 6), put("other", "p5", 8, 8)];
  const s = boardLinks(objs, W);
  assert.deepEqual(s.areas.get("a"), { problem: null, unlinked: ["no"], linked: 1, notPlaced: ["p2", "p3", "draft"] });
  assert.deepEqual([...s.objects], [["no", { missing: [content("s1")], outside: [] }], ["out", { missing: [], outside: [content("s1")] }]]);
});

test("a set's area: its shots are found by their Set, an area of one counts as placed", () => {
  const objs = [area("x", inSet("quay"), 0, 0, 4, 4)];
  assert.deepEqual(boardLinks(objs, W).areas.get("x")!.notPlaced, ["s1"]);
  const s = boardLinks([...objs, area("s", content("s1"), 1, 1), area("t", content("s2"), 2.5, 2.5)], W);
  assert.deepEqual([s.areas.get("x")!.notPlaced, s.areas.get("x")!.linked, s.areas.get("x")!.unlinked], [[], 1, ["t"]]);
  assert.ok(isLinked(inSet("quay"), W.files.get("s1")!, W));
});

test("files placed in an area stand in rows under what is there; it grows downwards only", () => {
  const size = { w: 0.3, h: 0.2 }, r = roomIn({ x: 0, y: 0, w: 0.72, h: 0.3 }, [], [size, size, size]);
  assert.deepEqual(r.places.map((p) => [Number(p.x.toFixed(3)), Number(p.y.toFixed(3))]), [[0.024, 0.06], [0.348, 0.06], [0.024, 0.284]]);
  assert.ok(Math.abs(r.h - 0.508) < 1e-9);
  assert.equal(roomIn({ x: 0, y: 0, w: 0.2, h: 2 }, [{ x: 0, y: 1, w: 0.1, h: 0.1 }], [size]).places[0].y, 1.124);
  assert.equal(roomIn({ x: 0, y: 0, w: 0.2, h: 2 }, [], [size]).h, 2);
});

test("an area that grows pushes on what stands beside and under it, with what is in that, and the area around grows too", () => {
  const objs = [area("P", undefined, 0, 0, 3, 3), area("a", undefined, 0.1, 0.1), area("b", undefined, 1.2, 0.1), put("in", "p1", 1.4, 0.5), area("c", undefined, 0.1, 1.2), put("far", "p2", 2.5, 2.5), area("Q", undefined, 3.1, 0)];
  const at = new Map(growArea(objs, "a", { w: 1.5, h: 1 }).map((o) => [o.id, [o.x, o.y, o.w, o.h].map((n) => Number(n.toFixed(3)))]));
  assert.deepEqual(at.get("a"), [0.1, 0.1, 1.5, 1]);
  assert.deepEqual([at.get("b")![0], at.get("in")![0]], [1.624, 1.824], "its file goes with it");
  assert.deepEqual([at.get("c"), at.get("far"), at.get("P"), at.get("Q")], [[0.1, 1.2, 1, 1], [2.5, 2.5, 0.2, 0.2], [0, 0, 3, 3], [3.1, 0, 1, 1]], "nothing else moves");
  const more = new Map(growArea(objs, "a", { w: 2.95, h: 1 }).map((o) => [o.id, o]));
  assert.ok(more.get("P")!.w > 4 && more.get("Q")!.x > more.get("P")!.w, "the area around has room for both, and what stands beside that moves on");
  assert.deepEqual(growArea(objs, "a", { w: 0.5, h: 0.5 }), objs, "it never shrinks");
});

// ---------- In the body ----------

const P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", Q = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c";
const stored = (id: string, more: Record<string, unknown>) => ({ id, kind: "area", name: "Area", x: 0, y: 0, w: 1, h: 1, stroke: 0, width: 0, opacity: 1, visible: true, locked: false, ...more });
const body = (...objects: unknown[]) => ({ ...emptyBoard(), objects }) as unknown as Record<string, unknown>;
const err = (...objects: unknown[]) => { const b = body(...objects); return boardError(b, boardRefs(b as unknown as BoardBody)); };

test("an area is stored with what it does, and the board refers to the file it stands for", () => {
  assert.equal(err(stored("a", {}), stored("b", { link: { kind: "content", file: P } }), stored("c", { link: { kind: "file", property: Q, file: P } }), stored("d", { link: { kind: "value", property: Q, value: true } })), null);
  for (const link of [{ kind: "content" }, { kind: "content", file: "x" }, { kind: "file", file: P }, { kind: "value", property: Q, value: 3 }, { kind: "content", file: P, more: 1 }, "x"]) assert.match(boardError(body(stored("a", { link })), [])!, /an area adds/);
  assert.match(err(stored("a", { kind: "rect", link: { kind: "content", file: P } }))!, /only an area/);
  const placed = { ...stored("p", { kind: "file", file: P }) }, b = body(stored("a", { link: { kind: "content", file: P } }), stored("b", { link: { kind: "content", file: Q } }), placed) as unknown as BoardBody;
  assert.deepEqual(boardRefs(b), [{ kind: "placed", to: P }, { kind: "target", to: Q }], "a placed file is named once");
});

test("a copy's area stands for the copy; a file gone for good leaves the area without one", () => {
  const b = body(stored("a", { link: { kind: "content", file: P } })), link = (x: Record<string, unknown>) => (x.objects as { link: unknown }[])[0].link;
  assert.deepEqual(link(remapBoard(b, new Map([[P, Q]]))), { kind: "content", file: Q });
  const left = forgetFiles(b, new Set([P]));
  assert.deepEqual(link(left), { kind: "content", file: null });
  assert.equal(boardError(left, []), null);
});

test("a set's area counts the shots whose scene plays there, and does not change them", () => {
  const sys = (id: string, type: string, target: string): Named => ({ ...def(id, { field: "reference", targets: [target], system: id }, type) });
  const w: LinkWorld = { defs: [...DEFS, def("second", { field: "reference", targets: ["set"] }, "shot"), sys("shot.scene", "shot", "scene"), sys("scene.set", "scene", "set")], files: new Map([
    file("quay", "set"), file("hall", "set"), file("sc", "scene", { values: { "scene.set": ["quay"] } }),
    file("by", "shot", { values: { "shot.scene": ["sc"] } }), file("both", "shot", { values: { "shot.scene": ["sc"], set: ["quay"] } }),
  ].map((f) => [f.id, f])) };
  const by = w.files.get("by")!, plays: AreaLink = { kind: "file", property: "scene.set", file: "quay" };
  assert.ok(isLinked(inSet("quay"), by, w));
  assert.ok(isLinked(plays, by, w) && !misfitOf(plays, by, w), "an area for Plays in, which a shot does not carry");
  assert.ok(!isLinked({ kind: "file", property: "second", file: "quay" }, by, w), "another property that names sets is not about where it plays");
  const objs = [area("a", inSet("quay"), 0, 0), put("x", "by", 0.1, 0.4), put("y", "both", 0.6, 0.4)];
  assert.deepEqual(boardLinks(objs, w).areas.get("a"), { problem: null, unlinked: [], linked: 2, notPlaced: [] });
  assert.deepEqual(boardLinks([objs[0]], w).areas.get("a")!.notPlaced, ["by", "both"]);
  assert.deepEqual(planDrop([objs[0]], objs, ["x"], [], w), { edits: [], kept: [], misfits: [] }, "dropped in: it plays there already");
  assert.deepEqual(drop(objs, "x", 3, 3, w), { edits: [], kept: [{ link: inSet("quay"), file: "by", kept: { why: "scene", by: "sc" } }], misfits: [] });
  assert.deepEqual(drop(objs, "y", 3, 3, w).edits, [{ link: inSet("quay"), file: "both", on: false }], "a Set of its own goes");
});

test("a file that takes another one's place gets its links, and the other loses them", () => {
  const objs = [area("a", content("s1"), 0, 0), area("ok", status("ok"), 0, 0, 1.2, 1.2), put("x", "p1", 0.4, 0.4)], to = (f: string, os = objs) => planDrop(os, os.map((o) => (o.id === "x" ? { ...o, file: f } : o)), ["x"], [], W);
  const s1 = content("s1"), w = world(...FILES.map((f) => (f.id === "p4" ? { ...f, values: { status: "ok" } } : f)));
  assert.deepEqual(planDrop([...objs.slice(0, 2), put("x", "p4", 0.4, 0.4)], [...objs.slice(0, 2), put("x", "p5", 0.4, 0.4)], ["x"], [], w).edits, [
    { link: s1, file: "p4", on: false }, { link: status("ok"), file: "p4", on: false }, { link: s1, file: "p5", on: true }, { link: status("ok"), file: "p5", on: true }]);
  assert.deepEqual(to("p5", [area("a", s1, 0, 0), put("x", "p4", 0.4, 0.4), put("again", "p4", 0.7, 0.7)]).edits, [{ link: s1, file: "p5", on: true }], "it stands there a second time");
  const used = to("p5", [area("a", s1, 0, 0), put("x", "p2", 0.4, 0.4)]);
  assert.deepEqual([used.edits.length, used.kept], [1, [{ link: s1, file: "p2", kept: { why: "progression", by: "prog" } }]], "what the shot uses stays");
  assert.deepEqual(to("p5", [area("a", content("s2"), 0, 0), put("x", "p1", 0.4, 0.4)]).edits.length, 1);
  const thumb = world(file("s", "shot", { refs: refs("content", "p1") }), file("p1", "photo"), file("p2", "photo")), one = [area("a", content("s"), 0, 0), put("x", "p1", 0.4, 0.4)];
  assert.deepEqual(planDrop(one, [one[0], put("x", "p2", 0.4, 0.4)], ["x"], [], thumb), { edits: [{ link: content("s"), file: "p1", on: false }, { link: content("s"), file: "p2", on: true }], kept: [], misfits: [] }, "the thumbnail too");
  assert.equal(to("hall", [area("a", s1, 0, 0), put("x", "p4", 0.4, 0.4)]).misfits[0].why, "type", "one the area does not take is said, though the area is not new to the object");
});
