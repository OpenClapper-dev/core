import assert from "node:assert/strict";
import { test } from "node:test";
import { keepScript, takeScript } from "./rescue.ts";

const storage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
const body = { elements: [{ id: "a", type: "action" as const, text: "Rain." }] }, now = new Date("2026-12-28T10:00:00Z");

test("what a page left behind comes back once, and says when the script was saved since", () => {
  const s = storage();
  assert.equal(takeScript(s, "x", null), null);
  keepScript(s, "x", body, now);
  assert.equal(takeScript(s, "y", null), null, "another script's");
  assert.deepEqual(takeScript(s, "x", "2026-12-28T09:59:59Z"), { body, late: false });
  assert.equal(takeScript(s, "x", null), null, "taken out");
  keepScript(s, "x", body, now);
  assert.equal(takeScript(s, "x", "2026-12-28T10:05:00Z")?.late, true);
});
test("a browser that keeps nothing loses it without a fault", () => {
  const no = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("full"); }, removeItem: () => {} };
  keepScript(no, "x", body, now);
  assert.equal(takeScript(no, "x", null), null);
});
