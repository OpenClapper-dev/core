import { beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { History } from "../../../../packages/draw/src/history.ts";
import { FramesDraft, RETRY_MS, SAVE_AFTER_MS, type FramesDoc } from "./draft.ts";

const doc = (...names: string[]): FramesDoc => ({ takenHidden: false, frames: names.map((name, i) => ({ id: `f${i}`, name, color: 1, kind: "aspect", aspect: 2, size: 1, portrait: false, cx: 0.5, cy: 0.5, visible: true })) });
const names = (d: FramesDoc) => d.frames.map((f) => f.name);
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

let sent: { d: FramesDoc; ok: () => void; no: (e: unknown) => void }[], refused: unknown[], draft: FramesDraft;
beforeEach(() => {
  // What an earlier test left waiting is not this one's.
  mock.timers.reset(); mock.timers.enable({ apis: ["setTimeout"] });
  sent = []; refused = [];
  draft = new FramesDraft(doc("A"), { history: new History<FramesDoc>(), told: () => {}, refused: (e) => refused.push(e), save: (d) => new Promise<void>((ok, no) => { sent.push({ d, ok, no }); }) });
});
const step = (d: FramesDoc) => { draft.steps.begin(); draft.change(() => d); draft.steps.end(); };

test("a change shows at once and is saved a moment after the last one", async () => {
  step(doc("B")); step(doc("C"));
  assert.deepEqual([names(draft.doc), draft.state, sent.length], [["C"], "changed", 0]);
  mock.timers.tick(SAVE_AFTER_MS);
  assert.deepEqual([names(sent[0].d), draft.state], [["C"], "saving"]);
  sent[0].ok(); await settle();
  assert.equal(draft.state, "saved");
  draft.undo();
  assert.deepEqual([names(draft.doc), draft.canRedo], [["B"], true]);
});

test("an older answer never replaces what is newer here; afterwards another's change is taken over and the history ends", async () => {
  step(doc("B"));
  mock.timers.tick(SAVE_AFTER_MS);
  assert.equal(draft.adopt(doc("A")), false);
  step(doc("C"));
  sent[0].ok(); await settle();
  assert.deepEqual([names(draft.doc), draft.adopt(doc("B"))], [["C"], false]);
  mock.timers.tick(SAVE_AFTER_MS); sent[1].ok(); await settle();
  assert.equal(draft.adopt(doc("C")), false);
  assert.equal(draft.canUndo, true);
  assert.equal(draft.adopt(doc("X")), true);
  assert.deepEqual([names(draft.doc), draft.canUndo], [["X"], false]);
});

test("a server that cannot be reached is asked again; one that refuses puts back what it has", async () => {
  step(doc("B"));
  mock.timers.tick(SAVE_AFTER_MS);
  sent[0].no(Object.assign(new Error("away"), { status: 0 })); await settle();
  assert.deepEqual([names(draft.doc), draft.state, draft.adopt(doc("A"))], [["B"], "unsaved", false]);
  mock.timers.tick(RETRY_MS);
  assert.deepEqual(names(sent[1].d), ["B"]);
  sent[1].no(Object.assign(new Error("no"), { status: 403 })); await settle();
  assert.deepEqual([names(draft.doc), draft.state, refused.length, draft.canUndo], [["A"], "saved", 1, false]);
});

test("a drag taken back leaves nothing to undo; going away saves what waits", async () => {
  draft.steps.begin(); draft.change(() => doc("B")); draft.change(() => doc("C")); draft.steps.cancel();
  assert.deepEqual([names(draft.doc), draft.canUndo], [["A"], false]);
  step(doc("D"));
  let gone = false;
  void draft.flush().then(() => { gone = true; });
  assert.deepEqual(names(sent.at(-1)!.d), ["D"]);
  await settle();
  assert.equal(gone, false);
  sent.at(-1)!.ok(); await settle();
  assert.equal(gone, true);
});
