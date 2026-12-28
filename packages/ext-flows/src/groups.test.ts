import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { LightCommand } from "@openclapper/ext-hardware";
import { START_KEYFRAME, type Flow, type FlowTrack, type Keyframe } from "./flow.ts";
import { addGroup, groupLinks, keepGroupsTogether, moveTracks, parseFlowGroups, removeGroup, renameGroup, setTrackGroup, type FlowGroup } from "./groups.ts";
import { groupDevices } from "./drive.ts";
import { removeTrack } from "./edit.ts";
import { flowError, type FlowBody } from "./index.ts";
import { FlowEmitter } from "./player.ts";

const kf = (at: number, x: Omit<Keyframe, "id" | "at">, id = `k${at}`): Keyframe => ({ id, at, ...x });
const start = (x: Omit<Keyframe, "id" | "at">) => kf(0, x, START_KEYFRAME);
const mc = (id: string, keyframes: Keyframe[], more: Partial<FlowTrack> = {}): FlowTrack => ({ id, name: id, model: "aputure-mc", device: `dev-${id}`, keyframes, ...more });
const body = (tracks: FlowTrack[], groups?: FlowGroup[]): FlowBody => ({ durationMs: 10_000, loop: false, tracks, markers: [], ...(groups ? { groups } : {}) });

const dark = { power: true, intensity: 0 };

test("groups are checked strictly: mesh lights only, a track in one group, a removed track ignored (#518)", () => {
  const tracks = [mc("a", [start(dark)]), mc("b", [start(dark)]), { ...mc("n", [start(dark)]), model: "neewer-fs230b" }];
  assert.deepEqual(parseFlowGroups(undefined, tracks), { groups: [] });
  assert.deepEqual(parseFlowGroups([{ id: "g", name: " Key ", tracks: ["a", "gone", "b"] }], tracks), { groups: [{ id: "g", name: "Key", tracks: ["a", "b"] }] });
  assert.match((parseFlowGroups([{ id: "g", name: "K", tracks: ["a", "n"] }], tracks) as { error: string }).error, /mesh/);
  assert.match((parseFlowGroups([{ id: "g", name: "K", tracks: ["a"] }, { id: "h", name: "L", tracks: ["a", "b"] }], tracks) as { error: string }).error, /one group/);
  assert.match((parseFlowGroups([{ id: "g", name: "K", tracks: [] }, { id: "g", name: "L", tracks: [] }], tracks) as { error: string }).error, /unique/);
  assert.match((parseFlowGroups([{ id: "g", name: "", tracks: [] }], tracks) as { error: string }).error, /name/);
  // The body check takes them; a body without groups is a flow without groups.
  assert.equal(flowError({ ...body(tracks), groups: [{ id: "g", name: "K", tracks: ["a", "b"] }] } as unknown as Record<string, unknown>), null);
  assert.equal(flowError(body(tracks) as unknown as Record<string, unknown>), null);
});

test("editing groups: a track joins next to its group, leaves it, a removed track leaves it; an empty group is gone", () => {
  const b0 = body([mc("a", [start(dark)]), mc("x", [start(dark)]), mc("b", [start(dark)]), { ...mc("n", [start(dark)]), model: "neewer-fs230b" }]);
  const b1 = addGroup(b0, "g", ["a"]);
  assert.deepEqual(b1.groups, [{ id: "g", name: "Group 1", tracks: ["a"] }]);
  const b2 = setTrackGroup(b1, "b", "g");
  assert.deepEqual(b2.tracks.map((t) => t.id), ["a", "b", "x", "n"], "b moves next to a");
  assert.deepEqual(b2.groups?.[0].tracks, ["a", "b"]);
  assert.equal(setTrackGroup(b2, "n", "g"), b2, "a NEEWER cannot be grouped");
  assert.deepEqual(addGroup(b2, "h", ["b"]).groups, [{ id: "g", name: "Group 1", tracks: ["a"] }, { id: "h", name: "Group 2", tracks: ["b"] }], "a track is in one group at most");
  assert.equal(renameGroup(b2, "g", "  Key  ").groups?.[0].name, "Key");
  assert.equal(setTrackGroup(setTrackGroup(b2, "a", null), "b", null).groups, undefined, "a group left without tracks is gone");
  assert.deepEqual(removeTrack(b2, "a").groups, [{ id: "g", name: "Group 1", tracks: ["b"] }]);
  assert.deepEqual(removeGroup(b2, "g").tracks.map((t) => t.id), ["a", "b", "x", "n"], "the tracks stay");
  assert.equal(removeGroup(b2, "g").groups, undefined);
});

