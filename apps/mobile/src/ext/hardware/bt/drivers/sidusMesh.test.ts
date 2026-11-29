import { test } from "node:test";
import assert from "node:assert/strict";
import { k2, k4, ofHex } from "../mesh/crypto.ts";
import { FakeProxyNode, meshLink } from "../mesh/fakeNode.testlib.ts";
import { GROUP_FIRST, type GroupTable } from "../mesh/groups.ts";
import { SeqAllocator } from "../mesh/seq.ts";
import { batteryRequest, cct, curve, effect, effectOff, hsi, intensity, power, statusRequest } from "../codecs/sidus.ts";
import type { Command, Due, Fixture, Telemetry } from "../types.ts";
import { Hub } from "../hubCore.ts";
import { sidusMesh } from "./sidusMesh.ts";

const NET_KEY = ofHex("7dd7364cd842ad18c17c2b820c84c3d6");
const APP_KEY = ofHex("63964771734fbd76e3b40519d1d94a48");
const DEV_KEY = ofHex("0520adad5e0142aa3e325087b4ec16d8");
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
const mc = (id: string, unicast: number, mesh = true): Fixture =>
  ({ id, label: id, kindId: "aputure-mc", address: `DC:2C:26:00:00:0${unicast}`, mesh: mesh ? { networkId: "n1", unicast, elements: 3 } : null, createdAt: "", synced: true });

function setup(status?: Uint8Array, battery?: Uint8Array) {
  const node = new FakeProxyNode({ netKey: NET_KEY, ivIndex: 0x12345678, unicast: 3, devKey: DEV_KEY, composition: new Uint8Array(10), appKey: APP_KEY, status, battery });
  const seq = new SeqAllocator({ load: () => null, save: () => {} });
  const driver = sidusMesh({
    access: () => ({ keysFor: (id) => (id === "n1" ? { keys: { netKey: NET_KEY, net: k2(NET_KEY), appKey: APP_KEY, aid: k4(APP_KEY), ivIndex: 0x12345678, src: 1, devKeyOf: () => undefined }, seq, onIvIndex: () => {} } : null) }),
    wait: async () => {}, setupWaitMs: 100, repeats: 2, setInterval: () => 0, clearInterval: () => {},
  });
  return { node, driver };
}

test("one connection per network; only paired lights can be the proxy", () => {
  const { driver } = setup();
  assert.equal(driver.linkKey(mc("a", 3)), driver.linkKey(mc("b", 6)));
  assert.notEqual(driver.linkKey(mc("c", 0, false)), driver.linkKey(mc("a", 3)));
  assert.deepEqual(driver.addressesFor("mesh:n1", [mc("a", 3), mc("c", 0, false)]), ["DC:2C:26:00:00:03"]);
});

test("opening asks the light what it shows; its report becomes the screen's state", async () => {
  // The light is on, white 4300 K, +3 magenta, 25 %.
  const reported = cct(4300, 0.25, 3);
  reported[1] |= 1;
  reported[0] = (reported[0] + 1) & 0xff;
  const { node, driver } = setup(reported);
  const got: Telemetry[] = [];
  const s = await driver.open(node.link(), [mc("MC 3", 3)], (_id, t) => got.push(t));
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(node.telink.slice(0, 2), [hex(statusRequest()), hex(batteryRequest())]);
  assert.deepEqual(got.at(-1)?.state, { power: true, intensity: 0.25, cct: { kelvin: 4300, gm: 3 }, effect: null });
  await s.close();
});

test("commands reach the light as Telink messages, each sent twice; white keeps the last intensity", async () => {
  const { node, driver } = setup();
  const light = mc("MC 3", 3);
  const s = await driver.open(node.link(), [light], () => {});
  await new Promise((r) => setTimeout(r, 10));
  node.telink.length = 0;
  await s.send(light, { op: "power", on: true });
  await s.send(light, { op: "intensity", value: 0.4 });
  await s.send(light, { op: "cct", kelvin: 3200, gm: -2 });
  await s.send(light, { op: "hsi", h: 120, s: 1, i: 0.8 });
  assert.deepEqual(node.telink, [power(true), power(true), intensity(0.4), intensity(0.4), cct(3200, 0.4, -2), cct(3200, 0.4, -2), hsi(120, 1, 0.8), hsi(120, 1, 0.8)].map(hex));
  await s.send(light, { op: "curve", curve: "s" });
  assert.deepEqual(node.telink.slice(-2), [hex(curve("s")), hex(curve("s"))]);
  await s.close();
});

