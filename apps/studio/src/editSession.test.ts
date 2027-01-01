import assert from "node:assert/strict";
import test from "node:test";
import type { FileRec } from "./api.ts";
import { EditSession, type Change, type Unsaved } from "./editSession.ts";

/** A server with one board, by the Worker's rules: a lock of 60 s, and a save that only another holder's lock refuses. */
function world() {
  const s = { now: 0, leaving: false, body: { text: "first" } as object, lock: null as { by: string; holder: string; until: number } | null, puts: [] as string[], read: (_id: string): FileRec => file() };
  const file = () => ({ id: "b", body: s.body, refs: [] }) as unknown as FileRec;
  const live = () => s.lock && s.lock.until > s.now ? s.lock : null;
  const take = (holder: string, takeOver = false) => {
    const was = live(), renewed = was?.holder === holder;
    if (was && !renewed && !takeOver) return { ok: false, renewed: false, lock: { by: was.by, until: "" } };
    s.lock = { by: holder, holder, until: s.now + 60_000 };
    return { ok: true, renewed, lock: { by: holder, until: "" } };
  };
  const put = (holder: string, body: object) => { const h = live(); if (h && h.holder !== holder) throw new Error("423"); s.body = body; s.puts.push(`${holder}: ${JSON.stringify(body)}`); };
  const open = (holder: string) => {
    const w = { text: "", told: [] as [Unsaved[], string | null][], editing: false, failed: 0 };
    const e = new EditSession({
      lock: async (over) => take(holder, over), read: async (id) => s.read(id),
      put: async (_, c: Change) => { put(holder, c.body!); return file(); },
      refuses: (x) => (x as Error).message === "423", leaving: () => s.leaving, now: () => s.now,
    }, { editing: (on) => { w.editing = on; }, unsaved: (what, by) => { w.told.push([what, by]); }, failed: () => { w.failed++; } });
    e.attach("b", { mine: () => ({ body: { text: w.text } }), fresh: (f) => { w.text = (f.body as { text: string }).text; } });
    return { w, e };
  };
  return { s, take, put, open };
}
const body = (text: string) => ({ body: { text } });

test("a lock that ran out and came back: newer work stays, what was not saved here is handed over", async () => {
  const { s, take, put, open } = world(), { w, e } = open("A");
  await e.take();
  assert.equal(w.text, "first");
  w.text = "A, asleep";
  s.now = 62_000; take("B"); put("B", { text: "B's work" }); s.lock = null;
  assert.equal(await e.save("b"), null);
  assert.deepEqual(s.puts, [`B: {"text":"B's work"}`]);
  assert.deepEqual(w.told, [[[{ id: "b", change: body("A, asleep"), saved: body("first") }], null]]);
  assert.deepEqual([w.text, w.editing], ["B's work", true]);
  // From there it goes on as ever.
  w.text = "both"; await e.save("b");
  assert.equal(s.puts.at(-1), `A: {"text":"both"}`);
});

test("the renewal finds the gap too, and nothing is said where nothing was unsaved", async () => {
  const { s, take, put, open } = world(), { w, e } = open("A");
  await e.take();
  s.now = 70_000; take("B"); put("B", { text: "B's work" }); s.lock = null;
  await e.take();
  assert.deepEqual([w.text, w.told, w.editing], ["B's work", [], true]);
});

test("a gap in which nobody changed anything costs nothing: the changes are saved", async () => {
  const { s, open } = world(), { w, e } = open("A");
  await e.take();
  w.text = "A, asleep"; s.now = 62_000;
  await e.take();
  assert.equal(w.text, "A, asleep");
  await e.save("b");
  assert.deepEqual([s.puts, w.told], [[`A: {"text":"A, asleep"}`], []]);
});

test("the file could not be read after a gap: nothing is saved until it was, though the lock reads renewed by then", async () => {
  const { s, take, put, open } = world(), { w, e } = open("A");
  await e.take();
  w.text = "A, asleep"; s.now = 62_000; take("B"); put("B", { text: "B's work" }); s.lock = null;
  const read = s.read;
  s.read = () => { throw new Error("offline"); };
  await assert.rejects(e.save("b"));
  s.read = read;
  assert.equal(await e.save("b"), null);
  assert.deepEqual([s.puts.length, w.text, w.told.length], [1, "B's work", 1]);
});

test("somebody else holds the lock: a refused save says who, keeps what was written and shows what is stored", async () => {
  const { s, take, open } = world(), { w, e } = open("A");
  await e.take();
  // Within the time the lock is surely this window's: only the server can tell.
  s.lock = null; take("B");
  w.text = "A's words";
  assert.equal(await e.save("b"), null);
  assert.deepEqual(w.told, [[[{ id: "b", change: body("A's words"), saved: body("first") }], "B"]]);
  assert.deepEqual([w.text, w.editing, e.held], ["first", false, false]);
});

test("taken over by another window, or refused at the renewal: the same", async () => {
  const { s, take, open } = world(), a = open("A"), c = open("C");
  await a.e.take();
  a.w.text = "A's words"; take("B", true);
  a.e.taken({ by: "me", until: "" });
  await new Promise((r) => setTimeout(r));
  assert.deepEqual([a.w.told[0][1], a.w.text, a.w.editing], ["me", "first", false]);
  s.lock = null;
  await c.e.take();
  c.w.text = "C's words"; s.now = 61_000; take("B");
  assert.equal(await c.e.take(), false);
  assert.deepEqual([c.w.told[0][1], c.w.text, c.w.editing], ["B", "first", false]);
});

test("as the page goes away nothing can be asked: a save goes out only while the lock is surely held", async () => {
  const { s, open } = world(), { w, e } = open("A");
  await e.take();
  w.text = "last words"; s.leaving = true;
  assert.ok(await e.save("b"));
  w.text = "too late"; s.now = 62_000;
  assert.equal(await e.save("b"), null);
  assert.deepEqual([s.puts.length, e.lastHeld()], [1, 0], "what is kept elsewhere is from before that: a later save of somebody else wins");
});

test("a file inside the locked one is looked at too, and only what was changed is handed over", async () => {
  const { s, take, put, open } = world(), { w, e } = open("A");
  await e.take();
  const inside = { text: "a clip" };
  e.attach("p", { mine: () => ({ body: { ...inside } }), fresh: () => {} }, { id: "p", body: { text: "a clip" }, refs: [] } as unknown as FileRec);
  const read = s.read;
  s.read = (id) => (id === "p" ? ({ id, body: { text: "B's clip" }, refs: [] } as unknown as FileRec) : read(id));
  inside.text = "my clip";
  s.now = 62_000; take("B"); put("B", { text: "B's work" }); s.lock = null;
  await e.take();
  assert.deepEqual(w.told.map(([x]) => x.map((u) => u.id)), [["p"]]);
  assert.equal(w.text, "B's work");
});
