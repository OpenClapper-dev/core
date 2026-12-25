import assert from "node:assert/strict";
import test from "node:test";
import { Draft, readLine, readLines } from "./useCommit.ts";

const nothing = () => {};
/** A save that settles when told. */
const slow = () => { const log: string[] = [], end: (() => void)[] = []; return { log, end, save: (t: string) => { log.push(t); return new Promise<void>((r) => end.push(r)); } }; };
const settled = () => new Promise((r) => setTimeout(r));

test("a line is trimmed; blank is nothing, or refused when required; a refused text is not saved", () => {
  assert.equal(readLine()("  a b "), "a b");
  assert.equal(readLine()("   "), "");
  assert.equal(readLine(true)("   "), null);
  assert.equal(readLine(false, (t) => t === "ok")("no"), null);
  assert.equal(readLines()("  a\n b \n"), "  a\n b");
});

test("typing saves nothing; leaving saves once, leaving again nothing", () => {
  const d = new Draft(), log: string[] = [];
  d.type("a"); d.type("ab");
  assert.deepEqual([d.own, log], ["ab", []]);
  d.commit("x", readLine(), (t) => log.push(t), nothing);
  d.commit("x", readLine(), (t) => log.push(t), nothing);
  assert.deepEqual([d.own, log], [null, ["ab"]]);
});

test("Esc, a required blank and the stored text save nothing and show what is stored", () => {
  const d = new Draft(), log: string[] = [], save = (t: string) => log.push(t);
  d.type("ab"); d.restore(); d.commit("x", readLine(), save, nothing);
  d.type(" "); d.commit("x", readLine(true), save, nothing);
  d.type("x "); d.commit("x", readLine(), save, nothing);
  assert.deepEqual([d.own, log], [null, []]);
});

test("the text stays until every save has settled, and what is typed meanwhile stays after", async () => {
  const d = new Draft(), s = slow();
  d.type("a"); d.commit("x", readLine(), s.save, nothing);
  d.type("b"); d.commit("x", readLine(), s.save, nothing);
  s.end[0](); await settled();
  assert.equal(d.own, "b");
  d.type("bc");
  s.end[1](); await settled();
  assert.equal(d.own, "bc");
  d.restore();
  assert.equal(d.own, null);
});

test("typing the stored text again while another is being saved saves it", () => {
  const d = new Draft(), s = slow();
  d.type("a"); d.commit("x", readLine(), s.save, nothing);
  d.type("x"); d.commit("x", readLine(), s.save, nothing);
  assert.deepEqual(s.log, ["a", "x"]);
});

test("a refused save shows the stored text again", async () => {
  const d = new Draft();
  d.type("a"); d.commit("x", readLine(), () => Promise.reject(new Error("no")), nothing);
  assert.equal(d.own, "a");
  await settled();
  assert.equal(d.own, null);
});
