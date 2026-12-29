// What a flow's lanes show (docs/features/flows.md, "In the Studio"): a light's colour, the intensity graph, short
// labels of what a keyframe sets; and the settings of its View menu, kept with the account, one for every flow.
import { useEffect, useState } from "preact/hooks";
import { useAppView } from "../../prefs";
import { DEFAULT_VIEW, LEVEL_STEPS, type FlowView, type LevelStep } from "@openclapper/ext-flows";
export { graphPoints, keyframeLevel, lightColour, runShapes, shortLabel, VIEW_LABELS, type FlowView } from "@openclapper/ext-flows";

const told = new Map<string, Set<() => void>>();
/** A per-browser setting (a viewer's convenience, not the flow's), the same in every window that is open. */
function useLocal<T>(key: string, fallback: T, valid: (v: unknown) => boolean): [T, (v: T) => void] {
  const read = (): T => { try { const raw = localStorage.getItem(key); const v = raw ? JSON.parse(raw) : undefined; return v !== undefined && valid(v) ? (v as T) : fallback; } catch { return fallback; } };
  const [v, set] = useState(read);
  useEffect(() => { const cb = () => set(read()), all = told.get(key) ?? new Set(); told.set(key, all); all.add(cb); return () => { all.delete(cb); }; }, [key]);
  return [v, (next: T) => { set(next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { return; } for (const cb of told.get(key) ?? []) cb(); }];
}
/** One of each flow (how its timeline and its stage are shown), for the 50 flows changed last, so the setting does not grow without end. */
function usePerFlow<T extends object>(key: string, flow: string, fallback: T): [T, (v: T) => void] {
  const [all, setAll] = useLocal<Record<string, T>>(key, {}, (v) => typeof v === "object" && v !== null && !Array.isArray(v));
  return [{ ...fallback, ...all[flow] }, (v) => { const { [flow]: _was, ...rest } = all; setAll(Object.fromEntries([...Object.entries(rest).slice(-49), [flow, v]])); }];
}
/** The view switches; one added later (the stage's labels) starts at its default. */
export function useFlowView(): [FlowView, (v: FlowView) => void] {
  const graph = useAppView("flows", "graph", DEFAULT_VIEW.graph), fill = useAppView("flows", "fill", DEFAULT_VIEW.fill), labels = useAppView("flows", "labels", DEFAULT_VIEW.labels);
  const badges = useAppView("flows", "badges", DEFAULT_VIEW.badges), tags = useAppView("flows", "tags", DEFAULT_VIEW.tags), tagsSelected = useAppView("flows", "tagsSelected", DEFAULT_VIEW.tagsSelected);
  const kept = { graph, fill, labels, badges, tags, tagsSelected }, keys = Object.keys(kept) as (keyof FlowView)[];
  return [{ graph: graph[0], fill: fill[0], labels: labels[0], badges: badges[0], tags: tags[0], tagsSelected: tagsSelected[0] }, (v) => { for (const k of keys) if (v[k] !== kept[k][0]) kept[k][1](v[k]); }];
}
/** One of a few; anything else that was kept counts as the first. */
function useOneOf<T extends string | number>(key: string, all: readonly T[], first: T): [T, (v: T) => void] { const [v, set] = useAppView<string | number>("flows", key, first); return [(all as readonly unknown[]).includes(v) ? (v as T) : first, set]; }
export const useKeyframeSize = () => useOneOf<"s" | "m" | "l">("keyframes", ["s", "m", "l"], "s");
/** How far the time axis is stretched: 1 fits the flow's length into the window, more scrolls sideways (#426). */
export const ZOOM_MIN = 1, ZOOM_MAX = 32;
export const useZoom = (flow: string): [number, (z: number) => void] => { const [v, set] = usePerFlow("flows.zoom.v2", flow, { z: 1 }); return [Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.z)), (z) => set({ z })]; };
/** The height of every track (px); a track sized by hand keeps its own until this is set again. */
export const HEIGHT_MIN = 40, HEIGHT_MAX = 240;
export const useTrackHeight = (): [number, (v: number) => void] => { const [v, set] = useAppView<number>("flows", "height", 64); return [Math.min(HEIGHT_MAX, Math.max(HEIGHT_MIN, v)), set]; };
/** What an intensity drag snaps to, in percent (#426): 1 keeps the old feel; any percent can still be typed in. */
export const useLevelStep = () => useOneOf<LevelStep>("step", LEVEL_STEPS, 1);
/** A keyframe drag kept to one axis (#426, as on the device): "time" moves only its time, "level" only its intensity; null: both. */
export type AxisFocus = "time" | "level" | null;
export const useAxisFocus = (): [AxisFocus, (v: AxisFocus) => void] => { const [v, set] = useOneOf("axis", ["both", "time", "level"], "both"); return [v === "both" ? null : (v as AxisFocus), (to) => set(to ?? "both")]; };

/** The stage above the lanes (#426): shown or not, its height (px), dragged at the divider, and which of the flow's stages is shown (a viewer's choice, not the flow's). */
export interface StageLayout { on: boolean; h: number; shown?: string }
export const useStageLayout = (flow: string) => usePerFlow<StageLayout>("flows.stage.v2", flow, { on: true, h: 360 });
/** The compositions whose tracks are folded to one line in the lanes. */
export const useFolded = (flow: string): [readonly string[], (ids: readonly string[]) => void] => { const [v, set] = usePerFlow<{ ids: readonly string[] }>("flows.folded.v1", flow, { ids: [] }); return [v.ids, (ids) => set({ ids })]; };
