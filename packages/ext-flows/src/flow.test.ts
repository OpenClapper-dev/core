import { strict as assert } from "node:assert";
import { test } from "node:test";
import { commandsFor, ease, inFade, nativeFades, nativeStep, parseFlowTracks, playedKeyframes, prerolled, sampleTrack, START_KEYFRAME, startKeyframe, sendsAsOne, stepChange, type FlowTrack, type Keyframe } from "./flow.ts";

const kf = (at: number, x: Omit<Keyframe, "id" | "at">, id = `k${at}`): Keyframe => ({ id, at, ...x });
const start = (x: Omit<Keyframe, "id" | "at">) => kf(0, x, START_KEYFRAME);

test("easing curves start at 0, end at 1, and differ in between", () => {
  for (const c of ["linear", "exp", "log", "s"] as const) {
    assert.equal(ease(c, 0), 0);
    assert.ok(Math.abs(ease(c, 1) - 1) < 1e-9);
  }
  assert.ok(ease("exp", 0.5) < ease("linear", 0.5) && ease("log", 0.5) > ease("linear", 0.5));
  assert.equal(ease("s", 0.5), 0.5);
});

test("a start keyframe holds a complete state for the kind", () => {
  assert.deepEqual(startKeyframe({ caps: { cct: { min: 3200, max: 6500 }, hsi: true } }), { id: START_KEYFRAME, at: 0, power: true, intensity: 0.5, kelvin: 4900, gm: 0 });
});

test("values jump at keyframes unless a fade connects them", () => {
  const k = [start({ power: true, intensity: 0.2, kelvin: 3200 }), kf(1000, { intensity: 1 }), kf(2000, { intensity: 0, kelvin: 5600, fadeIn: "linear" })];
  assert.equal(sampleTrack(k, 999).intensity, 0.2); // held, no fade into 1 s
  assert.equal(sampleTrack(k, 1000).intensity, 1); // jumped
  const mid = sampleTrack(k, 1500);
  assert.equal(mid.intensity, 0.5);
  assert.equal(mid.kelvin, 4400);
  assert.equal(sampleTrack(k, 2500).kelvin, 5600);
  assert.equal(sampleTrack(k, 0).power, true);
});

test("a fade blends hue the short way; white ↔ colour switches at the fade's end", () => {
  const k = [start({ hue: 350, sat: 1, intensity: 1 }), kf(1000, { hue: 10, fadeIn: "linear" }), kf(2000, { kelvin: 5600, fadeIn: "linear" })];
  assert.equal(Math.round(sampleTrack(k, 500).hue!), 0);
  assert.equal(sampleTrack(k, 1500).mode, "colour");
  assert.equal(sampleTrack(k, 2000).mode, "white");
});

test("commands: only what changed; colour as one hsi; effects keep white/colour quiet", () => {
  const a = commandsFor(null, { power: true, mode: "white", kelvin: 5600.4, gm: 0, intensity: 0.5 });
  assert.deepEqual(a.commands, [{ op: "power", on: true }, { op: "cct", kelvin: 5600, gm: 0 }, { op: "intensity", value: 0.5 }]);
  assert.deepEqual(commandsFor(a.sent, { power: true, mode: "white", kelvin: 5601, gm: 0, intensity: 0.5 }).commands, []);
  const c = commandsFor(a.sent, { power: true, mode: "colour", hue: 120, sat: 0.8, intensity: 0.4 });
  assert.deepEqual(c.commands, [{ op: "hsi", h: 120, s: 0.8, i: 0.4 }]);
  const fx = commandsFor(c.sent, { power: true, mode: "colour", hue: 200, sat: 0.8, intensity: 0.6, effect: { id: "fire" } });
  assert.deepEqual(fx.commands, [{ op: "effect", effect: "fire" }, { op: "intensity", value: 0.6 }]);
  const off = commandsFor(fx.sent, { power: true, mode: "colour", hue: 200, sat: 0.8, intensity: 0.6, effect: { id: null } });
  assert.deepEqual(off.commands, [{ op: "effect", effect: null }, { op: "hsi", h: 200, s: 0.8, i: 0.6 }]);
});

