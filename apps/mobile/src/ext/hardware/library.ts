import { useEffect, useState } from "react";
import { randomUUID } from "expo-crypto";
import { compareNames, modelOf, type HardwareBody } from "@openclapper/ext-hardware";
import { ApiError, call, canCall, getFile, isRejection, listFiles, putFile, binFiles, type FileRec } from "../../api";
import { log } from "../../log";
import { persisted } from "../../store";
import { toast } from "../../ui";
import type { Fixture } from "./bt/types";
import { applyEdit, refusedText, settled, withEdit, type DeviceEdit, type DeviceEdits } from "./edits";

/**
 * The account's hardware (docs/features/hardware.md): device files of the home whose kind is a hardware type,
 * kept on the phone so the proxy holds them offline too. The server's list wins after each sync. The drivers
 * see each device as a `Fixture` (their own word, from the first app).
 */
export interface HardwareDevice { id: string; name: string; body: HardwareBody; updated_at: string | null }

const cache = persisted<HardwareDevice[]>("hardware.devices.v1", [], Array.isArray);
/** Sleep, Wake and Keep on switched on this phone and not yet on the server: they stay on top of the server's list until sent. */
const unsent = persisted<DeviceEdits>("hardware.edits.v1", {}, (v) => typeof v === "object" && v !== null && !Array.isArray(v));
export const getDevices = () => cache.get();
export const useDevices = () => cache.use();
export const onDevicesChange = (cb: () => void) => cache.subscribe(cb);

const isHardware = (f: FileRec) => f.type === "device" && !!f.body && !!modelOf((f.body as { model?: unknown }).model);
const fromFile = (f: FileRec): HardwareDevice => ({ id: f.id, name: f.name, body: f.body as unknown as HardwareBody, updated_at: f.updated_at ?? null });
/** A device with this phone's unsent changes over the server's. */
function withUnsent(d: HardwareDevice): HardwareDevice {
  const body = applyEdit(d.body, unsent.get()[d.id]);
  return body === d.body ? d : { ...d, body };
}
function put(f: FileRec) {
  const d = withUnsent(fromFile(f));
  cache.set((l) => (l.some((x) => x.id === d.id) ? l.map((x) => (x.id === d.id ? d : x)) : [...l, d]).sort((a, b) => compareNames(a.name, b.name)));
}

/** What the drivers and the hub work with. */
export const fixtureOf = (d: HardwareDevice): Fixture => ({
  id: d.id, label: d.name, kindId: d.body.model, address: d.body.address ?? "", asleep: d.body.asleep, synced: true, createdAt: "",
  mesh: d.body.mesh ? { networkId: d.body.mesh.network, unicast: d.body.mesh.unicast, elements: d.body.mesh.elements } : null,
});
/** The devices the phone can reach over Bluetooth, as fixtures. */
export const getFixtures = (): Fixture[] => getDevices().filter((d) => d.body.address).map(fixtureOf);

let syncing: Promise<void> | null = null;
/** Sends this phone's unsent changes, then takes the server's list of the account's hardware (unsent changes kept on top). Quiet when unreachable. */
export function syncDevices(): Promise<void> {
  syncing ??= (async () => {
    if (!canCall()) return;
    try {
      await sendEdits();
      const files = await listFiles({ home: true }, { type: "device", body: true });
      // A device saved while the list was on its way (a change sent meanwhile) keeps the newer copy.
      const newer = (d: HardwareDevice) => { const had = getDevices().find((x) => x.id === d.id); return had?.updated_at && d.updated_at && had.updated_at > d.updated_at ? had : d; };
      cache.set(files.filter(isHardware).map((f) => withUnsent(newer(fromFile(f)))).sort((a, b) => compareNames(a.name, b.name)));
    } catch (e) { log("info", "hardware sync skipped", { error: e }); }
  })().finally(() => { syncing = null; });
  return syncing;
}

