import assert from "node:assert/strict";
import { test } from "node:test";
import { drawings, showCompositionParts, type CompositionFile, type DrawObject } from "@openclapper/model";
import {
  addGroup, addKeyframe, adopt, changeLive, flowClaim, FlowEmitter, groupDevices, groupLinks, groupPlace, groupsForComposition, keepGroupsTogether, removeGroup, renameGroup, setTrackGroup, detachPlaced, driven, emptyStage, FLOW, flowError, flowRefs, handOver, isLit, lightsForComposition, liveBody, moveTracks, mutedOf, muteAll, ownDevice, placedLights, setTrackDevice, silences, storedBody, tracksOfLight,
  type CompLight, type FlowBody, type FlowTrack, type Reader,
} from "./index.ts";

const CAR = "11111111-1111-4111-8111-111111111111", SET = "22222222-2222-4222-8222-222222222222", PLAN = "33333333-3333-4333-8333-333333333333", D1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", D2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const rect = (id: string, x = 0, y = 0, w = 0.4, h = 0.2): DrawObject => ({ id, kind: "rect", name: id, x, y, w, h, stroke: 0, width: 0, opacity: 1, visible: true, locked: false });
const put = (id: string, file: string, more: Partial<DrawObject> = {}): DrawObject => ({ ...rect(id, 0.3, 0.3), kind: "file", file, view: [0, 0, 0.4, 0.2], h: (0.2 * 16) / 9, ...more });
const light = (id: string, more: Partial<CompLight> = {}): CompLight => ({ id, name: `L ${id}`, model: "aputure-mc", color: 2, x: 0.4, y: 0.1, rot: 0, device: null, ...more });
const comp = (lights: CompLight[], objects = [rect("body")]): CompositionFile => ({ type: "composition", body: { objects, ext: { flows: { lights } } } });
const reader = (files: Record<string, CompositionFile>): Reader => { showCompositionParts(["flows"]); return drawings(new Map(Object.entries(files))); };
const own = (id: string, device: string | null = null): FlowTrack => ({ id, name: id, model: "aputure-mc", device, keyframes: [{ id: "start", at: 0, power: true, intensity: 0.5, kelvin: 5600, gm: 0 }] });
const flow = (objects: DrawObject[], tracks: FlowTrack[] = []): FlowBody => ({ durationMs: 10_000, loop: false, tracks, markers: [], stages: [{ ...emptyStage("s1", "Plan"), objects }] });
const names = (b: FlowBody) => b.tracks.map((t) => `${t.name}${t.fresh ? " new" : ""}${t.gone ? " gone" : ""}`);

test("each light of a placed composition is a track with its name, model, colour and device; nothing of it is stored until the flow does something", () => {
  const read = reader({ [CAR]: comp([light("a", { device: D1 }), light("b")]) }), b = flow([put("car", CAR)], [own("x")]), live = liveBody(b, read);
  assert.deepEqual(names(live), ["x", "L a new", "L b new"]);
  assert.deepEqual([live.tracks[1].device, live.tracks[2].device, live.tracks[1].color], [D1, null, 2]);
  assert.equal(live.tracks[1].keyframes[0].intensity, 0, "dark until something lights it");
  assert.deepEqual(storedBody(live).tracks, b.tracks);
  assert.equal(changeLive(b, read, (x) => x), b);
  const a = live.tracks[1].id;
  const keyed = changeLive(b, read, (x) => addKeyframe(x, a, 2000, "k").body);
  assert.deepEqual(keyed.tracks.map((t) => [t.name, t.device, t.from]), [["x", null, undefined], ["L a", null, { composition: CAR, light: "a" }]]);
  assert.equal(flowError(keyed as never, flowRefs(keyed)), null);
  assert.deepEqual(names(liveBody(keyed, read)), ["x", "L a", "L b new"]);
  assert.deepEqual(names(liveBody(changeLive(b, read, (x) => muteAll(x, CAR, true)), read)), ["x", "L a", "L b"], "muting counts as something");
  assert.deepEqual(names(liveBody(storedBody(adopt(live, CAR)), read)), ["x", "L a", "L b"], "placed by hand, its lights are not new");
  // Without the composition's part nothing would be there to check it: the reference has to name it.
  assert.match(flowError(keyed as never, [])!, /references are the compositions/);
});