test("native fades (#289): one fade per tile to the far keyframe's values, nothing in between, jumps elsewhere", () => {
  const k = [
    start({ power: true, intensity: 0.2, kelvin: 3200, gm: 0 }),
    kf(4000, { intensity: 1, kelvin: 5600, fadeIn: "s" }),
    kf(6000, { intensity: 0.3 }),
  ];
  assert.deepEqual(nativeFades(k).map((f) => [f.from, f.to, f.curve]), [[0, 4000, "s"]]);
  const a = nativeStep(k, 0, null, null);
  assert.deepEqual(a.commands, [
    { op: "power", on: true }, { op: "cct", kelvin: 3200, gm: 0 }, { op: "intensity", value: 0.2 },
    { op: "fade", ms: 4000, curve: "s", intensity: 1, white: { kelvin: 5600, gm: 0 } },
  ]);
  assert.deepEqual(nativeStep(k, 2000, a.sent, a.key).commands, []);
  // At 4 s the light is where the fade took it: nothing to send. At 6 s it jumps.
  const b = nativeStep(k, 4000, a.sent, a.key);
  assert.deepEqual(b.commands, []);
  assert.deepEqual(nativeStep(k, 6000, b.sent, b.key).commands, [{ op: "intensity", value: 0.3 }]);
});

test("native fades: long tiles chain 25.5 s chunks; starting mid-fade jumps first", () => {
  const k = [start({ intensity: 0, kelvin: 5600 }), kf(60_000, { intensity: 1, fadeIn: "linear" })];
  const a = nativeStep(k, 0, null, null);
  assert.deepEqual(a.commands.at(-1), { op: "fade", ms: 25_500, curve: "linear", intensity: 0.425, white: { kelvin: 5600, gm: 0 } });
  assert.deepEqual(nativeStep(k, 25_500, a.sent, a.key).commands, [{ op: "fade", ms: 25_500, curve: "linear", intensity: 0.85, white: { kelvin: 5600, gm: 0 } }]);
  const mid = nativeStep(k, 30_000, null, null);
  assert.deepEqual(mid.commands, [{ op: "cct", kelvin: 5600, gm: 0 }, { op: "intensity", value: 0.5 }, { op: "fade", ms: 21_000, curve: "linear", intensity: 0.85, white: { kelvin: 5600, gm: 0 } }]);
});

test("a fade set to stepped is sent in steps even on a light that fades by itself", () => {
  const k = [start({ power: true, intensity: 0, kelvin: 5600 }), kf(1000, { intensity: 1, fadeIn: "linear", fadeStepped: true })];
  assert.deepEqual(nativeFades(k), []);
  const a = nativeStep(k, 0, null, null);
  assert.ok(!a.commands.some((c) => c.op === "fade"));
  assert.deepEqual(nativeStep(k, 500, a.sent, a.key).commands, [{ op: "intensity", value: 0.5 }]);
});

test("inFade: true only inside a fade tile", () => {
  const k = [start({ intensity: 0 }), kf(1000, { intensity: 1 }), kf(2000, { intensity: 0, fadeIn: "s" })];
  assert.equal(inFade(k, 500), false);
  assert.equal(inFade(k, 1500), true);
  assert.equal(inFade(k, 2500), false);
});

