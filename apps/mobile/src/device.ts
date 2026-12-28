import { useSyncExternalStore } from "react";
import { cameraOptics } from "../modules/camera-optics";
import { Dimensions, Platform } from "react-native";
import * as Application from "expo-application";
import { randomUUID } from "expo-crypto";
import { addOnCameraDevicesChangedListener, getAllCameraDevices } from "react-native-vision-camera";
import { canCall, registerDevice, type DeviceReport, type FileRec } from "./api";
import { signedInUserId } from "./auth";
import { deviceLens, lensSet, type CamLike, type LensSet } from "./lenses";
import { log } from "./log";
import { addSender, change, onSettled, outbox, waiting } from "./outbox/outbox";
import { persisted } from "./store";
import { APP_VERSION } from "./version";

/**
 * This phone or tablet as a device of the account (docs/rewrite/03-capture.md, "Devices"): it
 * registers itself, tied to a fingerprint of the hardware, and keeps what it reports current (model,
 * real lenses, screen). Its tabs are the person's choice, kept with the device: changed here or in
 * the Studio. Without an account the choice stays on the phone.
 */
export const DEFAULT_TABS = ["camera", "media", "shots", "setup"];

/** What the outbox calls this device: its file's id is known only once it registered. */
export const THIS_DEVICE = "this-device";
/** The device's file as the server had it last, and the account it belongs to; another account registers anew. */
interface Registered { userId: string | null; file: { id: string; name: string; body: Record<string, unknown> } | null }
const registered = persisted<Registered>("device.v3", { userId: null, file: null }, (v) => typeof v === "object" && v !== null && "file" in v);

/** This device as the phone shows it, with what was chosen here and is not on the server yet. */
export interface DeviceState {
  file: Registered["file"];
  tabs: string[];
  /** The camera layout in use: a built-in id or a layout's id. */
  layout?: string;
}
let last: { from: Registered; waits: string; state: DeviceState } | null = null;
function state(): DeviceState {
  const from = registered.get(), w = waiting(THIS_DEVICE), waits = JSON.stringify(w);
  if (last?.from === from && last.waits === waits) return last.state;
  const body = from.file?.body, tabs = w["body:tabs"] ?? body?.tabs, layout = w["body:layout"] ?? body?.layout;
  last = { from, waits, state: {
    file: from.file && typeof w.name === "string" ? { ...from.file, name: w.name } : from.file,
    tabs: Array.isArray(tabs) && tabs.every((t) => typeof t === "string") ? (tabs as string[]) : DEFAULT_TABS, ...(typeof layout === "string" ? { layout } : {}),
  } };
  return last.state;
}
const subscribe = (cb: () => void) => {
  let was = state();
  const heard = () => { const now = state(); if (now !== was) { was = now; cb(); } };
  const offs = [registered.subscribe(heard), outbox.subscribe(heard)];
  return () => { for (const off of offs) off(); };
};
export const device = { get: state, use: () => useSyncExternalStore(subscribe, state), subscribe };

/** The real lenses as last read from the camera (persisted, so Settings can list them with the camera closed). */
export const lenses = persisted<LensSet>("lenses.v1", { lenses: [], torch: false });
/**
 * Lenses switched off on this device (#426): a driver may report a lens that is not there (a 0.8× beside the 0.5×).
 * Gone for every app here, and marked `off` in the device file so the Studio leaves it out too. The main lens stays.
 */
export const lensesOff = persisted<string[]>("lensesOff.v1", [], (v) => Array.isArray(v) && v.every((x) => typeof x === "string"));
export function setLensOff(id: string, off: boolean) {
  lensesOff.set((all) => (off ? [...new Set([...all, id])] : all.filter((x) => x !== id)));
  void syncDevice();
}
/** The lenses the apps offer: the real ones without those switched off. */
export function useLensSet(): LensSet {
  const set = lenses.use(), off = lensesOff.use();
  return { ...set, lenses: set.lenses.filter((l) => l.main || !off.includes(l.id)) };
}
let lensesRead = false;
function readLenses() {
  // The 35 mm equivalents from Camera2 (#426); none in a dev client built before the module (no optics frame then).
  const optics = cameraOptics();
  const set = lensSet(getAllCameraDevices() as unknown as CamLike[], new Map(optics.flatMap((o) => (o.focal35 ? [[o.id, o.focal35] as const] : []))));
  if (!set.lenses.length) return;
  lensesRead = true;
  if (JSON.stringify(set) !== JSON.stringify(lenses.get())) { lenses.set(set); log("info", "lenses", { ...set, optics }); void syncDevice(); }
}
addOnCameraDevicesChangedListener(() => readLenses());
setTimeout(readLenses, 0);