test("the light's battery page becomes telemetry", async () => {
  const page = Uint8Array.of(0, 0, 0, 0x2c, (77 << 1) | 1, 0xe8, 0x1c, 0, 0, 0x0a);
  page[0] = page.slice(1).reduce((a, b) => a + b, 0) & 0xff;
  const { node, driver } = setup(undefined, page);
  const got: Telemetry[] = [];
  const s = await driver.open(node.link(), [mc("MC 3", 3)], (_id, t) => got.push(t));
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(got.find((t) => t.battery !== undefined), { at: got.find((t) => t.battery !== undefined)!.at, battery: 77, volts: 7.4, minutesLeft: 300, plugged: false });
  await s.close();
});

test("effects: run, intensity re-sends the effect, white ends it, off stops it and asks for the state", async () => {
  const { node, driver } = setup();
  const light = mc("MC 3", 3);
  const s = await driver.open(node.link(), [light], () => {});
  await new Promise((r) => setTimeout(r, 10));
  await s.send(light, { op: "intensity", value: 0.6 });
  node.telink.length = 0;
  await s.send(light, { op: "effect", effect: "faulty_bulb" });
  await s.send(light, { op: "intensity", value: 0.3 });
  await s.send(light, { op: "cct", kelvin: 4300, gm: 0 });
  await s.send(light, { op: "intensity", value: 0.2 });
  await s.send(light, { op: "effect", effect: "fire" });
  await s.send(light, { op: "effect", effect: null });
  const once = (b: Uint8Array) => [hex(b), hex(b)];
  assert.deepEqual(node.telink, [
    ...once(effect("faulty_bulb", 0.6)), ...once(effect("faulty_bulb", 0.3)), ...once(cct(4300, 0.3, 0)), ...once(intensity(0.2)),
    ...once(effect("fire", 0.2)), ...once(effectOff()), hex(statusRequest()),
  ]);
  await s.close();
});

test("an effect's options travel with it and survive an intensity change", async () => {
  const { node, driver } = setup();
  const light = mc("MC 3", 3);
  const s = await driver.open(node.link(), [light], () => {});
  await new Promise((r) => setTimeout(r, 10));
  await s.send(light, { op: "intensity", value: 0.5 });
  node.telink.length = 0;
  const o = { frequency: 2, speed: 9, color: { kelvin: 2700 } };
  await s.send(light, { op: "effect", effect: "faulty_bulb", settings: o });
  await s.send(light, { op: "intensity", value: 0.8 });
  assert.deepEqual(node.telink.filter((_, i) => i % 2 === 0), [hex(effect("faulty_bulb", 0.5, o)), hex(effect("faulty_bulb", 0.8, o))]);
  await s.close();
});

test("a Lightning strike goes out once, with the running effect's options", async () => {
  const { node, driver } = setup();
  const light = mc("MC 3", 3);
  const s = await driver.open(node.link(), [light], () => {});
  await new Promise((r) => setTimeout(r, 10));
  await s.send(light, { op: "intensity", value: 1 });
  const o = { kelvin: 6000, frequency: 3, speed: 4 };
  await s.send(light, { op: "effect", effect: "lightning", settings: o });
  node.telink.length = 0;
  await s.send(light, { op: "trigger" });
  assert.deepEqual(node.telink, [hex(effect("lightning", 1, o, true))]);
  await s.close();
});

test("without the network's keys on this phone the connection is refused", async () => {
  const { node } = setup();
  const driver = sidusMesh({ access: () => ({ keysFor: () => null }) });
  await assert.rejects(driver.open(node.link(), [mc("MC 3", 3)], () => {}), /keys are not on this device/);
});

/** Three MCs of one network, each on and showing white 4300 K at 25 %; `silent` ones are off. */
function threeLights(o: { groups?: boolean; silent?: number[] } = {}) {
  const page = cct(4300, 0.25, 0);
  page[1] |= 1;
  page[0] = (page[0] + 1) & 0xff;
  const nodes = [3, 6, 9].map((unicast) => new FakeProxyNode({
    netKey: NET_KEY, ivIndex: 0x12345678, unicast, devKey: DEV_KEY, composition: new Uint8Array(10), appKey: APP_KEY,
    status: o.silent?.includes(unicast) ? undefined : page, deaf: () => !!o.silent?.includes(unicast),
  }));
  const store = { saved: null as GroupTable | null };
  const seq = new SeqAllocator({ load: () => null, save: () => {} });
  const driver = sidusMesh({
    access: () => ({ keysFor: () => ({
      keys: { netKey: NET_KEY, net: k2(NET_KEY), appKey: APP_KEY, aid: k4(APP_KEY), ivIndex: 0x12345678, src: 1, devKeyOf: () => DEV_KEY }, seq, onIvIndex: () => {},
      ...(o.groups === false ? {} : { groups: { load: () => store.saved, save: (t: GroupTable) => { store.saved = t; } } }),
    }) }),
    wait: async () => {}, setupWaitMs: 100, repeats: 2, setInterval: () => 0, clearInterval: () => {}, log: process.env.DBG ? (l, e, d) => console.log(l, e, JSON.stringify(d)) : undefined,
  });
  return { driver, nodes, lights: [mc("a", 3), mc("b", 6), mc("c", 9)], store };
}

