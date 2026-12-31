import { modelOf } from "@openclapper/ext-hardware";
import { commandsFor, FLOW_TICK_MS, FLOW_TRACKS_MAX, playedKeyframes, prerolled, sendsAsOne, stepChange, type FlowTrack } from "./flow.ts";
import type { FlowBody } from "./index.ts";

/**
 * Groups of tracks (#518, docs/features/flows.md "Groups"): named sets of light tracks whose lights the device that
 * holds the connections reaches with one message. Lights in a Bluetooth mesh (the Aputure MC) share one connection,
 * one write per 0.12 s; a message to a group address reaches every light subscribed to it at the same moment. The
 * groups are declared here, by the person who knows which lights belong together, instead of guessed on the phone:
 * the phone makes exactly these (`groupDevices` in drive.ts), and a group's lights get one message only where all of them change
 * in the same way (`sendsAsOne`). Tracks stay separate, each with its own keyframes.
 */
export interface FlowGroup {
  id: string;
  name: string;
  /** Its tracks, by id; a track is in at most one group. Ids of tracks no longer in the flow are ignored. */
  tracks: string[];
  /** Live only, never stored: the placed composition that declares it for its lights (placed.ts, #709). The flow cannot change it. */
  from?: string;
}

/** The most groups a flow stores, and the most a composition does; a composition's do not count for the flow's. */
export const FLOW_GROUPS_MAX = 32;
export const GROUP_NAME_MAX = 40;

/** Whether a model is a light reached through a mesh (the Aputure MC), where one message can reach several. */
export const isMeshLight = (model: string): boolean => { const m = modelOf(model); return m?.type === "light" && m.transport === "mesh"; };
/** Whether a flow can group a track: a mesh light of its own. Those of a composition are grouped there (lights.ts). */
export const groupable = (t: Pick<FlowTrack, "model" | "from">): boolean => !t.from && isMeshLight(t.model);

/** The group a track is in, if any. */
export const groupOf = (b: Pick<FlowBody, "groups">, trackId: string): FlowGroup | undefined => b.groups?.find((g) => g.tracks.includes(trackId));

/** A group's tracks as they stand in the flow, in the flow's order (ids of removed tracks left out). */
export const groupTracks = (b: Pick<FlowBody, "tracks">, g: FlowGroup): FlowTrack[] => b.tracks.filter((t) => g.tracks.includes(t.id) && !t.gone && t.from?.composition === g.from && isMeshLight(t.model));
/** The composition a group's lights are on, for the groups of compositions: the placed one, or one nested in it. */
export const groupPlace = (b: Pick<FlowBody, "tracks">, g: FlowGroup): string | null => (g.from ? groupTracks(b, g)[0]?.on ?? g.from : null);

/**
 * Where a group's lights go out as one message (#518), for the editors to mark: at a keyframe time of its tracks, every
 * unmuted track of the group changes in the same way there (`stepChange`, `sendsAsOne`: the player's rule). Keyframes
 * at the same time that do different things, or a moment where only some of them change, are not one message. An
 * unassigned track counts as it would play, so a flow can be planned before its lights are assigned.
 */
export function groupLinks(b: Pick<FlowBody, "tracks" | "groups">): { group: string; at: number }[] {
  const out: { group: string; at: number }[] = [];
  for (const g of b.groups ?? []) {
    const trs = groupTracks(b, g).filter((t) => !t.muted).map((t) => playedKeyframes(t));
    if (trs.length < 2) continue;
    const times = [...new Set(trs.flatMap((ks) => ks.map((k) => k.at)))].sort((x, y) => x - y);
    for (const at of times) {
      // The player samples every FLOW_TICK_MS: the step that reaches this keyframe.
      const t = Math.ceil(at / FLOW_TICK_MS) * FLOW_TICK_MS;
      const changes = trs.map((ks) => stepChange(t >= FLOW_TICK_MS ? commandsFor(null, prerolled(ks, t - FLOW_TICK_MS)).sent : null, prerolled(ks, t)));
      if (sendsAsOne(changes)) out.push({ group: g.id, at });
    }
  }
  return out;
}

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

/**
 * Named groups as the Worker checks them, of a flow's tracks or a composition's lights (`key`: what its members are listed
 * under). `member` says of an id what is wrong with it, or null; undefined: it is not there and left out.
 */
