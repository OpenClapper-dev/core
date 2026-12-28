import { useEffect, useMemo, useSyncExternalStore } from "react";
import { definitionsAmong, forecastReach, localDate, readShotList } from "@openclapper/model";
import { Paths } from "expo-file-system";
import { canCall, reach, type FileRec } from "../api";
import { log } from "../log";
import { checkServer } from "../net";
import { positionOf } from "../places/position";
import { activeProject } from "../projects";
import { addRestartCheck } from "../shell/restart";
import { hasForecast, refreshForecast } from "../shotlist/store";
import { persisted } from "../store";
import { onSync, syncAll } from "../sync";
import { fetchPicture, kept, removeKept } from "./cache";
import { forgetProject, libraryOf, loadProject, onLibraryChange } from "./library";
import { countNeeds, needsOf, type Need } from "./needs";
import { knowsPaper, learnPaper } from "./papers";

/**
 * "Make available offline" (docs/features/offline.md; #634): one press fetches what a project needs without a connection:
 * its files again (flows, compositions and templates with their contents), every picture, the paper of its sketches and the
 * forecasts of its coming shot lists. Nothing is fetched unless it was pressed. What is here is read from the phone each
 * time, so a picture that is missing is never called kept.
 */
interface Asked {
  /** Under way: goes on after a restart and once the server is back. */
  running: boolean;
  /** When it last went through. */
  at: string | null;
  /** What could not be had in the last run, by the picture's name, and why. */
  failed: Record<string, string>;
}
const store = persisted<Record<string, Asked>>("offline.v1", {}, (v) => typeof v === "object" && v !== null && !Array.isArray(v));
const set = (id: string, change: Partial<Asked>) => store.set((all) => ({ ...all, [id]: { ...(all[id] ?? { running: false, at: null, failed: {} }), ...change } }));

const listeners = new Set<() => void>();
let ticks = 0, tickAt = 0, later: ReturnType<typeof setTimeout> | undefined;
/** Tells the screens at most a few times a second: thousands of pictures come in. */
function tick() {
  clearTimeout(later);
  const wait = tickAt + 300 - Date.now();
  if (wait > 0) { later = setTimeout(tick, wait); return; }
  tickAt = Date.now(); ticks++;
  for (const cb of listeners) cb();
}

/** The coming shot lists of a project whose forecast can be had: with a day in reach and a location that has a position. */
function forecastsOf(files: readonly FileRec[]) {
  const defs = definitionsAmong(files), by = new Map(files.map((f) => [f.id, f])), today = localDate();
  return files.filter((f) => f.type === "shotlist" && !f.deleted_at).flatMap((f) => {
    const { date, location } = readShotList(f.body, f.refs), at = location ? by.get(location) : undefined, pos = at && !at.deleted_at ? positionOf(at, defs) : null;
    return pos && forecastReach(date, today) === "in" ? [{ f, pos, date }] : [];
  });
}

export interface Missing { name: string; id: string; file: string; what: string; why?: string }
export interface Availability {
  asked: boolean; running: boolean; at: string | null;
  /** When the project's files were read last; null: never on this phone. */
  loaded: string | null;
  all: number; here: number;
  /** What it takes on the phone, and what is known to be still to come. */
  bytes: number; toCome: number;
  missing: Missing[];
}
const WHAT = { thumbnail: "small picture", preview: "picture", render: "picture" } as const;
export function availabilityOf(id: string): Availability {
  const a = store.get()[id], lib = libraryOf(id), files = lib?.files ?? [];
  const c = countNeeds(needsOf(files), kept()), names = new Map(files.map((f) => [f.id, f.name]));
  const papers = files.filter((f) => f.type === "sketch" && f.rendered && !f.deleted_at), forecasts = forecastsOf(files);
  const missing: Missing[] = [
    ...c.missing.map((n): Missing => ({ name: n.name, id: n.id, file: names.get(n.id) ?? "", what: WHAT[n.size], why: a?.failed[n.name] })),
    ...papers.filter((f) => !knowsPaper(f)).map((f): Missing => ({ name: `${f.id}-paper`, id: f.id, file: f.name, what: "paper" })),
    ...forecasts.filter((x) => !hasForecast(x.f.id, x.pos, x.date)).map(({ f }): Missing => ({ name: `${f.id}-forecast`, id: f.id, file: f.name, what: "forecast" })),
  ];
  const all = c.all + papers.length + forecasts.length;
  return { asked: !!a, running: !!a?.running, at: a?.at ?? null, loaded: lib?.loaded ?? null, all, here: all - missing.length, bytes: c.bytes, toCome: c.toCome, missing };
}
/** The same for a screen; it follows a run while it goes. */
export function useAvailability(id: string): Availability {
  const n = useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => ticks), all = store.use();
  useEffect(() => onLibraryChange(tick), []);
  return useMemo(() => availabilityOf(id), [id, n, all]);
}
export const isAsked = (id: string) => !!store.get()[id];

