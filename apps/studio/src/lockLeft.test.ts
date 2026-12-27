import assert from "node:assert/strict";
import test from "node:test";
import { LocksLeft } from "./lockLeft.ts";

const storage = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }; };
const turn = () => new Promise((r) => setTimeout(r));
const freed = (l: LocksLeft, id: string) => { const s = { done: false }; void l.free(id).then(() => { s.done = true; }); return s; };

test("a closing window lets go once what was under way ended, and the next window waits for it", async () => {
  const gone: string[] = [], l = new LocksLeft(async (id, h) => { gone.push(`${id} ${h}`); }, storage());
  let answer!: () => void;
  void l.close("a", "h1", () => new Promise<void>((r) => { answer = r; }));
  const next = freed(l, "a"), other = freed(l, "b");
  await turn();
  assert.deepEqual([gone, next.done, other.done], [[], false, true]);
  answer();
  await turn();
  assert.deepEqual([gone, next.done], [["a h1"], true]);
});

test("a failed save does not keep the lock, and a window that never ends does not block the next for ever", async () => {
  const gone: string[] = [], l = new LocksLeft(async (_, h) => { gone.push(h); }, storage(), { patience: 5 });
  await l.close("a", "h1", () => Promise.reject(new Error("offline")));
  assert.deepEqual(gone, ["h1"]);
  void l.close("a", "h2", () => new Promise(() => {}));
  await l.free("a");
  assert.deepEqual(gone, ["h1"]);
});

test("what a page leaves is let go by the next page of the tab, once, and only for that file", async () => {
  const store = storage(), gone: string[] = [], release = async (id: string, h: string) => { gone.push(`${id} ${h}`); };
  const before = new LocksLeft(release, store);
  before.leave("a", "h1"); before.leave("b", "h2");
  gone.length = 0;
  const after = new LocksLeft(release, store);
  await after.free("a"); await after.free("a");
  assert.deepEqual(gone, ["a h1"]);
  after.back();
  await after.free("b");
  assert.deepEqual(gone, ["a h1"]);
});

test("whoever takes the page away waits for the last save, also past the patience of the next window", async () => {
  const l = new LocksLeft(async () => {}, storage(), { patience: 1 });
  let saved!: () => void, over = false;
  void l.close("a", "h1", () => new Promise<void>((r) => { saved = r; }));
  void l.gone("a").then(() => { over = true; });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(over, false);
  saved();
  await turn();
  assert.equal(over, true);
  await l.gone("a");
});
