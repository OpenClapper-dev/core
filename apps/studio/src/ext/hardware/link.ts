// The Hardware extension's side of the phone link in the Studio (docs/features/hardware.md): the proxy phone's
// reports on the `hardware` channel, and requests to it. Slider drags are thinned to one command per device and op
// every THIN_MS (the last value always goes); the phone's queue coalesces again.
import { useEffect, useState } from "preact/hooks";
import { CLAIM_EVERY_MS, HARDWARE_CHANNEL, type HardwareClaim, type HardwareProvision, type HardwareRequest, type HardwareScan, type HardwareState, type LightCommand } from "@openclapper/ext-hardware";
import { sendLink, usePhoneLink } from "../../phoneLink";

const THIN_MS = 60;

let state: HardwareState | null = null;
let scan: HardwareScan | null = null;
let provision: HardwareProvision | null = null;
const listeners = new Set<() => void>();
const changed = () => { for (const cb of listeners) cb(); };

function onMessage(m: Record<string, unknown>) {
  if (m.ch !== HARDWARE_CHANNEL) return;
  if (m.type === "state") {
    const s = m as unknown as HardwareState;
    // Several phones may report; the one with the proxy on wins, and its "off" clears it.
    if (s.proxy || !state || state.phone.id === s.phone.id) { state = s; changed(); }
  } else if (m.type === "scan.state") { scan = m as unknown as HardwareScan; changed(); }
  else if (m.type === "provision.state") { provision = m as unknown as HardwareProvision; changed(); }
}

export const request = (r: HardwareRequest) => sendLink({ ch: HARDWARE_CHANNEL, ...r });

/* Passive mode (#426, ext-hardware passive.ts): what this tab holds goes to the proxy phone, again every CLAIM_EVERY_MS. */
const CLIENT = `studio-${Math.random().toString(36).slice(2, 12)}`;
const held = new Map<string, Partial<HardwareClaim>>();
const ours = (): HardwareClaim => ({ hand: [...held.values()].some((c) => c.hand), flows: [...held.values()].flatMap((c) => c.flows ?? []), hands: [...new Set([...held.values()].flatMap((c) => c.hands ?? []))] });
const sendClaim = () => request({ type: "claim", client: CLIENT, ...ours() });
/** What a part of this tab holds (`source`), or null when it lets go: hand control (the Devices app), a flow's lights. */
export function claim(source: string, c: Partial<HardwareClaim> | null) {
  const was = JSON.stringify(held.get(source) ?? null);
  if (c) held.set(source, c); else held.delete(source);
  if (JSON.stringify(c) !== was) sendClaim();
}
setInterval(() => { if (held.size) sendClaim(); }, CLAIM_EVERY_MS);

/** Devices something plays on from this page, by who does (a flow's window): their controls here are locked meanwhile. */
const busy = new Map<string, ReadonlySet<string>>();
export function setBusyDevices(source: string, ids: readonly string[]) { if (ids.length) busy.set(source, new Set(ids)); else if (!busy.delete(source)) return; changed(); }
export const isBusy = (id: string) => [...busy.values()].some((ids) => ids.has(id));

const pending = new Map<string, { source: string; cmd: LightCommand; together?: readonly string[]; timer: ReturnType<typeof setTimeout> | null; last: number }>();
/**
 * A command to a device through the proxy, thinned per device and op, for each sender (`source`) on its own.
 * `together`: the lights of a flow's declared group that get this same command now (#518), so the proxy may reach them
 * with one message.
 */
export function command(device: string, cmd: LightCommand, together?: readonly string[], source = "hand") {
  const key = `${source}|${device}|${cmd.op}|${cmd.op === "ccu" ? `${cmd.message.category}.${cmd.message.parameter}` : ""}`;
  const p = pending.get(key) ?? { source, cmd, timer: null, last: 0 };
  p.cmd = cmd;
  p.together = together;
  pending.set(key, p);
  if (p.timer) return;
  const wait = Math.max(0, p.last + THIN_MS - Date.now());
  p.timer = setTimeout(() => { p.timer = null; p.last = Date.now(); request({ type: "command", device, command: p.cmd, ...(p.together ? { together: [...p.together] } : {}) }); }, wait);
}
/** What a sender had not sent yet is not sent any more: another one took over. */
export function dropCommands(source: string) {
  for (const [key, p] of pending) if (p.source === source) { if (p.timer) clearTimeout(p.timer); pending.delete(key); }
}

/** The live state for a component; asks the proxy for its state when the link opens. */
export function useHardware() {
  const link = usePhoneLink(onMessage);
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []);
  useEffect(() => { if (link.open) request({ type: "hello" }); else if (state) { state = null; changed(); } }, [link.open]);
  return { link, state: state?.proxy ? state : null, scan, provision };
}
export type HardwareCtx = ReturnType<typeof useHardware>;
