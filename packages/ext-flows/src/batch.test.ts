import { test } from "node:test";
import assert from "node:assert/strict";
import { batchEffect, batchFade, batchLight, batchOffer, batchSet, batchTime, batchUnset, shiftIntensity, type KeyRef } from "./batch.ts";
import { addKeyframe, addTrack, setLock } from "./edit.ts";
import { START_KEYFRAME, NO_HIDES, type PanelHides } from "./flow.ts";
import { emptyFlow, flowError, type FlowBody } from "./index.ts";

const none = () => NO_HIDES;
/** A flow with one track per model (ids t0, t1…), each with keyframes at the given seconds (ids "<track>k<s>"). */
function flow(models: string[], seconds: number[] = [2]): FlowBody {
  let b = emptyFlow();
  models.forEach((m, i) => {
    b = addTrack(b, m, `t${i}`);
    for (const s of seconds) b = addKeyframe(b, `t${i}`, s * 1000, `t${i}k${s}`).body;
  });
  return b;
}
const keys = (b: FlowBody, s = 2) => b.tracks.map((t) => `${t.id}/${t.id}k${s}`);
const refs = (ks: string[]): KeyRef[] => ks.map((k) => { const [trackId, id] = k.split("/"); return { trackId, id }; });
const kf = (b: FlowBody, key: string) => { const [t, k] = key.split("/"); return b.tracks.find((x) => x.id === t)!.keyframes.find((x) => x.id === k)!; };

test("one model: everything, with the effect", () => {
  const b = flow(["aputure-mc", "aputure-mc"]);
  const o = batchOffer(b, keys(b), none);
  assert.ok(o.at?.ok && o.intensity && o.fade && o.power && o.curve && o.light && o.effect);
  assert.deepEqual(o.light!.modes, ["leave", "white", "colour"]);
  assert.deepEqual([o.light!.kelvin!.min, o.light!.kelvin!.max], [3200, 6500]);
  assert.equal(o.light!.gm, undefined, "the MC has no green / magenta");
  assert.equal(o.at!.value, 2000);
});

test("one driver, two models: the capabilities they share, no effect", () => {
  const b = flow(["neewer-fs230b", "neewer-fs300b"]);
  const o = batchOffer(b, keys(b), none);
  assert.ok(o.power && o.curve && o.light && o.intensity && o.fade);
  assert.equal(o.effect, undefined);
  assert.equal(o.light!.gm, undefined, "only the FS300B has green / magenta");
  assert.ok(!o.light!.modes.includes("colour"));
  const same = batchOffer(flow(["neewer-fs300b", "neewer-fs300b"]), ["t0/t0k2", "t1/t1k2"], none);
  assert.ok(same.light!.gm && same.effect);
});

test("across drivers: time, intensity and the fade only", () => {
  const b = flow(["aputure-mc", "neewer-fs300b"]);
  const o = batchOffer(b, keys(b), none);
  assert.ok(o.at && o.intensity && o.fade);
  assert.equal(o.power, undefined);
  assert.equal(o.light, undefined);
  assert.equal(o.curve, undefined);
  assert.equal(o.effect, undefined);
});

test("with a camera: only the time; markers are ignored", () => {
  const b = flow(["aputure-mc", "bmd-pocket-6k"]);
  const o = batchOffer(b, [...keys(b), "@m/x"], none);
  assert.equal(o.items.length, 2);
  assert.ok(o.at?.ok);
  assert.equal(o.intensity, undefined);
  assert.equal(o.fade, undefined);
});

test("a lock on one track keeps the parameter out of the batch, named in a note; the start keyframe is free", () => {
  const b = setLock(flow(["aputure-mc", "aputure-mc"]), "t1", "intensity", true);
  const o = batchOffer(b, keys(b), none);
  assert.equal(o.intensity, undefined);
  assert.match(o.notes.join(" "), /Intensity is locked on MC 2/);
  const starts = batchOffer(b, [`t0/${START_KEYFRAME}`, `t1/${START_KEYFRAME}`], none);
  assert.ok(starts.intensity?.fixed);
  assert.equal(starts.at, undefined, "start keyframes never move");
  const light = batchOffer(setLock(b, "t0", "light", true), keys(b), none);
  assert.equal(light.light, undefined);
  assert.match(light.notes.join(" "), /White or colour is locked on MC 1/);
});

test("a parameter hidden for one model is not offered", () => {
  const b = flow(["neewer-fs230b", "neewer-fs300b"]);
  const hides = (m: string): PanelHides => (m === "neewer-fs300b" ? { params: ["curve"], fields: [] } : NO_HIDES);
  const o = batchOffer(b, keys(b), hides);
  assert.equal(o.curve, undefined);
  assert.ok(o.power);
  // Left out of a keyframe's panel: still offered for several, the only way to bring them to one time.
  assert.ok(batchOffer(b, keys(b), () => ({ params: [], fields: ["at"] })).at);
});

test("several keyframes of one track: the time is shown but cannot be set for all", () => {
  const b = flow(["aputure-mc"], [2, 4]);
  const ks = ["t0/t0k2", "t0/t0k4"];
  const o = batchOffer(b, ks, none);
  assert.equal(o.at!.ok, false);
  assert.match(o.at!.reason!, /MC 1/);
  assert.equal(o.at!.mixed, true);
  assert.equal(batchTime(b, refs(ks), 6000), b);
});

