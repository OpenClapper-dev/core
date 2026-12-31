// Which tracks of a flow drive their devices (docs/features/flows.md, "Mute, solo and one track per device"; #616, #631):
// one rule for the player, the claims, the stage and both editors.
import { modelOf, type HardwareClaim } from "@openclapper/ext-hardware";
import type { FlowTrack } from "./flow.ts";
import { FLOW_GROUPS_MAX, groupTracks } from "./groups.ts";
import type { FlowBody } from "./index.ts";

type Tracks = readonly Pick<FlowTrack, "id" | "device" | "muted" | "solo" | "model" | "gone">[];
/** Why a track drives nothing: it is muted, another unmuted track names its device, or others are soloed. */
export type Silence = "muted" | "clash" | "solo";

/** For each track in conflict the others that name its device: two unmuted tracks on one device, and neither drives it until one is muted or gets another. */
export function clashes<T extends Tracks[number]>(tracks: readonly T[]): Map<string, T[]> {
  const by = new Map<string, T[]>();
  for (const t of tracks) if (t.device && !t.muted) by.set(t.device, [...(by.get(t.device) ?? []), t]);
  return new Map([...by.values()].filter((ts) => ts.length > 1).flatMap((ts) => ts.map((t) => [t.id, ts.filter((x) => x !== t)] as const)));
}

/** Whether any track is soloed; one whose light is gone does not count. */
const soloed = (tracks: Tracks) => tracks.some((t) => t.solo && !t.gone);
/** The tracks that drive nothing now, and why. While any track is soloed only soloed ones drive; a solo resolves no conflict. */
export function silences(tracks: Tracks): Map<string, Silence> {
  const clash = clashes(tracks), solo = soloed(tracks), out = new Map<string, Silence>();
  for (const t of tracks) { const why = t.muted ? "muted" : clash.has(t.id) ? "clash" : solo && !t.solo ? "solo" : null; if (why) out.set(t.id, why); }
  return out;
}
/** The tracks that drive a device, in the flow's order. */
export function driven<T extends Tracks[number]>(tracks: readonly T[]): (T & { device: string })[] {
  const no = silences(tracks);
  return tracks.filter((t): t is T & { device: string } => !!t.device && !no.has(t.id));
}
const devicesOf = (tracks: Tracks) => [...new Set(tracks.flatMap((t) => (t.device ? [t.device] : [])))];

/**
 * The lights each group, the flow's or a composition's, reaches with one message when the flow plays: the devices of its
 * tracks that drive one (`driven`), where that is two or more; at most as many as a claim takes. The device that holds the connections subscribes exactly these (the hub's `prepare`).
 */
export function groupDevices(b: Pick<FlowBody, "tracks" | "groups">): string[][] {
  const on = new Set(driven(b.tracks).map((t) => t.id));
  return (b.groups ?? []).flatMap((g) => {
    const devices = [...new Set(groupTracks(b, g).flatMap((t) => (t.device && on.has(t.id) ? [t.device] : [])))].sort();
    return devices.length >= 2 ? [devices] : [];
  }).slice(0, FLOW_GROUPS_MAX);
}

/**
 * What a flow holds of its devices. Driving: the devices of the tracks that drive, and while a track is soloed the
 * flow's other lights at 0, whatever else holds them; a muted track's device is free, and so is one in conflict while
 * nothing is soloed. Passive: all lights of unmuted tracks at 0.
 */
export function flowClaim(b: Pick<FlowBody, "tracks" | "groups">, passive: boolean): HardwareClaim["flows"] {
  const lights = b.tracks.filter((t) => !t.muted && modelOf(t.model)?.type === "light");
  if (passive) { const devices = devicesOf(b.tracks.filter((t) => !t.muted)); return devices.length ? [{ devices, passive: true }] : []; }
  const on = devicesOf(driven(b.tracks)), dark = soloed(b.tracks) ? devicesOf(lights).filter((d) => !on.includes(d)) : [];
  return [...(on.length ? [{ devices: on, passive: false, groups: groupDevices(b) }] : []), ...(dark.length ? [{ devices: dark, passive: true }] : [])];
}
