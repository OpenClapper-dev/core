import { test } from "node:test";
import assert from "node:assert/strict";
import { FIXTURE_KINDS, fixtureKind, hsiCss, isBleAddress } from "./lighting.ts";
import type { RemoteItem } from "./remote.ts";

test("kind ids are unique and stable", () => {
  const ids = FIXTURE_KINDS.map((k) => k.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ["neewer-fs230b", "neewer-fs300b", "neewer-ps099s", "aputure-mc", "bmd-pocket-6k"]);
});

test("capabilities are consistent", () => {
  for (const k of FIXTURE_KINDS) {
    if (k.caps.cct) assert.ok(k.caps.cct.min < k.caps.cct.max, k.id);
    if (k.caps.cct?.gm) assert.ok(k.caps.cct.gm.min < 0 && k.caps.cct.gm.max > 0, k.id);
    // A fixture with nothing to set reports something (a camera is controlled by its own messages).
    if (!k.caps.power && !k.caps.intensity && !k.caps.camera) assert.ok(k.caps.telemetry.length > 0, k.id);
  }
  assert.equal(fixtureKind("aputure-mc")?.transport, "mesh");
  assert.equal(fixtureKind("nope"), undefined);
});

test("BLE addresses as Android reports them", () => {
  assert.ok(isBleAddress("A4:C1:38:0B:2F:9E"));
  assert.ok(!isBleAddress("a4:c1:38:0b:2f:9e"));
  assert.ok(!isBleAddress("A4C1380B2F9E"));
  assert.ok(!isBleAddress(null));
});

test("the MC offers nine of the fifteen first-generation effects and Fade in, all of them known ids", async () => {
  const { EFFECTS } = await import("./lighting.ts");
  const mc = fixtureKind("aputure-mc")!;
  assert.equal(mc.caps.effects?.length, 10);
  assert.ok(mc.caps.effects!.includes("fade_in"));
  assert.ok(mc.caps.effects!.every((id) => EFFECTS.some((e) => e.id === id)));
  assert.ok(!mc.caps.effects!.includes("strobe"));
});

test("a light's colour is its hue mixed with white by the saturation", () => {
  assert.equal(hsiCss(0, 1), "rgb(255, 0, 0)");
  assert.equal(hsiCss(120, 1), "rgb(0, 255, 0)");
  assert.equal(hsiCss(240, 0.5), "rgb(128, 128, 255)");
  assert.equal(hsiCss(77, 0), "rgb(255, 255, 255)");
  assert.equal(hsiCss(360, 1), hsiCss(0, 1));
});

test("each effect with options says how it takes its light, and holds a locked one where it can", async () => {
  const { effectLightKind, effectHolds, holdEffect, effectLight } = await import("./effects.ts");
  const { EFFECT_OPTIONS } = await import("./lighting.ts");
  for (const id of Object.keys(EFFECT_OPTIONS) as (keyof typeof EFFECT_OPTIONS)[]) assert.ok(["white", "either", "whiteChoice", "own"].includes(effectLightKind(id)), id);
  assert.equal(effectLightKind("paparazzi"), "white");
  assert.equal(effectLightKind("faulty_bulb"), "either");
  assert.equal(effectLightKind("cop_car"), "own");
  assert.equal(effectLightKind("nw_candle"), "white");
  assert.equal(effectLightKind("nw_cct_loop"), "own");
  // A locked white: paparazzi takes its temperature, faulty bulb turns white at it, cop car cannot.
  assert.equal(holdEffect("paparazzi", { kelvin: 3000, frequency: 2 }, { mode: "white", kelvin: 4600 })!.kelvin, 4600);
  assert.equal(holdEffect("paparazzi", { kelvin: 3000, frequency: 2 }, { mode: "white" })!.kelvin, 3000);
  assert.deepEqual(holdEffect("faulty_bulb", { color: { h: 10, s: 1 } }, { mode: "white", kelvin: 4600 })!.color, { kelvin: 4600 });
  assert.equal(effectHolds("cop_car", { mode: "white" }), false);
  assert.equal(holdEffect("fireworks", { choice: 2 }, { mode: "white" })!.choice, 0);
  // A locked colour: only an effect with a colour option; a hue held, the saturation free.
  assert.deepEqual(holdEffect("pulsing", { color: { kelvin: 3000 } }, { mode: "colour", h: 200, s: 0.5 })!.color, { h: 200, s: 0.5 });
  assert.deepEqual(holdEffect("pulsing", { color: { h: 10, s: 0.3 } }, { mode: "colour", h: 200 })!.color, { h: 200, s: 0.3 });
  assert.equal(effectHolds("paparazzi", { mode: "colour" }), false);
  // What is drawn while it runs.
  assert.deepEqual(effectLight("faulty_bulb", { color: { kelvin: 4600 } }), { kelvin: 4600 });
  assert.deepEqual(effectLight("cop_car", { choice: 1 }), { h: 228, s: 1 });
  assert.equal(effectLight("party_lights"), null);
});

