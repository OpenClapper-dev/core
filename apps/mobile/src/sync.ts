import { AppState } from "react-native";
import { reach } from "./api";
import { isSignedIn, onAuthChange, signedInUserId } from "./auth";
import { syncDevice } from "./device";
import { followRoot } from "./liveRoot";
import { log } from "./log";
import { checkByClock, checkServer, isOnline, onOnlineChange } from "./net";
import { flush } from "./outbox/outbox";
import { prefsHeard, syncPrefs } from "./prefs";
import { syncFeatures } from "./features";
import { syncProjects } from "./projects";

/**
 * Brings the phone and the server in line: projects first (a project made on the phone must exist
 * before its photos), then the preferences and the device, what was changed here (the outbox), and
 * whatever else registered a step (the upload queue, reading files again). Runs at start, on sign-in, when the app comes to the front and when the server answers
 * again. Whether it does is asked every CLOCK_MS while the app is in front (net.ts says when that takes a request).
 */
const CLOCK_MS = 15_000;
const steps: (() => Promise<void>)[] = [];
/** Adds a step that runs after projects, preferences, device and the outbox. */
export const onSync = (step: () => Promise<void>) => { steps.push(step); };

let running: Promise<void> | null = null;
export function syncAll(): Promise<void> {
  if (running) return running;
  running = (async () => {
    if (!(await reach())) return;
    await Promise.all([syncProjects(), syncFeatures()]);
    await Promise.all([syncPrefs(), syncDevice()]);
    await flush();
    for (const s of steps) { try { await s(); } catch (e) { log("warn", "sync step failed", e); } }
  })().finally(() => { running = null; });
  return running;
}

/**
 * The account home's socket, open while the app is in front and signed in: a preference changed in the Studio or on
 * another device is here within a second or two (#709). It opens after a sync, which has read what changed before.
 */
let home: { user: string; follow: ReturnType<typeof followRoot> } | null = null;
function followHome() {
  const user = signedInUserId();
  if (home && home.user !== user) { home.follow.stop(); home = null; }
  if (!user) return;
  if (home) home.follow.open(); else home = { user, follow: followRoot("home=1", prefsHeard) };
}

let started = false;
/** Starts the triggers once. */
export function startSync() {
  if (started) return;
  started = true;
  // Asks the server first; having it back starts the sync by itself, below.
  const look = async () => { const was = isOnline(); if ((await checkServer()) && was) void syncAll(); };
  void look();
  onAuthChange(() => { if (isSignedIn()) void syncAll(); else followHome(); });
  onSync(async () => followHome());
  AppState.addEventListener("change", (s) => { if (s === "active") void look(); });
  onOnlineChange((v) => { if (v) void syncAll(); });
  setInterval(() => { if (AppState.currentState === "active") checkByClock(); }, CLOCK_MS);
}