test("a group's tracks stay together: kept as one block, moved as one", () => {
  const tracks = ["a", "x", "b", "y"].map((id) => mc(id, [start(dark)]));
  const groups = [{ id: "g", name: "G", tracks: ["a", "b"] }];
  assert.deepEqual(keepGroupsTogether(tracks, groups).map((t) => t.id), ["a", "b", "x", "y"]);
  const b = body(keepGroupsTogether(tracks, groups), groups);
  const ids = (m: Parameters<typeof moveTracks>[1]) => moveTracks(b, m).tracks.map((t) => t.id);
  assert.deepEqual(ids({ kind: "group", id: "g", before: null }), ["x", "y", "a", "b"], "the whole group moves");
  assert.deepEqual(ids({ kind: "group", id: "g", before: "y" }), ["x", "a", "b", "y"]);
  assert.deepEqual(ids({ kind: "track", id: "b", before: "a" }), ["b", "a", "x", "y"], "within the group: reordered");
  assert.deepEqual(ids({ kind: "track", id: "a", before: null }), ["b", "a", "x", "y"], "null: to the group's end");
  assert.deepEqual(ids({ kind: "track", id: "a", before: "y" }), ["b", "a", "x", "y"], "a grouped track never leaves its group");
  assert.deepEqual(ids({ kind: "track", id: "y", before: "b" }), ["y", "a", "b", "x"], "into a group: before it, not in it");
  assert.deepEqual(moveTracks(b, { kind: "track", id: "y", before: "b" }).groups, groups);
  assert.deepEqual(ids({ kind: "track", id: "x", before: null }), ["a", "b", "y", "x"]);
  assert.equal(moveTracks(b, { kind: "group", id: "nope", before: null }), b);
});

test("the lights a group reaches: its assigned, unmuted tracks, two or more", () => {
  const b = body([mc("a", [start(dark)]), mc("b", [start(dark)]), mc("c", [start(dark)], { muted: true }), mc("d", [start(dark)], { device: null }), mc("e", [start(dark)]), mc("f", [start(dark)])],
    [{ id: "g", name: "G", tracks: ["a", "b", "c", "d"] }, { id: "h", name: "H", tracks: ["e", "gone"] }]);
  assert.deepEqual(groupDevices(b), [["dev-a", "dev-b"]]);
});

// a and b come on together at 2 s in different colours (one brightness, after pre-roll), then go to different levels at 4 s;
// at 6 s only a changes; c is not in the group and does what a does.
const shared = () => body([
  mc("a", [start({ ...dark, hue: 0, sat: 1 }), kf(2000, { intensity: 0.5 }), kf(4000, { intensity: 0.8 }), kf(6000, { intensity: 0.2 })]),
  mc("b", [start({ ...dark, hue: 240, sat: 1 }), kf(2000, { intensity: 0.5 }), kf(4000, { intensity: 0.6 })]),
  mc("c", [start({ ...dark, hue: 0, sat: 1 }), kf(2000, { intensity: 0.5 }), kf(4000, { intensity: 0.8 }), kf(6000, { intensity: 0.2 })]),
], [{ id: "g", name: "G", tracks: ["a", "b"] }]);

test("where a group goes out as one: the same change on all of its tracks; different values or only some changing are not", () => {
  assert.deepEqual(groupLinks(shared()), [{ group: "g", at: 2000 }]);
  // The start keyframes: the same state on both, so one message when played from the start.
  const same = body([mc("a", [start(dark)]), mc("b", [start(dark)])], [{ id: "g", name: "G", tracks: ["a", "b"] }]);
  assert.deepEqual(groupLinks(same), [{ group: "g", at: 0 }]);
  // The same step of the same fade: the keyframe it fades into is marked.
  const fade = body([mc("a", [start({ ...dark, kelvin: 4000 }), kf(3000, { intensity: 1, fadeIn: "linear" })]), mc("b", [start({ ...dark, kelvin: 4000 }), kf(3000, { intensity: 1, fadeIn: "linear" })])], [{ id: "g", name: "G", tracks: ["a", "b"] }]);
  assert.deepEqual(groupLinks(fade).map((l) => l.at), [0, 3000]);
});

test("the player sends a group's same change with the group's lights, and everything else alone", () => {
  const sent: { device: string; cmd: LightCommand; together?: readonly string[] }[] = [];
  const e = new FlowEmitter(), f: Flow = { id: "f", name: "F", updatedAt: "", ...shared() };
  const at = (t: number) => { sent.length = 0; e.emit(f, t - 100, true, () => {}); sent.length = 0; e.emit(f, t, true, (device, cmd, together) => sent.push({ device, cmd, ...(together ? { together } : {}) })); return [...sent]; };
  e.emit(f, 0, true, () => {});
  const two = at(2000);
  assert.deepEqual(two.filter((x) => x.device !== "dev-c").map((x) => [x.device, x.together]), [["dev-a", ["dev-a", "dev-b"]], ["dev-b", ["dev-a", "dev-b"]]]);
  assert.equal(two.find((x) => x.device === "dev-c")?.together, undefined, "not in the group");
  const four = at(4000), six = at(6000);
  assert.ok(four.length >= 3 && four.every((x) => !x.together), "different levels");
  assert.ok(six.length >= 2 && six.every((x) => !x.together), "only a changes");
  // A muted track leaves the group with one light: no group.
  const m: Flow = { ...f, tracks: f.tracks.map((t) => (t.id === "b" ? { ...t, muted: true } : t)) };
  const e2 = new FlowEmitter(), got: (readonly string[] | undefined)[] = [];
  e2.emit(m, 1900, true, () => {});
  e2.emit(m, 2000, true, (_d, _c, together) => got.push(together));
  assert.ok(got.length && got.every((x) => x === undefined));
});