test("passive mode: what holds a light, and what is left at 0", async () => {
  const { holdModes, parseClaim } = await import("./passive.ts");
  const a = "11111111-1111-4111-8111-111111111111", b = "22222222-2222-4222-8222-222222222222", c = "33333333-3333-4333-8333-333333333333";
  const lights = [{ id: a }, { id: b, keepOn: true }, { id: c }];
  // Nothing holds: passive, unless kept on.
  assert.deepEqual([...holdModes(lights, []).values()], ["passive", "hand", "passive"]);
  // The Hardware tab open: every light by hand.
  assert.deepEqual([...holdModes(lights, [{ hand: true, flows: [] }]).values()], ["hand", "hand", "hand"]);
  // A flow Live with a: a follows it; a passive flow puts b to 0 despite Keep on, and wins over another flow.
  assert.deepEqual([...holdModes(lights, [{ hand: false, flows: [{ devices: [a], passive: false }] }, { hand: true, flows: [{ devices: [b, a], passive: true }] }]).values()], ["flowOff", "flowOff", "hand"]);
  assert.deepEqual(parseClaim({ hand: true, flows: [{ devices: [a], passive: false }] }), { hand: true, flows: [{ devices: [a], passive: false }] });
  assert.equal(parseClaim({ hand: "yes", flows: [] }), null);
  assert.equal(parseClaim({ hand: false, flows: [{ devices: ["x"], passive: false }] }), null);
  // A flow's declared groups (#518): sets of two or more devices.
  assert.deepEqual(parseClaim({ hand: false, flows: [{ devices: [a, b], passive: false, groups: [[a, b]] }] }), { hand: false, flows: [{ devices: [a, b], passive: false, groups: [[a, b]] }] });
  assert.equal(parseClaim({ hand: false, flows: [{ devices: [a], passive: false, groups: [[a]] }] }), null);
  assert.equal(parseClaim({ hand: false, flows: [{ devices: [a], passive: false, groups: [["x", a]] }] }), null);
});

