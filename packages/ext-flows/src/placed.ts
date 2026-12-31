// Compositions on a flow's stages (docs/features/flows.md, "Compositions in a flow"; #616). A placed composition is an
// object of the stage's drawing; each of its lights is a track of the flow, which keeps the programming and asks the
// composition for the rest. The body stores such a track with `from`; the editors, the player and the stage work on the
// live body, in which it has its light's name, model, colour and device, or the device the flow chose for it (`liveBody`),
// and what they change is put back (`storedBody`). So a flow follows its compositions: a light that came is an empty track until the flow does something
// with it, and the track of one that went is kept.
import { roomOf, seated, seatMark, type Drawing, type Drawings, type DrawObject, type Mark, type Ref } from "@openclapper/model";
import { START_KEYFRAME, startKeyframe, type FlowTrack } from "./flow.ts";
import type { FlowBody } from "./index.ts";
import { FLOW_GROUPS_MAX, keepGroupsTogether, ownGroups, type FlowGroup } from "./groups.ts";
import { groupKey, holder, LIGHTS_PART, type CompGroup, type CompLight, type LightData } from "./lights.ts";
import { fixtureKind } from "@openclapper/ext-hardware";
import type { FlowStage, StageLight } from "./stage.ts";

/** Reads a composition as it is now (packages/model, `drawings`). */
export type Reader = Pick<Drawings, "of">;
const lightMarks = (d: Drawing | null): Mark[] => d?.marks.filter((m) => m.part === LIGHTS_PART) ?? [];
/** Whether a composition carries lights: such a one stands once on a stage. */
export const isLit = (id: string | null | undefined, read: Reader): boolean => !!id && lightMarks(read.of(id)).length > 0;

/** The compositions on a flow's stages, each once, in the order they stand. */
export const placedIn = (stages: readonly Pick<FlowStage, "objects">[] | undefined): string[] => [...new Set((stages ?? []).flatMap((s) => s.objects.flatMap((o) => (o.kind === "file" && o.file ? [o.file] : []))))];
/** The references a flow's body implies: the compositions placed on its stages. */
export const flowRefs = (b: Pick<FlowBody, "stages">): Ref[] => placedIn(b.stages).map((to) => ({ kind: "placed", to: to.toLowerCase() }));
export const flowRefsError = (b: Pick<FlowBody, "stages">, refs: readonly Ref[]): string | null => {
  const want = flowRefs(b);
  return refs.length !== want.length || refs.some((r, i) => r.kind !== want[i].kind || r.to !== want[i].to || r.data != null) ? "the references are the compositions placed on the stages, each once" : null;
};

/** A track's id worked out from its light, the same on every client, so what is done with one before it is stored fits. */
export const placedTrackId = (composition: string, light: string): string => `c-${mixed(composition, light)}`;
function mixed(composition: string, light: string): string {
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (const ch of `${composition}/${light}`) { const c = ch.codePointAt(0)!; a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13); }
  return `${(a >>> 0).toString(16).padStart(8, "0")}${(b >>> 0).toString(16).padStart(8, "0")}`;
}
/** An id not in use yet: a composition detached keeps the ids of its tracks and groups, and may be placed again. */
const free = (id: string, taken: ReadonlySet<string>): string => { let out = id; for (let n = 2; taken.has(out); n++) out = `${id}-${n}`; return out; };
/** The start of a light nothing is programmed for: on at 0 %, so it is dark until a keyframe lights it. */
const darkStart = (model: string) => ({ ...startKeyframe(fixtureKind(model)), intensity: 0 });

/** The device the flow itself chose for a composition's light, of a stored track or a live one (which has `base`); null: as the composition. */
const choiceOf = (t: FlowTrack): string | null => (t.base === undefined ? t.device : t.picked) ?? null;
/** The same of a live track, only where it differs from what the composition has now. */
export const ownDevice = (t: Pick<FlowTrack, "picked" | "base">): string | null => (t.picked && t.picked !== t.base ? t.picked : null);
/** A track given a device; null: none, and for a composition's light the composition's again, as with that very device. The choice is the flow's: the composition is not touched. */
export function setTrackDevice(t: FlowTrack, device: string | null): FlowTrack {
  if (!t.from) return { ...t, device };
  const { picked: _p, ...rest } = t, own = device && device !== t.base ? device : null;
  return { ...rest, device: own ?? t.base ?? null, ...(own ? { picked: own } : {}) };
}