test("stored tracks are checked strictly and cleaned", () => {
  const isKind = (id: string) => id === "aputure-mc", isEffect = (id: string) => id === "fire";
  const good = [{ id: "t1", name: " MC 1 ", model: "aputure-mc", device: null, extra: 1, keyframes: [{ id: START_KEYFRAME, at: 0, power: true, intensity: 0.5, kelvin: 4900, gm: 0, junk: true }, { id: "k", at: 500, fadeIn: "s", effect: { id: "fire" } }] }];
  const ok = parseFlowTracks(good, 1000, isKind, isEffect);
  assert.ok("tracks" in ok);
  assert.deepEqual(ok.tracks[0], { id: "t1", name: "MC 1", model: "aputure-mc", device: null, keyframes: [{ id: START_KEYFRAME, at: 0, power: true, intensity: 0.5, kelvin: 4900, gm: 0 }, { id: "k", at: 500, fadeIn: "s", effect: { id: "fire" } }] });
  const bad = (patch: Record<string, unknown>, kf: Record<string, unknown> = {}) => parseFlowTracks([{ ...good[0], ...patch, keyframes: [{ ...good[0].keyframes[0] }, { id: "k", at: 500, ...kf }] }], 1000, isKind, isEffect);
  assert.ok("error" in bad({ model: "x" }));
  assert.ok("error" in bad({}, { at: 5000 }));
  assert.ok("error" in bad({}, { intensity: 2 }));
  assert.ok("error" in bad({}, { effect: { id: "disco" } }));
  assert.ok("error" in parseFlowTracks([{ ...good[0], keyframes: [{ id: "k", at: 0 }] }], 1000, isKind, isEffect));
});

test("markers (#323): points and ranges, a removed track's marker goes across the sequence", async () => {
  const { parseFlowMarkers } = await import("./flow.ts");
  const r = parseFlowMarkers([{ id: "a", at: 100.4, name: " In " }, { id: "b", at: 200, end: 900, name: "", trackId: "t" }, { id: "c", at: 0, name: "x", trackId: "gone" }], 1000, new Set(["t"]));
  assert.deepEqual(r, { markers: [{ id: "a", at: 100, name: "In" }, { id: "b", at: 200, end: 900, name: "", trackId: "t" }, { id: "c", at: 0, name: "x" }] });
  assert.ok("error" in parseFlowMarkers([{ id: "a", at: 500, end: 400, name: "" }], 1000, new Set()));
  assert.deepEqual(parseFlowMarkers(undefined, 1000, new Set()), { markers: [] });
});

test("a locked parameter plays the start keyframe's value on the whole track; stored values stay", () => {
  const keyframes = [start({ power: true, intensity: 0.2, kelvin: 3200, gm: 0 }), kf(1000, { intensity: 0.9, kelvin: 5600 }), kf(2000, { hue: 120, sat: 1 }), kf(3000, { kelvin: 4300, gm: 5 })];
  const played = playedKeyframes({ keyframes, locked: ["intensity", "light", "kelvin"] });
  assert.equal(sampleTrack(played, 1500).intensity, 0.2);
  assert.equal(sampleTrack(played, 1500).kelvin, 3200);
  // The light is locked to white: the keyframe that set a colour plays white, at the held temperature.
  assert.equal(sampleTrack(played, 2500).mode, "white");
  assert.equal(sampleTrack(played, 2500).kelvin, 3200);
  assert.equal(sampleTrack(played, 3000).kelvin, 3200);
  // G/M is not locked: its own.
  assert.equal(sampleTrack(played, 3000).gm, 5);
  // White locked, the temperature free: each keyframe's own; a colour keyframe plays white at the start's.
  const free = playedKeyframes({ keyframes, locked: ["light"] });
  assert.equal(sampleTrack(free, 1500).kelvin, 5600);
  assert.equal(sampleTrack(free, 2500).mode, "white");
  assert.equal(sampleTrack(free, 2500).kelvin, 3200);
  // The body is untouched: unlocking brings the values back.
  assert.equal(keyframes[1].intensity, 0.9);
  assert.equal(sampleTrack(playedKeyframes({ keyframes }), 1500).intensity, 0.9);
  // A parameter the start leaves unset, locked: nothing else sets it.
  const fx = playedKeyframes({ keyframes: [start({ intensity: 0.5 }), kf(1000, { effect: { id: "fire" } })], locked: ["effect"] });
  assert.equal(sampleTrack(fx, 1500).effect, undefined);
  // Colour with the hue locked, the saturation free; and a white keyframe on a colour track plays the colour.
  const col = playedKeyframes({ keyframes: [start({ hue: 10, sat: 0.5 }), kf(1000, { hue: 200, sat: 0.9 }), kf(2000, { kelvin: 5600 })], locked: ["light", "hue"] });
  assert.deepEqual([sampleTrack(col, 1500).hue, sampleTrack(col, 1500).sat], [10, 0.9]);
  assert.deepEqual([sampleTrack(col, 2500).mode, sampleTrack(col, 2500).hue, sampleTrack(col, 2500).sat], ["colour", 10, 0.5]);
});

