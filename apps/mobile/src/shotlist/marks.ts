import { rowKey, withValues, type EntryChange, type ShotListRow, type ShotState } from "@openclapper/model";

/**
 * Marks (left, done, skipped) that are not on the server yet, per list and row (`rowKey`: a shot's id, or "block:" and a
 * block's). Pure, so `marks.test.ts` covers that none is lost; store.ts keeps and sends them.
 */
export type Marks = Record<string, ShotState>;
export type Pending = Record<string, Marks>;

export const withMark = (all: Pending, list: string, key: string, state: ShotState): Pending => ({ ...all, [list]: { ...all[list], [key]: state } });

/** Without the marks of a list the server has now; one that was changed again meanwhile stays. */
export function withoutSent(all: Pending, list: string, sent: Marks): Pending {
  const left = Object.fromEntries(Object.entries(all[list] ?? {}).filter(([key, v]) => sent[key] !== v)), out = { ...all };
  if (Object.keys(left).length) out[list] = left; else delete out[list];
  return out;
}

/** Marks as changes for the server: the rows of each state together. */
export function changesOf(marks: Marks): EntryChange[] {
  const by = new Map<ShotState, string[]>();
  for (const [key, state] of Object.entries(marks)) by.set(state, [...(by.get(state) ?? []), key]);
  return [...by].map(([state, entries]) => ({ entries, values: { state } }));
}

/** A list's rows with the marks still on their way laid over them. */
export const marked = (rows: ShotListRow[], marks: Marks | undefined): ShotListRow[] => (marks ? rows.map((r) => (rowKey(r) in marks ? withValues([r], [rowKey(r)], { state: marks[rowKey(r)] })[0] : r)) : rows);
