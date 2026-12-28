import assert from "node:assert/strict";
import { test } from "node:test";
import { dropPane, inSlot, INSPECT, NO_PANES, placeOf, remoteOver, reshare, resizeSlot, setOpen, setPlace, sharesIn, showRemotes, sizesIn } from "./panes.ts";

test("a slot holds several panes, remotes and the selected keyframe's, and each keeps its place while hidden", () => {
  let p = setPlace(NO_PANES, "keys", "last");
  p = setPlace(p, INSPECT, "last");
  p = setPlace(p, "cam", "first");
  assert.deepEqual([inSlot(p, "last").map((x) => x.id), inSlot(p, "first").map((x) => x.id)], [[INSPECT, "keys"], ["cam"]]);
  p = showRemotes(p, false);
  assert.deepEqual([inSlot(p, "last").map((x) => x.id), inSlot(p, "first")], [[INSPECT], []], "the keyframe's panel is no remote");
  p = showRemotes(p, true);
  assert.equal(inSlot(p, "last").length, 2);
  assert.equal(placeOf(dropPane(p, "cam"), "cam"), "last");
  assert.equal(dropPane(p, INSPECT), p);
});

test("over the flow there is one remote at a time", () => {
  const p = setPlace(setPlace(NO_PANES, "a", "over"), "b", "over");
  assert.equal(remoteOver(p)?.id, "b");
  assert.equal(remoteOver(setOpen(p, "a", true))?.id, "a");
  assert.equal(remoteOver(setOpen(p, "b", false)), undefined);
  assert.equal(placeOf(p, INSPECT), "over", "the panel of what is selected starts as a sheet");
});

test("the room is shared by borders: between the panes of a slot, and between a slot and the flow, nothing below its least", () => {
  let p = setPlace(setPlace(setPlace(NO_PANES, "a", "last"), "b", "last"), "c", "last");
  const near = (got: number[], want: number[]) => got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 0.01, `${got} is not ${want}`));
  near(sharesIn(p, "last"), [1 / 3, 1 / 3, 1 / 3]);
  p = reshare(p, "last", 0, 0.1);
  near(sharesIn(p, "last"), [0.433, 0.233, 0.333]);
  near(sharesIn(reshare(p, "last", 1, 5), "last"), [0.433, 0.417, 0.15]);
  assert.equal(reshare(p, "last", 2, 0.1), p, "no border after the last");
  p = resizeSlot(p, "last", 0.9);
  assert.equal(p.size.last, 0.7);
  const both = sizesIn(setPlace(p, "d", "first"));
  assert.ok(Math.abs(both.first + both.last - 0.7) < 0.011 && both.first >= 0.18, "a second slot opened takes from both, not from the flow");
  p = resizeSlot(setPlace(p, "d", "first"), "last", 0.9);
  assert.ok(p.size.first + p.size.last <= 0.71, "the other slot and the flow keep theirs");
  assert.equal(resizeSlot(p, "last", 0).size.last, 0.18);
});