/** Adds a device (pairing). Online only: a device is a file of the account. */
export async function addDevice(model: string, address: string | null, name?: string): Promise<HardwareDevice> {
  const r = await call<{ file: FileRec }>("/api/hardware/devices", { method: "POST", body: { id: randomUUID(), model, address, ...(name ? { name } : {}) } });
  put(r.file);
  return fromFile(r.file);
}
const change = async (id: string, path: string, body: unknown) => { const r = await call<{ file: FileRec }>(`/api/hardware/devices/${id}/${path}`, { method: "PUT", body }); put(r.file); return fromFile(r.file); };
/** The battery a light runs on, or null for a socket. */
export const setPower = (id: string, battery: string | null) => change(id, "power", { battery });
/** Where a mesh light sits in the phone's network, or nowhere. */
export const setMesh = (id: string, mesh: { network: string; unicast: number; elements: number } | null) => change(id, "mesh", mesh ?? { network: null });

const editsSent = new Set<() => void>();
/** Told when a Sleep, Wake or Keep on made here reached the server (the proxy then has the other phones sync). */
export function onEditsSent(cb: () => void): () => void { editsSent.add(cb); return () => { editsSent.delete(cb); }; }

/** Changes a switch of a device at once, also offline: the phone's list changes now, the server gets it when it answers. */
function edit(d: HardwareDevice, change: DeviceEdit) {
  unsent.set((all) => withEdit(all, d.id, change));
  cache.set((l) => l.map((x) => (x.id === d.id ? withUnsent(x) : x)));
  void sendEdits();
}
/**
 * Sleep or wake, at once and also offline (#426): the proxy lets go of the device (or takes it again) without waiting
 * for the server; a sync meanwhile keeps it.
 */
export const setAsleep = (d: HardwareDevice, asleep: boolean) => edit(d, { asleep });
/** Keep a light on while nothing else holds it (passive mode's override), at once and also offline (#629), as Sleep. */
export const setKeepOn = (d: HardwareDevice, keepOn: boolean) => edit(d, { keepOn });

let sending: Promise<void> | null = null;
/**
 * Sends the waiting changes, one device at a time, each over the device as the server has it now (so a switch changed
 * elsewhere meanwhile stays). A network error stops the run until the next sync; a refusal drops the change, says so,
 * and takes the server's list again.
 */
function sendEdits(): Promise<void> {
  sending ??= (async () => {
    let sent = false, refused = false;
    for (let id: string | undefined; canCall() && (id = Object.keys(unsent.get())[0]); ) {
      const change = unsent.get()[id], name = getDevices().find((x) => x.id === id)?.name ?? "The device";
      const refuse = (gone: boolean) => { unsent.set((all) => settled(all, id!, change)); refused = true; toast(refusedText(name, change, gone), "danger"); };
      try {
        const now = await getFile(id);
        if (now.deleted_at) { refuse(true); continue; }
        const f = await putFile(id, { type: "device", home: true, body: applyEdit(now.body as unknown as HardwareBody, change) as unknown as Record<string, unknown> });
        unsent.set((all) => settled(all, id!, change));
        put(f);
        sent = true;
      } catch (e) {
        if (!isRejection(e)) { log("info", "device change not sent", { device: id, error: e }); break; }
        log("warn", "device change refused", { device: id, change, error: e });
        // 409: it went to the recycle bin just now.
        refuse(e instanceof ApiError && (e.status === 404 || e.status === 409));
      }
    }
    if (sent) for (const cb of editsSent) cb();
    if (refused) void syncDevices();
  })().finally(() => { sending = null; });
  return sending;
}
export async function renameDevice(d: HardwareDevice, name: string) {
  const f = await putFile(d.id, { type: "device", home: true, name: name.trim().slice(0, 120) });
  put(f);
}
/** To the recycle bin: a mesh light still holds the network's keys until it is reset by hand. */
export async function removeDevice(d: HardwareDevice) {
  await binFiles([d.id]);
  cache.set((l) => l.filter((x) => x.id !== d.id));
}

/** Re-renders with the list. */
export function useDevice(id: string | null): HardwareDevice | null {
  const list = useDevices();
  const [d, set] = useState<HardwareDevice | null>(null);
  useEffect(() => { set(list.find((x) => x.id === id) ?? null); }, [list, id]);
  return d;
}
