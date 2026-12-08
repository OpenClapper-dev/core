// A light track of a flow, for the Studio's keyframe panel (apps/studio/src/ext/flows/inspect.tsx). Its types come
// from that panel's props, so a change of the flow model breaks the typecheck here.
import type { LightKeyframe } from "@studio/ext/flows/inspect";

type Props = Parameters<typeof LightKeyframe>[0];
export type Track = Props["track"];
export type Keyframe = Props["kf"];

/** An Aputure MC (white, colour, effects, dimming curves): a warm start, then a cool blue at four seconds. */
export const TRACK: Track = {
  id: "track-key", name: "Key light", model: "aputure-mc", device: null, color: 2,
  keyframes: [
    { id: "start", at: 0, power: true, intensity: 0.6, kelvin: 3200, gm: 0 },
    { id: "kf-blue", at: 4000, fadeIn: "linear", intensity: 0.35, hue: 215, sat: 0.8 },
  ],
};
export const DURATION_MS = 10_000;
