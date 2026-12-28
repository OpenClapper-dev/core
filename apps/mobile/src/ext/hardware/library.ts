import { useMemo } from "react";
import { compareNames, modelName, modelOf, newHardware, type HardwareBody } from "@openclapper/ext-hardware";
import { call, listFiles, type FileRec } from "../../api";
import { THIS_DEVICE } from "../../device";
import { homeFiles } from "../../media/homeFiles";
import { addNames } from "../../outbox/names";
import { addSender, change, make, onSettled, remove } from "../../outbox/outbox";
import type { Fixture } from "./bt/types";

/**
 * The account's hardware (docs/features/hardware.md): device files of the home whose kind is a hardware type, kept on the
 * phone so the proxy holds them offline too. A change takes effect here at once, also offline, and goes to the server
 * through the outbox (docs/features/offline.md). The drivers see each device as a `Fixture` (their own word, from the
 * first app).
 */
export interface HardwareDevice { id: string; name: string; body: HardwareBody; updated_at: string | null; /** Added here, and the server does not have it yet. */ unsent: boolean }

const files = homeFiles("device", (f) => !!f.body && !!modelOf((f.body as { model?: unknown }).model));
const lists = new WeakMap<readonly FileRec[], HardwareDevice[]>();
function devicesOf(all: readonly FileRec[]): HardwareDevice[] {
  let l = lists.get(all);
  if (!l) lists.set(all, (l = all.map((f): HardwareDevice => ({ id: f.id, name: f.name, body: f.body as unknown as HardwareBody, updated_at: f.updated_at ?? null, unsent: !!f.unsent })).sort((a, b) => compareNames(a.name, b.name))));
  return l;
}
export const getDevices = (): HardwareDevice[] => devicesOf(files.all());
export const useDevices = (): HardwareDevice[] => devicesOf(files.use());
export const onDevicesChange = files.subscribe;
/** Takes the server's list of the account's hardware; what waits stays on top. Quiet when unreachable. */
export const syncDevices = files.load;
addNames((id) => files.get(id)?.name);

/** What the drivers and the hub work with. */
export const fixtureOf = (d: HardwareDevice): Fixture => ({
  id: d.id, label: d.name, kindId: d.body.model, address: d.body.address ?? "", asleep: d.body.asleep, synced: true, createdAt: "",
  mesh: d.body.mesh ? { networkId: d.body.mesh.network, unicast: d.body.mesh.unicast, elements: d.body.mesh.elements } : null,
});
/** The devices the phone can reach over Bluetooth, as fixtures. */
export const getFixtures = (): Fixture[] => getDevices().filter((d) => d.body.address).map(fixtureOf);

// ---------- Changing a device, at once and also offline ----------

const edit = (id: string, fields: Record<string, unknown>) => { const f = files.get(id); if (f) change(f, fields); };
/** Adds a device; it is here at once, and the server gets it when it can be reached. A mesh light is paired after that. */
export function addDevice(model: string, address: string | null, name?: string): HardwareDevice {
  const f = make({ home: true }, "device", { name: (name ?? modelName(modelOf(model)!)).slice(0, 120), body: newHardware(model, address) as unknown as Record<string, unknown> });
  return devicesOf([f])[0];
}
export const renameDevice = (d: HardwareDevice, name: string) => { const n = name.trim().slice(0, 120); if (n) edit(d.id, { name: n }); };
/** Sleep or wake (#426): the proxy lets go of the device, or takes it again, without waiting for the server. */
export const setAsleep = (d: HardwareDevice, asleep: boolean) => edit(d.id, { "body:asleep": asleep });
/** Keep a light on while nothing else holds it (passive mode's override, #629); off is stored as absent. */
export const setKeepOn = (d: HardwareDevice, keepOn: boolean) => edit(d.id, { "body:keepOn": keepOn || null });
/** The battery a light runs on, or null for a socket. One light per battery: it leaves any other light it powered. */
export function setPower(id: string, battery: string | null) {
  if (battery) for (const other of getDevices()) if (other.id !== id && other.body.poweredBy === battery) edit(other.id, { "body:poweredBy": null });
  edit(id, { "body:poweredBy": battery });
}
/** To the recycle bin: a mesh light still holds the network's keys until it is reset by hand. */
export function removeDevice(d: HardwareDevice) {
  // A battery the server never got cannot be named there.
  if (d.unsent) for (const x of getDevices()) if (x.body.poweredBy === d.id) edit(x.id, { "body:poweredBy": null });
  const f = files.get(d.id);
  if (f) remove(f);
}

const hardware = (op: { type: string; id: string }) => op.type === "device" && op.id !== THIS_DEVICE;
const POWER = "body:poweredBy";
// Devices have routes of their own for what spans them (apps/worker/src/ext/hardware/routes.ts).
addSender({
  takes: hardware,
  make: async (op) => {
    const b = op.file.body as unknown as HardwareBody;
    return (await call<{ file: FileRec }>("/api/hardware/devices", { method: "POST", body: { id: op.id, model: b.model, address: b.address, name: op.file.name } })).file;
  },
  own: {
    fields: (field) => field === POWER,
    save: async (id, write) => {
      const battery = write[POWER] as string | null;
      // Given to another light elsewhere meanwhile: that one loses it, which is said.
      const others = battery ? (await listFiles({ home: true }, { type: "device", body: true })).filter((f) => f.id !== id && f.body?.poweredBy === battery) : [];
      const r = await call<{ file: FileRec }>(`/api/hardware/devices/${id}/power`, { method: "PUT", body: { battery } });
      for (const o of others) files.take({ ...o, updated_at: r.file.updated_at, body: { ...o.body, poweredBy: null } });
      return { file: r.file, others: others.map((file) => ({ file, lines: [{ field: POWER, theirs: battery, mine: null }] })) };
    },
  },
});
/** Told when a device's change reached the server (the proxy then has the other phones read the list again). */
export const onDeviceSent = (cb: () => void) => onSettled((op) => { if (hardware(op)) cb(); });

/** Where a mesh light sits in the phone's network, or nowhere: part of pairing, which needs the server. */
export async function setMesh(id: string, mesh: { network: string; unicast: number; elements: number } | null): Promise<void> {
  files.take((await call<{ file: FileRec }>(`/api/hardware/devices/${id}/mesh`, { method: "PUT", body: mesh ?? { network: null } })).file);
}

/** One device, following the list. */
export function useDevice(id: string | null): HardwareDevice | null {
  const list = useDevices();
  return useMemo(() => list.find((x) => x.id === id) ?? null, [list, id]);
}
