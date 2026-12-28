import assert from "node:assert/strict";
import { test } from "node:test";
import { countNeeds, needsOf } from "./needs.ts";

const at = { created_at: "2026-12-01T00:00:00Z", updated_at: null, deleted_at: null };
const photo = { id: "p", type: "photo", ...at, photo: { stored: { thumbnail: 10, preview: 100, original: 5000 } } };
const files = [photo, { id: "s", type: "sketch", ...at, rendered: true, rendered_at: "2026-12-02T00:00:00Z" }, { id: "n", type: "board", ...at, rendered: false }, { id: "x", type: "shot", ...at }, { ...photo, id: "bin", deleted_at: "2026-12-03T00:00:00Z" }, { ...photo, id: "late", photo: { stored: { thumbnail: 10, preview: null, original: null } } }];

test("a project needs the pictures there are, never an original", () => {
  assert.deepEqual(needsOf(files).map((n) => n.name), ["p-thumbnail.jpg", "p-preview.jpg", "s-small-20261202000000.webp", "s-render-20261202000000.webp", "late-thumbnail.jpg"]);
});

test("a picture that ended early or is empty does not count as kept", () => {
  const n = countNeeds(needsOf(files), new Map([["p-thumbnail.jpg", 10], ["p-preview.jpg", 60], ["s-small-20261202000000.webp", 7], ["s-render-20261202000000.webp", 0]]));
  assert.deepEqual([n.all, n.here, n.bytes, n.toCome], [5, 2, 17, 110]);
  assert.deepEqual(n.missing.map((x) => x.name), ["p-preview.jpg", "s-render-20261202000000.webp", "late-thumbnail.jpg"]);
});
