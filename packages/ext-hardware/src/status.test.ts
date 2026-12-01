import { test } from "node:test";
import assert from "node:assert/strict";
import { groupsGlance, linkGlance, powerGlance, type StatusDevice } from "./status.ts";
import type { FixtureLive } from "./lightProxy.ts";

const dev = (id: string, model: string, extra: object = {}): StatusDevice => ({ id, name: id, body: { model, poweredBy: null, ...extra } });
const live = (id: string, link: FixtureLive["link"], telemetry: object | null = null): FixtureLive => ({ id, link, attempt: 0, error: null, telemetry: telemetry && { at: 0, ...telemetry }, state: {} as FixtureLive["state"] });

test("the connection at a glance", () => {
  const mc = dev("a", "aputure-mc");
  assert.deepEqual(linkGlance(mc, live("a", "ready"), true), { tone: "ok", label: "Connected" });
  assert.equal(linkGlance(mc, live("a", "ready"), false).label, "No proxy");
  assert.equal(linkGlance(mc, undefined, true).label, "Not connected");
  assert.equal(linkGlance(dev("a", "aputure-mc", { asleep: true }), live("a", "ready"), true).label, "Asleep");
  assert.equal(linkGlance(mc, live("a", "failed"), true).tone, "danger");
});

test("what a device runs on", () => {
  const bat = dev("b", "neewer-ps099s"), socket = dev("s", "neewer-fs300b"), fed = dev("f", "neewer-fs300b", { poweredBy: "b" }), mc = dev("m", "aputure-mc");
  const all = [bat, socket, fed, mc];
  const lives = [live("b", "ready", { battery: 64, minutesLeft: 90 }), live("m", "ready", { battery: 80, plugged: true })];
  const of = (id: string) => lives.find((l) => l.id === id);
  assert.deepEqual(powerGlance(socket, all, of), { kind: "socket" });
  assert.deepEqual(powerGlance(fed, all, of), { kind: "battery", charge: 64, minutes: 90, from: "b" });
  assert.deepEqual(powerGlance(mc, all, of), { kind: "battery", charge: 80, minutes: undefined, plugged: true });
  // Its own battery, nothing heard yet: a battery without a charge, not a socket.
  assert.deepEqual(powerGlance(mc, all, () => undefined), { kind: "battery", charge: undefined, minutes: undefined });
  // The battery it was set to run on is gone: a socket, as the device page says.
  assert.deepEqual(powerGlance(dev("g", "neewer-fs230b", { poweredBy: "gone" }), all, of), { kind: "socket" });
  assert.deepEqual(powerGlance(dev("c", "bmd-pocket-6k"), all, of), { kind: "own" });
});

test("a flow's declared groups as the phone has them (#518): by name, who listens, none made yet", () => {
  const names: Record<string, string> = { a: "Key", b: "Fill", c: "Back" };
  const phone = [{ address: 0xc003, members: ["b", "a"], listening: ["a"] }, { address: 0xc004, members: ["a", "b", "c"], listening: ["a", "b", "c"] }];
  assert.deepEqual(groupsGlance(phone, [{ name: "Front", devices: ["a", "b"] }, { name: "Rear", devices: ["c", "x"] }], (id) => names[id]), [
    { name: "Front", address: "C003", made: true, all: false, lights: [{ id: "a", name: "Key", listening: true }, { id: "b", name: "Fill", listening: false }] },
    { name: "Rear", address: null, made: false, all: false, lights: [{ id: "c", name: "Back", listening: false }, { id: "x", name: "A device that is gone", listening: false }] },
  ]);
});
