import { useEffect, useState } from "react";
import { API_URL, isConfigured } from "./config";
import { log } from "./log";
import { askNow, isPing } from "./reach";
import { otherRelease, stillOther, type OtherRelease } from "./release";
import { persisted } from "./store";
import { APP_RELEASE } from "./version";

/**
 * Whether the server can be reached (docs/features/offline.md). "The phone has a network" is not the question: what
 * matters is whether the Worker answers. Every answer and every failed call says so (api.ts); `checkServer` asks, at
 * start, when the app comes to the front, when a connection drops, and by the clock (sync.ts). Until the first
 * answer it counts as reached.
 */
let online = true;
let heardAt = 0, askedAt = 0;
/** Whether the server was asked since it was last away (or since the start) and is on the app's release. */
let known = false;
const listeners = new Set<(v: boolean) => void>();

export function markOnline(v: boolean) {
  // An answer that was still on its way when the server turned out to be on another release.
  if (v && isBlocked()) return;
  if (v) heardAt = Date.now(); else known = false;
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
/** Ends every request that is under way, and the sockets. */
const cutAll = () => { for (const stop of [...cuts]) stop(); };
export const isCut = () => cut;
export function pretendAway(v: boolean) { if (!__DEV__) return; cut = v; if (v) cutAll(); }
/** Has `stop` called when the server is pretended away; returns the way to let go. */
export function onCut(stop: () => void): () => void { cuts.add(stop); return () => { cuts.delete(stop); }; }
/**
 * Makes one request to the server; all of them go through here. None goes out before the server has said that it is on
 * the app's release: at the start, and again after it was away, since it may have been updated meanwhile.
 */
export async function wire<T>(ask: (signal: AbortSignal) => Promise<T>, stop = new AbortController()): Promise<T> {
  if (!known && !(await checkServer())) throw new TypeError(isBlocked() ? "the app and the server are not on the same release" : "the server is not reached");
  return send(ask, stop);
}
async function send<T>(ask: (signal: AbortSignal) => Promise<T>, stop: AbortController): Promise<T> {
  if (cut) throw new TypeError("Network request failed (the server is pretended away)");
  const off = onCut(() => stop.abort());
  try { return await ask(stop.signal); } finally { off(); }
}

/** How long the server has to answer before it counts as away. */
const ANSWER_MS = 5000;
let asking: Promise<boolean> | null = null;
/**
 * Asks the server itself, without a session; the answer holds for everyone who reads `isOnline`, and says its release:
 * true only when it is there and on the app's. One question at a time. `anyway`: in offline mode too, for the gate.
 */
export function checkServer(anyway = false): Promise<boolean> {
  if ((paused && !anyway) || !isConfigured) return Promise.resolve(false);
  asking ??= (async () => {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), ANSWER_MS);
    let there = false, body: unknown = null;
    try {
      there = await send(async (signal) => {
        const res = await fetch(`${API_URL}/api/ping`, { signal, headers: { accept: "application/json" }, cache: "no-store" });
        body = await res.json().catch(() => null);
        return isPing({ ok: res.ok, redirected: res.redirected, url: res.url, type: res.headers.get("content-type"), body }, API_URL);
      }, stop);
    } catch { /* away */ } finally { clearTimeout(t); }
    // An answer counts in offline mode too; without one nothing is known, and what was seen before stands.
    if (there) { askedAt = Date.now(); heardRelease(body); }
    // Switched to offline mode meanwhile: that stands.
    if (paused) return false;
    if (isBlocked()) { markOnline(false); return false; }
    if (there) known = true;
    markOnline(there);
    return there;
  })().finally(() => { asking = null; });
  return asking;
}
/** Asks by the clock (sync.ts): while the server is away, or once nothing was heard from it, or it was not asked, for a while. */
export function checkByClock() { if (!paused && askNow(online, heardAt, askedAt, Date.now())) void checkServer(); }

/**
 * The version guard (docs/features/offline.md, "The same release"; #709): the app works only with a server on exactly its
 * own version. The other version is kept over a restart and stays in force until the server answers with the app's (or
 * the app is on that version). While it is, no request is made but this question, and the shell shows its gate in place
 * of the app. Nothing that waits is touched.
 */
const seen = persisted<OtherRelease | null>("release.other.v1", null, (v) => v === null || typeof (v as OtherRelease).server === "string");
const blockers = new Set<() => void>();
/** The server's release while it is another one than the app's; null: the app works. */
export const useOtherRelease = (): OtherRelease | null => stillOther(seen.use(), APP_RELEASE);
export const isBlocked = () => isConfigured && !!stillOther(seen.get(), APP_RELEASE);
/** Told when the app is blocked: what runs without the screens (the proxy) ends. */
export const onBlocked = (cb: () => void) => { blockers.add(cb); };
function heardRelease(ping: unknown) {
  const was = seen.get(), other = otherRelease(ping, APP_RELEASE);
  if (other?.server !== was?.server) { log(other ? "warn" : "info", other ? "server on another release" : "server on the app's release", { server: other?.server, app: APP_RELEASE }); seen.set(other); }
  if (!other) return;
  cutAll();
  for (const cb of blockers) cb();
}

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