test("a flow follows: a light that came is new, one that went keeps its programming hidden, and is back with it", () => {
  const before = reader({ [CAR]: comp([light("a"), light("b")]) }), after = reader({ [CAR]: comp([light("a", { name: "Head", device: D2 }), light("c")]) });
  const b = changeLive(flow([put("car", CAR)]), before, (x) => addKeyframe(adopt(x, CAR), x.tracks[1].id, 3000, "k").body);
  const live = liveBody(b, after);
  assert.deepEqual(names(live), ["Head", "L c new", "L b gone"]);
  assert.deepEqual(live.tracks[2].keyframes.map((k) => k.at), [0, 3000]);
  // What is gone drives nothing, and a solo on it silences nobody.
  const soloed = { ...live, tracks: live.tracks.map((t) => (t.gone ? { ...t, solo: true as const, device: null } : t)) };
  assert.equal(silences(soloed.tracks).size, 0);
  assert.deepEqual(driven(live.tracks).map((t) => t.device), [D2]);
  // Another change meanwhile keeps it, and the light put back finds its keyframes.
  const later = changeLive(b, after, (x) => muteAll(x, CAR, true));
  assert.deepEqual(liveBody(later, before).tracks[1].keyframes.map((k) => k.at), [0, 3000]);
  assert.equal(mutedOf(liveBody(later, after).tracks), "all");
  // A missing composition: what is programmed is kept, a track that holds nothing is not missed.
  assert.deepEqual(names(liveBody(b, reader({}))), ["L b gone"]);
});

test("a composition taken off its last stage takes its tracks along; a marker on one stays with the flow", () => {
  const read = reader({ [CAR]: comp([light("a")]) }), b = changeLive(flow([put("car", CAR)]), read, (x) => ({ ...adopt(x, CAR), markers: [{ id: "m", at: 0, name: "Go", trackId: x.tracks[0].id }] }));
  assert.equal(b.tracks.length, 1);
  const off = changeLive(b, read, (x) => ({ ...x, stages: x.stages!.map((s) => ({ ...s, objects: [] })) }));
  assert.deepEqual(off.tracks, []);
  assert.deepEqual(off.markers, [{ id: "m", at: 0, name: "Go" }]);
});

test("lights stand on the stage where the composition stands, moved, turned and scaled with it, on every stage it is on", () => {
  const read = reader({ [CAR]: comp([light("a", { mount: "ceiling" })]), [SET]: comp([light("s")], [rect("floor"), put("p", CAR, { x: 0, y: 0.2, w: 0.4, h: 0.2 })]) });
  const b = flow([put("car", CAR, { w: 0.8, h: (0.4 * 16) / 9, x: 0.1, y: 0.1 })]), live = liveBody(b, read), [l] = placedLights(b.stages![0], live.tracks, read);
  assert.deepEqual([l.track, l.object, l.mount], [live.tracks[0].id, "car", "ceiling"]);
  // The middle of the car's right edge, twice as large.
  assert.ok(Math.abs(l.x - 0.9) < 1e-9 && Math.abs(l.y - (0.1 + (0.2 * 16) / 9)) < 1e-9 && Math.abs(l.k - 2) < 1e-9);
  assert.equal(placedLights({ ...b.stages![0], objects: [put("car", CAR, { visible: false })] }, live.tracks, read).length, 0);
  assert.equal(Math.round(placedLights({ ...b.stages![0], cols: 50, aspect: 16 / 9, objects: [put("car", CAR, { w: 0.2, h: (0.1 * 16) / 9 })] }, live.tracks, read)[0].k), 1, "as large as a light of the stage's own on a paper twice as wide");
  const nested = liveBody(flow([put("set", SET)]), read);
  assert.deepEqual(nested.tracks.map((t) => [t.from!.light, t.on]), [["s", undefined], ["p.a", CAR]], "one of a nested composition says which it is on");
  assert.equal(storedBody(adopt(nested, SET)).tracks[1].on, undefined);
  const muted = changeLive(flow([put("set", SET)]), read, (x) => muteAll(x, SET, true)), without = reader({ [CAR]: comp([light("b")]), [SET]: { ...comp([light("s")]), body: { ...comp([light("s")]).body, objects: [put("p", CAR)] } } });
  assert.deepEqual(liveBody(muted, without).tracks.filter((t) => t.gone).map((t) => [t.name, t.on]), [["L a", CAR]], "and so does one that is gone, while another light is still on it");
  assert.deepEqual(tracksOfLight(storedBody(adopt(nested, SET)), "a", (id) => id === SET).map((t) => t.name), ["L a"]);
  assert.equal(isLit(CAR, read), true);
  assert.equal(isLit(PLAN, reader({ [PLAN]: { type: "composition", body: { objects: [rect("r")] } } })), false);
});

