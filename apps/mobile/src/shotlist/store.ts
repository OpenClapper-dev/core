// What the phone keeps for the shot list (docs/features/shot-list.md): the last forecast per list and this device's
// choices; and its changes, which go through the outbox as every file's do.
import { useEffect, useState } from "react";
import { fetchForecast, listChanges, localDate, readShotList, type Forecast, type KeptFilter, type ListFilter, type OpenedList, type ShotListDoc, type ShotState } from "@openclapper/model";
import type { FileRec } from "../api";
import { edit } from "../media/library";
import { log } from "../log";
import { isOfflineMode } from "../net";
import { outbox, waiting } from "../outbox/outbox";
import { persisted } from "../store";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** How this device shows a list: rows or cards. Kept on the device, not with the account. */
export const shotListView = persisted<"list" | "cards">("shotlist.view.v1", "list", (v) => v === "list" || v === "cards");

/** The list opened last on its own day, per project: where a day has two, the tab opens on that one. */
const openedLists = persisted<Record<string, OpenedList>>("shotlist.opened.v1", {}, isRecord);
export const useOpenedLists = () => openedLists.use();
export function keepOpened(projectId: string, day: string, id: string) {
  const had = openedLists.get()[projectId];
  if (had?.day !== day || had.id !== id) openedLists.set((all) => ({ ...all, [projectId]: { day, id } }));
}

/** How long a change may be under way before the list says that it waits. */
const SENDING_MS = 4000;
const NONE: ReadonlySet<string> = new Set();
/**
 * The changes of a list to call "not sent yet", by field (packages/model, fields.ts): all of them offline; with a connection
 * only once sending takes long. Each one is on its way for a moment, and a line that came and went with every tap pushed
 * the rows from under the finger.
 */
export function useWaiting(listId: string, online: boolean): ReadonlySet<string> {
  outbox.use();
  const fields = Object.keys(waiting(listId)), any = fields.length > 0, [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!any || !online) return;
    const t = setTimeout(() => setLate(true), SENDING_MS);
    return () => clearTimeout(t);
  }, [any, online, listId]);
  return any && (!online || late) ? new Set(fields) : NONE;
}

/** A list's file as the clients work with it. */
export const docOf = (f: FileRec): ShotListDoc => readShotList(f.body, f.refs);

/** Marks a row (a shot or a block, by `rowKey`) as left, done or skipped. */
export const mark = (listId: string, key: string, state: ShotState) => edit(listId, { [`entry:${key}:state`]: state });
/** Sets how long a row takes. */
export const setMinutes = (listId: string, key: string, minutes: number | null) => edit(listId, { [`entry:${key}:minutes`]: minutes });
/** Changes a list: its rows and their order, its day, crew call, location, and its name when given. Only what differs is sent. */
export const saveList = (f: FileRec, next: ShotListDoc, name?: string) => edit(f.id, { ...listChanges(docOf(f), next), ...(name ? { name } : {}) });

// ---------- The forecast, kept per list for offline ----------

// v2: the whole day with the grid point (#617, the weather sheet); what v1 kept is not read.
const forecasts = persisted<Record<string, Forecast>>("shotlist.forecast.v2", {}, isRecord);
export const useKeptForecasts = () => forecasts.use();
/** Whether a list's forecast is kept for its day and place. */
export const hasForecast = (listId: string, pos: { lat: number; lng: number }, date: string) => { const k = forecasts.get()[listId]; return !!k && k.date === date && Math.abs(k.lat - pos.lat) < 1e-4 && Math.abs(k.lng - pos.lng) < 1e-4; };
const trying = new Set<string>();

/**
 * Fetches a list's forecast when the kept one is for another day or place, or older than an hour. Open-Meteo is
 * asked directly (not through the server); offline mode asks nothing. A failure keeps what was kept.
 */
export async function refreshForecast(listId: string, pos: { lat: number; lng: number }, date: string): Promise<void> {
  if ((hasForecast(listId, pos, date) && Date.now() - Date.parse(forecasts.get()[listId].fetchedAt) < 3_600_000) || isOfflineMode() || trying.has(listId)) return;
  trying.add(listId);
  try {
    const f = await fetchForecast(pos.lat, pos.lng, date, localDate());
    forecasts.set((all) => { const out = { ...all }; if (f) out[listId] = f; else delete out[listId]; return out; });
  } catch (e) { log("warn", "forecast not fetched", e); }
  finally { trying.delete(listId); }
}

// ---------- What this device remembers of the lists ----------

/** The filter picked per list, and on which day (`openingFilter` says what a list opens with). */
const filters = persisted<Record<string, KeptFilter>>("shotlist.filters.v1", {}, isRecord);
export const useKeptFilters = () => filters.use();
export const keepFilter = (listId: string, filter: ListFilter) => filters.set((all) => ({ ...all, [listId]: { filter, on: localDate() } }));

/** Whether the day's head is whole; null: until it is changed, whole on a tablet and folded on a phone. */
export const dayOpen = persisted<boolean | null>("shotlist.day.v1", null, (v) => v === null || typeof v === "boolean");
