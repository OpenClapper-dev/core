/**
 * A light's parameters by name (#426): what a flow's keyframe sets, what a lock holds, and what the account can hide per
 * model (the preference `lightParamsHidden`) from keyframes, locks and device cards alike.
 */
import { CATALOGUE, modelOf } from "./catalogue.ts";

/** By the ids of the catalogue's light controls, so a lock or a hidden parameter means the same in a flow and on a device card. Colour is hue and saturation as one. */
export const LIGHT_PARAMS = ["power", "intensity", "kelvin", "gm", "colour", "effect", "curve"] as const;
export type LightParam = (typeof LIGHT_PARAMS)[number];
/** How the clients name them. */
export const PARAM_LABELS: Record<LightParam, string> = {
  power: "Power", intensity: "Intensity", kelvin: "Colour temperature", gm: "Green / magenta", colour: "Colour", effect: "Effect", curve: "Dimming curve",
};
/** The parameters a light model has: the catalogue controls it declares. */
export const modelParams = (modelId: string): LightParam[] => LIGHT_PARAMS.filter((p) => modelOf(modelId)?.controls.some((c) => c.id === p));

/** The light models with parameters, for the list a person picks from: those in `first` (their own lights') before the rest. */
export const lightModels = (first: readonly string[]): string[] =>
  [...new Set([...first, ...CATALOGUE.map((m) => m.id)])].filter((id) => modelOf(id)?.type === "light" && modelParams(id).length > 0);

/** The preference after a parameter of a model is hidden, or shown again; a model that hides nothing has no entry. */
export function toggleParam(hidden: Readonly<Record<string, string[]>>, model: string, param: LightParam): Record<string, string[]> {
  const was = hidden[model] ?? [], next = was.includes(param) ? was.filter((x) => x !== param) : [...was, param];
  const { [model]: _was, ...others } = hidden;
  return next.length ? { ...others, [model]: next } : others;
}
