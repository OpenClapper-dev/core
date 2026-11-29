// Editing several keyframes at once (docs/features/flows.md, "In the Studio", #426): what a selection can set together
// and the edits that set it, as pure functions on the body. The rule is the smallest common set: a value is offered
// only where every selected keyframe could take it in its own panel, and within the capabilities all their lights share.
import { fixtureKind, type Curve, type EffectId, type LightHold } from "@openclapper/ext-hardware";
import { moveKeyframes, snap, SNAP_MS } from "./edit.ts";
import { heldLight, LOCK_LABELS, playedKeyframes, sampleTrack, START_KEYFRAME, type FlowTrack, type Keyframe, type LightParam, type LockParam, type PanelHides } from "./flow.ts";
import type { FlowBody } from "./index.ts";

/** A selected keyframe: its track and its id. */
export interface KeyRef { trackId: string; id: string }
/** Of the selected keyframes that could set a value: all set it, none, or some. */
export type Coverage = "all" | "none" | "some";
/**
 * One value across a selection: the value they share (undefined: mixed, or none sets it), whether it is mixed, how many
 * set it, and `fixed` when every one of them must set it (start keyframes always carry power, intensity and the light).
 */
export interface Shared<T> { value?: T; mixed: boolean; set: Coverage; fixed: boolean }
export type LightMode = "leave" | "white" | "colour";

/** What a selection of keyframes can edit together, for the panel to render; absent: not offered. */
export interface BatchOffer {
  /** The selected keyframes (markers left out), with their tracks. */
  items: { track: FlowTrack; kf: Keyframe }[];
  /** The time of all; start keyframes are left out. `ok` false: several of one track are selected (`reason` says so). */
  at?: { value?: number; mixed: boolean; ok: boolean; reason?: string; refs: KeyRef[] };
  power?: Shared<boolean>;
  intensity?: Shared<number>;
  /** The fade into each keyframe (null: jump); start keyframes and those right after a Fade in are left out. */
  fade?: { value?: Curve | null; mixed: boolean; refs: KeyRef[] };
  light?: {
    /** The mode they share; undefined when mixed. */
    mode?: LightMode;
    modes: LightMode[];
    kelvin?: Shared<number> & { min: number; max: number };
    gm?: Shared<number> & { min: number; max: number };
    hue?: Shared<number>;
    sat?: Shared<number>;
  };
  /** Only on tracks of one model: its effects, the effect they share, and the locked lights the effects must show. */
  effect?: { model: string; ids: readonly EffectId[]; id?: EffectId | null; mixed: boolean; set: Coverage; holds: LightHold[] };
  curve?: Shared<Curve>;
  /** Why something is not offered (a lock), one line each. */
  notes: string[];
}

const parse = (keys: Iterable<string>): KeyRef[] => [...keys].flatMap((k) => {
  if (k.startsWith("@m/")) return [];
  const i = k.indexOf("/");
  return i > 0 ? [{ trackId: k.slice(0, i), id: k.slice(i + 1) }] : [];
});
const isLight = (t: FlowTrack) => !fixtureKind(t.model)?.caps.camera && !!fixtureKind(t.model);
const coverage = (n: number, of: number): Coverage => (n === 0 ? "none" : n === of ? "all" : "some");
/** One value over keyframes: those that set it (`get` not undefined) and whether they agree. */
function shared<T>(ks: readonly Keyframe[], get: (k: Keyframe) => T | undefined, fixed = false): Shared<T> {
  const vs = ks.map(get).filter((v): v is T => v !== undefined);
  const same = vs.every((v) => JSON.stringify(v) === JSON.stringify(vs[0]));
  return { value: vs.length && same ? vs[0] : undefined, mixed: vs.length > 0 && !same, set: coverage(vs.length, ks.length), fixed };
}
const modeOf = (k: Keyframe): LightMode => (k.hue !== undefined ? "colour" : k.kelvin !== undefined ? "white" : "leave");
/** Which lock holds a light parameter on the other keyframes. */
const LOCK_OF: Record<LightParam, LockParam> = { power: "power", intensity: "intensity", kelvin: "light", gm: "light", colour: "light", effect: "effect", curve: "curve" };
/** Keyframes that may fade into themselves: not the start, not right after a Fade in (it jumps there, as on the lanes). */
const fadeable = (t: FlowTrack, k: Keyframe) => {
  if (k.id === START_KEYFRAME) return false;
  const played = playedKeyframes(t), before = played.filter((x) => x.at < k.at).sort((a, b) => a.at - b.at).at(-1);
  return !before || sampleTrack(played, before.at).effect?.id !== "fade_in";
};