test("locks are checked: light parameters, each once, none on a camera", () => {
  const isKind = (id: string) => id === "aputure-mc" || id === "bmd-pocket-6k", isEffect = () => true;
  const tr = (locked: unknown, model = "aputure-mc") => parseFlowTracks([{ id: "t", name: "T", model, device: null, locked, keyframes: [{ id: START_KEYFRAME, at: 0, intensity: 0.5 }] }], 1000, isKind, isEffect);
  const ok = tr(["intensity", "light", "hue"]);
  assert.ok("tracks" in ok && ok.tracks[0].locked?.join() === "intensity,light,hue");
  assert.ok("error" in tr(["hue"]), "a value under the light needs the light's lock");
  assert.ok("error" in tr(["colour"]));
  const none = tr([]);
  assert.ok("tracks" in none && none.tracks[0].locked === undefined);
  assert.ok("error" in tr(["brightness"]));
  assert.ok("error" in tr(["intensity", "intensity"]));
  assert.ok("error" in tr("intensity"));
  assert.ok("error" in parseFlowTracks([{ id: "c", name: "C", model: "bmd-pocket-6k", device: null, locked: ["intensity"], keyframes: [{ id: START_KEYFRAME, at: 0, controls: {} }] }], 1000, isKind, isEffect));
});

test("version 3: the light's locks become a hierarchy", async () => {
  const { locksFromV2 } = await import("./flow.ts");
  const b = locksFromV2({ tracks: [
    { id: "w", keyframes: [start({ kelvin: 3200 })], locked: ["kelvin", "intensity"] },
    { id: "c", keyframes: [start({ hue: 10, sat: 1 })], locked: ["colour"] },
    { id: "x", keyframes: [start({ hue: 10, sat: 1 })], locked: ["kelvin"] },
  ] }) as { tracks: { locked?: string[] }[] };
  assert.deepEqual(b.tracks[0].locked, ["light", "kelvin", "intensity"]);
  assert.deepEqual(b.tracks[1].locked, ["light", "hue", "sat"]);
  assert.equal(b.tracks[2].locked, undefined);
});

test("pre-roll: a light that is on but dark already takes the next keyframe's look when the track jumps there (#426)", () => {
  const ks = [start({ power: true, intensity: 0.5, hue: 0, sat: 1 }), kf(1000, { intensity: 0 }), kf(3000, { intensity: 0.1, hue: 240, sat: 0.8 }), kf(5000, { kelvin: 3200, gm: 0 })];
  assert.deepEqual(prerolled(ks, 500), sampleTrack(ks, 500), "lit: as the track says");
  assert.deepEqual(prerolled(ks, 1000), { power: true, intensity: 0, mode: "colour", hue: 240, sat: 0.8 });
  assert.deepEqual(prerolled(ks, 2900), { power: true, intensity: 0, mode: "colour", hue: 240, sat: 0.8 });
  // At the keyframe only the brightness is left to change: the same message for lights of any colour.
  assert.deepEqual(commandsFor(commandsFor(null, prerolled(ks, 2900)).sent, prerolled(ks, 3000)).commands.map((c) => c.op), ["hsi"]);
  assert.deepEqual(prerolled(ks, 3000), sampleTrack(ks, 3000), "lit again: the white at 5 s is not taken early");
});

