import assert from "node:assert/strict";
import test from "node:test";
import { saveInOrder, saveUnderWay } from "./saving.ts";

/** A server that answers when told. */
function server() {
  const got: object[] = [], answers: { ok: () => void; no: () => void }[] = [];
  const send = (c: object) => { got.push(c); const n = got.length; return new Promise<number>((ok, no) => answers.push({ ok: () => ok(n), no: () => no(new Error(`no ${n}`)) })); };
  return { got, answers, send };
}
const turn = () => new Promise((r) => setTimeout(r));

test("one at a time: what comes meanwhile waits, the newest replaces the older, other parts join", async () => {
  const s = server();
  const a = saveInOrder("x", { body: 1 }, s.send);
  const b = saveInOrder("x", { body: 2 }, s.send), c = saveInOrder("x", { name: "n" }, s.send), d = saveInOrder("x", { body: 3 }, s.send);
  assert.deepEqual(s.got, [{ body: 1 }]);
  s.answers[0].ok();
  assert.equal(await a, 1);
  await turn();
  assert.deepEqual(s.got, [{ body: 1 }, { body: 3, name: "n" }]);
  assert.ok(saveUnderWay("x"));
  s.answers[1].ok();
  assert.deepEqual(await Promise.all([b, c, d]), [2, 2, 2]);
  await turn();
  assert.ok(!saveUnderWay("x"));
});

test("a refused save does not hold up the one that waits", async () => {
  const s = server();
  const a = saveInOrder("y", { body: 1 }, s.send), b = saveInOrder("y", { body: 2 }, s.send);
  s.answers[0].no();
  await assert.rejects(a, /no 1/);
  await turn();
  s.answers[1].ok();
  assert.equal(await b, 2);
});

test("different things do not wait for each other", () => {
  const s = server();
  void saveInOrder("a", { body: 1 }, s.send); void saveInOrder("b", { body: 1 }, s.send);
  assert.equal(s.got.length, 2);
});
