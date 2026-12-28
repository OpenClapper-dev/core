import assert from "node:assert/strict";
import { test } from "node:test";
import { earlierRender, renderName } from "./renders.ts";

const a = { id: "0b8e5e3e-6f3a-4c1e-9a2b-1c2d3e4f5a6b", updated_at: "2026-12-27T10:00:00.000Z", created_at: "2026-12-01T10:00:00.000Z", rendered_at: "2026-12-26T09:00:00.000Z" };

test("a picture is named by when it was made, so a file that is renamed keeps it", () => {
  assert.equal(renderName(a, "render"), `${a.id}-render-20261226090000000.webp`);
  assert.equal(renderName({ ...a, updated_at: "2026-12-28T10:00:00.000Z" }, "render"), renderName(a, "render"));
  assert.equal(renderName({ ...a, id: "b", rendered_at: undefined, updated_at: null }, "thumbnail"), "b-small-20261201100000000.webp");
});

test("an earlier picture stands in, the newest of them and never another file's", () => {
  const old = renderName({ ...a, rendered_at: "2026-12-02T09:00:00.000Z" }, "render"), older = renderName({ ...a, rendered_at: "2026-12-01T09:00:00.000Z" }, "render");
  assert.equal(earlierRender([older, old, `${a.id}-small-20261227000000000.webp`, "other-render-20261227000000000.webp"], a, "render"), old);
  assert.equal(earlierRender([`${a.id}-preview.jpg`], a, "render"), undefined);
});