const AT_ONCE = 4, FORECAST_MS = 15_000;
/** Fetches these, several at a time, and goes on after one that fails; false once the server is away or it was stopped. */
async function fetchAll(id: string, needs: readonly Need[], files: ReadonlyMap<string, FileRec>, failed: Record<string, string>): Promise<boolean> {
  const todo = [...needs];
  let go = true;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let n: Need | undefined; go && store.get()[id]?.running && (n = todo.shift()); tick()) {
      try { await fetchPicture(n, files.get(n.id)!); delete failed[n.name]; } catch (e) {
        failed[n.name] = e instanceof Error ? e.message : String(e);
        log("warn", "picture not fetched", { name: n.name, error: e });
        // One that cannot be had is passed over; a server that is gone ends the run for now.
        if (!canCall() || !(await checkServer())) go = false;
      }
    }
  }));
  return go && !!store.get()[id]?.running;
}

async function run(id: string): Promise<boolean> {
  if (!(await loadProject(id))) return false;
  const lib = libraryOf(id);
  if (!lib) return false;
  const files = new Map(lib.files.map((f) => [f.id, f])), failed: Record<string, string> = {}, missing = () => countNeeds(needsOf(lib.files), kept()).missing;
  // Twice: what failed once for a moment's reason gets another go.
  for (let pass = 0; pass < 2; pass++) { const todo = missing(); if (!todo.length) break; if (!(await fetchAll(id, todo, files, failed))) return false; }
  for (const f of lib.files) if (f.type === "sketch" && f.rendered && !f.deleted_at && !knowsPaper(f)) { if (!canCall() || !store.get()[id]?.running) return false; await learnPaper(f); }
  // Asked of Open-Meteo, not of the server: one that does not answer does not hold up the rest.
  for (const x of forecastsOf(lib.files)) await Promise.race([refreshForecast(x.f.id, x.pos, x.date), new Promise((r) => setTimeout(r, FORECAST_MS))]);
  set(id, { running: false, at: new Date().toISOString(), failed });
  return true;
}

let going: Promise<void> | null = null, now: string | null = null;
/** Goes on with what was asked for, one project after the other. */
export function resume(): Promise<void> {
  going ??= (async () => {
    for (let id: string | undefined; canCall() && (id = Object.keys(store.get()).find((x) => store.get()[x].running)); ) {
      now = id;
      // Stopped by hand: on to the next; the server away: later, all of it.
      try { if (!(await run(id)) && store.get()[id]?.running) break; } catch (e) { log("warn", "making available stopped", { project: id, error: e }); set(id, { running: false }); }
    }
  })().finally(() => { going = null; now = null; tick(); });
  return going;
}
onSync(async () => { void resume(); });
addRestartCheck(() => (now ? "a project is being made available offline (it goes on after)" : null));

/** Makes a project available offline, or brings it up to date. Answers why not, or null. */
export async function makeAvailable(id: string): Promise<string | null> {
  if (!(await reach())) return "The server can't be reached";
  // Known only for a project whose files were read; a first run finds out as it goes.
  const { toCome } = availabilityOf(id), free = Paths.availableDiskSpace;
  if (free > 0 && toCome > free) return `Not enough room: about ${megabytes(toCome)} to fetch, ${megabytes(free)} free`;
  set(id, { running: true, failed: {} });
  // What the account brings along: devices, remotes, camera layouts, preferences.
  void syncAll();
  void resume();
  return null;
}
export const stopMaking = (id: string) => set(id, { running: false });
/** Takes a project's pictures off the phone. Photos that still wait to be uploaded are not among them. */
export function unmake(id: string) {
  const ids = (libraryOf(id)?.files ?? []).map((f) => f.id);
  store.set((all) => { const { [id]: _gone, ...rest } = all; return rest; });
  removeKept(ids);
  if (id !== activeProject.get()) forgetProject(id);
  tick();
}

export const megabytes = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : bytes ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : "0 MB");
/** Where a project stands, in one line. */
export function availabilityLine(a: Availability, online: boolean): string {
  if (!a.asked) return a.toCome ? `Not available offline · about ${megabytes(a.toCome)} to fetch` : "Not available offline";
  const size = megabytes(a.bytes);
  if (a.running) return !a.loaded || !a.all ? (online ? "Reading the project’s files…" : "Goes on once there is a connection") : `${a.here} of ${a.all} · ${size}${online ? "" : " · goes on once there is a connection"}`;
  return a.missing.length ? `${a.missing.length} of ${a.all} missing · ${size}` : `Available offline · ${size}`;
}
