import assert from "node:assert/strict";
import { test } from "node:test";
import { placeError, shotCover, shotPlays } from "./shot.ts";
import { fileType, checkFile, insideError } from "./index.ts";

const A = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", B = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6c", P = "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6d";

test("a shot: a content list only", () => {
  assert.equal(placeError("shot", {}, [{ kind: "content", to: A }]), null);
  assert.ok(placeError("shot", { progression: null }, []), "no progression in a shot's body any more");
  assert.ok(placeError("shot", {}, [{ kind: "content", to: A, data: { ms: 1 } }]), "content stores nothing");
  assert.ok(checkFile(fileType("shot")!, {}, 3, [{ kind: "item", to: A, data: { ms: 1000 } }]).ok === false, "items belong to a shot list");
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

test("the cover: the first progression with something on it, else the first photo or sketch of the content", () => {
  const types: Record<string, string> = { [A]: "photo", [B]: "sketch", [P]: "progression" }, typeOf = (id: string) => types[id] ?? null, content = (...ids: string[]) => ids.map((to) => ({ kind: "content" as const, to }));
  assert.deepEqual(shotCover(content(A, P), typeOf, () => true), { to: P, type: "progression" });
  assert.deepEqual(shotCover(content(P, B, A), typeOf, () => false), { to: B, type: "sketch" }, "an empty progression shows nothing");
  assert.deepEqual(shotCover(content("0b8e5e3e-6f3a-4c1e-9a2b-000000000000", A), typeOf, () => true), { to: A, type: "photo" });
  assert.equal(shotCover([], typeOf, () => true), null);
});

test("a shot's clip plays the progression it names while the shot has it", () => {
  const typeOf = (id: string) => (id === A ? "photo" : "progression"), refs = [A, B, P].map((to) => ({ kind: "content" as const, to }));
  assert.equal(shotPlays(P, refs, typeOf, () => true)?.to, P);
  assert.equal(shotPlays(P, refs.slice(0, 2), typeOf, () => true)?.to, B, "taken out of the shot: what the shot is shown by");
  assert.equal(shotPlays(undefined, refs, typeOf, () => false)?.to, A);
});
