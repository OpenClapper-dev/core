// What a flow's lanes show (docs/features/flows.md): a light's colour, the intensity graph, short labels of what a
// keyframe sets, and the view switches. Shared by the Studio's and the device's editors.
import { effectLight, effectName, hsiCss, modelOf, type HeldLight } from "@openclapper/ext-hardware";
import { effectRuns, runLength, runLevel, runLevelAt, sampleTrack, type EffectRun, type Keyframe, type SequenceSample } from "./flow.ts";

export interface FlowView { graph: boolean; fill: boolean; labels: boolean; badges: boolean; /** The lights' name tags on the stage (#426). */ tags: boolean; /** Those of a composition's lights only while it is selected (#616); of no effect while tags are off. */ tagsSelected: boolean }
export const VIEW_LABELS: Record<keyof FlowView, string> = { graph: "Intensity graph", fill: "Light colour", labels: "Value labels", badges: "Effect and power badges", tags: "Light labels on the stage", tagsSelected: "Those of a composition only while it is selected" };
export const DEFAULT_VIEW: FlowView = { graph: false, fill: true, labels: false, badges: true, tags: true, tagsSelected: false };
export type KeyframeSize = "s" | "m" | "l";

/**
 * The colour of a white light at `k` kelvin, as sRGB (Tanner Helland's fit of the Planckian locus; close enough for
 * a swatch). A light's real colour is content, like a photo: not a theme token.
 */
export function kelvinRgb(k: number): [number, number, number] {
  const t = Math.min(40_000, Math.max(1000, k)) / 100;
  const clamp = (x: number) => Math.round(Math.min(255, Math.max(0, x)));
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return [clamp(r), clamp(g), clamp(b)];
}

/** The colour a light shows (CSS and React Native) in this state, or null when nothing has set white or colour. */
export function lightColour(s: SequenceSample): string | null {
  // While an effect runs its own light shows (#426), not the white or colour set before it.
  if (s.effect?.id) { const l = effectLight(s.effect.id, s.effect.settings); return l ? heldColour(l) : null; }
  if (s.mode === "colour") return hsiCss(s.hue ?? 0, s.sat ?? 1);
  if (s.mode === "white" && s.kelvin !== undefined) { const [r, g, b] = kelvinRgb(s.kelvin); return `rgb(${r}, ${g}, ${b})`; }
  return null;
}

/** A white or a colour as CSS (and React Native). */
export function heldColour(l: HeldLight): string {
  if ("kelvin" in l) { const [r, g, b] = kelvinRgb(l.kelvin); return `rgb(${r}, ${g}, ${b})`; }
  return hsiCss(l.h, l.s);
}

/** An intensity offset in words: "+10 %". */
export const fmtOffset = (points: number) => `${points > 0 ? "+" : points < 0 ? "−" : ""}${Math.abs(points)} %`;

/** The level the graph shows at t: off counts as 0. */
const levelAt = (ks: readonly Keyframe[], t: number) => { const s = sampleTrack(ks, t); return s.power === false ? 0 : runLevelAt(ks, t) ?? s.intensity ?? 0; };
/** The level a keyframe sits at in the graph. */
export const keyframeLevel = (ks: readonly Keyframe[], k: Keyframe) => levelAt(ks, k.at);

/** The intensity line of a track as points [t, y] (y = 1 − level): flat while held, a step at a jump, the eased curve across a fade. */
export function graphLine(keyframes: readonly Keyframe[], durationMs: number): [number, number][] {
  const ks = [...keyframes].sort((a, b) => a.at - b.at);
  if (!ks.length) return [];
  const pts: [number, number][] = [];
  const push = (t: number) => pts.push([t, 1 - levelAt(ks, t)]);
  // A Fade in's shape (#426): up, held and down, inside the time it keeps for itself.
  const runs = new Map(effectRuns(ks).map((r) => [r.id, r]));
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i], next = ks[i + 1];
    if (i > 0 && !k.fadeIn) pts.push([k.at, 1 - levelAt(ks, Math.max(0, k.at - 1))]);
    push(k.at);
    const end = next ? next.at : durationMs;
    const run = runs.get(k.id);
    if (run) {
      const len = Math.min(runLength(run), end - k.at), parts = [run.inMs, run.outMs ? run.holdMs : 0, run.outMs];
      let t0 = k.at;
      for (const part of parts) { for (let j = 1; j <= 12 && part > 0; j++) { const t = t0 + (part * j) / 12; if (t <= k.at + len) push(t); } t0 += part; }
      if (k.at + len < end) push(end);
    } else if (next?.fadeIn) for (let j = 1; j < 24; j++) push(k.at + ((end - k.at) * j) / 24);
    else if (!next) push(end);
  }
  return pts;
}
/** The same as SVG points ("t,y …"). */
export const graphPoints = (keyframes: readonly Keyframe[], durationMs: number): string => graphLine(keyframes, durationMs).map(([t, y]) => `${t},${y.toFixed(4)}`).join(" ");