test("detached, its lights are the flow's own tracks with devices and keyframes, on every stage it stood on", () => {
  const read = reader({ [CAR]: comp([light("a", { device: D1 }), light("b")]) });
  const two: FlowBody = { ...flow([put("car", CAR), rect("wall")]), stages: [{ ...emptyStage("s1", "Plan"), objects: [put("car", CAR), rect("wall")] }, { ...emptyStage("s2", "Side"), objects: [put("c2", CAR)] }] };
  const b = changeLive(two, read, (x) => addKeyframe(x, x.tracks[0].id, 1000, "k").body), id = b.tracks[0].id;
  const out = changeLive(b, read, (x) => detachPlaced(x, CAR, read, (_s, o) => [{ ...rect(`${o.id}-part`) }]));
  assert.deepEqual(out.tracks.map((t) => [t.name, t.device, t.from, t.keyframes.length]), [["L a", D1, undefined, 2], ["L b", null, undefined, 1]]);
  assert.equal(out.tracks[0].id, id, "the same track, so markers on it stay");
  assert.deepEqual(out.stages!.map((s) => [s.objects.map((o) => o.id), s.lights.length]), [[["car-part", "wall"], 2], [["c2-part"], 2]]);
  assert.equal(flowError(out as never, flowRefs(out)), null);
});

test("made a composition of, tracks and keyframes go under it, out of their light group and off the stages", () => {
  const b: FlowBody = { ...flow([rect("r")], [own("x", D1), own("y"), own("z")]), groups: [{ id: "g", name: "G", tracks: ["x", "y"] }] };
  b.stages![0].lights = [{ track: "x", x: 0.5, y: 0.5, rot: 90 }, { track: "z", x: 0.1, y: 0.1, rot: 0 }];
  let n = 0;
  const lights = lightsForComposition(b, b.stages![0], ["x"], ([x, y]) => [x - 0.5, y - 0.5], () => `l${n++}`);
  assert.deepEqual([...lights.values()], [{ id: "l0", name: "x", model: "aputure-mc", x: 0, y: 0, rot: 90, device: D1 }]);
  const made = { ...handOver(b, CAR, lights), stages: [{ ...b.stages![0], lights: b.stages![0].lights.slice(1), objects: [put("car", CAR)] }] }, stored = storedBody(made);
  assert.deepEqual(stored.tracks.map((t) => [t.id, t.device, t.from?.light]), [["x", null, "l0"], ["y", null, undefined], ["z", null, undefined]]);
  assert.deepEqual(stored.groups, [{ id: "g", name: "G", tracks: ["y"] }]);
  assert.equal(flowError(stored as never, flowRefs(stored)), null);
  assert.equal(liveBody(stored, reader({ [CAR]: comp([...lights.values()]) })).tracks[0].device, D1);
});

