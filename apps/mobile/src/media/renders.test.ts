import assert from "node:assert/strict";
import { test } from "node:test";
import { renderName, staleRenders } from "./renders.ts";

const a = { id: "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", updated_at: "2026-12-27T10:00:00.000Z", created_at: "2026-12-01T10:00:00.000Z" }, b = { ...a, id: "b", updated_at: null };

test("a changed file has another picture; its earlier ones go, nobody else's", () => {
  assert.equal(renderName(a, "render"), `${a.id}-render-20261227100000000.webp`);
  assert.equal(renderName(b, "thumbnail"), "b-small-20261201100000000.webp");
  const before = renderName({ ...a, updated_at: null }, "render");
  assert.deepEqual(staleRenders([before, renderName(a, "render"), renderName(b, "thumbnail"), "other-render-1.webp", `${a.id}-preview.jpg`], [a, b]), [before]);
});