test("a remote: panes of chosen controls, checked for shape; a tool is one switch for the outputs picked", async () => {
  const { remoteError, toolValue, toolCommands, toolLabel } = await import("./remote.ts");
  const { holdModes } = await import("./passive.ts");
  const dev = "11111111-1111-4111-8111-111111111111";
  const ok = { panes: [{ id: "p1", device: dev, items: [{ control: "record" }, { control: "iso" }, { tool: "false-colour", outputs: ["hdmi"] }] }, { id: "p2", device: null, title: "Key", items: [] }] };
  assert.equal(remoteError(ok), null);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ control: "iso" }, { control: "iso" }] }] })!, /once/);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ tool: "false-colour", outputs: [] }] }] })!, /outputs/);
  assert.match(remoteError({ panes: [{ id: "p1", device: "x", items: [] }] })!, /device/);
  // Half the width: a flag on a control or a tool.
  assert.equal(remoteError({ panes: [{ id: "p1", device: dev, items: [{ control: "iso", half: true }, { tool: "zebra", outputs: ["lcd"], half: true }] }] }), null);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ control: "iso", half: "yes" }] }] })!, /half/);
  // A choice with only some of its options: checked, and shown as buttons when few.
  assert.equal(remoteError({ panes: [{ id: "p1", device: dev, items: [{ control: "iso", only: [100, 1250] }] }] }), null);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ control: "iso", only: [] }] }] })!, /only/);
  const { remoteControl } = await import("./remote.ts");
  const iso = { id: "iso", label: "ISO", group: "Exposure", kind: "choice" as const, display: "select" as const, options: [100, 400, 1250, 3200].map((v) => ({ value: v, label: String(v) })) };
  const few = remoteControl(iso, { control: "iso", only: [100, 1250] }) as typeof iso;
  assert.deepEqual([few.options.map((o) => o.value), few.display], [[100, 1250], "segmented"]);
  assert.equal(remoteControl(iso, { control: "iso" }), iso);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [] }, { id: "p1", device: dev, items: [] }] })!, /its own/);
  const it = { tool: "false-colour" as const, outputs: ["lcd" as const, "hdmi" as const] };
  assert.equal(toolLabel(it), "False colour");
  assert.equal(toolLabel({ tool: "false-colour", outputs: ["hdmi"] }), "False colour · HDMI");
  // Unknown until set; on only when on every output picked; switching keeps the output's other tools.
  assert.equal(toolValue(undefined, it), undefined);
  const live = { telemetry: { camera: { outputs: { "4.1": { 1: 0x1 | 0x4, 2: 0x1 } } } } } as never;
  assert.equal(toolValue(live, it), false);
  assert.equal(toolValue(live, { tool: "false-colour", outputs: ["lcd"] }), true);
  const cmds = toolCommands(live, it, true) as { op: string; message: { data: number[] } }[];
  assert.deepEqual(cmds.map((c) => c.message.data), [[0x5, 1], [0x5, 2]]);
  // A device on an open remote is held by hand, others stay passive.
  assert.deepEqual([...holdModes([{ id: dev }, { id: "22222222-2222-4222-8222-222222222222" }], [{ hand: false, flows: [], hands: [dev] }]).values()], ["hand", "passive"]);
});

test("a tool names its outputs on a remote only where the remote has it for others too", async () => {
  const { splitTools, switchLabel, toolLabel } = await import("./remote.ts");
  const { modelOf } = await import("./catalogue.ts");
  const cam = modelOf("bmd-pocket-6k")!, one = "11111111-1111-4111-8111-111111111111", two = "22222222-2222-4222-8222-222222222222";
  const on = (tool: "false-colour" | "zebra", ...outputs: ("lcd" | "hdmi")[]) => ({ tool, outputs });
  const pane = (id: string, device: string | null, ...items: RemoteItem[]) => ({ id, device, items });
  const label = (panes: ReturnType<typeof pane>[], it: ReturnType<typeof on>) => toolLabel(it, splitTools(panes, one));
  const hdmi = on("false-colour", "hdmi"), lcd = on("false-colour", "lcd");
  assert.equal(label([pane("a", one, hdmi, on("zebra", "hdmi"))], hdmi), "False colour");
  // Different tools on different outputs are told apart by their names.
  assert.equal(label([pane("a", one, hdmi, on("zebra", "lcd"))], hdmi), "False colour");
  // The same tool for the other output, on another pane of the same camera, alone or in a group; not an off button's.
  assert.equal(label([pane("a", one, hdmi), pane("b", one, lcd)], hdmi), "False colour · HDMI");
  assert.equal(label([pane("a", one, hdmi), pane("b", one, { pick: [lcd] })], lcd), "False colour · LCD");
  assert.equal(label([pane("a", one, hdmi, { off: [lcd], label: "Clean feed" })], hdmi), "False colour");
  // The same choice twice, another camera, no device.
  assert.equal(label([pane("a", one, hdmi), pane("b", one, hdmi)], hdmi), "False colour");
  assert.equal(label([pane("a", one, hdmi), pane("b", two, lcd)], hdmi), "False colour");
  assert.equal(splitTools([pane("a", null, hdmi), pane("b", null, lcd)], null).size, 0);
  assert.equal(switchLabel(cam, hdmi, splitTools([pane("a", one, hdmi)], one)), "False colour");
});