test("two tracks on one device: from two compositions, or one and the flow's own, neither drives; a flow with that saves", () => {
  const read = reader({ [CAR]: comp([light("a", { device: D1 })]), [SET]: comp([light("s", { device: D1 }), light("t", { device: D2 })]) });
  const b = changeLive(flow([put("c", CAR), put("s", SET)], [own("x", D2)]), read, (x) => adopt(adopt(x, CAR), SET)), live = liveBody(b, read);
  assert.deepEqual([...silences(live.tracks).values()], ["clash", "clash", "clash", "clash"]);
  assert.deepEqual(driven(liveBody(changeLive(b, read, (x) => muteAll(x, SET, true)), read).tracks).map((t) => t.name), ["x", "L a"]);
  assert.equal(flowError(b as never, flowRefs(b)), null);
});

test("a flow picks another device for a composition's light: kept in the flow, the composition's again when taken back; it resolves a conflict", () => {
  const read = reader({ [CAR]: comp([light("a", { device: D1 }), light("b", { device: D1 }), light("c")]) }), stored = flow([put("car", CAR)]);
  const pick = (b: FlowBody, i: number, d: string | null, r = read) => { const id = liveBody(b, r).tracks[i].id; return changeLive(b, r, (x) => ({ ...x, tracks: x.tracks.map((t) => (t.id === id ? setTrackDevice(t, d) : t)) })); };
  const b = pick(stored, 1, D2), live = liveBody(b, read);
  assert.deepEqual(b.tracks.map((t) => [t.name, t.device]), [["L b", D2]], "stored although nothing else is done with it");
  assert.equal(flowError(b as never, flowRefs(b)), null);
  assert.deepEqual(live.tracks.map((t) => [t.name, t.device, t.base, ownDevice(t)]), [["L a", D1, D1, null], ["L b", D2, D1, D2], ["L c", null, null, null]]);
  assert.deepEqual(driven(live.tracks).map((t) => t.device), [D1, D2]);
  assert.deepEqual(changeLive(b, read, (x) => ({ ...liveBody(x, read), loop: true })).tracks, b.tracks, "read live twice, the composition's device does not become a choice");
  // As the composition: by taking it back, or by picking the very device it has.
  for (const d of [null, D1]) assert.deepEqual([pick(b, 1, d).tracks[0].device, liveBody(pick(b, 1, d), read).tracks[1].device], [null, D1]);
  assert.equal(liveBody(pick(stored, 2, D2), read).tracks[2].device, D2, "a light the composition gives none");
  // The choice stays while the composition changes, and while the light is gone.
  const other = reader({ [CAR]: comp([light("b", { device: D2 })]) }), without = reader({ [CAR]: comp([light("a")]) });
  assert.deepEqual(liveBody(b, other).tracks.map((t) => [t.device, ownDevice(t)]), [[D2, null]]);
  assert.deepEqual(liveBody(b, without).tracks.filter((t) => t.gone).map((t) => t.device), [null]);
  assert.equal(liveBody(changeLive(b, without, (x) => muteAll(x, CAR, true)), read).tracks.find((t) => t.name === "L b")!.device, D2);
  // Detached, the track keeps what drives it.
  const own = changeLive(b, read, (x) => detachPlaced(x, CAR, read, () => []));
  assert.deepEqual(own.tracks.map((t) => [t.name, t.device]), [["L a", D1], ["L b", D2], ["L c", null]]);
  assert.equal(flowError(own as never, flowRefs(own)), null);
});

