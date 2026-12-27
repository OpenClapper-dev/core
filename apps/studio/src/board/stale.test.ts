import { test } from "node:test";
import assert from "node:assert/strict";
import { isStale } from "./stale.ts";

const file = (id: string, type: string, updated_at: string, more: { deleted_at?: string; refs?: { kind: string; to: string }[] } = {}) => ({ id, type, updated_at, deleted_at: null, ...more });
const by = (...fs: ReturnType<typeof file>[]) => new Map(fs.map((f) => [f.id, f]));
const placed = (id: string) => ({ kind: "file" as const, file: id }), none = by();

test("a board without a picture needs one once something is on it", () => {
  assert.equal(isStale(undefined, [], none, none), false);
  assert.equal(isStale(undefined, [{ kind: "rect" }], none, none), true);
});
test("a placed file changed or binned after the picture makes it stale", () => {
  assert.equal(isStale("2026-05", [placed("a")], by(file("a", "photo", "2026-04")), none), false);
  assert.equal(isStale("2026-05", [placed("a")], by(file("a", "sketch", "2026-06")), none), true);
  assert.equal(isStale("2026-05", [placed("a")], none, by(file("a", "photo", "2026-04", { deleted_at: "2026-06" }))), true);
  assert.equal(isStale("2026-05", [placed("gone")], none, none), false);
});
test("so does what a shot takes its picture from, and what an area stands for", () => {
  const shot = file("s", "shot", "2026-04", { refs: [{ kind: "content", to: "p" }] }), prog = file("p", "progression", "2026-04", { refs: [{ kind: "clip", to: "k" }] });
  assert.equal(isStale("2026-05", [placed("s")], by(shot, prog, file("k", "sketch", "2026-06")), none), true);
  assert.equal(isStale("2026-05", [placed("s")], by(shot, prog, file("k", "sketch", "2026-04")), none), false);
  assert.equal(isStale("2026-05", [{ kind: "area", link: { kind: "content", file: "s" } }], by(file("s", "shot", "2026-06")), none), true);
});
