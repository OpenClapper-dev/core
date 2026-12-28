// What the phone keeps for the shot list (docs/features/shot-list.md): marks (done, skipped, left again) until they
// reach the server, the last forecast per list, and this device's choices.
import { useEffect, useState } from "react";
import { fetchForecast, localDate, readShotList, shotListBody, shotListRefs, withValues, type Forecast, type KeptFilter, type ListFilter, type OpenedList, type ShotListDoc, type ShotState } from "@openclapper/model";
import { ApiError, canCall, getFile, isRejection, putFile, setEntries, type FileRec } from "../api";
import { holdFile, takeFile } from "../media/library";
import { log } from "../log";
import { isOfflineMode } from "../net";
import { persisted } from "../store";
import { onSync } from "../sync";
import { changesOf, marked, withMark, withoutSent, type Marks, type Pending } from "./marks";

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

/**
 * Marks not on the server yet, per list. Never lose a mark: it is written here first and sent from here, also when the
 * connection is there, and leaves only once the server has it.
 */
const pendingMarks = persisted<Pending>("shotlist.marks.v1", {}, isRecord);
export const usePendingMarks = () => pendingMarks.use();

/** How long a mark may be under way before the list says that it waits. */
const SENDING_MS = 4000;
const NONE: Marks = {};
/**
 * A list's marks to call "not sent yet": all of them offline; with a connection only once sending takes long. Each one is
 * on its way for a moment, and a line that came and went with every tap pushed the rows from under the finger.
 */
export function useWaitingMarks(listId: string, online: boolean): Marks {
  const marks = pendingMarks.use()[listId], any = !!marks, [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!any || !online) return;
    const t = setTimeout(() => setLate(true), SENDING_MS);
    return () => clearTimeout(t);
  }, [any, online, listId]);
  return marks && (!online || late) ? marks : NONE;
}

/** A list as stored, with the marks still on their way laid over it. */
export function docOf(f: FileRec, pending: Pending): ShotListDoc {
  const doc = readShotList(f.body, f.refs);
  return { ...doc, rows: marked(doc.rows, pending[f.id]) };
}

/** Marks a row (a shot or a block, by `rowKey`) as left, done or skipped: kept on the device, then sent. */
export function mark(listId: string, key: string, state: ShotState) {
  pendingMarks.set((all) => withMark(all, listId, key, state));
  void flushMarks();
}

/** Drops the marks of a list the server has now. */
const settled = (listId: string, sent: Marks) => pendingMarks.set((all) => withoutSent(all, listId, sent));

// Changes go out one after the other and show at once; the server's answer counts once none is under way any more.
let line: Promise<unknown> = Promise.resolve(), under = 0;

let flushing: Promise<void> | null = null;
/**
 * Sends the pending marks. They change the state of those rows and nothing else, so an order, a duration or a shot changed
 * elsewhere meanwhile stays; a row that is no longer in the list is passed over. Runs after a mark, and with every sync
 * (the connection back, the app to the front).
 */
export function flushMarks(): Promise<void> {
  if (flushing) return flushing.then(() => (Object.keys(pendingMarks.get()).length && canCall() ? flushMarks() : undefined));
  flushing = (async () => {
    for (const [listId, marks] of Object.entries(pendingMarks.get())) {
      // After the changes under way: a row just added must be there to be marked.
      await line;
      if (!canCall()) return;
      try {
        const { file } = await setEntries(listId, changesOf(marks));
        if (!under) takeFile(file);
        settled(listId, marks);
      } catch (e) {
        // A list that is deleted for good takes its marks with it, one in the recycle bin keeps them until it is back; anything else waits for the next sync.
        if (e instanceof ApiError && e.status === 404) settled(listId, marks);
        else { log("warn", "shot list marks not sent", e); if (!isRejection(e)) return; }
      }
    }
  })().finally(() => { flushing = null; });
  return flushing;
}
onSync(flushMarks);

/** Shows a changed list at once and sends the change after those before it. */
function send(f: FileRec, next: ShotListDoc, name: string | undefined, run: () => Promise<FileRec>): Promise<void> {
  if (!canCall()) return Promise.reject(new Error("Changing a shot list needs a connection"));
  const body = shotListBody(next) as unknown as Record<string, unknown>, refs = shotListRefs(next);
  takeFile({ ...f, ...(name !== undefined ? { name } : {}), body, refs });
  under++;
  const settle = holdFile(f.id);
  const mine = line.then(run).then((file) => { if (--under === 0) takeFile(file); }, async (e: unknown) => {
    // What was shown is not what is stored: back to that, as far as it can be read.
    if (--under === 0) takeFile(await getFile(f.id).catch(() => f));
    throw e;
  }).finally(settle);
  line = mine.catch(() => undefined);
  return mine;
}
/**
 * Saves a list: its rows and their order, its day, crew call, location, and a new name when given (needs a connection, as
 * the phone's other edits). What the rows carry already is not part of it (`setMinutes`, `mark`).
 */
export const saveList = (f: FileRec, doc: ShotListDoc, name?: string): Promise<void> => send(f, doc, name, () => putFile(f.id, {
  type: "shotlist", project_id: f.project_id!, ...(name !== undefined ? { name } : {}), body: shotListBody(doc) as unknown as Record<string, unknown>, refs: shotListRefs(doc),
}));
/** Sets how long rows take (needs a connection). */
export const setMinutes = (f: FileRec, doc: ShotListDoc, keys: string[], minutes: number | null): Promise<void> =>
  send(f, { ...doc, rows: withValues(doc.rows, keys, { minutes }) }, undefined, () => setEntries(f.id, [{ entries: keys, values: { minutes } }]).then((r) => r.file));

// ---------- The forecast, kept per list for offline ----------

// v2: the whole day with the grid point (#617, the weather sheet); what v1 kept is not read.
const forecasts = persisted<Record<string, Forecast>>("shotlist.forecast.v2", {}, isRecord);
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

// ---------- What this device remembers of the lists ----------

/** The filter picked per list, and on which day (`openingFilter` says what a list opens with). */
const filters = persisted<Record<string, KeptFilter>>("shotlist.filters.v1", {}, isRecord);
export const useKeptFilters = () => filters.use();
export const keepFilter = (listId: string, filter: ListFilter) => filters.set((all) => ({ ...all, [listId]: { filter, on: localDate() } }));

/** Whether the day's head is whole; null: until it is changed, whole on a tablet and folded on a phone. */
export const dayOpen = persisted<boolean | null>("shotlist.day.v1", null, (v) => v === null || typeof v === "boolean");