test("pre-roll: not across a fade, not while the light is off, not into or out of an effect", () => {
  const fade = [start({ power: true, intensity: 0, hue: 0, sat: 1 }), kf(2000, { intensity: 1, hue: 120, fadeIn: "linear" })];
  assert.deepEqual(prerolled(fade, 0), sampleTrack(fade, 0));
  const off = [start({ power: false, intensity: 0, hue: 0, sat: 1 }), kf(2000, { power: true, intensity: 1, hue: 120 })];
  assert.deepEqual(prerolled(off, 500), sampleTrack(off, 500));
  const fx = [start({ power: true, intensity: 0, hue: 0, sat: 1 }), kf(2000, { intensity: 1, effect: { id: "fire" } })];
  assert.deepEqual(prerolled(fx, 500), sampleTrack(fx, 500));
  const last = [start({ power: true, intensity: 0, kelvin: 4000, gm: 0 })];
  assert.deepEqual(prerolled(last, 500), sampleTrack(last, 500), "no keyframe after");
});

test("the same change (#518): what a step changes, comparable across lights; different colours going to one level are the same", () => {
  const red = { power: true, intensity: 0.2, mode: "colour" as const, hue: 0, sat: 1 }, blue = { ...red, hue: 240 };
  assert.equal(stepChange(red, red), null, "nothing changes");
  assert.equal(stepChange(red, { ...red, intensity: 0.5 }), stepChange(blue, { ...blue, intensity: 0.5 }), "the brightness alone");
  assert.notEqual(stepChange(red, { ...red, intensity: 0.5 }), stepChange(blue, { ...blue, intensity: 0.6 }));
  assert.notEqual(stepChange(red, { ...red, hue: 120 }), stepChange(blue, { ...blue, hue: 60 }), "different new colours");
  // A new look carries the level the light has: two lights at different levels taking one colour differ.
  assert.notEqual(stepChange(red, { ...red, hue: 120 }), stepChange({ ...blue, intensity: 0.8 }, { ...blue, intensity: 0.8, hue: 120 }));
  assert.equal(stepChange(red, { ...red, hue: 120 }), stepChange(blue, { ...blue, hue: 120 }));
  const white = { power: true, intensity: 0.4, mode: "white" as const, kelvin: 4000, gm: 0 };
  assert.equal(stepChange(null, white), stepChange(null, { ...white }), "the start: everything");
  assert.notEqual(stepChange(white, { ...white, power: false }), stepChange(white, { ...white, intensity: 0 }));
  // Quantised as sent: a difference too small to send is the same change.
  assert.equal(stepChange(white, { ...white, intensity: 0.50001 }), stepChange(white, { ...white, intensity: 0.5 }));
  assert.equal(sendsAsOne(["a", "a"]), true);
  assert.equal(sendsAsOne(["a", "b"]), false, "different changes");
  assert.equal(sendsAsOne(["a", null]), false, "only some change");
  assert.equal(sendsAsOne([null, null]), false, "nothing changes");
  assert.equal(sendsAsOne(["a"]), false, "one light alone");
});