test("a composition's light groups in a flow: each placed one its own, sent as one with the devices as they are in the flow, never changed there (#709)", () => {
  const grouped = (lights: CompLight[], ids: string[]): CompositionFile => ({ type: "composition", body: { objects: [rect("body")], ext: { flows: { lights, groups: [{ id: "g", name: "Head", lights: ids }] } } } });
  const D3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const read = reader({ [CAR]: grouped([light("a", { device: D1 }), light("t", { device: null }), light("b", { device: D2 })], ["a", "b"]), [SET]: comp([], [rect("floor"), put("p", CAR, { y: 0 }), put("q", CAR, { y: 0.5 })]) });
  const b = changeLive(flow([put("car", CAR)], [own("x"), own("y")]), read, (x) => addGroup(adopt(x, CAR), "own", ["x", "y"], "Mine")), live = liveBody(b, read);
  assert.deepEqual(b.groups, [{ id: "own", name: "Mine", tracks: ["x", "y"] }], "only the flow's own is stored");
  assert.deepEqual(names(live), ["x", "y", "L a", "L b", "L t"], "a group's tracks stand side by side");
  const g = live.groups![1], [a, bb] = live.tracks.slice(2);
  assert.deepEqual([g.name, g.from, g.tracks, groupPlace(live, g)], ["Head", CAR, [a.id, bb.id], CAR]);
  assert.equal(liveBody(live, read).groups!.length, 2, "read live twice, it is there once");
  assert.equal(flowError(b as never, flowRefs(b)), null);
  assert.match(flowError({ ...b, groups: live.groups } as never, flowRefs(b))!, /groups\[1\] is/);
  // Its lights go out as one, by the devices the flow has them on.
  const bright = (l: FlowBody) => ({ ...l, tracks: l.tracks.map((t) => (t.from ? { ...t, keyframes: [...t.keyframes, { id: "k", at: 1000, intensity: 0.7 }] } : t)) });
  const keyed = changeLive(b, read, (x) => bright({ ...x, tracks: x.tracks.map((t) => (t.id === bb.id ? setTrackDevice(t, D3) : t)) })), now = liveBody(keyed, read);
  assert.deepEqual(groupDevices(now), [[D1, D3]]);
  assert.deepEqual(flowClaim(now, false)![0].groups, [[D1, D3]]);
  assert.ok(groupLinks(now).some((l) => l.group === g.id && l.at === 1000));
  const sent: string[][] = [], e = new FlowEmitter(), playing = { id: "f", name: "F", updatedAt: "", ...now };
  e.emit(playing, 0, true, () => {});
  e.emit(playing, 1000, true, (d, _c, together) => sent.push([d, ...(together ?? [])]));
  assert.ok(sent.length > 0 && sent.every((x) => x.includes(D1) && x.includes(D3)), JSON.stringify(sent));
  assert.deepEqual(groupDevices(liveBody(changeLive(keyed, read, (x) => ({ ...x, tracks: x.tracks.map((t) => (t.id === a.id ? { ...t, muted: true as const } : t)) })), read)), [], "one light is no group");
  // The flow cannot change it, nor put its own tracks into it.
  for (const same of [setTrackGroup(live, "x", g.id), setTrackGroup(live, a.id, "own"), addGroup(live, "n", [a.id]), moveTracks(live, { kind: "track", id: a.id, before: null }), moveTracks(live, { kind: "group", id: g.id, before: null })]) assert.equal(same, live);
  for (const same of [renameGroup(live, g.id, "Z"), removeGroup(live, g.id)]) assert.deepEqual(same.groups, live.groups);
  assert.deepEqual(names(moveTracks(live, { kind: "group", id: "own", before: bb.id })).slice(0, 2), ["x", "y"], "dropped among them: before the composition");
  // Two cars on a set: a group each.
  const two = liveBody(flow([put("set", SET)]), read);
  assert.deepEqual([two.groups!.length, new Set(two.groups!.map((x) => x.id)).size, groupPlace(two, two.groups![0])], [2, 2, CAR]);
  assert.deepEqual(keepGroupsTogether(two.tracks, two.groups).map((t) => t.id), two.tracks.map((t) => t.id));
  // Detached, it is the flow's own; the composition placed again brings another one, with tracks of their own.
  const off = changeLive(keyed, read, (x) => detachPlaced(x, CAR, read, () => []));
  assert.deepEqual(off.groups!.map((x) => [x.name, x.from]), [["Mine", undefined], ["Head", undefined]]);
  assert.equal(flowError(off as never, flowRefs(off)), null);
  const again = liveBody({ ...off, stages: [{ ...off.stages![0], objects: [put("car", CAR)] }] }, read);
  assert.deepEqual([again.groups!.length, new Set(again.groups!.map((x) => x.id)).size, new Set(again.tracks.map((t) => t.id)).size], [3, 3, 8]);
});

