import { useEffect, useState } from "react";
import { API_URL, isConfigured } from "./config";
import { log } from "./log";
import { askNow, isPing } from "./reach";

/**
 * Whether the server can be reached (docs/features/offline.md). "The phone has a network" is not the question: what
 * matters is whether the Worker answers. Every answer and every failed call says so (api.ts); `checkServer` asks, at
 * start, when the app comes to the front, when a connection drops, and by the clock (sync.ts). Until the first
 * answer it counts as reached.
 */
let online = true;
let heardAt = 0;
const listeners = new Set<(v: boolean) => void>();

export function markOnline(v: boolean) {
  if (v) heardAt = Date.now();
  if (v === online) return;
  online = v;
  log("info", v ? "server reached" : "server not reached");
  for (const cb of listeners) cb(v);
}

export const isOnline = () => online;

/** Called whenever the server becomes reachable or unreachable. */
export function onOnlineChange(cb: (v: boolean) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/**
 * "Pretend the server is away" (Settings › Debug log, development builds only): every request made through `wire` fails as
 * on a dead network, one under way is cut off, and sockets drop. The app is not told; it finds out as it would for real.
 */
let cut = false;
const cuts = new Set<() => void>();
export const isCut = () => cut;
export function pretendAway(v: boolean) { if (!__DEV__) return; cut = v; if (v) for (const stop of [...cuts]) stop(); }
/** Has `stop` called when the server is pretended away; returns the way to let go. */
export function onCut(stop: () => void): () => void { cuts.add(stop); return () => { cuts.delete(stop); }; }
/** Makes one request to the server; all of them go through here. */
export async function wire<T>(ask: (signal: AbortSignal) => Promise<T>, stop = new AbortController()): Promise<T> {
  if (cut) throw new TypeError("Network request failed (the server is pretended away)");
  const off = onCut(() => stop.abort());
  try { return await ask(stop.signal); } finally { off(); }
}

/** How long the server has to answer before it counts as away. */
const ANSWER_MS = 5000;
let asking: Promise<boolean> | null = null;
/** Asks the server itself, without a session; the answer holds for everyone who reads `isOnline`. One question at a time. */
export function checkServer(): Promise<boolean> {
  if (paused || !isConfigured) return Promise.resolve(false);
  asking ??= (async () => {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), ANSWER_MS);
    let there = false;
    try {
      there = await wire(async (signal) => {
        const res = await fetch(`${API_URL}/api/ping`, { signal, headers: { accept: "application/json" }, cache: "no-store" });
        return isPing({ ok: res.ok, redirected: res.redirected, url: res.url, type: res.headers.get("content-type"), body: await res.json().catch(() => null) }, API_URL);
      }, stop);
    } catch { /* away */ } finally { clearTimeout(t); }
    // Switched to offline mode meanwhile: that stands.
    if (paused) return false;
    markOnline(there);
    return there;
  })().finally(() => { asking = null; });
  return asking;
}
/** Asks by the clock (sync.ts): while the server is away, or once nothing was heard from it for a while. */
export function checkByClock() { if (!paused && askNow(online, heardAt, Date.now())) void checkServer(); }

/**
 * Offline mode (Settings › Offline): the app makes no requests at all, so nothing waits on a dead
 * network or spends battery and data; everything queues. Counts as offline for the UI.
 */
let paused = false;
export const isOfflineMode = () => paused;
export function setOfflineMode(v: boolean) {
  if (v === paused) return;
  paused = v;
  if (v) markOnline(false); else void checkServer();
}

export function useOnline(): boolean {
  const [v, setV] = useState(online);
  useEffect(() => { setV(online); listeners.add(setV); return () => { listeners.delete(setV); }; }, []);
  return v;
}