test("Fade in is a one-shot: one run at its keyframe; the next keyframe takes the light back with a white or colour (#426)", async () => {
  const { effectRuns, runLevel, runLevelAt } = await import("./flow.ts");
  const fx = { id: "fade_in" as const, settings: { fadeIn: 2, hold: 1, fadeOut: 2, choice: 0 } };
  const ks = [start({ power: true, intensity: 0, kelvin: 4000, gm: 0 }), kf(1000, { intensity: 0.8, effect: fx }), kf(8000, { intensity: 0.4 }), kf(12_000, { intensity: 0.2, fadeIn: "linear" })];
  const runs = effectRuns(ks);
  assert.deepEqual(runs.map((r) => [r.id, r.from, r.level]), [["k1000", 1000, 0.8]], "later intensity changes start no run");
  const r = runs[0];
  assert.deepEqual([0, 1000, 2000, 2500, 4000, 5000, 6000].map((ms) => Math.round(runLevel(r, ms) * 100) / 100), [0, 0.4, 0.8, 0.8, 0.4, 0, 0]);
  assert.equal(runLevelAt(ks, 2000), 0.4);
  assert.equal(runLevelAt(ks, 500), null, "before it");
  assert.equal(runLevelAt(ks, 9000), null, "after the next keyframe: the light is back to normal");
  // At 8 s the effect is gone: the track's white again, at the keyframe's intensity; sent as a white, which ends the effect.
  assert.deepEqual(sampleTrack(ks, 8000), { power: true, intensity: 0.4, mode: "white", kelvin: 4000, gm: 0 });
  const before = commandsFor(null, sampleTrack(ks, 7900)).sent;
  assert.deepEqual(commandsFor(before, sampleTrack(ks, 8000)).commands, [{ op: "cct", kelvin: 4000, gm: 0 }, { op: "intensity", value: 0.4 }]);
  // A normal fade from there on.
  assert.equal(sampleTrack(ks, 10_000).intensity, 0.30000000000000004);
  // After a run that faded out, a keyframe that sets no intensity keeps the light dark; staying on, at its level.
  const out = [start({ power: true, intensity: 0, kelvin: 4000, gm: 0 }), kf(1000, { intensity: 0.8, effect: fx }), kf(8000, { kelvin: 3200 })];
  assert.equal(sampleTrack(out, 8000).intensity, 0);
  const stays = [start({ power: true, intensity: 0, kelvin: 4000, gm: 0 }), kf(1000, { intensity: 0.8, effect: { id: "fade_in", settings: { fadeIn: 2 } } }), kf(8000, { kelvin: 3200 })];
  assert.equal(sampleTrack(stays, 8000).intensity, 0.8);
  // A fade out of the run's keyframe is not played: it jumps.
  const fadeAfter = [start({ power: true, intensity: 0, kelvin: 4000, gm: 0 }), kf(1000, { intensity: 0.8, effect: fx }), kf(10_000, { intensity: 0.2, fadeIn: "linear" })];
  assert.equal(sampleTrack(fadeAfter, 9000).intensity, 0.8);
});
test("a Fade in's shape: the parent at 0, the peak, the end of the hold and of the fade out, its curve (#426)", async () => {
  const { runShapes } = await import("./look.ts");
  const ks = [start({ power: true, intensity: 0, kelvin: 4000, gm: 0 }), kf(1000, { intensity: 0.4, effect: { id: "fade_in", settings: { fadeIn: 2, hold: 3, fadeOut: 1, choice: 3 } } }), kf(10_000, { effect: { id: null } })];
  const [r] = runShapes(ks, 20_000);
  assert.deepEqual({ from: r.from, peak: r.peak, holdEnd: r.holdEnd, outEnd: r.outEnd, until: r.until, level: r.level, open: r.open }, { from: 1000, peak: 3000, holdEnd: 6000, outEnd: 7000, until: 7000, level: 0.4, open: false });
  // The curve: from 0 at the parent, S-shaped up (halfway in time is halfway up for an S), held, down to 0.
  const at = (t: number) => 1 - r.curve.reduce((a, b) => (Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a))[1];
  assert.deepEqual([at(1000), Math.round(at(2000) * 100) / 100, at(4500), at(7000)], [0, 0.2, 0.4, 0]);
  // Staying on: no hold, the fade-out handle under the peak.
  const [on] = runShapes([ks[0], kf(1000, { intensity: 0.4, effect: { id: "fade_in", settings: { fadeIn: 2 } } })], 20_000);
  assert.deepEqual([on.holdEnd, on.outEnd, on.open], [null, 3000, true]);
});
