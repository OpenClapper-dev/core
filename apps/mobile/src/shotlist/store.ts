// INTERIM (#617): what the phone keeps for the shot list (docs/features/shot-list.md): ticks made offline until
// they reach the server, the last forecast per list, and this device's choice of list or cards.
import { fetchForecast, localDate, readShotList, shotListRefs, type Forecast, type ShotListDoc } from "@openclapper/model";
import { ApiError, canCall, getFile, putFile, type FileRec } from "../api";
import { takeFile } from "../media/library";
import { log } from "../log";
import { isOfflineMode } from "../net";
import { persisted } from "../store";
import { onSync } from "../sync";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** How this device shows a list: rows or cards. Kept on the device, not with the account. */
export const shotListView = persisted<"list" | "cards">("shotlist.view.v1", "list", (v) => v === "list" || v === "cards");

/**
 * Ticks not on the server yet, per list and shot. Never lose a tick: a tick is written here first and sent from
 * here, also when the connection is there, and leaves only once the server has it.
 */
const pendingTicks = persisted<Record<string, Record<string, boolean>>>("shotlist.ticks.v1", {}, isRecord);
export const usePendingTicks = () => pendingTicks.use();

/** A list as stored, with the ticks still on their way laid over it. */
export function docOf(f: FileRec, pending: Record<string, Record<string, boolean>>): ShotListDoc {
  const doc = readShotList(f.body, f.refs);
  const mine = pending[f.id];
  return mine ? { ...doc, entries: doc.entries.map((e) => (e.shot in mine ? { ...e, done: mine[e.shot] } : e)) } : doc;
}

/** Ticks a shot as done or not: kept on the device, then sent. */
export function tick(listId: string, shot: string, done: boolean) {
  pendingTicks.set((all) => ({ ...all, [listId]: { ...all[listId], [shot]: done } }));
  void flushTicks();
}

/** Drops the pending ticks of a list that a save has just sent, where they are still the same. */
function settled(listId: string, sent: Record<string, boolean>) {
  pendingTicks.set((all) => {
    const left = Object.fromEntries(Object.entries(all[listId] ?? {}).filter(([shot, v]) => sent[shot] !== v));
    const out = { ...all };
    if (Object.keys(left).length) out[listId] = left; else delete out[listId];
    return out;
  });
}

let flushing: Promise<void> | null = null;
/**
 * Sends the pending ticks: each list is read fresh and only its ticks change, so an order or a shot changed
 * elsewhere meanwhile stays. Runs after a tick, and with every sync (the connection back, the app to the front).
 */
export function flushTicks(): Promise<void> {
  if (flushing) return flushing.then(() => (Object.keys(pendingTicks.get()).length ? flushTicks() : undefined));
  flushing = (async () => {
    for (const [listId, ticks] of Object.entries(pendingTicks.get())) {
      if (!canCall()) return;
      try {
        const f = await getFile(listId);
        if (f.deleted_at || f.type !== "shotlist" || !f.project_id) { settled(listId, ticks); continue; }
        const refs = (f.refs ?? []).map((r) => ({ kind: r.kind, to: r.to, data: r.kind === "item" && r.to in ticks ? (ticks[r.to] ? { done: true } : null) : r.data }));
        takeFile(await putFile(listId, { type: "shotlist", project_id: f.project_id, refs }));
        settled(listId, ticks);
      } catch (e) {
        // A list that is gone takes its ticks with it; anything else waits for the next sync.
        if (e instanceof ApiError && e.status === 404) settled(listId, ticks);
        else { log("warn", "shot list ticks not sent", e); return; }
      }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}
onSync(flushTicks);

/**
 * Saves a list's order, shots or location (needs a connection, as the phone's other edits). The ticks still on
 * their way go along in the same save.
 */
export async function saveList(f: FileRec, doc: ShotListDoc, change: { body?: boolean; refs?: boolean; name?: string }) {
  if (!canCall()) throw new Error("Changing a shot list needs a connection");
  const sent = pendingTicks.get()[f.id] ?? {};
  const file = await putFile(f.id, {
    type: "shotlist", project_id: f.project_id!,
    ...(change.name !== undefined ? { name: change.name } : {}),
    ...(change.body ? { body: { date: doc.date, ...(doc.notes ? { notes: doc.notes } : {}) } } : {}),
    ...(change.refs ? { refs: shotListRefs(doc) } : {}),
  });
  takeFile(file);
  if (change.refs) settled(f.id, sent);
}

// ---------- The forecast, kept per list for offline ----------

const forecasts = persisted<Record<string, Forecast>>("shotlist.forecast.v1", {}, isRecord);
export const useKeptForecasts = () => forecasts.use();
const trying = new Set<string>();

/**
 * Fetches a list's forecast when the kept one is for another day or place, or older than an hour. Open-Meteo is
 * asked directly (not through the server); offline mode asks nothing. A failure keeps what was kept.
 */
export async function refreshForecast(listId: string, pos: { lat: number; lng: number }, date: string): Promise<void> {
  const kept = forecasts.get()[listId];
  const same = kept && kept.date === date && Math.abs(kept.lat - pos.lat) < 1e-4 && Math.abs(kept.lng - pos.lng) < 1e-4;
  if ((same && Date.now() - Date.parse(kept.fetchedAt) < 3_600_000) || isOfflineMode() || trying.has(listId)) return;
  trying.add(listId);
  try {
    const f = await fetchForecast(pos.lat, pos.lng, date, localDate());
    forecasts.set((all) => { const out = { ...all }; if (f) out[listId] = f; else delete out[listId]; return out; });
  } catch (e) { log("warn", "forecast not fetched", e); }
  finally { trying.delete(listId); }
}
