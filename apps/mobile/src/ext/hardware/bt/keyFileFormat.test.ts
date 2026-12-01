import { test } from "node:test";
import assert from "node:assert/strict";
import { KEY_FILE_FORMAT, parseKeyFile } from "./keyFileFormat.ts";

const NET = "11111111-1111-4111-8111-111111111111", DEV = "22222222-2222-4222-8222-222222222222";
const file = (over: object = {}) => ({
  format: KEY_FILE_FORMAT, version: 1, exportedAt: "2026-12-01T00:00:00.000Z",
  networks: [{ id: NET, name: "Lights", ivIndex: 0, nextUnicast: 4, createdAt: "2026-11-01T00:00:00.000Z", seq: 4096, secrets: { netKey: "00", appKey: "11", nodes: { "2": { devKey: "22", configured: true } } } }],
  devices: [{ id: DEV, name: "MC 1", model: "aputure-mc", address: "AA:BB:CC:DD:EE:FF", mesh: { network: NET, unicast: 2, elements: 1 } }],
  ...over,
});

test("a key file reads back; pasted with space around it too", () => {
  const r = parseKeyFile(`\n  ${JSON.stringify(file())}\n`);
  assert.ok("file" in r);
  assert.equal(r.file.networks[0].seq, 4096);
  assert.equal(r.file.devices[0].mesh.unicast, 2);
});

test("what is not a whole key file is refused before anything is stored", () => {
  const bad = (v: unknown) => assert.ok("error" in parseKeyFile(typeof v === "string" ? v : JSON.stringify(v)));
  bad("not json");
  bad({ format: "something-else", version: 1 });
  bad(file({ version: 2 }));
  bad(file({ networks: [] }));
  bad(file({ networks: [{ ...file().networks[0], secrets: { netKey: "00" } }] }));
  bad(file({ networks: [{ ...file().networks[0], seq: -1 }] }));
  // A device of a network the file does not hold, a model that is not a mesh light, the phone's own address.
  bad(file({ devices: [{ ...file().devices[0], mesh: { network: DEV, unicast: 2, elements: 1 } }] }));
  bad(file({ devices: [{ ...file().devices[0], model: "neewer-fs300b" }] }));
  bad(file({ devices: [{ ...file().devices[0], mesh: { network: NET, unicast: 1, elements: 1 } }] }));
});
