/**
 * What stands beside or over a flow on the device (docs/features/flows.md, "Panes"; #426, #616): remotes and the panel of
 * what is selected (a keyframe, a fade, a marker, a track). Each is in a sheet over the flow, or in one of two slots: before
 * it (above, held upright; left in landscape) or after it. A slot holds several, which share its room by borders between
 * them; a pane has its share to itself, whatever it divides that into. Pure; kept on the device.
 */
export type Side = "first" | "last";
export type Place = Side | "over";
/** The pane of what is selected; every other one is a remote, by its id. */
export const INSPECT = "inspect";
export interface Pane { id: string; at: Place; /** It shows (the panel of what is selected always does in a slot; over the flow it comes with a tap). */ open: boolean; /** Its weight among those of its slot. */ share: number }
export interface Panes { list: Pane[]; /** How much of the room each slot takes. */ size: Record<Side, number> }
export const NO_PANES: Panes = { list: [{ id: INSPECT, at: "over", open: true, share: 1 }], size: { first: 0.36, last: 0.36 } };

/** The least a slot, the flow and a pane keep. */
const SLOT_MIN = 0.18, FLOW_MIN = 0.3, PANE_MIN = 0.15;
const r2 = (v: number) => Math.round(v * 100) / 100;
export const paneOf = (p: Panes, id: string): Pane | undefined => p.list.find((x) => x.id === id);
export const placeOf = (p: Panes, id: string): Place => paneOf(p, id)?.at ?? "last";
/** The panes that show in a slot, in their order. */
export const inSlot = (p: Panes, side: Side): Pane[] => p.list.filter((x) => x.at === side && x.open);
/** The remote that shows over the flow. */
export const remoteOver = (p: Panes): Pane | undefined => p.list.find((x) => x.id !== INSPECT && x.at === "over" && x.open);
/** The remotes chosen for this device, whether they show now or not. */
export const remotesOf = (p: Panes): Pane[] => p.list.filter((x) => x.id !== INSPECT);

const put = (p: Panes, pane: Pane): Panes => {
  // Over the flow there is room for one remote.
  const list = p.list.map((x) => (pane.id !== INSPECT && pane.open && pane.at === "over" && x.id !== pane.id && x.id !== INSPECT && x.at === "over" ? { ...x, open: false } : x));
  return { ...p, list: list.some((x) => x.id === pane.id) ? list.map((x) => (x.id === pane.id ? pane : x)) : [...list, pane] };
};
/** A pane put somewhere, showing; one that was not there is added. */
export const setPlace = (p: Panes, id: string, at: Place): Panes => put(p, { ...(paneOf(p, id) ?? { id, share: 1 }), at, open: true });
export const setOpen = (p: Panes, id: string, open: boolean): Panes => put(p, { ...(paneOf(p, id) ?? { id, share: 1, at: "last" }), open });
/** A remote taken off the device's flows again. */
export const dropPane = (p: Panes, id: string): Panes => (id === INSPECT ? p : { ...p, list: p.list.filter((x) => x.id !== id) });
/** All remotes shown or hidden at once; the last that showed over the flow comes back alone. */
export const showRemotes = (p: Panes, open: boolean): Panes => remotesOf(p).reduce((n, x) => (x.at === "over" && open ? n : setOpen(n, x.id, open)), p);

/** How much of the room each slot takes now: as set, but both together leave the flow its least. */
export function sizesIn(p: Panes): Record<Side, number> {
  const { first, last } = p.size, over = first + last - (1 - FLOW_MIN);
  if (over <= 0 || !inSlot(p, "first").length || !inSlot(p, "last").length) return p.size;
  // Each gives of what it has over its least, so neither falls below it.
  const spare = first + last - 2 * SLOT_MIN, give = (v: number) => r2(v - (over * (v - SLOT_MIN)) / spare);
  return { first: give(first), last: give(last) };
}
/** The border between a slot and the flow dragged: how much of the room the slot takes, leaving the flow its least. */
export function resizeSlot(p: Panes, side: Side, to: number): Panes {
  const size = sizesIn(p), other = side === "first" ? "last" : "first", taken = inSlot(p, other).length ? size[other] : 0;
  return { ...p, size: { ...size, [side]: r2(Math.max(SLOT_MIN, Math.min(1 - FLOW_MIN - taken, to))) } };
}
/** Each pane's part of its slot, 0..1. */
export function sharesIn(p: Panes, side: Side): number[] { const ps = inSlot(p, side), all = ps.reduce((n, x) => n + x.share, 0) || 1; return ps.map((x) => x.share / all); }
/** The border after the slot's pane `i` moved by a part of the slot, from the shares as the drag began. */
export function reshare(p: Panes, side: Side, i: number, by: number, from: readonly number[] = sharesIn(p, side)): Panes {
  const ps = inSlot(p, side), both = from[i] + from[i + 1], a = Math.max(PANE_MIN, Math.min(both - PANE_MIN, from[i] + by));
  if (!ps[i + 1] || both < 2 * PANE_MIN) return p;
  const next = from.map((s, k) => (k === i ? a : k === i + 1 ? both - a : s));
  return { ...p, list: p.list.map((x) => { const k = ps.indexOf(x); return k < 0 ? x : { ...x, share: Math.round(next[k] * 1000) / 1000 }; }) };
}