/** The camera's area (bars and picture, without the tab bar) per orientation, as the camera last measured it: the Studio previews layouts at it. */
export const cameraArea = persisted<{ portrait: { w: number; h: number } | null; landscape: { w: number; h: number } | null }>("cameraArea.v1", { portrait: null, landscape: null });
/** The camera reports its area as laid out; a change is sent with the next registration. */
export function measureCamera(landscape: boolean, w: number, h: number) {
  const size = { w: Math.round(w), h: Math.round(h) }, key = landscape ? "landscape" : "portrait", cur = cameraArea.get()[key];
  if (size.w < 100 || size.h < 100 || (cur && cur.w === size.w && cur.h === size.h)) return;
  cameraArea.set((a) => ({ ...a, [key]: size }));
  void syncDevice();
}

/** On Android ANDROID_ID: stable across reinstalls, new after a factory reset, one per signing key. Elsewhere a random id kept on the phone. */
const fallbackId = persisted<string | null>("deviceFallbackId.v1", null);
function fingerprint(): string {
  try { if (Platform.OS === "android") { const id = Application.getAndroidId(); if (id) return id; } } catch { /* below */ }
  return fallbackId.get() ?? (fallbackId.set(randomUUID()), fallbackId.get()!);
}

function report(): DeviceReport {
  const k = (Platform.constants ?? {}) as { Manufacturer?: string; Brand?: string; Model?: string; model?: string };
  const { width, height } = Dimensions.get("screen");
  const short = Math.round(Math.min(width, height)), long = Math.round(Math.max(width, height));
  const make = (k.Manufacturer ?? k.Brand ?? Platform.OS).slice(0, 120);
  return {
    fingerprint: fingerprint(),
    kind: short >= 600 ? "tablet" : "phone",
    make: make.charAt(0).toUpperCase() + make.slice(1),
    model: (k.Model ?? k.model ?? "").slice(0, 120),
    lenses: lenses.get().lenses.map((l) => ({ ...deviceLens(l), ...(!l.main && lensesOff.get().includes(l.id) ? { off: true } : {}) })),
    screen: short > 0 ? { portrait: { w: short, h: long }, landscape: { w: long, h: short } } : null,
    // Both orientations once both were measured; until then the other one is the first turned round.
    ...(() => { const a = cameraArea.get(), p = a.portrait ?? (a.landscape && { w: a.landscape.h, h: a.landscape.w }), l = a.landscape ?? (a.portrait && { w: a.portrait.h, h: a.portrait.w }); return p && l ? { camera: { portrait: p, landscape: l } } : {}; })(),
    app: APP_VERSION.slice(0, 60),
  };
}
/** The model as the phone reports it, for the screens before registration. */
export const reportedModel = () => { const r = report(); return `${r.make} ${r.model}`.trim(); };

const take = (f: FileRec) => registered.set({ userId: signedInUserId(), file: { id: f.id, name: f.name, body: f.body ?? {} } });
// Registering finds the record again, so it is also how the file is asked for before a change is written into it.
addSender({ takes: (op) => op.id === THIS_DEVICE, find: () => registerDevice(report()) });
onSettled((op, file) => { if (op.id === THIS_DEVICE && file) take(file); });

let running: Promise<void> | null = null;

/**
 * Registers the device (or finds its record again) and keeps it current; what was chosen here goes with the outbox.
 * Waits a moment for the camera to report its lenses on the first run.
 */
export function syncDevice(): Promise<void> {
  if (running) return running;
  running = (async () => {
    const user = signedInUserId();
    if (!user || !canCall()) return;
    if (!lensesRead) { readLenses(); if (!lensesRead) await new Promise((r) => setTimeout(r, 1500)); readLenses(); }
    if (registered.get().userId !== user) registered.set({ userId: user, file: null });
    try { take(await registerDevice(report())); } catch (e) { log("warn", "device sync failed", e); }
  })().finally(() => { running = null; });
  return running;
}

/** A choice made on this device: at once, on the server when it can be reached. */
function choose(fields: Record<string, unknown>) {
  const { file, tabs, layout } = state();
  change({ id: THIS_DEVICE, type: "device", project_id: null, name: file?.name ?? reportedModel(), body: { tabs, layout } }, fields, { known: !!file });
}
/** The person's choice of tabs on this device, in order; Settings is always there and not part of it. */
export const setTabs = (tabs: string[]) => choose({ "body:tabs": [...tabs.filter((t) => t !== "setup"), "setup"] });

/** The camera layout this device uses (a built-in id or a layout's id); also set from the Studio. */
export const setDeviceLayout = (id: string) => choose({ "body:layout": id });

export function renameDevice(name: string) {
  const n = name.trim().slice(0, 120);
  if (n && state().file) choose({ name: n });
}