const asLight = (t: FlowTrack, m: Mark): FlowTrack => { const { color: _c, gone: _g, on: _o, picked: _p, ...rest } = t, l = m.data as LightData, own = choiceOf(t); return { ...rest, name: l.name, model: l.model, device: own ?? l.device, base: l.device, ...(own ? { picked: own } : {}), ...(l.color !== undefined ? { color: l.color } : {}), ...(m.on ? { on: m.on } : {}) }; };
const freshTrack = (composition: string, m: Mark, taken: ReadonlySet<string>): FlowTrack => {
  const l = m.data as LightData;
  return { ...asLight({ id: free(placedTrackId(composition, m.id), taken), name: l.name, model: l.model, device: null, keyframes: [darkStart(l.model)], from: { composition, light: m.id } }, m), fresh: true };
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A composition's track that holds nothing: no keyframe but the dark start, no mute, solo, offset, lock or device of the flow's choice. */
export const isBlank = (t: FlowTrack): boolean => !(t.from && choiceOf(t)) && !t.muted && !t.solo && !t.offset && !t.locked?.length && same(t.keyframes, [darkStart(t.model)]);

/**
 * The flow as it is with its compositions now. A composition's tracks stand together, in the order of its lights, where the
 * first of them is stored: `fresh`, a light the flow has done nothing with; `gone`, last, a track whose light is not
 * there (removed, swapped away, or the composition is missing), if anything was programmed on it. The groups the
 * composition declares for its lights come after the flow's own (`from`), each with its tracks side by side.
 */
export function liveBody(b: FlowBody, read: Reader): FlowBody {
  const placed = placedIn(b.stages);
  if (!placed.length && !b.tracks.some((t) => t.from)) return b;
  const own = ownGroups(b), groups: FlowGroup[] = [...own], taken = new Set(b.tracks.map((t) => t.id)), used = new Set(own.map((g) => g.id));
  const block = (id: string): FlowTrack[] => {
    const mine = new Map(b.tracks.flatMap((t) => (t.from?.composition === id ? [[t.from.light, t] as const] : []))), marks = lightMarks(read.of(id));
    const there = marks.map((m) => { const t = mine.get(m.id); mine.delete(m.id); return t ? asLight(t, m) : freshTrack(id, m, taken); });
    const mineOf = new Map<string, FlowGroup>();
    for (const [i, m] of marks.entries()) {
      const key = groupKey(m), g = key ? mineOf.get(key) : undefined;
      if (g) g.tracks.push(there[i].id);
      else if (key) mineOf.set(key, { id: free(`g-${mixed(id, key)}`, used), name: (m.data as LightData).group!.name, tracks: [there[i].id], from: id });
    }
    groups.push(...mineOf.values());
    // One that went from a nested composition says which it was on, by the lights that are still there on it.
    const onOf = (light: string) => marks.find((m) => holder(m.id) === holder(light))?.on;
    return [...keepGroupsTogether(there, [...mineOf.values()]), ...[...mine.values()].filter((t) => !isBlank(t)).map((t) => { const on = onOf(t.from!.light), own = choiceOf(t); return { ...t, device: null, base: null, ...(own ? { picked: own } : {}), gone: true as const, ...(on ? { on } : {}) }; })];
  };
  const done = new Set<string>(), tracks = b.tracks.flatMap((t) => {
    const id = t.from?.composition;
    if (!id) return [t];
    if (done.has(id)) return [];
    done.add(id);
    return block(id);
  });
  const all = [...tracks, ...placed.filter((id) => !done.has(id)).flatMap(block)], { groups: _was, ...rest } = b;
  return { ...rest, tracks: all, ...(groups.length ? { groups } : {}) };
}

/** Nothing was done with a light that came: its track is as it arrived. */
const untouched = (t: FlowTrack, b: FlowBody) => !!t.fresh && isBlank(t) && !b.markers?.some((m) => m.trackId === t.id);
/**
 * What is stored of a live body: a composition's track with the device the flow chose (null: the composition's), and its
 * light's name, model and colour as they were last (to show it once the light is gone); nothing of a light the flow has done nothing with; and no track of a
 * composition that stands on no stage any more, nor its groups. A marker on a track that went is the flow's.
 */
export function storedBody(body: FlowBody): FlowBody {
  const { groups: all, ...bare } = body, own = ownGroups(body), live: FlowBody = own.length === (all?.length ?? 0) ? body : { ...bare, ...(own.length ? { groups: own } : {}) };
  const on = new Set(placedIn(live.stages));
  const tracks = live.tracks.flatMap((t): FlowTrack[] => {
    if (!t.from) return [t];
    if (!on.has(t.from.composition) || untouched(t, live)) return [];
    const { fresh: _f, gone: _g, on: _o, base: _b, picked: _p, ...rest } = t;
    return [{ ...rest, device: choiceOf(t) }];
  });
  if (tracks.length === live.tracks.length && tracks.every((t, i) => t === live.tracks[i])) return live;
  const ids = new Set(tracks.map((t) => t.id));
  return { ...live, tracks, ...(live.markers ? { markers: live.markers.map((m) => { if (!m.trackId || ids.has(m.trackId)) return m; const { trackId: _t, ...rest } = m; return rest; }) } : {}) };
}
/** A change made to a flow as it is live, on what is stored; the same body when nothing changed. */
export function changeLive(b: FlowBody, read: Reader, fn: (live: FlowBody) => FlowBody): FlowBody {
  const live = liveBody(b, read), next = fn(live);
  return next === live ? b : storedBody(next);
}
/** The flow with the lights of a composition that was just placed taken into it: they are not marked as new, only what comes later is. */
export const adopt = (live: FlowBody, composition: string): FlowBody => ({ ...live, tracks: live.tracks.map((t) => { if (!t.fresh || t.from?.composition !== composition) return t; const { fresh: _f, ...rest } = t; return rest; }) });

/** A flow's tracks by the composition they come from, in the lanes' order. */
export const tracksFrom = (tracks: readonly FlowTrack[], composition: string): FlowTrack[] => tracks.filter((t) => t.from?.composition === composition);
/** Mute of a composition's head: all of its tracks at once. Whether all, some or none are muted now. */
export const mutedOf = (tracks: readonly FlowTrack[]): "all" | "some" | "none" => { const ts = tracks.filter((t) => !t.gone), n = ts.filter((t) => t.muted).length; return n === 0 ? "none" : n === ts.length ? "all" : "some"; };
export const muteAll = (b: FlowBody, composition: string, on: boolean): FlowBody => ({ ...b, tracks: b.tracks.map((t) => { if (t.from?.composition !== composition || t.gone || !!t.muted === on) return t; const { muted: _m, fresh: _f, ...rest } = t; return on ? { ...rest, muted: true } : rest; }) });

// ---------- On the stage ----------

/** A light of a placed composition where the composition stands: as a stage's light, with the object it is on and how large it is there. */
export interface PlacedLight extends StageLight { object: string; k: number }
/** The lights of the compositions that show on a stage, by their tracks. */
export function placedLights(s: FlowStage, tracks: readonly FlowTrack[], read: Reader): PlacedLight[] {
  const byLight = new Map(tracks.flatMap((t) => (t.from && !t.gone ? [[`${t.from.composition}/${t.from.light}`, t.id] as const] : []))), hidden = new Set(s.objects.filter((o) => o.kind === "group" && !o.visible).map((o) => o.id));
  return s.objects.flatMap((o) => {
    const d = o.kind === "file" && o.file && o.visible && !(o.group && hidden.has(o.group)) ? read.of(o.file) : null;
    return d ? lightsOnStage(d, o, s).flatMap(({ m, l }) => { const track = byLight.get(`${o.file}/${m.id}`); return track ? [{ ...l, track, object: o.id, k: m.k }] : []; }) : [];
  });
}
/** Each light of a composition as it stands at an object of the stage; `k` of its mark is its size there against a light of the stage's own. */
function lightsOnStage(d: Drawing, o: DrawObject, s: Pick<FlowStage, "aspect" | "cols">): { m: Mark; l: Omit<StageLight, "track"> }[] {
  const room = roomOf(d);
  if (!room) return [];
  const at = seated(o, room, s.aspect), wide = (s.cols ?? 25) / 25;
  return lightMarks(d).map((x) => {
    const m = seatMark(x, room, at, s.aspect), l = x.data as LightData;
    return { m: { ...m, k: m.k * wide }, l: { x: m.x, y: m.y, rot: Math.round(m.rot) % 360, ...(l.mount ? { mount: l.mount } : {}), ...(l.angle !== undefined ? { angle: l.angle } : {}) } };
  });
}

// ---------- Making a composition, and taking one apart ----------

const c01 = (v: number) => Math.min(1, Math.max(0, Number(v.toFixed(4))));
/**
 * Detached: the composition's lights are the flow's own tracks from now on, with their devices and keyframes, and stand on
 * each stage where it stood; `parts` gives the drawings that take its place there. Its light groups are the flow's own too,
 * as far as the flow takes more. The tracks of lights that are gone go.
 */
export function detachPlaced(live: FlowBody, composition: string, read: Reader, parts: (s: FlowStage, o: DrawObject) => DrawObject[]): FlowBody {
  const d = read.of(composition);
  if (!d) return live;
  const mine = new Map(tracksFrom(live.tracks, composition).map((t) => [t.from!.light, t.id]));
  let room = FLOW_GROUPS_MAX - ownGroups(live).length;
  const groups = live.groups?.flatMap((g) => { if (g.from !== composition) return [g]; const { from: _from, ...rest } = g; return room-- > 0 ? [rest] : []; }), { groups: _was, ...body } = live;
  return {
    ...body, ...(groups?.length ? { groups } : {}),
    tracks: live.tracks.flatMap((t) => { if (t.from?.composition !== composition) return [t]; if (t.gone) return []; const { from: _from, fresh: _f, on: _o, base: _b, picked: _p, ...rest } = t; return [rest]; }),
    stages: live.stages?.map((s) => {
      const here = s.objects.filter((o) => o.kind === "file" && o.file === composition);
      if (!here.length) return s;
      // A light stands once on a stage; the composition did too, unless it got its lights after it was placed several times.
      const lights = lightsOnStage(d, here[0], s).flatMap(({ m, l }) => { const track = mine.get(m.id); return track ? [{ ...l, track, x: c01(l.x), y: c01(l.y) }] : []; });
      return { ...s, objects: s.objects.flatMap((o) => (here.includes(o) ? parts(s, o) : [o])), lights: [...s.lights, ...lights] };
    }),
  };
}

/** Lights of a stage as a new composition's own: `toPlane` takes a point of the stage to the composition's plane. */
export function lightsForComposition(live: FlowBody, s: FlowStage, trackIds: readonly string[], toPlane: (p: [number, number]) => [number, number], newId: (prefix?: string) => string): Map<string, CompLight> {
  return new Map(s.lights.flatMap((l) => {
    const t = trackIds.includes(l.track) ? live.tracks.find((x) => x.id === l.track && !x.from) : undefined, [x, y] = toPlane([l.x, l.y]);
    return t ? [[t.id, { id: newId("l"), name: t.name, model: t.model, ...(t.color !== undefined ? { color: t.color } : {}), x, y, rot: l.rot, ...(l.mount ? { mount: l.mount } : {}), ...(l.angle !== undefined ? { angle: l.angle } : {}), device: t.device }] as const] : [];
  }));
}
/** The flow's groups among lights that go into a new composition (`lightsForComposition`): each of which two or more go along is a group there. */
export const groupsForComposition = (live: FlowBody, lights: ReadonlyMap<string, CompLight>, newId: (prefix?: string) => string): CompGroup[] =>
  ownGroups(live).flatMap((g) => { const ls = live.tracks.flatMap((t) => (g.tracks.includes(t.id) && lights.has(t.id) ? [lights.get(t.id)!.id] : [])); return ls.length > 1 ? [{ id: newId("g"), name: g.name, lights: ls }] : []; });
/** The tracks of lights that went into a new composition, which has their devices, come from it now, with their keyframes; they stand on the stages where it does. */
export function handOver(live: FlowBody, composition: string, lights: ReadonlyMap<string, CompLight>): FlowBody {
  const groups = live.groups?.map((g) => ({ ...g, tracks: g.tracks.filter((id) => !lights.has(id)) })).filter((g) => g.tracks.length), { groups: _was, ...rest } = live;
  return {
    ...rest, ...(groups?.length ? { groups } : {}),
    tracks: live.tracks.map((t) => (lights.has(t.id) ? { ...t, device: null, from: { composition, light: lights.get(t.id)!.id } } : t)),
    ...(live.stages ? { stages: live.stages.map((s) => ({ ...s, lights: s.lights.filter((l) => !lights.has(l.track)) })) } : {}),
  };
}

/** How much a flow has for a light: its keyframes besides the start. */
export const programmed = (t: Pick<FlowTrack, "keyframes">): number => t.keyframes.filter((k) => k.id !== START_KEYFRAME).length;
/** The tracks a flow keeps for one light, by the light's own id: a composition's, or in one it is nested in. `holds`: whether a placed composition has the one the light is on. */
export const tracksOfLight = (b: Pick<FlowBody, "tracks">, light: string, holds: (composition: string) => boolean): FlowTrack[] =>
  b.tracks.filter((t) => t.from && t.from.light.split(".").at(-1) === light && holds(t.from.composition));