/**
 * What the selected keyframes (`keys`: "track/keyframe"; markers are ignored) can edit together. The time for all;
 * intensity and the fade on light tracks; power, the light and the curve only on lights of one driver, within what
 * all their models can do; the effect only on one model. A value hidden for a model, or locked on a track for one of
 * its keyframes that is not the start, is not offered at all.
 */
export function batchOffer(b: FlowBody, keys: Iterable<string>, hides: (model: string) => PanelHides): BatchOffer {
  const items = parse(keys).flatMap((r) => {
    const track = b.tracks.find((t) => t.id === r.trackId), kf = track?.keyframes.find((k) => k.id === r.id);
    return track && kf ? [{ track, kf }] : [];
  });
  const out: BatchOffer = { items, notes: [] };
  if (!items.length) return out;
  const ref = (x: { track: FlowTrack; kf: Keyframe }): KeyRef => ({ trackId: x.track.id, id: x.kf.id });
  const ks = items.map((x) => x.kf);

  const moving = items.filter((x) => x.kf.id !== START_KEYFRAME);
  // Also where the account leaves the time out of a keyframe's panel: bringing several to one time has no other way.
  if (moving.length) {
    const perTrack = new Map<string, number>();
    for (const x of moving) perTrack.set(x.track.id, (perTrack.get(x.track.id) ?? 0) + 1);
    const crowded = [...perTrack].filter(([, n]) => n > 1).map(([id]) => b.tracks.find((t) => t.id === id)?.name ?? id);
    const at = shared(moving.map((x) => x.kf), (k) => k.at);
    out.at = { value: at.value, mixed: at.mixed, ok: !crowded.length, refs: moving.map(ref), ...(crowded.length ? { reason: `Two keyframes of one track cannot share a time: several are selected on ${crowded.join(", ")}.` } : {}) };
  }

  if (!items.every((x) => isLight(x.track))) return out;
  const tracks = [...new Map(items.map((x) => [x.track.id, x.track])).values()];
  const kinds = tracks.map((t) => fixtureKind(t.model)!);
  const sameDriver = kinds.every((k) => k.driver === kinds[0].driver), sameModel = kinds.every((k) => k.id === kinds[0].id);
  const hidden = (p: LightParam) => items.some((x) => hides(x.track.model).params.includes(p) || hides(x.track.model).fields.includes(p));
  // Locked for one of them that is not the start keyframe: named in a note, once per lock.
  const noted = new Set<LockParam>();
  const locked = (p: LightParam) => {
    const lk = LOCK_OF[p], on = [...new Set(items.filter((x) => x.kf.id !== START_KEYFRAME && x.track.locked?.includes(lk)).map((x) => x.track.name))];
    if (on.length && !noted.has(lk)) { noted.add(lk); out.notes.push(`${LOCK_LABELS[lk]} is locked on ${on.join(", ")}: not set here.`); }
    return on.length > 0;
  };
  const free = (p: LightParam) => !hidden(p) && !locked(p);
  const allStart = items.every((x) => x.kf.id === START_KEYFRAME);

  if (free("intensity")) out.intensity = shared(ks, (k) => k.intensity, allStart);
  const fades = items.filter((x) => fadeable(x.track, x.kf));
  if (fades.length) { const f = shared(fades.map((x) => x.kf), (k) => k.fadeIn ?? null); out.fade = { value: f.value, mixed: f.mixed, refs: fades.map(ref) }; }
  if (!sameDriver) return out;

  if (free("power")) out.power = shared(ks, (k) => k.power, allStart);
  if (kinds.every((k) => k.caps.curves) && free("curve")) out.curve = shared(ks, (k) => k.curve);
  // The light: not where an effect is turned on (its own options are its light), as in the single panel.
  const lo = Math.max(...kinds.map((k) => k.caps.cct?.min ?? Infinity)), hi = Math.min(...kinds.map((k) => k.caps.cct?.max ?? -Infinity));
  const cct = kinds.every((k) => k.caps.cct) && lo <= hi;
  const gms = kinds.map((k) => k.caps.cct?.gm ?? null);
  const gm = cct && gms.every((g) => g) ? { min: Math.max(...gms.map((g) => g!.min)), max: Math.min(...gms.map((g) => g!.max)) } : null;
  const white = cct && (!hidden("kelvin") || (!!gm && !hidden("gm"))), colour = kinds.every((k) => k.caps.hsi) && !hidden("colour");
  const withFx = items.some((x) => x.kf.id !== START_KEYFRAME && x.kf.effect?.id);
  if ((white || colour) && withFx) out.notes.push("White or colour: not set here while one of them turns an effect on (the effect brings its own light).");
  if ((white || colour) && !withFx && !locked("kelvin")) {
    const modes = new Set(ks.map(modeOf));
    const whites = ks.filter((k) => modeOf(k) === "white"), colours = ks.filter((k) => modeOf(k) === "colour");
    out.light = {
      ...(modes.size === 1 ? { mode: [...modes][0] } : {}),
      modes: [...(allStart ? [] : ["leave" as const]), ...(white ? ["white" as const] : []), ...(colour ? ["colour" as const] : [])],
      ...(white && !hidden("kelvin") ? { kelvin: { ...shared(whites, (k) => k.kelvin), min: lo, max: hi } } : {}),
      ...(white && gm && !hidden("gm") ? { gm: { ...shared(whites, (k) => k.gm ?? 0), ...gm } } : {}),
      ...(colour ? { hue: shared(colours, (k) => k.hue ?? 0), sat: shared(colours, (k) => k.sat ?? 1) } : {}),
    };
  }
  if (sameModel && kinds[0].caps.effects?.length && free("effect")) {
    const e = shared(ks, (k) => (k.effect ? k.effect.id : undefined));
    const holds = tracks.flatMap((t) => (items.some((x) => x.track.id === t.id && x.kf.id !== START_KEYFRAME) ? [heldLight(t)].filter((h): h is LightHold => !!h) : []));
    out.effect = { model: kinds[0].id, ids: kinds[0].caps.effects, id: e.value, mixed: e.mixed, set: e.set, holds };
  }
  return out;
}