export function parseGroups(v: unknown, key: "tracks" | "lights", member: (id: string) => string | null | undefined): { groups: { id: string; name: string; members: string[] }[] } | { error: string } {
  if (v == null) return { groups: [] };
  if (!Array.isArray(v)) return { error: "groups must be an array" };
  if (v.length > FLOW_GROUPS_MAX) return { error: `at most ${FLOW_GROUPS_MAX} groups` };
  const groups: { id: string; name: string; members: string[] }[] = [], ids = new Set<string>(), taken = new Set<string>(), one = key.slice(0, -1);
  for (const [i, raw] of v.entries()) {
    const g = (raw ?? {}) as Record<string, unknown>;
    const where = `groups[${i}]`;
    if (Object.keys(g).some((k) => k !== "id" && k !== "name" && k !== key)) return { error: `${where} is { id, name, ${key} }` };
    if (!isId(g.id) || ids.has(g.id)) return { error: `${where}.id is missing or not unique` };
    if (typeof g.name !== "string" || !g.name.trim() || g.name.length > GROUP_NAME_MAX) return { error: `${where}.name must be 1–${GROUP_NAME_MAX} characters` };
    const list = g[key];
    if (!Array.isArray(list) || list.length > 2 * FLOW_TRACKS_MAX || !list.every(isId)) return { error: `${where}.${key} must list ${one} ids` };
    const members: string[] = [];
    for (const id of list as string[]) {
      const wrong = member(id);
      if (wrong === undefined) continue;
      if (wrong) return { error: `${where}: ${wrong}` };
      if (taken.has(id)) return { error: `${where}: a ${one} is in one group at most` };
      taken.add(id);
      members.push(id);
    }
    ids.add(g.id);
    groups.push({ id: g.id, name: g.name.trim(), members });
  }
  return { groups };
}

/**
 * A flow's groups as the Worker stores them (#518): checked strictly (they come from the editor). A track that is not
 * in the flow is ignored, as a marker on a removed track is; only tracks of mesh lights, each in one group at most.
 */
export function parseFlowGroups(v: unknown, tracks: readonly FlowTrack[]): { groups: FlowGroup[] } | { error: string } {
  const got = parseGroups(v, "tracks", (id) => { const t = tracks.find((x) => x.id === id); return !t ? undefined : groupable(t) ? null : "only tracks of the flow's own lights in a mesh (Aputure MC) can be grouped"; });
  return "error" in got ? got : { groups: got.groups.map(({ members, ...g }) => ({ ...g, tracks: members })) };
}

/**
 * The tracks with every group's tracks next to each other, where its first track stands, so a group reads as one block
 * with one bracket beside its labels. The order within a group and of everything else is kept.
 */
export function keepGroupsTogether(tracks: readonly FlowTrack[], groups: readonly FlowGroup[] | undefined): FlowTrack[] {
  if (!groups?.length) return [...tracks];
  const out: FlowTrack[] = [], done = new Set<string>();
  for (const t of tracks) {
    if (done.has(t.id)) continue;
    const g = groups.find((x) => x.tracks.includes(t.id));
    const block = g ? tracks.filter((x) => g.tracks.includes(x.id)) : [t];
    for (const x of block) { out.push(x); done.add(x.id); }
  }
  return out;
}

/** Groups with a track taken out; a group left without tracks is gone. */
const without = (groups: readonly FlowGroup[], trackId: string): FlowGroup[] =>
  groups.map((g) => (g.tracks.includes(trackId) ? { ...g, tracks: g.tracks.filter((x) => x !== trackId) } : g)).filter((g) => g.tracks.length > 0);

const withGroups = (b: FlowBody, groups: FlowGroup[]): FlowBody => {
  const n: FlowBody = { ...b, groups };
  if (!groups.length) delete n.groups;
  return { ...n, tracks: keepGroupsTogether(n.tracks, n.groups) };
};

/** A removed track leaves its group (#518); a group left without tracks is gone. */
export const groupsWithout = (b: FlowBody, trackId: string): FlowBody => (b.groups ? withGroups(b, without(b.groups, trackId)) : b);

/** A track put into a group (null: taken out of its group), next to the group's other tracks; only a mesh light's. */
export function setTrackGroup(b: FlowBody, trackId: string, groupId: string | null): FlowBody {
  const t = b.tracks.find((x) => x.id === trackId);
  if (!t || (groupId !== null && !groupable(t))) return b;
  const rest = without(b.groups ?? [], trackId);
  if (groupId === null) return withGroups(b, rest);
  const g = rest.find((x) => x.id === groupId);
  if (!g || g.from) return b;
  // After the group's last track, so it joins the block rather than pulling the block to where it was.
  const others = b.tracks.filter((x) => x.id !== trackId), last = others.reduce((n, x, i) => (g.tracks.includes(x.id) ? i : n), -1);
  const tracks = last < 0 ? b.tracks : [...others.slice(0, last + 1), t, ...others.slice(last + 1)];
  return withGroups({ ...b, tracks }, rest.map((x) => (x === g ? { ...x, tracks: [...x.tracks, trackId] } : x)));
}