test("a remote's group of switches: one on at a time, bits of one parameter in one message", async () => {
  const { remoteError, pickCommands, pickValue } = await import("./remote.ts");
  const { modelOf } = await import("./catalogue.ts");
  const dev = "11111111-1111-4111-8111-111111111111", cam = modelOf("bmd-pocket-6k")!;
  const pick = [{ control: "grid-thirds" }, { control: "grid-cross" }, { control: "grid-dot" }];
  assert.equal(remoteError({ panes: [{ id: "p1", device: dev, items: [{ pick, label: "Grid", half: true }] }] }), null);
  // A switch is on a pane once, alone or in a group.
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ pick }, { control: "grid-cross" }] }] })!, /once/);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ pick: [] }] }] })!, /pick/);
  // Thirds is on: picking Cross leaves only Cross, in one message of the overlays parameter.
  const live = { telemetry: { camera: { params: { "3.3": [2, 80, 0, 1] } } } } as never;
  assert.equal(pickValue(cam, live, pick), 0);
  const cmds = pickCommands(cam, live, pick, 1) as { message: { category: number; parameter: number; data: number[] } }[];
  assert.equal(cmds.length, 1);
  assert.deepEqual([cmds[0].message.category, cmds[0].message.parameter, cmds[0].message.data], [3, 3, [2, 80, 0, 2]]);
  // Off: none of them.
  assert.deepEqual((pickCommands(cam, live, pick, -1) as typeof cmds)[0].message.data, [2, 80, 0, 0]);
  // An off button: grid and false colour off together, whatever else is on the pane; one message per parameter.
  const { offCommands } = await import("./remote.ts");
  const clean = [{ control: "grid-thirds" }, { control: "grid-cross" }, { tool: "false-colour" as const, outputs: ["hdmi" as const] }];
  assert.equal(remoteError({ panes: [{ id: "p1", device: dev, items: [{ pick }, { off: clean, label: "Clean feed" }] }] }), null);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ off: clean }] }] })!, /label/);
  const off = offCommands(cam, { telemetry: { camera: { params: { "3.3": [2, 80, 0, 3] }, outputs: { "4.1": { 2: 0x4 | 0x1 } } } } } as never, clean) as typeof cmds;
  assert.deepEqual(off.map((c) => c.message.data), [[2, 80, 0, 0], [0x1, 2]]);
  // An off button names a group of its pane as a whole; pressed again, what was on comes back.
  const { offSwitches, switchesOn, onCommands } = await import("./remote.ts");
  const pane = { items: [{ pick, label: "Grid", id: "g1" }, { off: [{ group: "g1" }, { tool: "false-colour" as const, outputs: ["hdmi" as const] }], label: "Clean feed" }] };
  assert.equal(remoteError({ panes: [{ id: "p1", device: dev, ...pane }] }), null);
  assert.match(remoteError({ panes: [{ id: "p1", device: dev, items: [{ off: [{ group: "gone" }], label: "X" }] }] })!, /group/);
  const members = offSwitches(pane as never, pane.items[1].off as never);
  assert.deepEqual(members.map((x) => ("control" in x ? x.control : x.tool)), ["grid-thirds", "grid-cross", "grid-dot", "false-colour"]);
  const was = { telemetry: { camera: { params: { "3.3": [2, 80, 0, 2] }, outputs: { "4.1": { 2: 0x4 } } } } } as never;
  const on = switchesOn(cam, was, members);
  assert.deepEqual(on.map((x) => ("control" in x ? x.control : x.tool)), ["grid-cross", "false-colour"]);
  const dark = { telemetry: { camera: { params: { "3.3": [2, 80, 0, 0] }, outputs: { "4.1": { 2: 0 } } } } } as never;
  assert.deepEqual((onCommands(cam, dark, on) as typeof cmds).map((c) => c.message.data), [[2, 80, 0, 2], [0x4, 2]]);
  // Tools in a group: false colour on HDMI on, focus assist off, one message for the output's tools.
  const tools = [{ tool: "focus-assist" as const, outputs: ["hdmi" as const] }, { tool: "false-colour" as const, outputs: ["hdmi" as const] }];
  const t = pickCommands(cam, { telemetry: { camera: { params: {}, outputs: { "4.1": { 2: 0x2 | 0x1 } } } } } as never, tools, 1) as typeof cmds;
  assert.deepEqual(t.map((c) => c.message.data), [[0x4 | 0x1, 2]]);
});