/** Each referenced keyframe passed through `fn` (with its track); null from `fn` leaves it as it is. */
function eachKf(b: FlowBody, refs: readonly KeyRef[], fn: (k: Keyframe, t: FlowTrack) => Keyframe | null): FlowBody {
  const want = new Set(refs.map((r) => `${r.trackId}/${r.id}`));
  let changed = false;
  const tracks = b.tracks.map((t) => {
    let hit = false;
    const keyframes = t.keyframes.map((k) => {
      if (!want.has(`${t.id}/${k.id}`)) return k;
      const n = fn(k, t);
      if (!n || JSON.stringify(n) === JSON.stringify(k)) return k;
      hit = true;
      return n;
    });
    if (hit) changed = true;
    return hit ? { ...t, keyframes } : t;
  });
  return changed ? { ...b, tracks } : b;
}
/** The fields each lock holds on keyframes other than the start. */
const FIELD_LOCK: Partial<Record<keyof Keyframe, LockParam>> = { power: "power", intensity: "intensity", kelvin: "light", gm: "light", hue: "light", sat: "light", effect: "effect", curve: "curve" };
const lockedFor = (t: FlowTrack, k: Keyframe, f: keyof Keyframe) => k.id !== START_KEYFRAME && !!FIELD_LOCK[f] && !!t.locked?.includes(FIELD_LOCK[f]!);
/** What a start keyframe always carries. */
const ALWAYS: readonly (keyof Keyframe)[] = ["power", "intensity", "kelvin", "gm", "hue", "sat"];

/**
 * Values set on every referenced light keyframe, also where they were unset (one undo step). A keyframe whose track
 * locks one of them (not the start keyframe) is left as it is, as its own panel would not offer it.
 */
export function batchSet(b: FlowBody, refs: readonly KeyRef[], patch: Partial<Keyframe>): FlowBody {
  const fields = Object.keys(patch) as (keyof Keyframe)[];
  return eachKf(b, refs, (k, t) => (!isLight(t) || fields.some((f) => lockedFor(t, k, f)) ? null : { ...k, ...patch }));
}

/** Values unset on every referenced light keyframe ("as before"); a start keyframe keeps power, intensity and the light. */
export function batchUnset(b: FlowBody, refs: readonly KeyRef[], fields: readonly (keyof Keyframe)[]): FlowBody {
  return eachKf(b, refs, (k, t) => {
    if (!isLight(t) || fields.some((f) => lockedFor(t, k, f))) return null;
    const n = { ...k };
    for (const f of fields) if (!(k.id === START_KEYFRAME && ALWAYS.includes(f))) delete n[f];
    return n;
  });
}

/**
 * White, colour or as before on every referenced light keyframe, as one keyframe's panel switches it: the other mode's
 * values go, the new mode's come from the track's start keyframe (or the middle of the white range, clamped to
 * `range`: the range the selection shares). One that has the mode already keeps its values; a start keyframe always
 * sets a light, so it keeps its own for "leave".
 */
