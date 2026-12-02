import { test } from "node:test";
import assert from "node:assert/strict";
import { compareNames, deviceGroupOf, deviceGroupsOf, matchParts, groupDevices, groupSleepActions, isFiltering, passesFilter } from "./listing.ts";
import type { StatusDevice } from "./status.ts";

const dev = (name: string, model: string, extra: object = {}): StatusDevice => ({ id: name, name, body: { model, ...extra } });
const all = [
  dev("Cam A", "bmd-pocket-6k"), dev("Key", "neewer-fs300b"), dev("Bat 1", "neewer-ps099s", { asleep: true }), dev("Fill", "aputure-mc"),
  dev("Tx", "hollyland-mars-400s-pro"), dev("Back", "neewer-fs230b", { asleep: true }), dev("Odd", "gone-model"), dev("Rim", "aputure-mc"),
];
const on = new Set(["Key", "Fill"]);
const connected = (d: StatusDevice) => on.has(d.id);

test("groups by kind: lights by brand, then batteries, cameras, transmitters, unknown last", () => {
  const g = groupDevices(all, connected);
  assert.deepEqual(g.map((x) => [x.label, x.devices.map((d) => d.name), x.asleep]), [
    ["Aputure lights", ["Fill", "Rim"], 0],
    ["NEEWER lights", ["Key", "Back"], 1],
    ["Batteries", ["Bat 1"], 1],
    ["Cameras", ["Cam A"], 0],
    ["Video transmitters", ["Tx"], 0],
    ["Other devices", ["Odd"], 0],
  ]);
  assert.equal(deviceGroupOf(dev("x", "aputure-mc")).key, "light:Aputure");
});

test("filters: name in any case, connection, sleep; emptied groups go", () => {
  assert.deepEqual(groupDevices(all, connected, { query: " rI " }).map((x) => x.devices.map((d) => d.name)), [["Rim"]]);
  assert.deepEqual(groupDevices(all, connected, { link: "connected" }).map((x) => x.label), ["Aputure lights", "NEEWER lights"]);
  assert.deepEqual(groupDevices(all, connected, { link: "not", sleep: "asleep" }).map((x) => x.devices.map((d) => d.name)), [["Back"], ["Bat 1"]]);
  assert.equal(groupDevices(all, connected, { sleep: "awake" }).flatMap((x) => x.devices).some((d) => d.name === "Back"), false);
  assert.deepEqual(groupDevices(all, connected, { query: "nothing" }), []);
  assert.equal(passesFilter(dev("Key", "neewer-fs300b"), true, {}), true);
  assert.equal(isFiltering({ query: "  " }), false);
  assert.equal(isFiltering({ sleep: "asleep" }), true);
});

test("names sort as a person counts, and a search marks its hits", () => {
  assert.deepEqual(["10", "2", "12", "1", "Key 10", "key 9"].sort(compareNames), ["1", "2", "10", "12", "key 9", "Key 10"]);
  assert.deepEqual(matchParts("12", "2"), [{ text: "1", hit: false }, { text: "2", hit: true }]);
  assert.deepEqual(matchParts("Rim rim", " RI "), [{ text: "Ri", hit: true }, { text: "m ", hit: false }, { text: "ri", hit: true }, { text: "m", hit: false }]);
  assert.deepEqual(matchParts("Key", ""), [{ text: "Key", hit: false }]);
  assert.deepEqual(matchParts("Key", "x"), [{ text: "Key", hit: false }]);
});

test("one group in focus; the tabs list every group whatever the filter", () => {
  assert.deepEqual(groupDevices(all, connected, { group: "light:Aputure" }).map((x) => x.label), ["Aputure lights"]);
  assert.deepEqual(groupDevices(all, connected, { group: "light:Aputure", query: "bat" }), []);
  assert.deepEqual(deviceGroupsOf(all).map((x) => x.key), groupDevices(all, connected).map((x) => x.key));
});

test("a group's header offers what applies", () => {
  assert.deepEqual(groupSleepActions({ devices: [1, 2], asleep: 0 }), { sleep: true, wake: false });
  assert.deepEqual(groupSleepActions({ devices: [1, 2], asleep: 2 }), { sleep: false, wake: true });
  assert.deepEqual(groupSleepActions({ devices: [1, 2], asleep: 1 }), { sleep: true, wake: true });
});
