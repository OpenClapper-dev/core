import { test } from "node:test";
import assert from "node:assert/strict";
import { BOARD_REACH, boardError, boardRefs, emptyBoard, FILE_SIDE, fileLayout, fitFile, forgetFiles, placedFiles, placedSize, PLACEABLE, remapBoard, type BoardBody } from "./board.ts";
import { checkFile, fileType, type Body } from "./files.ts";
import "./types.ts";

const P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", Q = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c";
const obj = (more: Record<string, unknown> = {}) => ({ id: "o1", kind: "rect", name: "Box", x: 0.1, y: 0.1, w: 0.2, h: 0.2, stroke: 1, width: 2, opacity: 1, visible: true, locked: false, ...more });
const placed = (id: string, file: string | null, more: Record<string, unknown> = {}) => obj({ id, kind: "file", name: "", file, ...more });
const board = (objects: unknown[], more: Record<string, unknown> = {}) => ({ ...emptyBoard(), objects, ...more }) as unknown as Record<string, unknown>;
const err = (objects: unknown[], more: Record<string, unknown> = {}) => { const b = board(objects, more); return boardError(b, boardRefs(b as unknown as BoardBody)); };

test("a new board is empty and valid, and is edited under a lock with a picture of its own", () => {
  const t = fileType("board")!;
  assert.ok(checkFile(t, t.empty(), t.version, []).ok);
  assert.ok(t.lockable && t.rendered);
});

test("a board has no edges: objects lie far out, but not endlessly", () => {
  assert.equal(err([obj({ x: -900.5, y: 740, w: 60 })]), null);
  assert.match(err([obj({ x: BOARD_REACH + 1 })])!, /box/);
});

test("its surface is a colour or none, and a grid", () => {
  assert.equal(err([], { surface: { color: "#112233", grid: 50, gridColor: 3 } }), null);
  assert.match(err([], { surface: { color: null, grid: 2 } })!, /cells/);
  assert.match(err([], { surface: { color: null, aspect: 1 } })!, /surface/);
  assert.match(err([], { comments: [] })!, /no "comments"/);
});

test("a file is placed by its id, several times too; the references name each once, from the bottom up", () => {
  const objects = [placed("a", Q), obj(), placed("b", P), placed("c", Q), placed("d", null)];
  assert.equal(err(objects), null);
  assert.deepEqual(placedFiles(objects as never), [Q, P]);
  assert.match(boardError(board(objects), [{ kind: "placed", to: P }, { kind: "placed", to: Q }])!, /references/);
  assert.match(boardError(board(objects), [])!, /references/);
  assert.match(err([placed("a", "harbour")])!, /names a file/);
  assert.match(err([obj({ file: P })])!, /names a file/);
});

test("a placed photo is shown through a frame, cut to it or outlined", () => {
  assert.equal(err([placed("a", P, { through: { frame: "taken", as: "crop" } })]), null);
  assert.match(err([placed("a", P, { through: { frame: "f1", as: "mask" } })])!, /through a frame/);
  assert.match(err([obj({ through: { frame: "f1", as: "crop" } })])!, /through a frame/);
});

test("no board on a board, and only what has a picture", () => {
  assert.ok(["photo", "shot", "set", "location", "sketch"].every((t) => PLACEABLE.includes(t)));
  assert.ok(!PLACEABLE.includes("board") && !PLACEABLE.includes("collection"));
});

test("a copy shows the copies; a file gone for good leaves its place, empty", () => {
  const b = board([placed("a", P), obj({ id: "r" }), placed("b", Q)]);
  assert.deepEqual((remapBoard(b, new Map([[P, Q]])).objects as { file?: string }[]).map((o) => o.file), [Q, undefined, Q]);
  const left = forgetFiles(b, new Set([P]));
  assert.deepEqual((left.objects as { file?: string | null }[]).map((o) => o.file), [null, undefined, Q]);
  assert.equal(boardError(left, boardRefs(left as unknown as BoardBody)), null);
  assert.equal(fileType("board")!.forget!(b as Body, new Set()).objects instanceof Array, true);
});

test("a placed file keeps its picture's ratio inside its frame at every size", () => {
  for (const [w, a] of [[320, 4 / 3], [0.2, 0.75], [7, 2.39]]) {
    const l = fileLayout(w, a);
    assert.ok(Math.abs(l.picture.w / l.picture.h - a) < 1e-9);
    assert.ok(Math.abs(l.bar + l.picture.h + l.edge - l.h) < 1e-9);
    // Twice as wide is twice as large in everything, so scaling it in proportion is right.
    assert.ok(Math.abs(fileLayout(2 * w, a).h - 2 * l.h) < 1e-9 && Math.abs(fileLayout(2 * w, a).bar - 2 * l.bar) < 1e-9);
  }
  assert.equal(placedSize(4 / 3).w * 1000, FILE_SIDE);
  assert.ok(placedSize(0.75).w * 1000 === FILE_SIDE * 0.75);
  const o = { w: 0.32, h: 1 };
  assert.equal(fitFile(o, 2).h, fileLayout(0.32, 2).h);
  const fits = fitFile(o, 2);
  assert.equal(fitFile(fits, 2), fits);
});