/** The three on one connection, opened by the driver. */
async function three(o: { groups?: boolean; silent?: number[] } = {}) {
  const { driver, nodes, lights, store } = threeLights(o);
  const s = await driver.open(meshLink(nodes), lights, () => {});
  const settle = () => new Promise((r) => setTimeout(r, 30));
  await settle();
  const clear = () => { for (const n of nodes) { n.telink.length = 0; n.telinkTo.length = 0; } };
  clear();
  const due = (i: number, cmd: Command): Due => ({ fixture: lights[i], cmd });
  /** What each light got: [payload, destination] once per message (each goes out twice). */
  const got = () => nodes.map((n) => n.telink.flatMap((t, i) => (i % 2 ? [] : [[t, n.telinkTo[i]]])));
  return { s, nodes, lights, store, settle, clear, due, got };
}

test("lights that get the same message at the same moment share one write to a group they listen to (#426)", async () => {
  const { s, nodes, lights, settle, due, got } = await three();
  await s.prepare!([lights], 1000);
  await settle();
  assert.deepEqual(nodes.map((n) => n.subscriptions), [[GROUP_FIRST], [GROUP_FIRST], [GROUP_FIRST]]);
  const all = [due(0, { op: "intensity", value: 0.4 }), due(1, { op: "intensity", value: 0.4 }), due(2, { op: "intensity", value: 0.4 })];
  assert.deepEqual(await s.round!(all[0], all.slice(1)), all);
  const one = [[hex(intensity(0.4)), GROUP_FIRST]];
  assert.deepEqual(got(), [one, one, one]);
  await s.close();
});

test("until a group exists every light gets its own message; a set seen twice gets its group", async () => {
  const { s, nodes, settle, clear, due, got } = await three();
  const a = due(0, { op: "intensity", value: 0.4 }), b = due(1, { op: "intensity", value: 0.4 });
  assert.deepEqual(await s.round!(a, [b]), [a]);
  assert.deepEqual(got(), [[[hex(intensity(0.4)), 3]], [], []]);
  assert.deepEqual(await s.round!(b, []), [b]);
  const a2 = due(0, { op: "intensity", value: 0.5 }), b2 = due(1, { op: "intensity", value: 0.5 });
  assert.deepEqual(await s.round!(a2, [b2]), [a2], "seen the second time: the group is being made");
  await s.round!(b2, []);
  await settle();
  assert.deepEqual(nodes.map((n) => n.subscriptions), [[GROUP_FIRST], [GROUP_FIRST], []]);
  clear();
  const a3 = due(0, { op: "intensity", value: 0.6 }), b3 = due(1, { op: "intensity", value: 0.6 });
  assert.deepEqual(await s.round!(a3, [b3]), [a3, b3]);
  assert.deepEqual(got(), [[[hex(intensity(0.6)), GROUP_FIRST]], [[hex(intensity(0.6)), GROUP_FIRST]], []]);
  await s.close();
});

test("the same brightness with different colours, brighter: the colours one by one at the old brightness, then the brightness as one", async () => {
  const { s, lights, settle, due, got } = await three();
  await s.prepare!([[lights[0], lights[1]]], 1000);
  await settle();
  const a = due(0, { op: "hsi", h: 0, s: 1, i: 0.5 }), b = due(1, { op: "hsi", h: 120, s: 1, i: 0.5 });
  assert.deepEqual(await s.round!(a, [b]), []);
  assert.deepEqual(await s.round!(b, [a]), []);
  assert.deepEqual(await s.round!(a, [b]), [a, b]);
  assert.deepEqual(got(), [
    [[hex(hsi(0, 1, 0.25)), 3], [hex(intensity(0.5)), GROUP_FIRST]],
    [[hex(hsi(120, 1, 0.25)), 6], [hex(intensity(0.5)), GROUP_FIRST]],
    [],
  ]);
  await s.close();
});