test("mixed values are told apart from shared ones, with how many set them", () => {
  let b = flow(["aputure-mc", "aputure-mc"]);
  b = batchSet(b, refs(["t0/t0k2"]), { intensity: 0.2, curve: "exp" });
  b = batchSet(b, refs(["t1/t1k2"]), { intensity: 0.7 });
  const o = batchOffer(b, keys(b), none);
  assert.equal(o.intensity!.mixed, true);
  assert.equal(o.intensity!.value, undefined);
  assert.deepEqual([o.curve!.value, o.curve!.set, o.curve!.mixed], ["exp", "some", false]);
  assert.equal(o.power!.set, "none");
  const set = batchSet(b, refs(keys(b)), { curve: "s" });
  assert.equal(batchOffer(set, keys(b), none).curve!.set, "all");
  const unset = batchUnset(set, refs([...keys(b), `t0/${START_KEYFRAME}`]), ["intensity", "curve"]);
  assert.equal(kf(unset, "t0/t0k2").intensity, undefined);
  assert.equal(kf(unset, `t0/${START_KEYFRAME}`).intensity, 0.5, "the start keyframe keeps its intensity");
});

test("intensity shifts by one delta, cut at 100 % and at 0 %", () => {
  let b = flow(["aputure-mc", "aputure-mc", "aputure-mc"]);
  b = batchSet(b, refs(["t0/t0k2"]), { intensity: 0.1 });
  b = batchSet(b, refs(["t1/t1k2"]), { intensity: 0.2 });
  b = batchSet(b, refs(["t2/t2k2"]), { intensity: 0.3 });
  const at = (x: FlowBody) => keys(x).map((k) => kf(x, k).intensity);
  assert.deepEqual(at(shiftIntensity(b, refs(keys(b)), 0.1)), [0.2, 0.3, 0.4]);
  assert.deepEqual(at(shiftIntensity(b, refs(keys(b)), 0.9)), [0.8, 0.9, 1]);
  assert.deepEqual(at(shiftIntensity(b, refs(keys(b)), -0.5)), [0, 0.1, 0.2]);
  // From the tracks as a drag began: dragging back restores them.
  const up = shiftIntensity(b, refs(keys(b)), 0.3);
  assert.deepEqual(at(shiftIntensity(up, refs(keys(b)), 0, b.tracks)), [0.1, 0.2, 0.3]);
  // A locked intensity is left alone.
  const lk = setLock(b, "t2", "intensity", true);
  assert.deepEqual(at(shiftIntensity(lk, refs(keys(b)), 0.1)), [0.2, 0.3, 0.3]);
});

test("one time for all: accepted, or refused when it does not fit", () => {
  const b = flow(["aputure-mc", "neewer-fs230b"], [2]);
  const moved = batchTime(b, refs(keys(b)), 5200);
  assert.deepEqual(keys(b).map((k) => kf(moved, k).at), [5000, 5000]);
  assert.equal(flowError(moved as unknown as Record<string, unknown>), null);
  // A keyframe at 29 s with a margin before of 3 s on t0 would be pushed off the flow by a move to 28 s: refused.
  let c = addKeyframe(b, "t0", 29_000, "x").body;
  c = { ...c, tracks: c.tracks.map((t) => (t.id === "t0" ? { ...t, keyframes: t.keyframes.map((k) => (k.id === "x" ? { ...k, marginBeforeMs: 3000 } : k)) } : t)) };
  assert.equal(batchTime(c, refs(keys(c)), 28_000), c);
  assert.notEqual(batchTime(c, refs(keys(c)), 20_000), c);
});

test("a fade is set on all but start keyframes and those right after a Fade in", () => {
  let b = flow(["aputure-mc"], [2, 8, 12]);
  b = batchEffect(b, refs(["t0/t0k2"]), () => ({ id: "fade_in", settings: { fadeIn: 1 } }));
  const all = refs([`t0/${START_KEYFRAME}`, "t0/t0k2", "t0/t0k8", "t0/t0k12"]);
  const o = batchOffer(b, all.map((r) => `${r.trackId}/${r.id}`), none);
  assert.deepEqual(o.fade!.refs.map((r) => r.id), ["t0k2", "t0k12"]);
  const f = batchFade(b, all, "s");
  assert.equal(kf(f, `t0/${START_KEYFRAME}`).fadeIn, undefined);
  assert.equal(kf(f, "t0/t0k8").fadeIn, undefined);
  assert.deepEqual([kf(f, "t0/t0k2").fadeIn, kf(f, "t0/t0k12").fadeIn], ["s", "s"]);
  const kept = batchFade(batchFade(f, all, null), refs(["t0/t0k2"]), "exp");
  assert.equal(kf(batchFade(kept, all, "linear", true), "t0/t0k2").fadeIn, "exp");
  assert.equal(kf(batchFade(f, all, null), "t0/t0k2").fadeIn, undefined);
});

test("white or colour switches as one keyframe's panel does", () => {
  const b = flow(["aputure-mc", "aputure-mc"]);
  const col = batchLight(b, refs(keys(b)), "colour");
  assert.deepEqual(keys(b).map((k) => [kf(col, k).hue, kf(col, k).sat, kf(col, k).kelvin]), [[0, 1, undefined], [0, 1, undefined]]);
  const white = batchLight(col, refs([...keys(b), `t0/${START_KEYFRAME}`]), "white");
  assert.equal(kf(white, "t0/t0k2").kelvin, kf(white, `t0/${START_KEYFRAME}`).kelvin);
  assert.equal(kf(white, "t0/t0k2").hue, undefined);
  const leave = batchLight(white, refs([...keys(b), `t0/${START_KEYFRAME}`]), "leave");
  assert.equal(kf(leave, "t0/t0k2").kelvin, undefined);
  assert.notEqual(kf(leave, `t0/${START_KEYFRAME}`).kelvin, undefined, "the start keyframe always sets the light");
});
