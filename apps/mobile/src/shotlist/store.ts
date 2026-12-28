// What the phone keeps for the shot list (docs/features/shot-list.md): marks (done, skipped, left again) until they
// reach the server, the last forecast per list, and this device's choices.
import { fetchForecast, localDate, readShotList, rowKey, shotListBody, shotListRefs, withValues, type EntryChange, type Forecast, type ShotListDoc, type ShotState } from "@openclapper/model";
import { ApiError, canCall, isRejection, putFile, setEntries, type FileRec } from "../api";
import { takeFile } from "../media/library";
import { log } from "../log";
import { isOfflineMode } from "../net";
import { persisted } from "../store";
import { onSync } from "../sync";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** How this device shows a list: rows or cards. Kept on the device, not with the account. */
export const shotListView = persisted<"list" | "cards">("shotlist.view.v1", "list", (v) => v === "list" || v === "cards");

/** The marks of a list by row (`rowKey`: a shot's id, or "block:" and a block's). */
type Marks = Record<string, ShotState>;
/**
 * Marks not on the server yet, per list. Never lose a mark: it is written here first and sent from here, also when the
 * connection is there, and leaves only once the server has it.
 */
const pendingMarks = persisted<Record<string, Marks>>("shotlist.marks.v1", {}, isRecord);
export const usePendingMarks = () => pendingMarks.use();

/** A list as stored, with the marks still on their way laid over it. */
export function docOf(f: FileRec, pending: Record<string, Marks>): ShotListDoc {
  const doc = readShotList(f.body, f.refs), mine = pending[f.id];
  return mine ? { ...doc, rows: doc.rows.flatMap((r) => (rowKey(r) in mine ? withValues([r], [rowKey(r)], { state: mine[rowKey(r)] }) : [r])) } : doc;
}

/** Marks a row (a shot or a block, by `rowKey`) as left, done or skipped: kept on the device, then sent. */
export function mark(listId: string, key: string, state: ShotState) {
  pendingMarks.set((all) => ({ ...all, [listId]: { ...all[listId], [key]: state } }));
  void flushMarks();
}

/** Drops the marks of a list the server has, where they are still the same. */
function settled(listId: string, sent: Marks) {
  pendingMarks.set((all) => {
    const left = Object.fromEntries(Object.entries(all[listId] ?? {}).filter(([key, v]) => sent[key] !== v));
    const out = { ...all };
    if (Object.keys(left).length) out[listId] = left; else delete out[listId];
    return out;
  });
}

/** Marks as changes for the server: the rows of each state together. */
const changesOf = (marks: Marks): EntryChange[] => {
  const by = new Map<ShotState, string[]>();
  for (const [key, state] of Object.entries(marks)) by.set(state, [...(by.get(state) ?? []), key]);
  return [...by].map(([state, entries]) => ({ entries, values: { state } }));
};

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
      if (!canCall()) return;
      try {
        const { file } = await setEntries(listId, changesOf(marks));
        takeFile(file);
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

/**
 * Saves a list: its rows and their order, its day, crew call, location, and a new name when given (needs a connection, as
 * the phone's other edits). What the rows carry is not part of it (`setRowValues`, `mark`).
 */
export async function saveList(f: FileRec, doc: ShotListDoc, name?: string) {
  if (!canCall()) throw new Error("Changing a shot list needs a connection");
  takeFile(await putFile(f.id, {
    type: "shotlist", project_id: f.project_id!,
    ...(name !== undefined ? { name } : {}),
    body: shotListBody(doc) as unknown as Record<string, unknown>,
    refs: shotListRefs(doc),
  }));
}
/** Sets how long rows take (needs a connection). */
export async function setMinutes(f: FileRec, keys: string[], minutes: number | null) {
  if (!canCall()) throw new Error("Changing a shot list needs a connection");
  takeFile((await setEntries(f.id, [{ entries: keys, values: { minutes } }])).file);
}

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