export function batchLight(b: FlowBody, refs: readonly KeyRef[], mode: LightMode, range?: { min: number; max: number }): FlowBody {
  return eachKf(b, refs, (k, t) => {
    if (!isLight(t) || lockedFor(t, k, "kelvin") || modeOf(k) === mode || (mode === "leave" && k.id === START_KEYFRAME)) return null;
    const start = t.keyframes.find((x) => x.id === START_KEYFRAME), cct = fixtureKind(t.model)?.caps.cct;
    const n: Keyframe = { ...k };
    delete n.kelvin; delete n.gm; delete n.hue; delete n.sat;
    if (mode === "white") {
      const lo = Math.max(range?.min ?? 0, cct?.min ?? 0), hi = Math.min(range?.max ?? Infinity, cct?.max ?? Infinity);
      const kelvin = start?.kelvin ?? (cct ? Math.round((cct.min + cct.max) / 200) * 100 : 5600);
      Object.assign(n, { kelvin: Math.min(hi, Math.max(lo, kelvin)), gm: start?.gm ?? 0 });
    }
    if (mode === "colour") Object.assign(n, { hue: start?.hue ?? 0, sat: start?.sat ?? 1 });
    return n;
  });
}

/** Each referenced light keyframe's effect replaced by `fn` of its own (undefined: unset, "as before"). */
export function batchEffect(b: FlowBody, refs: readonly KeyRef[], fn: (e: Keyframe["effect"], k: Keyframe) => Keyframe["effect"]): FlowBody {
  return eachKf(b, refs, (k, t) => {
    if (!isLight(t) || lockedFor(t, k, "effect")) return null;
    const e = fn(k.effect, k), n = { ...k };
    if (e === undefined) delete n.effect; else n.effect = e;
    return n;
  });
}

/**
 * The fade into every referenced light keyframe that can have one (not a start keyframe, not right after a Fade in):
 * a curve, or null to jump. With `keep`, one that fades already keeps its curve (Jump → Fade for several at once).
 */
export function batchFade(b: FlowBody, refs: readonly KeyRef[], curve: Curve | null, keep = false): FlowBody {
  return eachKf(b, refs, (k, t) => {
    if (!isLight(t) || !fadeable(t, k)) return null;
    const n = { ...k };
    if (curve) n.fadeIn = keep && k.fadeIn ? k.fadeIn : curve; else { delete n.fadeIn; delete n.fadeStepped; }
    return n;
  });
}

/**
 * One time for every referenced keyframe (snapped, within the flow; start keyframes stay), through moveKeyframes so
 * margins push as a drag does. Refused (the body as it was) when two are on one track or the move does not fit whole.
 */
export function batchTime(b: FlowBody, refs: readonly KeyRef[], at: number): FlowBody {
  const t = Math.min(b.durationMs, Math.max(SNAP_MS, snap(at)));
  const moves = refs.filter((r) => r.id !== START_KEYFRAME).map((r) => ({ ...r, at: t }));
  if (!moves.length || new Set(moves.map((m) => m.trackId)).size !== moves.length) return b;
  const next = moveKeyframes(b, moves);
  const landed = next && moves.every((m) => next.tracks.find((x) => x.id === m.trackId)?.keyframes.find((k) => k.id === m.id)?.at === t);
  return landed ? next : b;
}

/**
 * The intensity of every referenced light keyframe that sets one shifted by the same `delta` (0..1), cut so the
 * highest stays at or under 100 % and the lowest at or over 0 %: the selection keeps its shape, as a time drag does.
 * Values are taken from `from` (the tracks as a drag began, so dragging back restores them) and written into `b`.
 * A locked intensity is left alone (not on the start keyframe). A Fade in's parent stores the level its run rises to,
 * so its peak shifts with the rest.
 */
export function shiftIntensity(b: FlowBody, refs: readonly KeyRef[], delta: number, from: readonly FlowTrack[] = b.tracks): FlowBody {
  const want = new Set(refs.map((r) => `${r.trackId}/${r.id}`));
  const old = new Map<string, number>();
  for (const t of from) {
    if (!isLight(t)) continue;
    for (const k of t.keyframes) if (want.has(`${t.id}/${k.id}`) && k.intensity !== undefined && !lockedFor(t, k, "intensity")) old.set(`${t.id}/${k.id}`, k.intensity);
  }
  if (!old.size) return b;
  const vs = [...old.values()], d = Math.min(1 - Math.max(...vs), Math.max(-Math.min(...vs), delta));
  const level = (v: number) => Math.min(1, Math.max(0, Math.round((v + d) * 10000) / 10000));
  return eachKf(b, [...old.keys()].map((k) => { const i = k.indexOf("/"); return { trackId: k.slice(0, i), id: k.slice(i + 1) }; }),
    (k, t) => ({ ...k, intensity: level(old.get(`${t.id}/${k.id}`)!) }));
}
