import assert from "node:assert/strict";
import { test } from "node:test";
import type { LightCommand } from "@openclapper/ext-hardware";
import { clashes, driven, FlowEmitter, flowClaim, flowError, groupDevices, ownLevel, playedKeyframes, setOffset, setTrackFlag, silences, widgetState, type Flow, type FlowTrack } from "./index.ts";

const track = (id: string, device: string | null, more: Partial<FlowTrack> = {}): FlowTrack =>
  ({ id, name: id, model: "aputure-mc", device, keyframes: [{ id: "start", at: 0, power: true, intensity: 0.5, kelvin: 5600, gm: 0 }], ...more });
const camera = (id: string, device: string): FlowTrack => ({ id, name: id, model: "bmd-pocket-6k", device, keyframes: [{ id: "start", at: 0, controls: { iso: 400 } }] });
const flow = (...tracks: FlowTrack[]): Flow => ({ id: "f", name: "F", updatedAt: "", durationMs: 10_000, loop: false, tracks });
const ids = (ts: { id: string }[]) => ts.map((t) => t.id);

test("two unmuted tracks on one device: neither drives, both are named; muting one lets the other drive", () => {
  const a = track("a", "d1"), b = track("b", "d1"), c = track("c", "d2");
  assert.deepEqual([...clashes([a, b, c])].map(([k, v]) => [k, ids(v)]), [["a", ["b"]], ["b", ["a"]]]);
  assert.deepEqual(ids(driven([a, b, c])), ["c"]);
  assert.deepEqual(ids(driven([a, { ...b, muted: true }, c])), ["a", "c"]);
  assert.equal(flowError({ durationMs: 10_000, loop: false, tracks: [a, b] }), null, "a flow with a conflict saves");
});

test("solo: only soloed tracks drive, mute wins over solo, and a solo does not resolve a conflict", () => {
  const a = track("a", "d1", { solo: true }), b = track("b", "d2"), c = track("c", "d3", { solo: true, muted: true }), d = track("d", "d1");
  assert.deepEqual(ids(driven([a, b, c])), ["a"]);
  assert.deepEqual([...silences([a, b, c])], [["b", "solo"], ["c", "muted"]]);
  assert.deepEqual([...silences([a, b, d])], [["a", "clash"], ["b", "solo"], ["d", "clash"]]);
});

test("what a flow holds: driven ones, the others dark while one is soloed, a muted one's device free, no camera dark", () => {
  const a = track("a", "d1"), b = track("b", "d2", { muted: true }), c = track("c", "d3"), k = camera("k", "cam");
  assert.deepEqual(flowClaim(flow(a, b, c, k), false), [{ devices: ["d1", "d3", "cam"], passive: false, groups: [] }]);
  assert.deepEqual(flowClaim(flow({ ...a, solo: true }, b, c, k), false), [{ devices: ["d1"], passive: false, groups: [] }, { devices: ["d3"], passive: true }]);
  assert.deepEqual(flowClaim(flow({ ...a, solo: true }, b, c), true), [{ devices: ["d1", "d3"], passive: true }], "Passive: all of them dark");
  // A device in conflict is held by nothing, but stays dark while something is soloed.
  const x = track("x", "d9"), y = track("y", "d9");
  assert.deepEqual(flowClaim(flow(x, y), false), []);
  assert.deepEqual(flowClaim(flow({ ...a, solo: true }, x, y), false)[1], { devices: ["d9"], passive: true });
  assert.deepEqual(groupDevices({ tracks: [{ ...a, solo: true }, c], groups: [{ id: "g", name: "G", tracks: ["a", "c"] }] }), [], "one light left to drive is no group");
});

test("the player sends to driven tracks only, and everything again to one that drives again", () => {
  const sent: [string, LightCommand][] = [], e = new FlowEmitter(), send = (d: string, c: LightCommand) => { sent.push([d, c]); };
  const a = track("a", "d1"), b = track("b", "d2");
  e.emit(flow(a, b), 0, false, send);
  assert.deepEqual([...new Set(sent.map(([d]) => d))], ["d1", "d2"]);
  sent.length = 0;
  e.emit(flow({ ...a, solo: true }, b), 0, false, send);
  assert.equal(sent.length, 0, "nothing changed for the soloed one, nothing goes to the other");
  e.emit(flow(a, b), 0, false, send);
  assert.deepEqual([...new Set(sent.map(([d]) => d))], ["d2"], "it was dark meanwhile");
});

test("an intensity offset is added to what plays, clipped, and leaves the keyframes alone", () => {
  const ks = [{ id: "start", at: 0, power: true, intensity: 0.5 }, { id: "k", at: 1000, intensity: 0.95 }, { id: "m", at: 2000, kelvin: 3200 }];
  const t = track("a", "d1", { keyframes: ks, offset: 10 });
  assert.deepEqual(playedKeyframes(t).map((k) => k.intensity), [0.6, 1, undefined]);
  assert.deepEqual(playedKeyframes({ ...t, offset: -60 }).map((k) => k.intensity), [0, 0.35, undefined]);
  assert.equal(t.keyframes, ks);
  assert.equal(widgetState(t, 0).line, "60 %");
  assert.equal(ownLevel(t, 0.7), 0.6, "a drag to 70 % on the graph writes 60 %");
  // It is added after a lock: a locked intensity is the start's, with the offset.
  assert.deepEqual(playedKeyframes({ ...t, locked: ["intensity"] }).map((k) => k.intensity), [0.6, 0.6, undefined]);
  const sent: LightCommand[] = [];
  new FlowEmitter().emit(flow(t), 0, true, (_d, c) => sent.push(c));
  assert.ok(sent.some((c) => c.op === "intensity" && c.value === 0.6));
});

test("offset and solo are checked and kept on save, and 0 or off is stored as nothing", () => {
  const body = (t: object) => ({ durationMs: 10_000, loop: false, tracks: [t] });
  assert.equal(flowError(body(track("a", null, { offset: -100, solo: true }))), null);
  for (const offset of [101, 0.5, "10"]) assert.match(flowError(body({ ...track("a", null), offset })) ?? "", /offset/);
  assert.match(flowError(body({ ...camera("k", "d"), offset: 10 })) ?? "", /offset/);
  assert.deepEqual(setOffset(track("a", null, { offset: 10 }), 0), track("a", null));
  assert.equal(setOffset(track("a", null), 140).offset, 100);
  assert.deepEqual(setTrackFlag(track("a", null, { solo: true }), "solo", false), track("a", null));
});

test("a stage's light says why it is dark", () => {
  assert.equal(widgetState(track("a", "d"), 0, "clash").line, "conflict");
  assert.equal(widgetState(track("a", "d"), 0, "solo").on, false);
  assert.equal(widgetState(track("a", "d", { muted: true }), 0).line, "muted");
});
