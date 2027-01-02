import { test } from "node:test";
import assert from "node:assert/strict";
import { afterContent, applyContent, contentFiles, contentFolders, contentMisfit, contentOpsError, contentOwner, contentPath, contentPlaces, contentRows, contentTakes, contentText, folderMisfit, holdsContent, keepFolders, undoContent, type ContentFile, type ContentOp } from "./content.ts";
import "./types.ts";

// A prop with two photos, one in a folder, one in a folder of that; a shot with a progression; a board with a pasted picture.
const id = (n: number) => `0b8e5e3e-6f3a-4c1e-9a2b-${String(n).padStart(12, "0")}`;
const [P1, P2, P3, PROP, IDEAS, SHAPES, FINAL, SHOT, PROG, SKETCH, BOARD, PASTED, OTHER, NEW] = Array.from({ length: 14 }, (_, i) => id(i + 1));
const refs = (...to: string[]) => to.map((t) => ({ kind: "content", to: t }));
const FILES: ContentFile[] = [
  { id: P1, type: "photo" }, { id: P2, type: "photo" }, { id: P3, type: "photo" },
  { id: PROP, type: "prop", refs: refs(IDEAS, P1, FINAL) },
  { id: IDEAS, type: "content-folder", name: "Ideas", internal_of: PROP, refs: refs(SHAPES, P1) },
  { id: SHAPES, type: "content-folder", name: "Shapes", internal_of: IDEAS, refs: refs(P2) },
  { id: FINAL, type: "content-folder", name: "Final", internal_of: PROP, refs: [] },
  { id: SHOT, type: "shot", refs: refs(PROG, P1) }, { id: PROG, type: "progression", internal_of: SHOT, refs: [] }, { id: SKETCH, type: "sketch", internal_of: SHOT },
  { id: BOARD, type: "board" }, { id: PASTED, type: "photo", internal_of: BOARD }, { id: OTHER, type: "prop" },
];
const get = (files = FILES) => { const m = new Map(files.map((f) => [f.id, f])); return (x: string) => m.get(x); };
const G = get();
const run = (...ops: ContentOp[]) => { const r = applyContent(ops, G); assert.ok(r.ok, r.ok ? "" : r.error); return r.change; };
const no = (...ops: ContentOp[]) => { const r = applyContent(ops, G); assert.ok(!r.ok); return r.error; };

test("the content as rows, and what is read from it", () => {
  const rows = contentRows(G(PROP)!, G);
  assert.deepEqual(rows.map((r) => [r.id, r.depth, r.holder, r.at]), [[IDEAS, 0, PROP, 0], [SHAPES, 1, IDEAS, 0], [P2, 2, SHAPES, 0], [P1, 1, IDEAS, 1], [P1, 0, PROP, 1], [FINAL, 0, PROP, 2]]);
  assert.deepEqual(contentRows(G(PROP)!, G, new Set([IDEAS])).map((r) => r.id), [IDEAS, P1, FINAL]);
  assert.deepEqual(contentFiles(G(PROP)!, G), [P2, P1]);
  assert.deepEqual(contentFolders(G(PROP)!, G).map((f) => f.id), [IDEAS, SHAPES, FINAL]);
  assert.deepEqual(contentPlaces(G(PROP)!, P1, G).map((f) => f.id), [IDEAS, PROP]);
  assert.equal(contentOwner(G(SHAPES), G)?.id, PROP);
  assert.deepEqual(contentPath(G(SHAPES), G).map((f) => f.id), [IDEAS, SHAPES]);
  assert.equal(contentText(G(PROP)!, G), "2 folders · 1 file");
  assert.equal(contentText(G(FINAL)!, G), "Empty");
  const binned = get(FILES.map((f) => (f.id === IDEAS ? { ...f, deleted_at: "x" } : f)));
  assert.deepEqual(contentRows(binned(PROP)!, binned).map((r) => r.id), [P1, FINAL], "a folder in the bin has no row");
  assert.equal(contentOwner(binned(SHAPES), binned), undefined);
});

