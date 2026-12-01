import { ApiError, call } from "../../api";
import { log } from "../../log";
import { IMPORT_MARGIN, KEY_FILE_FORMAT, type KeyFile, type KeyFileDevice, type KeyFileNetwork } from "./bt/keyFileFormat";
import { getDevices, setMesh, syncDevices } from "./library";
import { adoptMeshNetwork, deviceId, forgetGroups, getMeshNetworks, heldHere, importSecrets, meshApi, saveMeshNetwork, secretsJson, seqFor, type MeshNetwork } from "./meshNetworks";

/**
 * The mesh keys as a file (#516): everything another installation needs to control the same Aputure lights without
 * pairing them again, on any server (production, staging, a local one). Unlike the key backup (keyBackup.ts: sealed,
 * on this account's server) it is plain text the owner carries: the networks' keys with every light's device key,
 * their counters, and the lights as devices (the importing server gets them under the same ids).
 *
 * One rule comes with it. A light drops every message whose sequence number is not above the last it saw from the
 * phone's address, and each installation counts for itself. The file carries how far this one has counted and an
 * import starts above that; so whoever controlled the lights last must be the one that exports. An installation left
 * behind is ignored by the lights (connected, not reacting) until it imports a newer file.
 */
export { parseKeyFile, type KeyFile } from "./bt/keyFileFormat";

/** The networks this installation holds, with their lights, as the file's text; null when it holds none. */
export function exportKeyFile(now = new Date()): string | null {
  const networks: KeyFileNetwork[] = getMeshNetworks().filter(heldHere).flatMap((n) => {
    const secrets = secretsJson(n.id);
    return secrets ? [{ id: n.id, name: n.name, ivIndex: n.ivIndex, nextUnicast: n.nextUnicast, createdAt: n.createdAt, seq: seqFor(n.id).reserved, secrets: JSON.parse(secrets) as unknown }] : [];
  });
  if (!networks.length) return null;
  const devices: KeyFileDevice[] = getDevices().flatMap((d) => (d.body.mesh && d.body.address && networks.some((n) => n.id === d.body.mesh!.network)
    ? [{ id: d.id, name: d.name, model: d.body.model, address: d.body.address, mesh: d.body.mesh }] : []));
  const file: KeyFile = { format: KEY_FILE_FORMAT, version: 1, exportedAt: now.toISOString(), networks, devices };
  log("info", "mesh keys exported to a file", { networks: networks.length, devices: devices.length });
  return JSON.stringify(file);
}

/**
 * Takes a key file over: the keys into this installation's store, counting on from above the file's count, the
 * networks and the lights onto this account's server. Online only (the devices are files of the account). A light
 * this account already has under the same Bluetooth address keeps its device and gets the file's place in the mesh.
 */
export async function importKeyFile(file: KeyFile): Promise<{ networks: number; devices: number }> {
  for (const n of file.networks) {
    importSecrets(n.id, JSON.stringify(n.secrets));
    // Another installation set the lights' groups up its own way: start them afresh (as after a restore).
    forgetGroups(n.id);
    const seq = seqFor(n.id);
    const start = Math.max(seq.reserved, n.seq) + IMPORT_MARGIN;
    seq.skipTo(start);
    const local = getMeshNetworks().find((x) => x.id === n.id);
    const record: MeshNetwork = {
      id: n.id, name: local?.name ?? n.name, createdAt: local?.createdAt ?? n.createdAt, backupAt: local?.backupAt ?? null, synced: false,
      ivIndex: Math.max(n.ivIndex, local?.ivIndex ?? 0), nextUnicast: Math.max(n.nextUnicast, local?.nextUnicast ?? 0), holder: deviceId(), seqFloor: start,
    };
    // On this server the network may be new, this installation's already, or in another phone's hands: then it is taken over.
    let server = (await meshApi.list()).find((x) => x.id === n.id);
    if (server && server.holder && server.holder !== deviceId()) server = await meshApi.claim(n.id, deviceId());
    adoptMeshNetwork({ ...record, backupAt: server?.backupAt ?? record.backupAt });
    await saveMeshNetwork({ ...record, backupAt: server?.backupAt ?? record.backupAt });
  }
  await syncDevices();
  let devices = 0;
  for (const d of file.devices) {
    const have = getDevices().find((x) => x.id === d.id) ?? getDevices().find((x) => x.body.address === d.address && x.body.model === d.model);
    try {
      const id = have?.id ?? (await call<{ file: { id: string } }>("/api/hardware/devices", { method: "POST", body: { id: d.id, model: d.model, address: d.address, name: d.name } })).file.id;
      // Its place may be taken by a device paired here before under another address: that one leaves the mesh first.
      for (const other of getDevices()) if (other.id !== id && other.body.mesh?.network === d.mesh.network && other.body.mesh.unicast === d.mesh.unicast) await setMesh(other.id, null);
      await setMesh(id, d.mesh);
      devices++;
    } catch (e) {
      log("warn", "mesh key file: a device was not taken over", { device: d.id, name: d.name, error: e });
      if (!(e instanceof ApiError)) throw e;
    }
  }
  await syncDevices();
  log("info", "mesh keys imported from a file", { networks: file.networks.length, devices, of: file.devices.length });
  return { networks: file.networks.length, devices };
}