test("the same brightness with different looks, darker: the brightness as one first, then each look", async () => {
  const { s, lights, settle, due, got } = await three();
  await s.prepare!([[lights[0], lights[1]]], 1000);
  await settle();
  const a = due(0, { op: "hsi", h: 240, s: 1, i: 0.1 }), b = due(1, { op: "cct", kelvin: 3200, gm: 0, intensity: 0.1 });
  assert.deepEqual(await s.round!(a, [b]), []);
  assert.deepEqual(await s.round!(b, [a]), [b]);
  assert.deepEqual(await s.round!(a, []), [a]);
  assert.deepEqual(got(), [
    [[hex(intensity(0.1)), GROUP_FIRST], [hex(hsi(240, 1, 0.1)), 3]],
    [[hex(intensity(0.1)), GROUP_FIRST], [hex(cct(3200, 0.1, 0)), 6]],
    [],
  ]);
  await s.close();
});

test("the same look and brightness on every light: one message with both, no split", async () => {
  const { s, lights, settle, due, got } = await three();
  await s.prepare!([lights], 1000);
  await settle();
  const all = [0, 1, 2].map((i) => due(i, { op: "hsi", h: 60, s: 1, i: 0.8 }));
  assert.deepEqual(await s.round!(all[0], all.slice(1)), all);
  const one = [[hex(hsi(60, 1, 0.8)), GROUP_FIRST]];
  assert.deepEqual(got(), [one, one, one]);
  await s.close();
});

test("without a group to carry the brightness nothing is split: one message per light as before", async () => {
  const { s, due, got } = await three({ groups: false });
  const a = due(0, { op: "hsi", h: 0, s: 1, i: 0.5 }), b = due(1, { op: "hsi", h: 120, s: 1, i: 0.5 });
  assert.deepEqual(await s.round!(a, [b]), [a]);
  assert.deepEqual(await s.round!(b, []), [b]);
  assert.deepEqual(got(), [[[hex(hsi(0, 1, 0.5)), 3]], [[hex(hsi(120, 1, 0.5)), 6]], []]);
  await s.close();
});

test("a light that is off is left out of the group's write and keeps its own message", async () => {
  const { s, nodes, lights, settle, due, got } = await three({ silent: [9] });
  await s.prepare!([lights], 1000);
  await settle();
  assert.deepEqual(nodes.map((n) => n.subscriptions), [[GROUP_FIRST], [GROUP_FIRST], []]);
  const all = [0, 1, 2].map((i) => due(i, { op: "intensity", value: 0.7 }));
  assert.deepEqual(await s.round!(all[0], all.slice(1)), [all[0], all[1]]);
  assert.deepEqual(await s.round!(all[2], []), [all[2]]);
  assert.deepEqual(got(), [[[hex(intensity(0.7)), GROUP_FIRST]], [[hex(intensity(0.7)), GROUP_FIRST]], [[hex(intensity(0.7)), 9]]]);
  await s.close();
});

test("a colour or white that did not change goes as the brightness alone; after power off the whole look again", async () => {
  const { s, lights, clear, got } = await three();
  const a = lights[0];
  await s.send(a, { op: "hsi", h: 120, s: 1, i: 0.8 });
  await s.send(a, { op: "hsi", h: 120, s: 1, i: 0.3 });
  await s.send(a, { op: "hsi", h: 120, s: 0.5, i: 0.3 });
  assert.deepEqual(got()[0].map((x) => x[0]), [hsi(120, 1, 0.8), intensity(0.3), hsi(120, 0.5, 0.3)].map(hex));
  clear();
  // The light's own report said white 4300 K: the same white at another brightness is the brightness alone too.
  await s.send(lights[1], { op: "cct", kelvin: 4300, gm: 0, intensity: 0.6 });
  assert.deepEqual(got()[1].map((x) => x[0]), [hex(intensity(0.6))]);
  clear();
  await s.send(a, { op: "power", on: false });
  await s.send(a, { op: "power", on: true });
  await s.send(a, { op: "hsi", h: 120, s: 0.5, i: 0.9 });
  assert.deepEqual(got()[0].map((x) => x[0]), [power(false), power(true), hsi(120, 0.5, 0.9)].map(hex));
  await s.close();
});

test("an effect stopped on several lights at once: one message, then each is asked what it shows", async () => {
  const { s, lights, settle, clear, due, nodes } = await three();
  await s.prepare!([[lights[0], lights[1]]], 1000);
  await settle();
  const on = [0, 1].map((i) => due(i, { op: "effect", effect: "fire" }));
  assert.deepEqual(await s.round!(on[0], [on[1]]), on);
  clear();
  const off = [0, 1].map((i) => due(i, { op: "effect", effect: null }));
  assert.deepEqual(await s.round!(off[0], [off[1]]), off);
  assert.deepEqual(nodes.slice(0, 2).map((n) => [n.telink, n.telinkTo]), [3, 6].map((u) => [[hex(effectOff()), hex(effectOff()), hex(statusRequest())], [GROUP_FIRST, GROUP_FIRST, u]]));
  await s.close();
});

