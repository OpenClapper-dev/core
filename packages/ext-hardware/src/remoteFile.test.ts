import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRemoteFile, importChoices, mapPanes, parseRemoteFile, uniqueRemoteName } from "./remoteFile.ts";
import { fitItems, paneWithDevice, remoteRows, type RemoteBody } from "./remote.ts";
import { modelOf } from "./catalogue.ts";

const dev = "6f1c2c1e-1111-4111-8111-111111111111";
const body: RemoteBody = { panes: [{ id: "p1", device: dev, title: "Key", items: [{ control: "intensity" }, { control: "power", half: true }] }, { id: "p2", device: null, items: [] }] };

test("a remote goes out as JSON and comes back the same (#522)", () => {
  const text = formatRemoteFile("Set A", body);
  assert.deepEqual(JSON.parse(text), { format: "openclapper-remote", version: 1, name: "Set A", body });
  assert.deepEqual(parseRemoteFile(text), { ok: true, name: "Set A", body });
});

test("an import is checked whole, with the file type's own check", () => {
  const wrap = (x: object) => JSON.stringify({ format: "openclapper-remote", version: 1, name: "R", ...x });
  const no = (t: string) => { const r = parseRemoteFile(t); assert.equal(r.ok, false); return r.ok ? "" : r.error; };
  assert.match(no("{"), /not JSON/);
  assert.match(no("[]"), /not a remote/);
  assert.match(no(JSON.stringify({ format: "openclapper-mesh-keys", version: 1, body })), /format/);
  assert.match(no(JSON.stringify({ format: "openclapper-remote", version: 2, body })), /version 2/);
  assert.match(no(wrap({ body: null })), /no remote/);
  assert.match(no(wrap({ body: { panes: [], extra: 1 } })), /not valid: a remote has no "extra"/);
  assert.match(no(wrap({ body: { panes: [{ id: "p1", device: "not-an-id", items: [] }] } })), /device/);
  assert.match(no(wrap({ name: 5, body })), /name/);
});

test("a device of another account stays named on its pane; a blank name gets one", () => {
  const r = parseRemoteFile(JSON.stringify({ format: "openclapper-remote", version: 1, name: "  ", body }));
  assert.ok(r.ok);
  assert.equal(r.name, "Imported remote");
  assert.equal(r.body.panes[0].device, dev);
});

test("an imported remote's name is made its own", () => {
  assert.equal(uniqueRemoteName("Lights", ["Camera"]), "Lights");
  assert.equal(uniqueRemoteName("Lights", ["lights", "Lights 2"]), "Lights 3");
});

test("an export names each pane's model; an import maps panes to devices of that model and keeps the controls", () => {
  const out = JSON.parse(formatRemoteFile("Set A", body, (id) => (id === dev ? "aputure-mc" : undefined)));
  assert.equal(out.body.panes[0].model, "aputure-mc");
  assert.equal(out.body.panes[1].model, undefined);
  const r = parseRemoteFile(JSON.stringify(out));
  assert.ok(r.ok);
  const mine = [
    { id: "7a1c2c1e-2222-4222-8222-222222222222", name: "MC 7", model: "aputure-mc" },
    { id: "7a1c2c1e-3333-4333-8333-333333333333", name: "Key", model: "neewer-fs300b" },
  ];
  const ch = importChoices(r.body, mine);
  assert.deepEqual(ch[0].options.map((d) => d.name), ["MC 7"], "only devices of the pane's model");
  assert.equal(ch[0].picked, mine[0].id, "the only one of its model, picked");
  assert.equal(ch[1].options.length, 2, "a pane without a model may take any");
  assert.equal(ch[1].picked, null);
  const mapped = mapPanes(r.body, { p1: mine[0].id, p2: null }, mine);
  assert.equal(mapped.panes[0].device, mine[0].id);
  assert.deepEqual(mapped.panes[0].items, body.panes[0].items, "the controls stay");
  assert.equal(mapped.panes[1].device, null);
  assert.equal(importChoices({ panes: [{ id: "p", device: mine[1].id, model: "neewer-fs300b", items: [] }] }, mine)[0].picked, mine[1].id, "the same device where the account has it");
});

test("a pane given another device keeps what that model can take", () => {
  const mc = modelOf("aputure-mc")!;
  const p = { id: "p", device: null, items: [{ control: "intensity" }, { control: "no-such-control" }] };
  const r = paneWithDevice(p, dev, mc);
  assert.deepEqual(r.pane.items, [{ control: "intensity" }]);
  assert.equal(r.dropped, 1);
  assert.equal(r.pane.model, "aputure-mc");
  assert.deepEqual(fitItems([{ off: [{ control: "no-such-control" }], label: "Off" }], mc), [], "an off button left with nothing goes");
});

test("several remotes in one view: alone side by side and stacked, two to a row in the grid, four at most", () => {
  assert.deepEqual(remoteRows(["a", "b", "c"], "side"), [["a"], ["b"], ["c"]]);
  assert.deepEqual(remoteRows(["a", "b"], "stack"), [["a"], ["b"]]);
  assert.deepEqual(remoteRows(["a", "b", "c"], "grid"), [["a", "b"], ["c"]]);
  assert.deepEqual(remoteRows(["a", "b", "c", "d", "e"], "grid"), [["a", "b"], ["c", "d"]]);
  assert.deepEqual(remoteRows([], "grid"), []);
});