/** The groups the flow itself declares, which its tracks can be put into. */
export const ownGroups = (b: Pick<FlowBody, "groups">): FlowGroup[] => (b.groups ?? []).filter((g) => !g.from);

/** The name a new group gets: "Group N", the first N no other one uses. */
export function nextGroupName(b: { groups?: readonly { name: string }[] }): string {
  const used = new Set((b.groups ?? []).map((g) => g.name));
  for (let n = 1; ; n++) if (!used.has(`Group ${n}`)) return `Group ${n}`;
}

/** A new group with these tracks (each taken out of the group it was in), named "Group N" unless named. */
export function addGroup(b: FlowBody, id: string, trackIds: readonly string[], name = nextGroupName(b)): FlowBody {
  const ids = trackIds.filter((x) => { const t = b.tracks.find((y) => y.id === x); return !!t && groupable(t); });
  if (!ids.length || ownGroups(b).length >= FLOW_GROUPS_MAX) return b;
  let groups = b.groups ?? [];
  for (const x of ids) groups = without(groups, x);
  return withGroups(b, [...groups, { id, name: name.trim().slice(0, GROUP_NAME_MAX) || nextGroupName(b), tracks: [...ids] }]);
}

export const renameGroup = (b: FlowBody, id: string, name: string): FlowBody => {
  const n = name.trim().slice(0, GROUP_NAME_MAX);
  return n && b.groups ? { ...b, groups: b.groups.map((g) => (g.id === id && !g.from ? { ...g, name: n } : g)) } : b;
};

/** A group removed; its tracks stay where they are, each getting its own messages again. */
export const removeGroup = (b: FlowBody, id: string): FlowBody => (b.groups ? withGroups(b, b.groups.filter((g) => g.id !== id || g.from)) : b);

/**
 * What a drag of the lanes moves (#518): a track (`kind: "track"`) or a whole group (`kind: "group"`, its id), before
 * the track `before` (null: to the end). A drag never changes what is in a group; the Group field does that.
 */
export interface TrackMove { kind: "track" | "group"; id: string; before: string | null }

/**
 * The flow with a drag's move made. A track in a group moves only within it (`before` one of its group, null: to the
 * group's end). A track in no group, or a whole group, moves as a block among the blocks: before the block `before`
 * belongs to, never into a group nor among a composition's tracks, which keep the order of its lights.
 */
export function moveTracks(b: FlowBody, m: TrackMove): FlowBody {
  const g = m.kind === "group" ? b.groups?.find((x) => x.id === m.id) : groupOf(b, m.id);
  // A composition's tracks and groups stand as it has them.
  if ((m.kind === "group" && !g) || g?.from) return b;
  if (m.kind === "track" && g) {
    const mates = b.tracks.filter((t) => g.tracks.includes(t.id)), me = mates.find((t) => t.id === m.id)!;
    const rest = mates.filter((t) => t !== me), at = m.before && g.tracks.includes(m.before) ? rest.findIndex((t) => t.id === m.before) : rest.length;
    const order = [...rest.slice(0, at), me, ...rest.slice(at)];
    let i = 0;
    return { ...b, tracks: b.tracks.map((t) => (g.tracks.includes(t.id) ? order[i++] : t)) };
  }
  if (!g && b.tracks.find((t) => t.id === m.id)?.from) return b;
  const moving = g ? b.tracks.filter((t) => g.tracks.includes(t.id)) : b.tracks.filter((t) => t.id === m.id);
  if (!moving.length) return b;
  const rest = b.tracks.filter((t) => !moving.includes(t));
  // Into a group or a composition: before its first track.
  const target = m.before ? groupOf(b, m.before) : undefined, comp = b.tracks.find((t) => t.id === m.before)?.from?.composition;
  const anchor = comp ? rest.find((t) => t.from?.composition === comp)!.id : target ? rest.find((t) => target.tracks.includes(t.id))?.id ?? null : m.before;
  const at = anchor === null ? rest.length : rest.findIndex((t) => t.id === anchor);
  if (at < 0) return b;
  return { ...b, tracks: keepGroupsTogether([...rest.slice(0, at), ...moving, ...rest.slice(at)], b.groups) };
}