test("a fade of colour and brightness on lights of different colours: after a first half the next message is whole, so neither half starves", async () => {
  const { s, lights, settle, due, got } = await three();
  await s.prepare!([[lights[0], lights[1]]], 1000);
  await settle();
  // Tick 1: both brighter, each its own hue. a's turn: its colour first.
  let a = due(0, { op: "hsi", h: 10, s: 1, i: 0.3 }), b = due(1, { op: "hsi", h: 200, s: 1, i: 0.3 });
  assert.deepEqual(await s.round!(a, [b]), []);
  // Tick 2 replaced both commands before b's turn: b starts its own split, a (halfway) gets everything at once.
  a = due(0, { op: "hsi", h: 12, s: 1, i: 0.35 }); b = due(1, { op: "hsi", h: 202, s: 1, i: 0.35 });
  assert.deepEqual(await s.round!(b, [a]), []);
  assert.deepEqual(await s.round!(a, [b]), [a]);
  assert.deepEqual(got().slice(0, 2), [
    [[hex(hsi(10, 1, 0.25)), 3], [hex(hsi(12, 1, 0.35)), 3]],
    [[hex(hsi(202, 1, 0.25)), 6]],
  ]);
  await s.close();
});

test("through the hub: three lights in three colours come on at one keyframe with one message (#426)", async () => {
  const { driver, nodes, lights } = threeLights();
  const hub = new Hub({
    fixtures: () => lights, driverFor: () => driver, connect: async () => meshLink(nodes),
    timers: { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
    clock: { now: () => Date.now(), wait: (ms) => new Promise((r) => setTimeout(r, ms)) },
    log: () => {},
  });
  const release = hub.acquire(lights.map((l) => l.id), "sequence");
  for (let i = 0; i < 50 && hub.status("a").link !== "ready"; i++) await new Promise((r) => setTimeout(r, 20));
  await hub.prepare([lights.map((l) => l.id)], 1000);
  await new Promise((r) => setTimeout(r, 50));
  for (const n of nodes) { n.telink.length = 0; n.telinkTo.length = 0; }
  const hues = [0, 120, 240];
  // What the flow player sends: the colours while the lights are dark (pre-roll)…
  await Promise.all(lights.map((l, i) => hub.send(l.id, { op: "hsi", h: hues[i], s: 1, i: 0 })));
  const dark = nodes.map((n) => n.telink.length);
  // …then, at the keyframe, each light's colour again with the new brightness.
  await Promise.all(lights.map((l, i) => hub.send(l.id, { op: "hsi", h: hues[i], s: 1, i: 0.1 })));
  const at = nodes.map((n, i) => [n.telink.slice(dark[i]), n.telinkTo.slice(dark[i])]);
  const one = [[hex(intensity(0.1)), hex(intensity(0.1))], [GROUP_FIRST, GROUP_FIRST]];
  assert.deepEqual(at, [one, one, one], "the same message to the group, twice 40 ms apart, and nothing else");
  // Going dark was one message for all too (the brightness first), then each light's colour.
  assert.deepEqual(nodes.map((n, i) => n.telink.slice(0, dark[i]).filter((_, j) => j % 2 === 0)), hues.map((h) => [hex(intensity(0)), hex(hsi(h, 1, 0))]));
  assert.deepEqual(lights.map((l) => hub.status(l.id).state.hsi), hues.map((h) => ({ h, s: 1, i: 0.1 })));
  release();
  hub.suspend();
});

test("the standard transition test: Light Lightness Set twice with one transaction id, then Lightness Get, to the light's own address", async () => {
  const { node, driver } = setup();
  const light = mc("MC 3", 3);
  const s = await driver.open(node.link(), [light], () => {});
  await new Promise((r) => setTimeout(r, 10));
  const before = node.received.length;
  await s.send(light, { op: "meshFade", via: "lightness", level: 0.5, ms: 3000 });
  await s.send(light, { op: "meshFade", via: "level", level: 1, ms: 1000 });
  assert.deepEqual(node.received.slice(before).map((r) => [r.dst, hex(Uint8Array.from([r.access.opcode >> 8, r.access.opcode & 0xff, ...r.access.params]))]), [
    [3, "824d0080011e00"], [3, "824d0080011e00"], [3, "824b"],
    [3, "8207ff7f020a00"], [3, "8207ff7f020a00"], [3, "824b"],
  ]);
  await s.close();
});
