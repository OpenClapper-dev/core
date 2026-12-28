// What a flow's lanes show (docs/features/flows.md, "In the Studio"): a light's colour, the intensity graph, short
// labels of what a keyframe sets; and the view switches and keyframe size, kept per browser.
import { useEffect, useState } from "preact/hooks";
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
export const useFlowView = (): [FlowView, (v: FlowView) => void] => { const [v, set] = useLocal<FlowView>("flows.view.v1", DEFAULT_VIEW, (x) => typeof x === "object" && x !== null); return [{ ...DEFAULT_VIEW, ...v }, set]; };
export const useKeyframeSize = () => useLocal<"s" | "m" | "l">("flows.kfSize.v1", "s", (v) => v === "s" || v === "m" || v === "l");
/** How far the time axis is stretched: 1 fits the flow's length into the window, more scrolls sideways (#426). */
export const ZOOM_MIN = 1, ZOOM_MAX = 32;
export const useZoom = (flow: string): [number, (z: number) => void] => { const [v, set] = usePerFlow("flows.zoom.v2", flow, { z: 1 }); return [Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.z)), (z) => set({ z })]; };
/** The height of every track (px); a track sized by hand keeps its own until this is set again. */
export const useTrackHeight = () => useLocal<number>("flows.trackHeight.v1", 64, (v) => typeof v === "number" && v >= 40 && v <= 240);
/** What an intensity drag snaps to, in percent (#426): 1 keeps the old feel; any percent can still be typed in. */
export const useLevelStep = () => useLocal<LevelStep>("flows.levelStep.v1", 1, (v) => (LEVEL_STEPS as readonly unknown[]).includes(v));
/** A keyframe drag kept to one axis (#426, as on the device): "time" moves only its time, "level" only its intensity; null: both. */
export type AxisFocus = "time" | "level" | null;
export const useAxisFocus = () => useLocal<AxisFocus>("flows.axisFocus.v1", null, (v) => v === null || v === "time" || v === "level");

/** The stage above the lanes (#426): shown or not, its height (px), dragged at the divider, and which of the flow's stages is shown (a viewer's choice, not the flow's). */
export interface StageLayout { on: boolean; h: number; shown?: string }
export const useStageLayout = (flow: string) => usePerFlow<StageLayout>("flows.stage.v2", flow, { on: true, h: 360 });
/** The compositions whose tracks are folded to one line in the lanes. */
export const useFolded = (flow: string): [readonly string[], (ids: readonly string[]) => void] => { const [v, set] = usePerFlow<{ ids: readonly string[] }>("flows.folded.v1", flow, { ids: [] }); return [v.ids, (ids) => set({ ids })]; };
