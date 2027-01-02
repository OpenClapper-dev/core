import assert from "node:assert/strict";
import { test } from "node:test";
import type { FileRec } from "../api.ts";
import { contentDrop } from "./drop.ts";

const refs = (...to: string[]) => to.map((t) => ({ kind: "content", to: t, data: null }));
const file = (id: string, type: string, more: Partial<FileRec> = {}) => ({ id, type, name: id, internal_of: null, deleted_at: null, refs: [], ...more }) as unknown as FileRec;
const ALL = [
  file("prop", "prop", { refs: refs("ideas", "a", "final") }), file("ideas", "content-folder", { internal_of: "prop", refs: refs("a", "b") }), file("final", "content-folder", { internal_of: "prop" }),
  file("crate", "prop"), file("shot", "shot", { refs: refs("prog") }), file("prog", "progression", { internal_of: "shot" }), file("a", "photo"), file("b", "photo"), file("c", "photo"), file("board", "board"), file("folder", "folder"),
];
const by = new Map(ALL.map((f) => [f.id, f])), get = (id: string) => by.get(id);
const drop = (into: string, ids: string[], from: [string, string][], mode: "move" | "copy" | "link", before?: string | null) => contentDrop(get, get(into)!, ids.map((x) => get(x)!), new Map(from), mode, before);

test("out of a content: plain moves the link, Ctrl copies it, Alt links it; once per folder", () => {
  const b: [string, string][] = [["b", "ideas"]];
  assert.deepEqual([drop("final", ["b"], b, "move")!.verb, drop("final", ["b"], b, "move")!.ops], ["Move to", [{ op: "move", from: "ideas", to: "final", files: ["b"], before: undefined }]]);
  assert.deepEqual([drop("final", ["b"], b, "copy")!.verb, drop("final", ["b"], b, "link")!.verb], ["Copy to", "Link in"]);
  assert.deepEqual(drop("crate", ["b"], b, "copy")!.ops, [{ op: "add", to: "crate", files: ["b"], before: undefined }]);
  assert.equal(drop("prop", ["a"], [["a", "ideas"]], "move"), null, "it is there already");
  assert.equal(drop("ideas", ["b"], b, "copy"), null, "a copy beside itself is nothing");
});

test("in its own list it goes to another place, or stays", () => {
  const b: [string, string][] = [["b", "ideas"]];
  assert.deepEqual(drop("ideas", ["b"], b, "move", "a"), { verb: "Move here", ops: [{ op: "move", from: "ideas", to: "ideas", files: ["b"], before: "a" }], copies: [], taken: [get("b")] });
  for (const before of ["b", null, undefined]) assert.equal(drop("ideas", ["b"], b, "move", before)!.verb, "Stays here");
  assert.equal(drop("prop", ["final"], [["final", "prop"]], "move", "ideas")!.verb, "Move here");
});

test("a folder is moved or copied into another content, never into itself, and not linked", () => {
  const f: [string, string][] = [["ideas", "prop"]];
  assert.deepEqual(drop("crate", ["ideas"], f, "move")!.ops, [{ op: "move", from: "prop", to: "crate", files: ["ideas"], before: undefined }]);
  assert.deepEqual([drop("crate", ["ideas"], f, "copy")!.verb, drop("crate", ["ideas"], f, "copy")!.copies.length], ["Copy to", 1]);
  assert.equal(drop("crate", ["ideas"], f, "link"), null);
  assert.equal(drop("ideas", ["ideas"], f, "move"), null);
  assert.equal(drop("final", ["ideas"], f, "move")!.verb, "Move to");
});

test("from Files every key adds; what the content does not take is not taken", () => {
  for (const mode of ["move", "copy", "link"] as const) assert.equal(drop("ideas", ["c"], [], mode)!.verb, "Add to");
  assert.equal(drop("shot", ["board"], [], "move"), null);
  assert.equal(drop("prop", ["folder"], [], "move"), null);
  assert.deepEqual(drop("prop", ["a", "c"], [], "move")!.taken.map((x) => x.id), ["c"]);
});
