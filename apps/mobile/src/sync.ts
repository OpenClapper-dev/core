import { AppState } from "react-native";
import { reach } from "./api";
import { isSignedIn, onAuthChange } from "./auth";
import { syncDevice } from "./device";
import { log } from "./log";
import { checkByClock, checkServer, isOnline, onOnlineChange } from "./net";
import { syncPrefs } from "./prefs";
import { syncProjects } from "./projects";

/**
 * Brings the phone and the server in line: projects first (a project made on the phone must exist
 * before its photos), then the preferences, the device, and whatever else registered a step (the
 * upload queue). Runs at start, on sign-in, when the app comes to the front and when the server answers
 * again. Whether it does is asked every CLOCK_MS while the app is in front (net.ts says when that takes a request).
 */
const CLOCK_MS = 15_000;
const steps: (() => Promise<void>)[] = [];
/** Adds a step that runs after projects, preferences and device. */
export const onSync = (step: () => Promise<void>) => { steps.push(step); };

let running: Promise<void> | null = null;
export function syncAll(): Promise<void> {
  if (running) return running;
  running = (async () => {
    if (!(await reach())) return;
    await syncProjects();
    await Promise.all([syncPrefs(), syncDevice()]);
    for (const s of steps) { try { await s(); } catch (e) { log("warn", "sync step failed", e); } }
  })().finally(() => { running = null; });
  return running;
}

let started = false;
/** Starts the triggers once. */
export function startSync() {
  if (started) return;
  started = true;
  // Asks the server first; having it back starts the sync by itself, below.
  const look = async () => { const was = isOnline(); if ((await checkServer()) && was) void syncAll(); };
  void look();
  onAuthChange(() => { if (isSignedIn()) void syncAll(); });
  AppState.addEventListener("change", (s) => { if (s === "active") void look(); });
  onOnlineChange((v) => { if (v) void syncAll(); });
  setInterval(() => { if (AppState.currentState === "active") checkByClock(); }, CLOCK_MS);
}
