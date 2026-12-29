import { useEffect, useState } from "react";
import {
  CLAIM_EVERY_MS, CLAIM_TTL_MS, HARDWARE_CHANNEL, holdModes, modelOf, PASSIVE_GRACE_MS, parseHardwareRequest, type FixtureLive, type HardwareClaim, type HoldMode, type HardwareProvision, type HardwareReport, type HardwareRequest, type HardwareScan, type HardwareState,
  type LightCommand, type ScannedDevice,
} from "@openclapper/ext-hardware";
import { canCall } from "../../api";
import { device } from "../../device";
import { onChannel, onLinkOpen, sendLink } from "../../link";
import { log } from "../../log";
import { flush } from "../../outbox/outbox";
import { onBlocked } from "../../net";
import { addRestartCheck } from "../../shell/restart";
import { toast } from "../../ui";
import { adapterState, scan } from "./ble/link";
import { askBluetooth } from "./ble/permissions";
import { suggestKinds } from "./bt/registry";
import { hub, watchAppState } from "./hub";
import { getDevices, getFixtures, onDevicesChange, onDeviceSent, syncDevices } from "./library";
import { forgetGroups, getMeshNetworks, groupsEnabled, setGroupsEnabled } from "./meshNetworks";
import { pairingFailure } from "./pairingText";
import { provisionFixture } from "./provisionFlow";

/**
 * The phone as proxy (docs/features/hardware.md): while the Hardware app is open with its proxy switch on (screen
 * kept awake), the phone holds every awake device and runs what the Studio and the account's other phones send on
 * the link's `hardware` channel; it reports every device's link, state and telemetry, at most every STATE_EVERY_MS.
 * The phone's own screens use the same requests: run here when this phone is the proxy, else sent on the link.
 */
const STATE_EVERY_MS = 200;

let running = false;
let release: (() => void) | null = null;
let paused = false;
/**
 * (Re)takes a lease on every awake device, letting go of the previous one after. Sleeping devices get no connection
 * attempts, and a link only they used closes now rather than after the grace period (Sleep takes effect at once).
 */
