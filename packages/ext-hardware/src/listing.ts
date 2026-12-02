// The device list as both clients show it (#520): grouped by kind (lights by brand, then batteries, cameras,
// transmitters), each group or all of them in focus, narrowed by a search on the name and by connection and sleep. Pure, so the Studio's Devices app
// and the phone's Hardware app group and filter alike; what counts as connected is the client's (its `linkOf`).
import { HARDWARE_TYPES, TYPE_LABELS, modelOf } from "./catalogue.ts";
import type { StatusDevice } from "./status.ts";

/** What the list is narrowed to; an absent part lets everything through. */
export interface DeviceFilter {
  /** Part of the name, any case. */
  query?: string;
  link?: "connected" | "not";
  sleep?: "awake" | "asleep";
  /** The one group in focus (its key, `deviceGroupOf`); absent: all of them. */
  group?: string;
}
/** One group of the list: its key, its heading, its devices in the order given, and how many of them sleep. */
export interface DeviceGroup<T> { key: string; label: string; devices: T[]; asleep: number }

const asleepOf = (d: StatusDevice) => !!(d.body as { asleep?: unknown } | undefined)?.asleep;

/**
 * The group a device belongs to: lights by their brand ("Aputure lights", "NEEWER lights"), every other type by
 * itself; a model the catalogue does not know goes to "Other devices". `rank` orders the groups.
 */
export function deviceGroupOf(d: StatusDevice): { key: string; label: string; rank: string } {
  const m = modelOf((d.body as { model?: unknown } | undefined)?.model);
  if (!m) return { key: "other", label: "Other devices", rank: "9" };
  const t = HARDWARE_TYPES.indexOf(m.type);
  if (m.type === "light") return { key: `light:${m.brand}`, label: `${m.brand} lights`, rank: `${t}:${m.brand.toLowerCase()}` };
  return { key: m.type, label: TYPE_LABELS[m.type].plural, rank: String(t) };
}

/**
 * Names in the order a person counts them: "2" before "10", any case alike. A plain comparison of the text puts
 * "10" before "2", which is what a set of lights numbered 1 to 12 showed.
 */
export const compareNames = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** A name in the pieces a search marks: every occurrence of the query (any case) is a hit, the rest is not. */
export function matchParts(text: string, query: string | undefined): { text: string; hit: boolean }[] {
  const q = query?.trim().toLocaleLowerCase();
  if (!q) return [{ text, hit: false }];
  const low = text.toLocaleLowerCase();
  // A letter whose lower case is longer would shift the positions; such a name is shown unmarked.
  if (low.length !== text.length) return [{ text, hit: false }];
  const out: { text: string; hit: boolean }[] = [];
  let at = 0;
  for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, at)) {
    if (i > at) out.push({ text: text.slice(at, i), hit: false });
    out.push({ text: text.slice(i, i + q.length), hit: true });
    at = i + q.length;
  }
  if (at < text.length || !out.length) out.push({ text: text.slice(at), hit: false });
  return out;
}

/** Whether the filter narrows anything (an empty result then says so, rather than "no devices yet"). */
export const isFiltering = (f: DeviceFilter) => !!f.query?.trim() || !!f.link || !!f.sleep;

/** Whether a device passes the filter; `connected`: the client's reading of its link. */
export function passesFilter(d: StatusDevice, connected: boolean, f: DeviceFilter): boolean {
  const q = f.query?.trim().toLocaleLowerCase();
  if (q && !d.name.toLocaleLowerCase().includes(q)) return false;
  if (f.link === "connected" && !connected) return false;
  if (f.link === "not" && connected) return false;
  const asleep = asleepOf(d);
  if (f.sleep === "asleep" && !asleep) return false;
  if (f.sleep === "awake" && asleep) return false;
  return true;
}

/**
 * The devices that pass the filter, grouped by kind in the order of `deviceGroupOf`, each group in the order the
 * devices came; groups the filter emptied are left out.
 */
export function groupDevices<T extends StatusDevice>(devices: readonly T[], connected: (d: T) => boolean, f: DeviceFilter = {}): DeviceGroup<T>[] {
  const out = new Map<string, DeviceGroup<T> & { rank: string }>();
  for (const d of devices) {
    if (!passesFilter(d, connected(d), f)) continue;
    const g = deviceGroupOf(d);
    if (f.group && g.key !== f.group) continue;
    let x = out.get(g.key);
    if (!x) { x = { key: g.key, label: g.label, rank: g.rank, devices: [], asleep: 0 }; out.set(g.key, x); }
    x.devices.push(d);
    if (asleepOf(d)) x.asleep++;
  }
  return [...out.values()].sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0)).map((g) => ({ key: g.key, label: g.label, devices: g.devices, asleep: g.asleep }));
}

/** The groups the devices make, in the list's order, whatever the filter: the tabs that put one in focus. */
export const deviceGroupsOf = (devices: readonly StatusDevice[]): { key: string; label: string }[] =>
  groupDevices(devices, () => true).map((g) => ({ key: g.key, label: g.label }));

/** What a group's header offers (#520): Sleep all while any is awake, Wake all while any sleeps; both when mixed. */
export const groupSleepActions = (g: { devices: readonly unknown[]; asleep: number }) => ({ sleep: g.asleep < g.devices.length, wake: g.asleep > 0 });