test("made a composition of, a light group goes along with two or more of its tracks", () => {
  const b: FlowBody = { ...flow([rect("r")], [own("x"), own("y"), own("z"), own("w")]), groups: [{ id: "g", name: "G", tracks: ["x", "y", "w"] }, { id: "h", name: "H", tracks: ["z"] }] };
  b.stages![0].lights = ["x", "y", "z"].map((track) => ({ track, x: 0.5, y: 0.5, rot: 0 }));
  let n = 0;
  const lights = lightsForComposition(b, b.stages![0], ["x", "y", "z"], (p) => p, () => `l${n++}`), groups = groupsForComposition(b, lights, () => "g1");
  assert.deepEqual(groups, [{ id: "g1", name: "G", lights: ["l0", "l1"] }]);
  const stored = storedBody({ ...handOver(b, CAR, lights), stages: [{ ...b.stages![0], lights: [], objects: [put("car", CAR)] }] });
  assert.deepEqual(stored.groups, [{ id: "g", name: "G", tracks: ["w"] }]);
  const live = liveBody(stored, reader({ [CAR]: { type: "composition", body: { objects: [rect("r")], ext: { flows: { lights: [...lights.values()], groups } } } } }));
  assert.deepEqual(live.groups!.map((g) => [g.name, g.tracks]), [["G", ["w"]], ["G", ["x", "y"]]]);
});

test("what is stored is checked: one track per light, no place of its own; a copy and what is gone for good follow", () => {
  const from = { composition: CAR, light: "a" }, t = { ...own("c1"), from }, ok = flow([put("car", CAR)], [t]);
  assert.equal(flowError(ok as never, flowRefs(ok)), null);
  const bad = (tracks: unknown[], stage = {}) => flowError({ ...ok, tracks, stages: [{ ...ok.stages![0], ...stage }] } as never, flowRefs(ok));
  assert.equal(bad([{ ...t, device: D1 }]), null, "the flow's own choice of a device");
  assert.match(bad([t, { ...t, id: "c2" }])!, /one track/);
  assert.match(bad([{ ...t, from: { composition: "x", light: "a" } }])!, /names a composition/);
  for (const live of [{ fresh: true }, { base: null }, { picked: D1 }]) assert.match(bad([{ ...t, ...live }])!, /not stored/);
  assert.match(bad([t], { lights: [{ track: "c1", x: 0, y: 0, rot: 0 }] })!, /stands with the composition/);
  const copy = FLOW.remap!(ok as never, new Map([[CAR, SET]])) as unknown as FlowBody;
  assert.deepEqual([copy.stages![0].objects[0].file, copy.tracks[0].from!.composition], [SET, SET]);
  const gone = FLOW.forget!(ok as never, new Set([CAR])) as unknown as FlowBody;
  assert.deepEqual([gone.stages![0].objects[0].file, gone.tracks], [null, []]);
  assert.equal(flowError(gone as never, []), null);
});

test("tracks are dragged around a composition's, never among them", () => {
  const read = reader({ [CAR]: comp([light("a"), light("b")]) }), live = liveBody(changeLive(flow([put("car", CAR)], [own("x")]), read, (x) => adopt(x, CAR)), read), order = (b: FlowBody) => b.tracks.map((t) => t.name);
  assert.deepEqual(order(moveTracks(live, { kind: "track", id: "x", before: live.tracks[2].id })), ["x", "L a", "L b"]);
  assert.deepEqual(order(moveTracks(live, { kind: "track", id: "x", before: null })), ["L a", "L b", "x"]);
  assert.equal(moveTracks(live, { kind: "track", id: live.tracks[1].id, before: null }), live);
});
