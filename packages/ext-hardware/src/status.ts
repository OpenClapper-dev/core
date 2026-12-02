// A device's state at a glance (#426): its connection in a few words and what it runs on, for places that show a
// device small (a flow's track labels, in the Studio and on the phone). The device pages keep their longer wording.
import { modelOf } from "./catalogue.ts";
import type { FixtureLive } from "./lightProxy.ts";
import type { LightGroup } from "./protocol.ts";

/** A device as the clients hold it: a file with a hardware body. */
export interface StatusDevice { id: string; name: string; body?: unknown }
export interface LinkGlance { tone: "ok" | "warn" | "danger" | "off"; label: string }
/**
 * What a device runs on: a battery (its own, or the one it is set to run on: `from`) with the charge when known,
 * `plugged` when a built-in one is on external power; a socket (a light that takes a battery and has none set);
 * or its own power, nothing to show.
 */
export type PowerGlance = { kind: "battery"; charge?: number; minutes?: number; from?: string; plugged?: boolean } | { kind: "socket" } | { kind: "own" };

const bodyOf = (d: StatusDevice) => (d.body ?? {}) as { model?: string; poweredBy?: string | null; asleep?: boolean };

/**
 * A flow's declared groups as the phone has them (#518), for showing them: each by its name with its lights by name
 * and whether each listens now. `made`: the phone has a group for exactly these lights (it makes it when the flow is
 * held: Live, playing or running); without one every light gets its own message. `name`: a device's name, or
 * undefined when it is gone.
 */
export function groupsGlance(groups: readonly LightGroup[] | undefined, declared: readonly { name: string; devices: readonly string[] }[], name: (id: string) => string | undefined): { name: string; address: string | null; made: boolean; all: boolean; lights: { id: string; name: string; listening: boolean }[] }[] {
  const key = (ids: readonly string[]) => [...ids].sort().join(",");
  return declared.map((d) => {
    const g = (groups ?? []).find((x) => key(x.members) === key(d.devices));
    const listening = (id: string) => !!g?.listening.includes(id);
    return {
      name: d.name, address: g ? g.address.toString(16).toUpperCase() : null, made: !!g, all: !!g && d.devices.every(listening),
      lights: d.devices.map((id) => ({ id, name: name(id) ?? "A device that is gone", listening: listening(id) })),
    };
  });
}

/** The connection in a word or two; `proxy`: a phone holds the connections now. */
export function linkGlance(d: StatusDevice, live: FixtureLive | undefined, proxy: boolean): LinkGlance {
  if (bodyOf(d).asleep) return { tone: "off", label: "Asleep" };
  if (!proxy) return { tone: "off", label: "No proxy" };
  switch (live?.link) {
    case "ready": return { tone: "ok", label: "Connected" };
    case "silent": return { tone: "warn", label: "Not answering" };
    case "waiting": case "connecting": return { tone: "warn", label: "Connecting" };
    case "retrying": return { tone: "warn", label: "Reconnecting" };
    case "absent": return { tone: "off", label: "Not in range" };
    case "failed": return { tone: "danger", label: "Cannot connect" };
    default: return { tone: "off", label: "Not connected" };
  }
}

/** What it runs on, with the charge as last reported. */
export function powerGlance(d: StatusDevice, all: readonly StatusDevice[], liveOf: (id: string) => FixtureLive | undefined): PowerGlance {
  const b = bodyOf(d), m = modelOf(b.model ?? ""), own = liveOf(d.id)?.telemetry;
  const hasOwn = !!m?.states.some((s) => s.id === "battery");
  if (hasOwn || own?.battery !== undefined) return { kind: "battery", charge: own?.battery, minutes: own?.minutesLeft, ...(own?.plugged ? { plugged: true } : {}) };
  if (!m?.takesBattery) return { kind: "own" };
  const bat = b.poweredBy ? all.find((x) => x.id === b.poweredBy) : undefined;
  if (!bat) return { kind: "socket" };
  const t = liveOf(bat.id)?.telemetry;
  return { kind: "battery", charge: t?.battery, minutes: t?.minutesLeft, from: bat.name };
}
