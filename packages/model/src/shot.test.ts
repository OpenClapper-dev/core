import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ref } from "./files.ts";
import { itemTimes, placeError, progressionError, shotCover, shotError } from "./shot.ts";
import { fileType, checkFile, insideError } from "./index.ts";

const A = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", B = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c", P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6d";
const prog = { timing: { mode: "each" }, overlayShown: true };

test("a shot: a content list only", () => {
  assert.equal(shotError({}, [{ kind: "content", to: A }]), null);
  assert.ok(shotError({ progression: null }, []), "no progression in a shot's body any more");
  assert.ok(shotError({}, [{ kind: "content", to: A, data: { ms: 1 } }]), "content stores nothing");
  assert.ok(checkFile(fileType("shot")!, {}, 3, [{ kind: "item", to: A, data: { ms: 1000 } }]).ok === false, "items belong to a progression");
});

test("a progression: items with their time, one overlay, its timing", () => {
  assert.equal(progressionError(prog, [{ kind: "item", to: A, data: { ms: 2000 } }, { kind: "item", to: B, data: { ms: 500 } }, { kind: "overlay", to: B }]), null);
  for (const more of [{ frame: "f24" }, { zoom: { mode: "steps", ease: false } }]) assert.ok(progressionError(prog, [{ kind: "item", to: B, data: { ms: 4000, ...more } }]), "an item shows its whole picture");
  assert.ok(progressionError({ ...prog, frame: null }, []), "no default frame");
  assert.ok(progressionError(prog, [{ kind: "overlay", to: A }, { kind: "overlay", to: B }]), "one overlay");
  assert.ok(progressionError(prog, [{ kind: "item", to: A, data: { ms: 50 } }]), "too short");
  assert.ok(progressionError({ ...prog, timing: { mode: "even" } }, []), "a split needs a length");
  assert.equal(progressionError({ ...prog, timing: { mode: "ends", total: 9000 } }, []), null);
});

test("a progression is made inside a shot only", () => {
  const t = fileType("progression")!;
  assert.equal(insideError(t, "shot"), null);
  assert.ok(insideError(t, null));
  assert.ok(insideError(t, "set"));
  assert.equal(insideError(fileType("sketch")!, null), null);
});

test("a shot saved at an older version reads as an empty body", () => {
  const r = checkFile(fileType("shot")!, { progression: null }, 2, []);
  assert.deepEqual(r.ok && r.body, {});
});

test("sets and locations: a content list only", () => {
  assert.equal(placeError("set", {}, [{ kind: "content", to: A }]), null);
  assert.ok(placeError("location", { address: "x" }, []));
  assert.ok(checkFile(fileType("location")!, {}, 1, [{ kind: "item", to: A, data: { ms: 1000 } }]).ok === false, "no items on a location");
});

test("times: each its own, split evenly, or the ends held twice as long", () => {
  const items = [{ ms: 1000 }, { ms: 2000 }, { ms: 3000 }, { ms: 4000 }];
  assert.deepEqual(itemTimes({ mode: "each" }, items), [1000, 2000, 3000, 4000]);
  assert.deepEqual(itemTimes({ mode: "even", total: 8000 }, items), [2000, 2000, 2000, 2000]);
  assert.deepEqual(itemTimes({ mode: "ends", total: 6000 }, items), [2000, 1000, 1000, 2000]);
  assert.deepEqual(itemTimes({ mode: "ends", total: 6000 }, [{ ms: 1 }, { ms: 1 }]), [3000, 3000], "two are both ends");
});

test("the cover: the first photo, sketch or progression of the content; a progression shows its first item", () => {
  const types: Record<string, string> = { [A]: "photo", [B]: "sketch", [P]: "progression" };
  const typeOf = (id: string) => types[id] ?? null;
  const items: Ref[] = [{ kind: "item", to: B, data: { ms: 1000 } }];
  assert.deepEqual(shotCover([{ kind: "content", to: P }, { kind: "content", to: A }], typeOf, () => items), { to: B, progression: P });
  assert.equal(shotCover([{ kind: "content", to: P }, { kind: "content", to: A }], typeOf, () => []), null, "an empty progression first: no picture");
  assert.deepEqual(shotCover([{ kind: "content", to: "0b8e5e3e-6f3a-4c1e-9a2b-000000000000" }, { kind: "content", to: A }], typeOf), { to: A, progression: null });
  assert.equal(shotCover([], typeOf), null);
});