function lease() {
  const prev = release, all = getFixtures();
  release = hub.acquire(all.filter((f) => !f.asleep).map((f) => f.id), "proxy");
  prev?.();
  for (const f of all) if (f.asleep) hub.release(f.id).catch((e) => log("info", "proxy: asleep device not let go", { device: f.id, error: e }));
}
/** Told when the proxy lets go of its connections (stopped, or a pairing takes the radio): a running flow stops then. */
const letGo = new Set<() => void>();
export function onLetGo(cb: () => void): () => void { letGo.add(cb); return () => { letGo.delete(cb); }; }
function pause() { paused = true; release?.(); release = null; for (const cb of letGo) cb(); }
function resumeLeases() { paused = false; if (running) lease(); }
let stopFns: (() => void)[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let lastSent = 0;

/* ---------- What every screen of the phone reads: this phone's own state, or the proxy phone's over the link. ---------- */

let remote: HardwareState | null = null;
let scanState: HardwareScan | null = null;
let provisionState: HardwareProvision | null = null;
const listeners = new Set<() => void>();
const changed = () => { for (const cb of listeners) cb(); };

export const proxyRunning = () => running;
export function snapshot(): HardwareState {
  const f = device.get().file;
  const devices: FixtureLive[] = running ? getFixtures().map((x) => ({ id: x.id, ...hub.status(x.id), asleep: !!x.asleep, ...(modes.get(x.id) ? { hold: modes.get(x.id) } : {}) })) : [];
  return { type: "state", phone: { id: f?.id ?? "", name: f?.name ?? "" }, proxy: running, devices, ...(running ? { groups: hub.groups(), groupsOn: groupsEnabled() } : {}) };
}
/** The state to show: this phone's when it is the proxy, else the last report of another phone that is. */
export const currentState = (): HardwareState | null => (running ? snapshot() : remote?.proxy ? remote : null);
export function useHardware() {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((t) => t + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []);
  return { state: currentState(), running, scan: scanState, provision: provisionState };
}

function report(m: HardwareReport) {
  sendLink({ ch: HARDWARE_CHANNEL, ...m });
  if (m.type === "scan.state") scanState = m;
  if (m.type === "provision.state") provisionState = m;
  changed();
}
function sendNow() { timer = null; lastSent = Date.now(); report(snapshot()); }
/** Coalesces bursts (a slider drag): one report now, then at most one per STATE_EVERY_MS. */
function soon() { if (timer) return; timer = setTimeout(sendNow, Math.max(0, lastSent + STATE_EVERY_MS - Date.now())); }

/** A request from this phone's own screens: run here when this phone is the proxy, else sent to the one that is. */
export function request(r: HardwareRequest) {
  if (running) handle(r);
  else sendLink({ ch: HARDWARE_CHANNEL, ...r });
}
export const command = (deviceId: string, c: LightCommand) => request({ type: "command", device: deviceId, command: c });

function handle(r: HardwareRequest) {
  switch (r.type) {
    case "hello": sendNow(); return;
    case "sync": void syncDevices().then(sendNow); return;
    case "reconnect": if (r.device) reconnectOne(r.device); else reconnectAll(); return;
    case "groups": if (r.on !== groupsEnabled()) { setGroupsEnabled(r.on); log("info", "mesh groups switched", { on: r.on }); reconnectAll(); sendNow(); } return;
    case "scan": if (r.on) void startScan(); else stopScan("idle"); return;
    case "provision": void provision(r.device, !!r.fresh); return;
    case "proxy.ask": case "proxy.take": return;
    case "claim": claims.set(r.client, { claim: { hand: r.hand, flows: r.flows, hands: r.hands }, at: Date.now() }); reconcile(); return;
    case "command": {
      if (!getDevices().some((d) => d.id === r.device)) { log("warn", "proxy: command for an unknown device", { device: r.device }); return; }
      const c = keptDark(r.device, r.command);
      if (!c) return;
      hub.send(r.device, c, r.together).catch((err) => log("info", "proxy: command not sent", { device: r.device, op: r.command.op, error: err }));
    }
  }
}

// A change of a device made on this phone reached the server: the proxy (here or on another phone) takes the list again, once for several.
let tell: ReturnType<typeof setTimeout> | undefined;
onDeviceSent(() => { clearTimeout(tell); tell = setTimeout(() => request({ type: "sync" }), 300); });

/** Everything on the channel: requests (acted on only while this phone is the proxy) and other phones' reports. */
onChannel(HARDWARE_CHANNEL, (m) => {
  if (m.type === "state") {
    // Another phone's state: shown here while this one is not the proxy.
    if (!running) { remote = m as unknown as HardwareState; changed(); }
    return;
  }
  if (m.type === "scan.state") { if (!running) { scanState = m as unknown as HardwareScan; changed(); } return; }
  if (m.type === "provision.state") { if (!running) { provisionState = m as unknown as HardwareProvision; changed(); } return; }
  // One phone holds the connections (#426): asked from the Studio, or another phone took them over.
  if (m.type === "proxy.ask" || m.type === "proxy.take") {
    const r = parseHardwareRequest(m), me = device.get().file?.id;
    if (!r || (r.type !== "proxy.ask" && r.type !== "proxy.take")) return;
    if (r.phone === me) { if (r.type === "proxy.ask" && !running) startProxy(); }
    else if (running) { stopProxy(); toast(r.phone ? "Another device is the proxy now" : "The Studio switched the proxy off here"); }
    return;
  }
  if (!running) return;
  const r = parseHardwareRequest(m);
  if (!r) { log("warn", "proxy: request refused", { type: m.type }); return; }
  handle(r);
});

/* ---------- Passive mode (#426, packages/ext-hardware/src/passive.ts) ---------- */
// The proxy keeps every awake light that nothing holds at intensity 0: no flow Live, playing or running with it, no
// Hardware tab or Devices app open, no Keep on. What holds what comes from every client as claims (this phone's own
// screens included); a client that stops sending its claim is forgotten after CLAIM_TTL_MS. A light keeps its last
// intensity set by hand and gets it back once held by hand again.

/** This phone's id as a client (for the run of the app). */
const CLIENT = `phone-${Math.random().toString(36).slice(2, 12)}`;
const claims = new Map<string, { claim: HardwareClaim; at: number }>();
/** This phone's own claims, by the screen that makes them. */
const local = new Map<string, Partial<HardwareClaim>>();
let modes = new Map<string, HoldMode>();
const lastLevel = new Map<string, number>(), zeroAt = new Map<string, number>(), restore = new Set<string>();
let startedAt = 0;

const localClaim = (): HardwareClaim => ({ hand: [...local.values()].some((c) => c.hand), flows: [...local.values()].flatMap((c) => c.flows ?? []), hands: [...new Set([...local.values()].flatMap((c) => c.hands ?? []))] });
/**
 * What a screen of this phone holds (`source`: which screen), or null when it lets go: hand control (the Hardware
 * tab in front), a flow's lights (Live, playing or running; `passive`: put to 0). Goes to the proxy at once.
 */
export function claim(source: string, c: Partial<HardwareClaim> | null) {
  const was = JSON.stringify(local.get(source) ?? null);
  if (c) local.set(source, c); else local.delete(source);
  if (JSON.stringify(c) !== was) sendClaim();
}
/**
 * The groups the flows in use declare (#518): those of every flow held now (Live, playing or running, not Passive), and
 * `extra` (a run about to start). The hub gets the whole list whenever it changes, so lights leave groups no flow in
 * use declares any more; nothing else makes a group. Resolves when they are ready, or after `timeoutMs`.
 */
let groupsKey = "";
export function prepareGroups(extra: readonly string[][] = [], timeoutMs = 0): Promise<void> {
  const sets: string[][] = [], seen = new Set<string>();
  for (const set of [...extra, ...[...claims.values()].flatMap((c) => c.claim.flows.filter((f) => !f.passive).flatMap((f) => f.groups ?? []))]) {
    const s = [...new Set(set)].sort(), key = s.join(",");
    if (s.length > 1 && !seen.has(key)) { seen.add(key); sets.push(s); }
  }
  const key = sets.map((s) => s.join(",")).join(" ");
  if (key === groupsKey && !timeoutMs) return Promise.resolve();
  groupsKey = key;
  log("debug", "mesh groups: declared", { sets: sets.length });
  return hub.prepare(sets, timeoutMs);
}
function sendClaim() {
  if (running) reconcile();
  else sendLink({ ch: HARDWARE_CHANNEL, type: "claim", client: CLIENT, ...localClaim() });
}
// Claims are sent again while they hold anything, so the proxy can forget a client that went away.
setInterval(() => { if (!running && local.size) sendClaim(); }, CLAIM_EVERY_MS);

const isLight = (id: string) => { const d = getDevices().find((x) => x.id === id); return !!d && modelOf(d.body.model)?.type === "light"; };
const dark = (m: HoldMode | undefined) => m === "passive" || m === "flowOff";
const sendQuiet = (id: string, c: LightCommand) => hub.send(id, c).catch((e) => log("info", "proxy: passive command not sent", { device: id, op: c.op, error: e }));

/** A command for a light kept dark goes without its light: what it would have lit is kept as its last intensity. */
function keptDark(id: string, c: LightCommand): LightCommand | null {
  const m = modes.get(id);
  if (!isLight(id)) return c;
  if (!dark(m)) { if (c.op === "intensity" && m === "hand") lastLevel.set(id, c.value); return c; }
  if (c.op === "intensity") { if (m === "passive") lastLevel.set(id, c.value); return null; }
  if (c.op === "hsi") return { ...c, i: 0 };
  if (c.op === "fade") return { ...c, intensity: 0 };
  return c;
}

/** Each light's mode now, and what it takes to get there: 0 for one that nothing holds, its last intensity back by hand. */
function reconcile() {
  if (!running || paused) return;
  const now = Date.now();
  for (const [k, v] of claims) if (k !== CLIENT && now - v.at > CLAIM_TTL_MS) claims.delete(k);
  claims.set(CLIENT, { claim: localClaim(), at: now });
  void prepareGroups();
  // Just started: the clients' claims are on their way.
  if (now - startedAt < PASSIVE_GRACE_MS) return;
  const lights = getDevices().filter((d) => !d.body.asleep && d.body.address && modelOf(d.body.model)?.type === "light").map((d) => ({ id: d.id, keepOn: d.body.keepOn }));
  const next = holdModes(lights, [...claims.values()].map((x) => x.claim));
  let changedAny = next.size !== modes.size;
  for (const [id, mode] of next) {
    const was = modes.get(id), st = hub.status(id), ready = st.link === "ready", level = st.state?.intensity;
    if (was !== mode) changedAny = true;
    if (dark(mode)) {
      restore.delete(id);
      if (ready && level !== 0 && now - (zeroAt.get(id) ?? 0) > 2000) {
        // What it showed by hand (or on connecting) is what it comes back at.
        if (level !== undefined && level > 0 && mode === "passive" && was !== "flow") lastLevel.set(id, level);
        zeroAt.set(id, now);
        void sendQuiet(id, { op: "intensity", value: 0 });
      }
    } else if (mode === "hand") {
      if (was && was !== "hand") restore.add(id);
      if (restore.has(id) && ready) { restore.delete(id); const v = lastLevel.get(id); if (v !== undefined && v > 0) void sendQuiet(id, { op: "intensity", value: v }); }
    } else {
      // A flow takes it: what it showed by hand is kept for later.
      if (was === "hand" && level !== undefined && level > 0) lastLevel.set(id, level);
      restore.delete(id);
    }
  }
  modes = next;
  if (changedAny) soon();
}

/* ---------- Pairing: a scan for nearby devices, and the mesh provisioning. ---------- */

/** How long one scan runs; lights advertise every second or so. */
const SCAN_MS = 10_000;
let scanStop: (() => void) | null = null;
let scanFound: ScannedDevice[] = [];
let scanTimer: ReturnType<typeof setTimeout> | null = null;
let scanLast = 0;

function sendScan(phase: HardwareScan["phase"], message?: string) {
  if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
  scanLast = Date.now();
  // Likely devices first, then by signal.
  const found = [...scanFound].sort((a, b) => Number(b.kinds.length > 0) - Number(a.kinds.length > 0) || (b.rssi ?? -999) - (a.rssi ?? -999));
  report({ type: "scan.state", phase, ...(message ? { message } : {}), found });
}
function stopScan(phase: "idle" | "done") { scanStop?.(); scanStop = null; sendScan(phase); }

async function startScan() {
  scanStop?.();
  scanFound = [];
  sendScan("scanning");
  if (!(await askBluetooth())) { sendScan("error", "Bluetooth permission denied on the device: allow “Nearby devices” for OpenClapper."); return; }
  const adapter = await adapterState().catch(() => "unknown" as const);
  if (adapter !== "on") { sendScan("error", adapter === "off" ? "Bluetooth is off on the device." : `Bluetooth is not available on the device (${adapter}).`); return; }
  log("info", "proxy: scan started");
  const end = setTimeout(() => stopScan("done"), SCAN_MS);
  const halt = scan(
    (d) => {
      const kinds = suggestKinds(d);
      if (!d.name && !kinds.length) return;
      const old = scanFound.find((x) => x.address === d.address);
      const next: ScannedDevice = { address: d.address, name: d.name ?? old?.name ?? null, rssi: d.rssi ?? old?.rssi ?? null, kinds: kinds.length ? kinds : old?.kinds ?? [] };
      scanFound = old ? scanFound.map((x) => (x.address === d.address ? next : x)) : [...scanFound, next];
      // At most every 300 ms: advertisements arrive many times a second.
      if (!scanTimer) scanTimer = setTimeout(() => sendScan("scanning"), Math.max(0, scanLast + 300 - Date.now()));
    },
    (e) => { log("warn", "proxy: scan failed", e); scanStop?.(); scanStop = null; sendScan("error", `Scan failed: ${e instanceof Error ? e.message : String(e)}`); },
  );
  scanStop = () => { clearTimeout(end); halt(); };
}

let provisioning = false;
addRestartCheck(() => (provisioning ? "a light is being paired" : null));
addRestartCheck(() => (running ? "this device is the proxy (a restart drops its connections)" : null));
/** Pairs a mesh light into the phone's network (or runs its setup again). The light needs the radio to itself, so every connection is let go meanwhile. */
async function provision(deviceId: string, fresh: boolean) {
  const state = (s: Omit<HardwareProvision, "type" | "device">) => report({ type: "provision.state", device: deviceId, ...s });
  if (provisioning) { state({ phase: "error", stage: null, resume: false, error: "Another light is being paired; wait for it." }); return; }
  // The light's place in the network is stored on the server as it is paired: without it the address could be handed out twice.
  if (!canCall()) { state({ phase: "error", stage: null, resume: false, error: "Pairing needs a connection to the server." }); return; }
  provisioning = true;
  // A light added a moment ago must be on the server before its place in the network is stored there.
  await flush();
  await syncDevices();
  const f = getFixtures().find((x) => x.id === deviceId);
  const resume = !!f?.mesh && !fresh;
  if (!f) { provisioning = false; state({ phase: "error", stage: null, resume, error: "The phone does not know this light yet; try again." }); return; }
  pause();
  let stage: HardwareProvision["stage"] = null;
  try {
    state({ phase: "running", stage, resume });
    await provisionFixture(f, (s) => { stage = s; state({ phase: "running", stage: s, resume }); }, { fresh });
    state({ phase: "done", stage, resume });
  } catch (e) {
    log("warn", "proxy: pairing failed", { device: deviceId, error: e });
    state({ phase: "error", stage, resume, error: pairingFailure(e, stage) });
  } finally {
    provisioning = false;
    resumeLeases();
  }
}

/** Reconnect all: drops every connection and connects again, one by one; not while a pairing has the radio. */
export function reconnectAll() {
  if (!running || paused) return;
  hub.reconnectAll();
  // The lights' groups (#426) start afresh too: should the phone's table ever differ from what a light listens to,
  // this puts it right (every light's list is emptied and made again, in the background).
  for (const n of getMeshNetworks()) forgetGroups(n.id);
}

/**
 * Reconnect one (#519): drops and reopens only the connection that serves this device; a mesh light's is its
 * network's, so all its lights come back. Their groups stay: each connection confirms them again as it comes up.
 */
export function reconnectOne(deviceId: string) {
  if (!running || paused) return;
  const on = hub.reconnect(deviceId);
  log("info", "proxy: reconnect one", { device: deviceId, devices: on.length });
}

/** Holds every awake device until stopped; a change of the device list re-leases. */
export function startProxy(): () => void {
  if (running) return stopProxy;
  running = true;
  remote = null;
  startedAt = Date.now();
  watchAppState();
  lease();
  const tick = setInterval(reconcile, 1000);
  stopFns = [
    () => { release?.(); release = null; },
    () => { clearInterval(tick); claims.clear(); modes = new Map(); restore.clear(); groupsKey = ""; },
    onDevicesChange(() => { if (!paused) lease(); reconcile(); soon(); }),
    hub.subscribe(soon),
    onLinkOpen(sendNow),
  ];
  log("info", "proxy on", { devices: getDevices().length });
  sendNow();
  // The only one (#426): a phone that held them lets go.
  const me = device.get().file?.id;
  if (me) sendLink({ ch: HARDWARE_CHANNEL, type: "proxy.take", phone: me });
  return stopProxy;
}

export function stopProxy() {
  if (!running) return;
  running = false;
  for (const cb of letGo) cb();
  for (const fn of stopFns) fn();
  stopFns = [];
  scanStop?.(); scanStop = null;
  if (timer) { clearTimeout(timer); timer = null; }
  log("info", "proxy off");
  sendNow(); // tells the others: proxy off
}

// Nothing works with a server on another release (net.ts): the connections are let go, and a flow that plays here ends.
onBlocked(stopProxy);

/** Asks whichever phone is the proxy for its state (a screen just opened). */
export const hello = () => { if (!running) sendLink({ ch: HARDWARE_CHANNEL, type: "hello" }); };
