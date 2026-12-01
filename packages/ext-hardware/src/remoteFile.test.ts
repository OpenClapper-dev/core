import { test } from "node:test";
import assert from "node:assert/strict";
import { formatRemoteFile, parseRemoteFile, uniqueRemoteName } from "./remoteFile.ts";
import type { RemoteBody } from "./remote.ts";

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
