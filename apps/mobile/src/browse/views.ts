import { persisted } from "../store";

/** How each app lists its files, kept on this device per app (#597). */
export type View = "list" | "grid";
const isMap = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
const kept = persisted<Record<string, View>>("listViews.v1", {}, isMap);
/** Pictures are looked at, the rest is read: these start as a grid, every other app as a list. */
const GRID_FIRST = ["media", "sketch", "board"];

export function useListView(app: string): [View, (v: View) => void] {
  const view = kept.use()[app] ?? (GRID_FIRST.includes(app) ? "grid" : "list");
  return [view, (v) => kept.set((all) => ({ ...all, [app]: v }))];
}

/** Whether Files shows a type in its folders or all of it in one list, which is what one asks for with a type: the last choice, per type. */
export type Mode = "folders" | "all";
const modes = persisted<Record<string, Mode>>("filesModes.v1", {}, isMap);
export function useMode(type: string | null): [Mode, (m: Mode) => void] {
  const all = modes.use();
  return [!type ? "folders" : all[type] ?? "all", (m) => { if (type) modes.set((x) => ({ ...x, [type]: m })); }];
}