test("scenes and what a breakdown makes have a content; what is taken follows from the file, not the folder", () => {
  assert.ok(["scene", "prop", "character", "dressing", "person", "set", "content-folder"].every(holdsContent) && !holdsContent("photo"));
  assert.ok(contentTakes("prop").includes("board") && !contentTakes("prop").includes("content-folder") && !contentTakes("prop").includes("folder"));
  assert.equal(contentMisfit(G(SHAPES)!, { id: BOARD, type: "board" }, G), null);
  const inShot = get([...FILES, { id: NEW, type: "content-folder", internal_of: SHOT, refs: [] }]);
  assert.equal(contentMisfit(inShot(NEW)!, { id: BOARD, type: "board" }, inShot), "type");
  assert.equal(contentMisfit(inShot(NEW)!, inShot(SKETCH)!, inShot), null, "the shot's own sketch");
  assert.equal(contentMisfit(G(PROP)!, G(SKETCH)!, G), "internal");
  assert.equal(contentMisfit(G(PROP)!, G(PASTED)!, G), null, "a picture pasted onto a board");
  assert.equal(contentMisfit(G(SHAPES)!, G(PROP)!, G), "self");
});

test("files are added once, taken out and moved; what is gone is passed over", () => {
  assert.deepEqual([...run({ op: "add", to: IDEAS, files: [P1, P3], before: P1 }).lists], [[IDEAS, [SHAPES, P3, P1]]]);
  assert.deepEqual([...run({ op: "add", to: IDEAS, files: [P1] }).lists], [], "there already");
  assert.deepEqual([...run({ op: "add", to: IDEAS, files: [P3], before: P2 }).lists], [[IDEAS, [SHAPES, P1, P3]]], "what it was to stand before is not there");
  assert.deepEqual([...run({ op: "remove", from: IDEAS, files: [P1, SHAPES, P3] }).lists], [[IDEAS, [SHAPES]]], "a folder is deleted, not removed");
  assert.deepEqual([...run({ op: "move", from: SHAPES, to: PROP, files: [P2], before: P1 }).lists], [[SHAPES, []], [PROP, [IDEAS, P2, P1, FINAL]]]);
  assert.deepEqual([...run({ op: "move", from: IDEAS, to: PROP, files: [P1] }).lists], [[IDEAS, [SHAPES]]], "it is there already: one place less");
  assert.deepEqual([...run({ op: "move", from: FINAL, to: PROP, files: [P3] }).lists], [], "somebody took it out");
  assert.deepEqual([...run({ op: "move", from: PROP, to: PROP, files: [FINAL], before: IDEAS }).lists], [[PROP, [FINAL, IDEAS, P1]]], "another place in the same list");
  assert.deepEqual([...run({ op: "remove", from: NEW, files: [P1] }).lists], []);
  assert.match(no({ op: "add", to: NEW, files: [P1] }), /gone/);
  assert.match(no({ op: "add", to: SHOT, files: [BOARD] }), /a shot does not take a board/);
  assert.match(no({ op: "add", to: PROP, files: [PROG] }), /progression/);
  const inShot = get([...FILES.filter((f) => f.id !== SHOT), { id: SHOT, type: "shot", refs: refs(P1) }]), r = applyContent([{ op: "add", to: SHOT, files: [PROG] }], inShot);
  assert.deepEqual(r.ok && [...r.change.lists], [[SHOT, [P1, PROG]]], "into its own shot it goes");
});