/**
 * A Fade in run on its lane (#426): its parent keyframe sits at 0 (the light starts from dark) and three child
 * keyframes shape it: the peak (time and level), the end of the hold (time; at the peak's level) and the end of the
 * fade out (time; at 0). One that stays on has no hold or fade out: `outEnd` is then a handle under the peak that,
 * dragged later, adds a fade out. `curve`: the run's level as points [t, y] (y = 1 − level) with its own curve, as
 * the intensity graph draws it, up to where it ends or, staying on, to the next keyframe. `until`: the end of the
 * stretch that keeps other keyframes out.
 */
export interface RunShape {
  id: string; sourceId: string; from: number; until: number; level: number;
  peak: number; holdEnd: number | null; outEnd: number; open: boolean;
  colour: string | null; label: string; curve: [number, number][];
}
const secs = (ms: number) => `${ms % 1000 === 0 ? ms / 1000 : (ms / 1000).toFixed(1)} s`;
export function runShapes(keyframes: readonly Keyframe[], durationMs: number): RunShape[] {
  const ks = [...keyframes].sort((a, b) => a.at - b.at);
  return effectRuns(ks).map((r: EffectRun) => {
    const len = runLength(r), next = ks.find((k) => k.at > r.from)?.at ?? durationMs;
    const end = Math.min(durationMs, r.outMs ? r.from + len : Math.max(next, r.from + r.inMs));
    const curve: [number, number][] = [];
    for (let j = 0; j <= 48; j++) { const t = r.from + ((end - r.from) * j) / 48; curve.push([t, 1 - runLevel(r, t - r.from)]); }
    const label = r.outMs ? `Fade in ${secs(r.inMs)} · hold ${secs(r.holdMs)} · out ${secs(r.outMs)}` : `Fade in ${secs(r.inMs)} · stays on`;
    return {
      id: r.id, sourceId: r.sourceId, from: r.from, until: r.from + len, level: r.level,
      peak: r.from + r.inMs, holdEnd: r.outMs ? r.from + r.inMs + r.holdMs : null, outEnd: r.outMs ? r.from + len : r.from + r.inMs, open: !r.outMs,
      colour: lightColour(sampleTrack(ks, r.from)), label, curve,
    };
  });
}

/** What a camera keyframe sets, in the catalogue's words ("Record · ISO 1600"). */
export function cameraLabel(model: string, k: Keyframe): string {
  const m = modelOf(model);
  return Object.entries(k.controls ?? {}).map(([id, v]) => {
    const c = m?.controls.find((x) => x.id === id);
    if (!c) return id;
    if (id === "record") return v ? "Record" : "Stop";
    if (c.kind === "choice") return `${c.label} ${c.options.find((o) => o.value === v)?.label ?? v}`;
    if (c.kind === "switch") return `${c.label} ${v ? "on" : "off"}`;
    return `${c.label} ${typeof v === "number" && !Number.isInteger(v) ? v.toFixed(2) : v}`;
  }).join(" · ");
}

/** A short line of what a keyframe sets ("70 % · 3200 K", "Fire"); `effect` false when a badge shows it. */
export function shortLabel(model: string, k: Keyframe, effect = true): string {
  if (k.controls) return cameraLabel(model, k);
  return [
    k.power === false ? "off" : null,
    k.intensity !== undefined ? `${Math.round(k.intensity * 100)} %` : null,
    k.kelvin !== undefined ? `${k.kelvin} K` : null,
    k.hue !== undefined ? `${Math.round(k.hue)}°` : null,
    k.effect !== undefined && (effect || !k.effect.id) ? (k.effect.id ? effectName(k.effect.id) : "fx off") : null,
  ].filter(Boolean).join(" · ");
}