test("folders are made, moved with what is in them, and never into themselves or too deep", () => {
  const made = run({ op: "folder", to: IDEAS, id: NEW, name: " Light ", before: SHAPES }, { op: "add", to: NEW, files: [P3] });
  assert.deepEqual([made.made, [...made.lists]], [[{ id: NEW, name: "Light", in: IDEAS }], [[IDEAS, [NEW, SHAPES, P1]], [NEW, [P3]]]]);
  assert.deepEqual(run({ op: "folder", to: PROP, id: SHAPES, name: "Again" }).made, [], "sent twice it is made once");
  const moved = run({ op: "move", from: IDEAS, to: FINAL, files: [SHAPES] });
  assert.deepEqual([[...moved.moved], [...moved.lists]], [[[SHAPES, FINAL]], [[IDEAS, [P1]], [FINAL, [SHAPES]]]]);
  assert.deepEqual([...run({ op: "move", from: PROP, to: OTHER, files: [IDEAS] }).moved], [[IDEAS, OTHER]], "to another prop, folders in it and all");
  assert.match(no({ op: "move", from: PROP, to: SHAPES, files: [IDEAS] }), /inside itself/);
  let deep = [...FILES], at = PROP;
  for (let n = 0; n < 8; n++) { const x = id(100 + n); deep = [...deep.filter((f) => f.id !== at), { ...deep.find((f) => f.id === at)!, refs: refs(x) }, { id: x, type: "content-folder", internal_of: at, refs: [] }]; at = x; }
  const g = get(deep);
  assert.match(folderMisfit(g(at)!, null, g)!, /at most 8 deep/);
  assert.equal(folderMisfit(g(id(106))!, null, g), null);
  const boards = get([...FILES.filter((f) => f.id !== FINAL), { id: FINAL, type: "content-folder", internal_of: PROP, refs: refs(BOARD) }]);
  assert.match(folderMisfit(boards(SHOT)!, boards(FINAL), boards)!, /a shot does not take a board/);
});

test("an order made without a connection comes together with what changed meanwhile", () => {
  // I put P3 first and took P1 out, from a list that had no folder “Final” yet.
  assert.deepEqual([...run({ op: "order", of: PROP, was: [IDEAS, P1], list: [P3, IDEAS] }).lists], [[PROP, [P3, IDEAS, FINAL]]]);
  assert.deepEqual([...run({ op: "order", of: PROP, was: [IDEAS, P1, FINAL], list: [P1, FINAL] }).lists], [], "a folder left out stays");
  assert.deepEqual([...run({ op: "order", of: IDEAS, was: [SHAPES, P1], list: [FINAL, SHAPES, P1] }).lists], [], "a folder that lies elsewhere does not come in");
  assert.deepEqual(keepFolders(["a", "F", "b"], ["b", "a"], (x) => x === "F"), ["b", "a", "F"]);
});

test("a client shows the same before the server has answered", () => {
  const after = afterContent([{ op: "folder", to: PROP, id: NEW, name: "New", before: IDEAS }, { op: "move", from: IDEAS, to: NEW, files: [SHAPES, P1] }], G, (x, name, inside) => ({ id: x, type: "content-folder", name, internal_of: inside, refs: [] }));
  const g = (x: string) => after.get(x) ?? G(x);
  assert.deepEqual(contentRows(g(PROP)!, g).map((r) => [r.id, r.depth]), [[NEW, 0], [SHAPES, 1], [P2, 2], [P1, 1], [IDEAS, 0], [P1, 0], [FINAL, 0]]);
});

test("what was changed is taken back, and what somebody else did meanwhile stays", () => {
  const ops: ContentOp[] = [{ op: "move", from: PROP, to: FINAL, files: [IDEAS, P1] }, { op: "add", to: PROP, files: [P3] }], make = (x: string, name: string, inside: string) => ({ id: x, type: "content-folder", name, internal_of: inside, refs: [] });
  const after = afterContent([...ops, { op: "add", to: PROP, files: [BOARD] }], G, make), g = (x: string) => after.get(x) ?? G(x), back = afterContent(undoContent(ops, G), g, make), h = (x: string) => back.get(x) ?? g(x);
  assert.deepEqual(contentRows(h(PROP)!, h).filter((r) => r.depth === 0).map((r) => r.id).sort(), [IDEAS, P1, FINAL, BOARD].sort());
  assert.deepEqual([h(FINAL)!.refs!.length, h(IDEAS)!.internal_of], [0, PROP]);
});

test("changes are checked by their shape", () => {
  assert.equal(contentOpsError([{ op: "add", to: PROP, files: [P1] }, { op: "folder", to: PROP, id: NEW, name: "x" }]), null);
  for (const bad of [[], "x", [{ op: "add", to: PROP }], [{ op: "go" }], [{ op: "folder", to: PROP, id: NEW, name: " " }], [{ op: "add", to: PROP, files: [P1], before: "x" }], [null]]) assert.ok(contentOpsError(bad));
});
