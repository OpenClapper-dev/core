// A flow's lanes (docs/features/flows.md, "In the Studio"): the ruler with the playhead's thumb, the marker strip,
// and a lane per track with its keyframes (the start one square), the gaps between them (a fade tile where one is
// set), its markers, the intensity graph; a selection box drawn over the lanes. One component for the Studio and the
// phone's web view: pointer events, so a finger works like the mouse.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { AppIcon, Badge, BatteryBar, Button, ConnectionMark, Icon, Popover, Select, cx, useMarquee, useView, type Slate } from "@openclapper/design";
import { compareNames, effectName, fixtureKind, linkGlance, modelOf, powerGlance, type FixtureLive } from "@openclapper/ext-hardware";
import { groupPlace, ownDevice, setTrackDevice, clashes, effectRuns, fmtOffset, fmtSeconds, ownLevel, setTrackFlag, silences, groupLinks, moveTracks, mutedOf, type TrackMove, GROUP_NAME_MAX, NATIVE_FADES, playedKeyframes, sampleTrack, snap, snapLevel, SNAP_MS, START_KEYFRAME, TRACK_COLORS, type Flow, type FlowGroup, type FlowMarker, type FlowTrack, type Keyframe, type LevelStep, type Silence } from "@openclapper/ext-flows";
import type { FileRec } from "../../api";
import { graphPoints, keyframeLevel, lightColour, runShapes, shortLabel, type FlowView } from "./view";
import { Draft } from "./draft";
import { keyFor } from "../../shortcuts";

export const CURVE_LABELS = { linear: "Linear", exp: "Expo", log: "Log", s: "S-curve" } as const;

/** A selected keyframe ("track/keyframe") or marker ("@m/id"): they share the selection. */
/** How a marker is set by hand in a lane. */
const MARK_HOW = `In Insert mode, or with ${keyFor("flows", "add")}: a point; a drag: a range`;
export const keyOf = (trackId: string, kfId: string) => `${trackId}/${kfId}`;
export const splitKey = (k: string) => { const i = k.indexOf("/"); return [k.slice(0, i), k.slice(i + 1)] as const; };
export const markKey = (id: string) => `@m/${id}`;
export const markOf = (k: string) => (k.startsWith("@m/") ? k.slice(3) : null);

/** The room before 0, in px: a keyframe of this size stands in it whole. */
export const leadOf = (size: "s" | "m" | "l") => ({ s: 17, m: 21, l: 27 })[size];

export interface LanesProps {
  flow: Flow; /** The time axis stretched this many times the window's width (1: fits). */ zoom: number; mode: "select" | "insert"; kfSize: "s" | "m" | "l"; view: FlowView; /** Intensity drags snap to this many percent. */ levelStep: LevelStep; trackHeight: number; heights: Record<string, number>;
  devices: FileRec[]; liveOf: (id: string) => FixtureLive | undefined; /** A phone holds the connections now: without one no device is connected. */ proxy: boolean; playhead: number; playing: boolean; locked: boolean;
  sel: ReadonlySet<string>; tile: { trackId: string; toId: string } | null;
  onSeek: (t: number) => void; onAdd: (trackId: string, at: number) => void;
  onSelect: (keys: string[], add: boolean) => void; onToggle: (key: string) => void;
  /** Keyframes and markers dragged to times; `base`: the tracks as the drag began (pushes are worked out from there). */
  onMoveAll: (moves: Map<string, number>, base: FlowTrack[]) => void;
  /** A keyframe's margin dragged (half seconds; 0 removes it), from the tracks as the drag began. */
  onMargin: (trackId: string, kfId: string, side: "before" | "after", ms: number, base: FlowTrack[]) => void;
  onLevel: (trackId: string, kfId: string, level: number) => void;
  /** A keyframe drag kept to one axis (#426): "time" moves only in time, "level" only the intensity. */
  axisFocus?: "time" | "level" | null;
  /** Several selected light keyframes dragged up or down (#426): all their intensities shifted by `delta`, from the tracks as the drag began. */
  onShift: (keys: string[], delta: number, base: FlowTrack[]) => void;
  /** A Fade in's child keyframe dragged (#426): its times in seconds and the level it rises to, from the tracks as the drag began. */
  onRun: (trackId: string, runId: string, patch: { fadeIn?: number; hold?: number; fadeOut?: number; level?: number }, base: FlowTrack[]) => void;
  onTile: (trackId: string, toId: string) => void; onPickTrack: (trackId: string) => void;
  onTrack: (trackId: string, fn: (t: FlowTrack) => FlowTrack) => void; onRemoveTrack: (trackId: string) => void; /** A drag of a track or a group (moveTracks). */ onMove: (m: TrackMove) => void;
  onHeight: (trackId: string, h: number) => void;
  /** A group (#518) renamed or removed from its head above its tracks. */
  onRenameGroup: (id: string, name: string) => void; onRemoveGroup: (id: string) => void;
  /** The track whose widget is chosen on the stage (#426): its label shows it. */
  marked?: string | null;
  /** Compositions on the stages (#616): what one is called, its icon, the ones selected on the stage, and those whose tracks are folded to one line. */
  nameOf: (composition: string) => string; slate: Slate; chosen: readonly string[]; folded: readonly string[]; onFold: (composition: string) => void;
  onPickComposition: (composition: string) => void; onOpenComposition: (composition: string) => void; onMuteAll: (composition: string, on: boolean) => void;
  /** What is kept of a light that is gone, deleted. */
  onForget: (trackId: string) => void;
  /** Below the tracks, in what scrolls. */
  children?: ComponentChildren;
  onMarkerAdd: (at: number, end?: number, trackId?: string) => void; onMarkerPick: (id: string) => void; onMarkerResize: (id: string, edge: "at" | "end", at: number) => void;
}
type Gesture = (move: (e: PointerEvent) => void, up?: (e: PointerEvent) => void) => void;

/** The ruler's steps in seconds, finest first; minutes are labelled m:ss. */
const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const fmtTick = (ms: number) => { const s = ms / 1000; return s >= 60 && Number.isInteger(s) ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : String(s); };

export function Lanes(p: LanesProps) {
  const { flow } = p;
  // Time 0 lies a key's width into the lanes, so the start keyframes are whole and in reach.
  const lead = leadOf(p.kfSize), pos = (t: number) => `calc(${lead}px + (100% - ${lead}px) * ${t / flow.durationMs})`, len = (t: number) => `calc((100% - ${lead}px) * ${t / flow.durationMs})`;
  const lanesRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  // The ruler's labels as dense as the room allows (#426): the finest step (half a second up) that leaves a label
  // at least 36 px; the ruler's width is followed as the window, the panels and the zoom change it.
  const [rulerW, setRulerW] = useState(0), view = useView();
  useEffect(() => {
    const el = rulerRef.current; if (!el) return;
    const ro = new view.ResizeObserver(() => setRulerW(el.clientWidth)); ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  const perSec = (rulerW - lead) / Math.max(1, flow.durationMs / 1000);
  const step = RULER_STEPS.find((x) => x * perSec >= 36) ?? RULER_STEPS[RULER_STEPS.length - 1];
  // A track or a group being dragged by its grip: the lanes show the order a drop there gives (moveTracks: a grouped
  // track stays in its group, a block never goes into a group), the other rows slide to make room and what is dragged
  // follows the pointer.
  const [moving, setMoving] = useState<TrackMove | null>(null);
  const grab = useRef<{ y: number; at: number } | null>(null);
  const tracks = moving ? moveTracks(flow, moving).tracks : flow.tracks;
  // Where a group's lights go out as one message (#518): the player's rule, shared.
  const links = groupLinks(flow);
  const timeAt = (clientX: number) => { const r = rulerRef.current!.getBoundingClientRect(); return Math.min(flow.durationMs, Math.max(0, snap(((clientX - r.left - lead) / (r.width - lead)) * flow.durationMs))); };
  const msPerPx = () => flow.durationMs / (rulerRef.current!.getBoundingClientRect().width - lead);
  const gesture: Gesture = (move, up) => {
    const end = (e: PointerEvent) => { view.removeEventListener("pointermove", move); view.removeEventListener("pointerup", end); up?.(e); };
    view.addEventListener("pointermove", move);
    view.addEventListener("pointerup", end);
  };

  // Rows slide from where they were to where the order puts them (each row and group head carries data-slide).
  const lastTops = useRef(new Map<string, number>());
  const order = tracks.map((t) => t.id).join(",") + "|" + (flow.groups ?? []).map((g) => g.id + ":" + g.tracks.join(",")).join(";");
  useLayoutEffect(() => {
    const root = lanesRef.current; if (!root) return;
    const tops = new Map<string, number>();
    const dragged = new Set(moving ? draggedEls(moving).map((x) => x.dataset.slide!) : []);
    for (const el of root.querySelectorAll<HTMLElement>("[data-slide]")) {
      const key = el.dataset.slide!, top = el.offsetTop, was = lastTops.current.get(key);
      tops.set(key, top);
      if (was === undefined || was === top || dragged.has(key)) continue;
      el.style.transition = "none"; el.style.transform = `translateY(${was - top}px)`;
      void el.offsetHeight;
      el.style.transition = "transform var(--dur-fast) var(--ease)"; el.style.transform = "";
    }
    lastTops.current = tops;
    follow();
  }, [order]);
  // What is dragged (a track's row; a group's head and rows) under the pointer, wherever the order put its slot.
  const draggedEls = (m: TrackMove) => {
    const root = lanesRef.current; if (!root) return [];
    const keys = m.kind === "group" ? [`g-${m.id}`, ...(flow.groups?.find((g) => g.id === m.id)?.tracks ?? [])] : [m.id];
    return keys.map((k) => root.querySelector<HTMLElement>(`[data-slide="${k}"]`)).filter((x): x is HTMLElement => !!x);
  };
  // Positions within the lanes: offsetTop ignores the scroll of the box the lanes scroll in (it sits between them and
  // the offset parent), the pointer's rectangle does not; both are taken against the lanes themselves.
  const posOf = (el: HTMLElement) => el.offsetTop - lanesRef.current!.offsetTop;
  const yIn = (ev: PointerEvent) => ev.clientY - lanesRef.current!.getBoundingClientRect().top;
  const follow = () => {
    const g = grab.current, els = moving ? draggedEls(moving) : [];
    if (!g || !els.length) return;
    const dy = g.y - g.at - posOf(els[0]);
    for (const el of els) { el.style.transition = "none"; el.style.transform = `translateY(${dy}px)`; }
  };
  // Where a drop at `y` goes: a grouped track before the first other track of its group below the middle (none: the
  // group's end); a block before the first other block whose middle lies below (none: the end).
  const targetAt = (m: TrackMove, y: number): string | null => {
    const root = lanesRef.current!;
    const mine = m.kind === "track" ? flow.groups?.find((g) => g.tracks.includes(m.id)) : undefined;
    const els = [...root.querySelectorAll<HTMLElement>("[data-slide]")];
    if (mine) {
      for (const el of els) {
        const id = el.dataset.slide!;
        if (id === m.id || !mine.tracks.includes(id)) continue;
        if (posOf(el) + el.offsetHeight / 2 > y) return id;
      }
      return null;
    }
    // The blocks as they stand: a group (its head and tracks) or a track in no group.
    const blocks: { key: string; first: string | null; top: number; bottom: number }[] = [];
    for (const el of els) {
      const id = el.dataset.slide!;
      if (id.startsWith("n-")) continue;
      const g = id.startsWith("g-") ? id.slice(2) : flow.groups?.find((x) => x.tracks.includes(id))?.id;
      // A composition's head stands for its tracks: something is dropped before the first of them.
      const comp = id.startsWith("c:") ? id.slice(2) : flow.tracks.find((t) => t.id === id)?.from?.composition;
      if (comp) { const last = blocks[blocks.length - 1], bottom = posOf(el) + el.offsetHeight; if (last?.key === `c:${comp}`) last.bottom = bottom; else blocks.push({ key: `c:${comp}`, first: flow.tracks.find((t) => t.from?.composition === comp)?.id ?? null, top: posOf(el), bottom }); continue; }
      const key = g ? `g-${g}` : id, last = blocks[blocks.length - 1];
      if (last?.key === key) { last.bottom = posOf(el) + el.offsetHeight; if (!last.first && !id.startsWith("g-")) last.first = id; continue; }
      blocks.push({ key, first: id.startsWith("g-") ? null : id, top: posOf(el), bottom: posOf(el) + el.offsetHeight });
    }
    const self = m.kind === "group" ? `g-${m.id}` : m.id;
    return blocks.find((x) => x.key !== self && (x.top + x.bottom) / 2 > y)?.first ?? null;
  };
  const pressGrip = (e: PointerEvent, what: Omit<TrackMove, "before">) => {
    e.stopPropagation();
    if (e.button !== 0 || p.locked) return;
    const el = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-slide]");
    if (!el) return;
    grab.current = { y: yIn(e), at: yIn(e) - posOf(el) };
    const was = flow.tracks.map((t) => t.id).join(",");
    let cur: TrackMove = { ...what, before: targetAt({ ...what, before: null }, posOf(el) + el.offsetHeight / 2 + 1) };
    setMoving(cur);
    gesture((ev) => {
      grab.current!.y = yIn(ev);
      const before = targetAt(cur, grab.current!.y);
      if (before !== cur.before) { cur = { ...cur, before }; setMoving(cur); }
      follow();
    }, () => {
      for (const x of draggedEls(cur)) { x.style.transition = "transform var(--dur-fast) var(--ease)"; x.style.transform = ""; }
      grab.current = null;
      setMoving(null);
      if (moveTracks(flow, cur).tracks.map((t) => t.id).join(",") !== was) p.onMove(cur);
    });
  };

  // Scrubbing: press on the ruler or the thumb, and drag.
  const scrub = (e: PointerEvent) => {
    e.stopPropagation();
    if (p.playing || e.button !== 0) return;
    p.onSeek(timeAt(e.clientX));
    gesture((ev) => p.onSeek(timeAt(ev.clientX)));
  };

  // From empty lane space: a drag draws a selection box, which holds on to the lanes while they scroll; a click adds a
  // keyframe (Insert, or Alt), else clears. Shift adds to the selection.
  const marquee = useMarquee({
    items: ".fl-kf, .fl-mark[data-key]", attr: "data-key", selected: [...p.sel], onSelect: (keys) => p.onSelect(keys, false), skip: ".fl-trim, .fl-gap, .fl-label, .fl-ruler, .fl-child, .fl-add", keeps: (e) => e.shiftKey,
    tap: (e) => {
      const lane = (e.target as Element).closest<HTMLElement>(".fl-lane");
      if (p.mode === "insert" || e.altKey) { if (lane?.dataset.track) p.onAdd(lane.dataset.track, timeAt(e.clientX)); } else if (!e.shiftKey) p.onSelect([], false);
    },
  });

  // A press on a keyframe or marker: Shift toggles it; else it (with the rest of the selection) drags in time. With the
  // intensity graph shown, a light keyframe also drags up and down for its intensity (the start one only that); with
  // several selected, all their intensities shift by the same step (#426).
  const pressKf = (e: PointerEvent, key: string) => {
    e.stopPropagation();
    if (e.button !== 0 || p.locked) return;
    if (e.shiftKey) { p.onToggle(key); return; }
    const group = p.sel.has(key) ? [...p.sel] : [key];
    if (!p.sel.has(key)) p.onSelect([key], false);
    const origin = new Map<string, { at: number; reach: number; min: number }>();
    for (const k of group) {
      const mid = markOf(k);
      if (mid) { const m = flow.markers?.find((x) => x.id === mid); if (m) origin.set(k, { at: m.at, reach: m.end ?? m.at, min: 0 }); continue; }
      const [tid, kid] = splitKey(k);
      const kf = flow.tracks.find((t) => t.id === tid)?.keyframes.find((x) => x.id === kid);
      if (kf && kf.id !== START_KEYFRAME) origin.set(k, { at: kf.at, reach: kf.at, min: SNAP_MS });
    }
    const picked = markOf(key);
    const [ptid, pkid] = picked ? ["", ""] : splitKey(key);
    const ptrack = flow.tracks.find((t) => t.id === ptid);
    // A locked intensity (#426) is the start keyframe's: only there does a drag up or down set it.
    // A Fade in's parent sits at 0 (#426): its level is the peak child's.
    const runStart = !!ptrack && effectRuns(playedKeyframes(ptrack)).some((r) => r.id === pkid);
    const graphLane = p.view.graph && !runStart && ptrack && modelOf(ptrack.model)?.type === "light" && (pkid === START_KEYFRAME || !ptrack.locked?.includes("intensity")) ? (e.currentTarget as HTMLElement).closest<HTMLElement>(".fl-lane") : null;
    // Where the intensity starts: the snap goes from there (the View's intensity snap, #426).
    const pkf = ptrack?.keyframes.find((x) => x.id === pkid);
    const plevel = graphLane && ptrack && pkf ? keyframeLevel(playedKeyframes(ptrack), pkf) : null;
    const x0 = e.clientX, y0 = e.clientY, perPx = msPerPx(), base = flow.tracks;
    // Several keyframes selected: the dragged one leads, the others follow by the same step; it takes part even where
    // it sets no intensity of its own yet (from the level it shows, as a drag of it alone would set).
    const together = group.filter((k) => !markOf(k)).length > 1;
    const shiftBase = together && plevel !== null && pkf && pkf.intensity === undefined
      ? base.map((t) => (t.id === ptid ? { ...t, keyframes: t.keyframes.map((k) => (k.id === pkid ? { ...k, intensity: ownLevel(ptrack!, plevel) } : k)) } : t)) : base;
    const dMin = origin.size ? Math.max(...[...origin.values()].map((o) => o.min - o.at)) : 0, dMax = origin.size ? Math.min(...[...origin.values()].map((o) => flow.durationMs - o.reach)) : 0;
    let moved = false;
    gesture((ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      moved = true;
      // Each lands on the half-second grid (one kept from before snaps once moved), within the flow.
      if (origin.size && p.axisFocus !== "level") { const d = Math.min(dMax, Math.max(dMin, (ev.clientX - x0) * perPx)); p.onMoveAll(new Map([...origin].map(([k, o]) => [k, Math.min(flow.durationMs - (o.reach - o.at), Math.max(o.min, snap(o.at + d)))])), base); }
      if (graphLane && plevel !== null && p.axisFocus !== "time") {
        const r = graphLane.querySelector<SVGElement>(".fl-graph")?.getBoundingClientRect() ?? graphLane.getBoundingClientRect();
        const level = snapLevel(plevel, 1 - (ev.clientY - r.top) / r.height, p.levelStep);
        if (together) p.onShift(group, level - plevel, shiftBase); else p.onLevel(ptid, pkid, ownLevel(ptrack!, level));
      }
    }, () => { if (!moved && picked) p.onMarkerPick(picked); });
  };

  const quiet = silences(flow.tracks), clash = clashes(flow.tracks);
  return (
    <div className="fl-scroll" onPointerDown={p.locked ? undefined : marquee.onPointerDown}>
    <div className={cx("fl-lanes", `kf-${p.kfSize}`, p.mode === "insert" && "is-insert", p.locked && "is-locked")} ref={lanesRef} style={{ "--zoom": p.zoom, "--lead": `${lead}px` }}>
      <div className="fl-row fl-row--ruler">
        <div className="fl-label" />
        <div className="fl-ruler" ref={rulerRef} onPointerDown={scrub}>
          {Array.from({ length: Math.floor(flow.durationMs / 1000 / step) + 1 }, (_, i) => Math.round(i * step * 1000)).filter((t) => t <= flow.durationMs).map((t) => <span key={t} className="fl-tick" style={{ left: pos(t) }}>{fmtTick(t)}</span>)}
          <span className="fl-thumb" style={{ left: pos(p.playhead) }} title="Drag to scrub" />
          <span className="fl-playhead" style={{ left: pos(p.playhead) }} />
        </div>
      </div>
      <div className="fl-row fl-row--marks">
        <div className="fl-label"><span className="fl-label__kind">Markers</span></div>
        <MarkStrip {...p} markers={(flow.markers ?? []).filter((m) => !m.trackId)} pos={pos} len={len} timeAt={timeAt} gesture={gesture} pressKf={pressKf} />
      </div>
      {tracks.map((tr, i) => {
        const comp = tr.from?.composition;
        if (comp) {
          // The tracks of a composition stand together under its head; those whose light is gone in one line below.
          if (tracks[i - 1]?.from?.composition === comp) return null;
          const all = tracks.filter((t) => t.from?.composition === comp), mine = all.filter((t) => !t.gone), lost = all.filter((t) => t.gone), shut = p.folded.includes(comp);
          return [
            <CompositionHead key={`c:${comp}`} {...p} id={comp} tracks={mine} shut={shut} alone={shut || (!mine.length && !lost.length)} pos={pos} />,
            ...(shut ? [] : mine.flatMap((t, k) => {
              // A light group of the composition (#709): a head and a bracket of its own within the composition's.
              const g = flow.groups?.find((x) => x.from === comp && x.tracks.includes(t.id)), at = g ? links.filter((l) => l.group === g.id).map((l) => l.at) : [], ends = !!g && !g.tracks.includes(mine[k + 1]?.id);
              const row = <TrackRow key={t.id} {...p} tr={t} pos={pos} len={len} pressKf={pressKf} timeAt={timeAt} gesture={gesture} group={{ last: k === mine.length - 1 && !lost.length, links: at, ...(g ? { inner: { last: ends } } : {}) }} dragged={false} quiet={quiet.get(t.id) ?? null} clash={clash.get(t.id)} />;
              return g && !g.tracks.includes(mine[k - 1]?.id) ? [<PlacedGroupHead key={`g-${g.id}`} g={g} place={groupPlace(flow, g)} comp={comp} nameOf={p.nameOf} links={at} pos={pos} />, row] : [row];
            })),
            !shut && lost.length > 0 && <Lost key={`lost:${comp}`} {...p} tracks={lost} pos={pos} len={len} />,
          ];
        }
        // A group (#518): its tracks stand together (the edits keep them so), under a head with its name, a bracket
        // beside their labels, and a link across their lanes where they go out as one message.
        const g = flow.groups?.find((x) => x.tracks.includes(tr.id));
        const inG = (t?: FlowTrack) => !!t && !!g && g.tracks.includes(t.id);
        const first = !!g && !inG(tracks[i - 1]), last = !!g && !inG(tracks[i + 1]);
        const at = g ? links.filter((l) => l.group === g.id).map((l) => l.at) : [];
        const row = <TrackRow key={tr.id} {...p} tr={tr} pos={pos} len={len} pressKf={pressKf} timeAt={timeAt} gesture={gesture} group={g ? { last, links: at } : null} dragged={moving?.kind === "track" ? moving.id === tr.id : !!g && moving?.id === g.id} quiet={quiet.get(tr.id) ?? null} clash={clash.get(tr.id)} onGrip={(e) => pressGrip(e, { kind: "track", id: tr.id })} />;
        return first ? [<GroupHead key={`g-${g!.id}`} {...p} g={g!} links={at} pos={pos} len={len} dragged={moving?.kind === "group" && moving.id === g!.id} onGrip={(e) => pressGrip(e, { kind: "group", id: g!.id })} />, row] : row;
      })}
      {flow.tracks.length === 0 && <p className="fl-empty">Add a track: pick the type of light or camera it is for, then assign a device to it.</p>}
    </div>
    {p.children}
    {marquee.band}
    </div>
  );
}

/**
 * A strip of markers: across the flow under the ruler, or a lane's top strip for that track. In Insert mode (or with
 * Alt) a click adds a point and a drag a range; in Select mode the strip selects like the lanes.
 */
function MarkStrip(p: LanesProps & { markers: FlowMarker[]; trackId?: string; pos: (t: number) => string; len: (t: number) => string; timeAt: (x: number) => number; gesture: Gesture; pressKf: (e: PointerEvent, key: string) => void }) {
  const [draft, setDraft] = useState<{ a: number; b: number } | null>(null);
  const press = (e: PointerEvent) => {
    if (e.button !== 0 || p.locked || (e.target as HTMLElement).closest(".fl-mark")) return;
    if (p.mode !== "insert" && !e.altKey) return;
    e.stopPropagation();
    const x0 = e.clientX, a = p.timeAt(x0);
    let moved = false;
    p.gesture((ev) => { if (!moved && Math.abs(ev.clientX - x0) < 4) return; moved = true; setDraft({ a, b: p.timeAt(ev.clientX) }); }, (ev) => {
      setDraft(null);
      const b = p.timeAt(ev.clientX);
      if (moved && Math.abs(b - a) >= SNAP_MS) p.onMarkerAdd(Math.min(a, b), Math.max(a, b), p.trackId);
      else p.onMarkerAdd(a, undefined, p.trackId);
    });
  };
  return (
    <div className={p.trackId ? "fl-lane__marks" : "fl-marks"} onPointerDown={press} title={p.trackId ? `This track's markers. ${MARK_HOW}` : `Markers (${keyFor("flows", "marker")}, ${keyFor("flows", "markerRange")}). ${MARK_HOW}`}>
      {p.markers.map((m) => {
        const edge = (e: PointerEvent, which: "at" | "end") => {
          e.stopPropagation();
          if (e.button !== 0 || p.locked) return;
          p.gesture((ev) => { const t = p.timeAt(ev.clientX); if (which === "at") p.onMarkerResize(m.id, "at", Math.min(t, (m.end ?? t) - SNAP_MS)); else p.onMarkerResize(m.id, "end", Math.max(t, m.at + SNAP_MS)); });
        };
        return (
          <button key={m.id} type="button" data-key={markKey(m.id)} className={cx("fl-mark", m.end !== undefined ? "is-range" : "is-point", p.sel.has(markKey(m.id)) && "is-selected")}
            style={{ left: p.pos(m.at), ...(m.end !== undefined ? { width: p.len(m.end - m.at) } : {}) }} title={`${m.name || "Marker"} · ${fmtSeconds(m.at)}${m.end !== undefined ? `–${fmtSeconds(m.end)}` : ""} (drag to move)`}
            onPointerDown={(e) => p.pressKf(e, markKey(m.id))}>
            <span>{m.name || "Marker"}</span>
            {m.end !== undefined && <><span className="fl-mark__edge is-in" title="Drag the in point" onPointerDown={(e) => edge(e, "at")} /><span className="fl-mark__edge is-out" title="Drag the out point" onPointerDown={(e) => edge(e, "end")} /></>}
          </button>
        );
      })}
      {draft && <span className="fl-mark is-range is-draft" style={{ left: p.pos(Math.min(draft.a, draft.b)), width: p.len(Math.abs(draft.b - draft.a)) }} />}
    </div>
  );
}

/** A group's head (#518): its name (renamed here), Remove, the top of its bracket, and a mark where it goes out as one. */
function GroupHead(p: LanesProps & { g: FlowGroup; links: number[]; pos: (t: number) => string; len: (t: number) => string; dragged: boolean; onGrip: (e: PointerEvent) => void }) {
  return (
    <div className={cx("fl-row fl-row--group", p.dragged && "is-dragged")} data-slide={`g-${p.g.id}`}>
      <div className="fl-label fl-group-head">
        <span className="fl-bracket is-head" aria-hidden="true" />
        <span className="fl-label__grip" onPointerDown={p.onGrip} title="Drag to move the whole group"><Icon name="grip" size={14} /></span>
        <Icon name="group" size={14} />
        <Draft value={p.g.name} commit={(v) => { if (v.trim()) p.onRenameGroup(p.g.id, v); }}>{(d) => <input className="fl-name" aria-label="Group name" disabled={p.locked} maxLength={GROUP_NAME_MAX} title="Lights of a group change at the same moment where they change the same way." {...d} />}</Draft>
        <Button size="sm" variant="quiet" icon="close" label="Delete the group (the tracks stay)" disabled={p.locked} onClick={() => p.onRemoveGroup(p.g.id)} />
      </div>
      <div className="fl-group-lane">
        {p.links.map((t) => <span key={t} className="fl-link-head" style={{ left: p.pos(t) }} title={`${fmtSeconds(t)}: the group's lights change together`} />)}
      </div>
    </div>
  );
}

/** The head of a light group a composition declares (#709), under the composition's own head: read only, with the composition it is on when that is a nested one. */
function PlacedGroupHead({ g, place, comp, nameOf, links, pos }: { g: FlowGroup; place: string | null; comp: string; nameOf: (id: string) => string; links: number[]; pos: (t: number) => string }) {
  return (
    <div className="fl-row fl-row--group" data-slide={`n-${g.id}`}>
      <div className="fl-label fl-group-head is-inner" title="Set in the composition. Lights of a group change at the same moment where they change the same way.">
        <span className="fl-bracket" aria-hidden="true" /><span className="fl-bracket is-inner is-head" aria-hidden="true" />
        <Icon name="group" size={14} />
        <span className="fl-group-head__name"><b>{g.name}</b>{place && place !== comp ? ` · ${nameOf(place)}` : ""}</span>
      </div>
      <div className="fl-group-lane">{links.map((t) => <span key={t} className="fl-link-head" style={{ left: pos(t) }} title={`${fmtSeconds(t)}: the group's lights change together`} />)}</div>
    </div>
  );
}

/** The head of a composition's tracks (#616): folds them to one line, selects it on the stage, opens it, and mutes all of them. */
function CompositionHead(p: LanesProps & { id: string; tracks: FlowTrack[]; shut: boolean; /** Nothing stands under it. */ alone: boolean; pos: (t: number) => string }) {
  const { tracks } = p, name = p.nameOf(p.id), muted = mutedOf(tracks), n = tracks.filter((t) => t.muted).length, s = tracks.filter((t) => t.solo).length;
  const says = [`${tracks.length} ${tracks.length === 1 ? "light" : "lights"}`, n && `${n} muted`, s && `${s} soloed`].filter(Boolean).join(" · ");
  return (
    <div className={cx("fl-row fl-row--group fl-comp", p.chosen.includes(p.id) && "is-marked")} data-slide={`c:${p.id}`}>
      <div className="fl-label fl-group-head">
        {!p.alone && <span className="fl-bracket is-head" aria-hidden="true" />}
        <button type="button" className="fl-comp__fold" aria-expanded={!p.shut} aria-label={p.shut ? `Show the tracks of ${name}` : `Fold ${name}`} title={p.shut ? "Show its tracks" : "Fold"} onClick={() => p.onFold(p.id)}><Icon name={p.shut ? "chevron-right" : "chevron-down"} size={14} /></button>
        <AppIcon {...p.slate} size={18} />
        <button type="button" className="fl-comp__name" title={`${name}: select it on the stage; a double click opens it`} onClick={() => p.onPickComposition(p.id)} onDblClick={() => p.onOpenComposition(p.id)}>{name}</button>
        {tracks.length > 0 && <span className="fl-ms"><button type="button" className="fl-ms__b is-mute" aria-pressed={muted === "some" ? "mixed" : muted === "all"} aria-label={`Mute all of ${name}`} title={muted === "all" ? "Unmute all its tracks" : "Mute all its tracks"} disabled={p.locked} onClick={() => p.onMuteAll(p.id, muted !== "all")}>M</button></span>}
      </div>
      <div className="fl-group-lane fl-comp__lane">
        <span className="fl-comp__says">{says}</span>
        {p.shut && tracks.flatMap((t) => t.keyframes.filter((k) => k.id !== START_KEYFRAME).map((k) => <i key={t.id + k.id} className="fl-tickmark" style={{ left: p.pos(k.at), ...(t.color !== undefined ? { "--track-c": `var(--cat-${t.color + 1})` } : {}) }} />))}
        {p.shut && <span className="fl-playhead" style={{ left: p.pos(p.playhead) }} />}
      </div>
    </div>
  );
}

/** What the flow keeps of lights that are gone: one line, which opens to their tracks, greyed. */
function Lost(p: LanesProps & { tracks: FlowTrack[]; pos: (t: number) => string; len: (t: number) => string }) {
  const [open, setOpen] = useState(false), n = p.tracks.length;
  return <>
    <div className="fl-row fl-row--group fl-lost">
      <div className="fl-label in-group">
        <span className={cx("fl-bracket", !open && "is-last")} aria-hidden="true" />
        <button type="button" className="fl-lost__open" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? "chevron-down" : "chevron-right"} size={12} />{n === 1 ? "1 track without its light" : `${n} tracks without their lights`}</button>
      </div>
      <div className="fl-group-lane" />
    </div>
    {open && p.tracks.map((t, i) => (
      <div key={t.id} className="fl-row fl-lost__row" style={t.color !== undefined ? { "--track-c": `var(--cat-${t.color + 1})` } : undefined}>
        <div className="fl-label in-group">
          <span className={cx("fl-bracket", i === n - 1 && "is-last")} aria-hidden="true" />
          <div className="fl-label__text"><b className="fl-name is-fixed">{t.name}{t.on ? ` · ${p.nameOf(t.on)}` : ""}</b><Button size="sm" variant="quiet" icon="trash" disabled={p.locked} onClick={() => p.onForget(t.id)}>Delete its keyframes</Button></div>
        </div>
        <div className="fl-lane fl-lost__lane">
          {t.keyframes.map((k) => <span key={k.id} className={cx("fl-lost__kf", k.id === START_KEYFRAME && "is-start")} style={{ left: p.pos(k.at) }} title={fmtSeconds(k.at)} />)}
        </div>
      </div>
    ))}
  </>;
}

/** Mute and Solo of a track (#631), as letters beside its name. */
function MuteSolo({ tr, locked, onTrack }: { tr: FlowTrack; locked: boolean; onTrack: (fn: (t: FlowTrack) => FlowTrack) => void }) {
  return (
    <span className="fl-ms" role="group" aria-label={`Mute and solo ${tr.name}`}>
      <button type="button" className="fl-ms__b is-mute" aria-pressed={!!tr.muted} aria-label="Mute" title={tr.muted ? "Unmute" : "Mute: left out of playback and Live, its device is free for another track"} disabled={locked} onClick={() => onTrack((t) => setTrackFlag(t, "muted", !t.muted))}>M</button>
      <button type="button" className="fl-ms__b is-solo" aria-pressed={!!tr.solo} aria-label="Solo" title={tr.solo ? "Solo off" : "Solo: only soloed tracks are driven, the flow's other lights are dark"} disabled={locked} onClick={() => onTrack((t) => setTrackFlag(t, "solo", !t.solo))}>S</button>
    </span>
  );
}

/** The composition a track's light is on: the placed one, or one nested in it. */
const placeOf = (t: FlowTrack) => t.on ?? t.from?.composition;

/** Where a track stands (#426): " · on the stage" with one stage, " · on 2 of 3 stages" with several. */
function onStages(flow: Flow, track: string): string {
  const all = flow.stages ?? [], n = all.filter((s) => s.lights.some((l) => l.track === track)).length;
  return !n ? "" : all.length === 1 ? " · on the stage" : ` · on ${n} of ${all.length} stages`;
}

function TrackRow(p: LanesProps & { tr: FlowTrack; pos: (t: number) => string; len: (t: number) => string; pressKf: (e: PointerEvent, key: string) => void; timeAt: (x: number) => number; gesture: Gesture; /** Its place in a group (#518), with where the group goes out as one. */ group: { last: boolean; links: number[]; /** In a composition's group, within the composition's bracket: the last one of it. */ inner?: { last: boolean } } | null; /** It is being dragged by its grip (alone, or with its group). */ dragged: boolean; /** Why it drives nothing now, and the tracks it is in conflict with. */ quiet: Silence | null; clash?: FlowTrack[]; /** Absent: it is not moved by itself. */ onGrip?: (e: PointerEvent) => void }) {
  const { tr, flow, pos, len } = p;
  const model = modelOf(tr.model);
  const camera = model?.type === "camera";
  const kind = fixtureKind(tr.model);
  const ks = [...tr.keyframes].sort((a, b) => a.at - b.at);
  // What plays (#426): locked parameters at the start keyframe's value; the graph, the fill and the labels show it.
  const played = [...playedKeyframes(tr)].sort((a, b) => a.at - b.at);
  const playedOf = (k: Keyframe) => played.find((x) => x.id === k.id) ?? k;
  const global = (flow.markers ?? []).filter((m) => !m.trackId);
  // A device another track drives is not offered; a muted track's is free.
  const taken = new Set(flow.tracks.filter((t) => t.id !== tr.id && t.device && !t.muted).map((t) => t.device!));
  const options = p.devices.filter((d) => (d.body as { model?: unknown }).model === tr.model && !taken.has(d.id)).sort((a, b) => compareNames(a.name, b.name)).map((d) => ({ value: d.id, label: d.name }));
  const missing = tr.device && !options.some((o) => o.value === tr.device) ? [{ value: tr.device, label: p.devices.find((d) => d.id === tr.device)?.name ?? "A device that is gone" }] : [];
  // A composition's light has the composition's device until the flow picks another one, for this flow only (#709).
  const own = ownDevice(tr), baseName = tr.base ? p.devices.find((d) => d.id === tr.base)?.name ?? "a device that is gone" : null;
  const listed = tr.from ? [{ value: "", label: baseName ? `${baseName} · as the composition` : "No device in the composition" }, ...[...missing, ...options].filter((o) => o.value !== tr.base)]
    : [{ value: "", label: model ? `No ${model.model} assigned` : "Not assigned" }, ...missing, ...options];
  // The device at a glance (#426): its connection, and the battery it runs on or the socket.
  const dev = tr.device ? p.devices.find((d) => d.id === tr.device) : undefined;
  const link = dev ? linkGlance(dev, p.liveOf(dev.id), p.proxy) : null;
  const power = dev ? powerGlance(dev, p.devices, p.liveOf) : null;
  const height = p.heights[tr.id] ?? p.trackHeight + (p.view.graph && !camera ? 48 : 0);
  // The lower edge: this track's own height (kept until the height slider or Fit is used again).
  const resize = (e: PointerEvent) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const y0 = e.clientY, h0 = height;
    p.gesture((ev) => p.onHeight(tr.id, Math.round(Math.min(320, Math.max(40, h0 + ev.clientY - y0)))));
  };
  // Trim handles (#426): in Select mode, on the keyframe pointed at or the one chosen, at the edges of its margins.
  const [hover, setHover] = useState<string | null>(null);
  const trims = (key: string) => p.mode === "select" && !p.locked && (hover === key || (p.sel.size === 1 && p.sel.has(key)));
  const trim = (e: PointerEvent, k: Keyframe, side: "before" | "after") => {
    e.stopPropagation();
    if (e.button !== 0 || p.locked) return;
    const base = flow.tracks;
    p.gesture((ev) => { const t = p.timeAt(ev.clientX); p.onMargin(tr.id, k.id, side, Math.max(0, side === "before" ? k.at - t : t - k.at), base); });
  };

  // A Fade in's child keyframes (#426): the peak in time and level, the end of the hold and of the fade out in time.
  const shapes = camera ? [] : runShapes(played, flow.durationMs);
  const child = (e: PointerEvent, r: (typeof shapes)[number], which: "peak" | "hold" | "out") => {
    e.stopPropagation();
    if (e.button !== 0 || p.locked) return;
    const base = flow.tracks, area = (e.currentTarget as HTMLElement).closest(".fl-lane")?.querySelector<SVGElement>(".fl-run-curve")?.getBoundingClientRect();
    const level0 = r.level;
    p.gesture((ev) => {
      const t = p.timeAt(ev.clientX);
      if (which === "peak") p.onRun(tr.id, r.id, { fadeIn: Math.max(SNAP_MS, t - r.from) / 1000, ...(area ? { level: ownLevel(tr, snapLevel(level0, 1 - (ev.clientY - area.top) / area.height, p.levelStep)) } : {}) }, base);
      else if (which === "hold") p.onRun(tr.id, r.id, { hold: Math.max(0, t - r.peak) / 1000 }, base);
      else p.onRun(tr.id, r.id, { fadeOut: Math.max(0, t - (r.holdEnd ?? r.peak)) / 1000, ...(r.holdEnd === null ? { hold: 0 } : {}) }, base);
    });
  };
  const yOf = (level: number) => `calc(var(--g-top) + ${(1 - level).toFixed(4)} * var(--g-h))`;

  return (
    <div className={cx("fl-row", p.dragged && "is-dragged")} data-row={tr.id} data-slide={tr.id} style={{ minHeight: `${height}px`, ...(tr.color !== undefined ? { "--track-c": `var(--cat-${tr.color + 1})` } : {}) }}>
      {/* A click on the label off its controls opens the track's panel (its group, height, removal). */}
      <div className={cx("fl-label", tr.color !== undefined && "has-colour", p.marked === tr.id && "is-marked", tr.solo && "is-solo", p.group && "in-group", p.group?.inner && "is-inner")}
        onClick={(e) => { if (!(e.target as Element).closest("button, input, select, a, .oc-select, .oc-popover, .fl-label__grip, .fl-resize")) p.onPickTrack(tr.id); }}>
        {p.group && <span className={cx("fl-bracket", p.group.last && "is-last")} aria-hidden="true" />}
        {p.group?.inner && <span className={cx("fl-bracket is-inner", p.group.inner.last && "is-last")} aria-hidden="true" />}
        {p.onGrip && <span className="fl-label__grip" onPointerDown={p.onGrip} title={p.group ? "Drag to reorder within the group" : "Drag to reorder the tracks"}><Icon name="grip" size={14} /></span>}
        <div className="fl-label__text">
          <div className="fl-label__top">
            {tr.from ? <b className="fl-name is-fixed" title={tr.name}>{tr.name}</b> : <Draft value={tr.name} commit={(v) => { const name = v.trim(); if (name) p.onTrack(tr.id, (t) => ({ ...t, name })); }}>{(d) => <input className="fl-name" aria-label="Track name" disabled={p.locked} maxLength={60} {...d} />}</Draft>}
            {tr.fresh && <Badge tone="accent">New</Badge>}
            {tr.offset && <span className="fl-offset" title="Intensity offset: added to every keyframe as it plays">{fmtOffset(tr.offset)}</span>}
            <MuteSolo tr={tr} locked={p.locked} onTrack={(fn) => p.onTrack(tr.id, fn)} />
          </div>
          <button type="button" className="fl-label__kind" title="Open the track's panel" onClick={() => p.onPickTrack(tr.id)}>{model ? `${model.brand} ${model.model}` : tr.model}{tr.on ? ` · ${p.nameOf(tr.on)}` : ""}{onStages(flow, tr.id)}<Icon name="chevron-right" size={10} /></button>
          <Select size="sm" aria-label={`Device for ${tr.name}`} value={(tr.from ? own : tr.device) ?? ""} disabled={p.locked} onChange={(id: string) => p.onTrack(tr.id, (t) => setTrackDevice(t, id || null))} options={listed} />
          {own && <span className="fl-label__device" title={`This flow has its own device for it. The composition has ${baseName ?? "none"}.`}><span>Only here</span><Button size="sm" variant="quiet" icon="undo" disabled={p.locked} onClick={() => p.onTrack(tr.id, (t) => setTrackDevice(t, null))}>As the composition</Button></span>}
          {p.clash && <span className="fl-clash" title="Mute one of them, or give one another device"><Icon name="warning" size={12} />{dev?.name ?? "Its device"} is also on {p.clash.map((t) => `“${t.name}”${t.from && placeOf(t) !== placeOf(tr) ? ` of “${p.nameOf(placeOf(t)!)}”` : ""}`).join(", ")}: not driven</span>}
          {link && power && <span className="fl-label__state">
            <ConnectionMark tone={link.tone} label={link.label} />
            {power.kind === "battery" && <span className="fl-label__power" title={`${power.from ? `Runs on ${power.from}` : "Its own battery"}${power.plugged ? ", on external power" : ""}${power.charge === undefined ? ": charge not known yet" : ""}`}>
              <Icon name={power.plugged ? "battery-charging" : "battery"} size={14} /><BatteryBar charge={power.charge} label={power.from ? `Battery ${power.from}` : "Charge"} /></span>}
            {power.kind === "socket" && <span className="fl-label__power" title="Runs on a socket (no battery set for it in Devices)"><Icon name="plug" size={14} />Socket</span>}
          </span>}
        </div>
        {!tr.from && <div className="fl-label__actions">
          <Popover align="end" trigger={<Button size="sm" variant="quiet" icon="palette" label="Track colour" disabled={p.locked} />}>
            <div className="fl-swatches" role="radiogroup" aria-label="Track colour">
              {Array.from({ length: TRACK_COLORS }, (_, i) => (
                <button key={i} type="button" role="radio" aria-checked={tr.color === i} aria-label={`Colour ${i + 1}`} className={cx("fl-swatch", tr.color === i && "is-on")} style={{ background: `var(--cat-${i + 1})` }}
                  onClick={() => p.onTrack(tr.id, (t) => ({ ...t, color: i }))} />
              ))}
              <button type="button" className="fl-swatch is-none" aria-label="No colour" onClick={() => p.onTrack(tr.id, (t) => { const n = { ...t }; delete n.color; return n; })} />
            </div>
          </Popover>
          <Button size="sm" variant="quiet" icon="trash" label="Delete the track…" disabled={p.locked} onClick={() => p.onRemoveTrack(tr.id)} />
        </div>}
        <span className="fl-resize" onPointerDown={resize} title="Drag to make this track taller or lower" />
      </div>
      <div className={cx("fl-lane", !tr.device && "is-unassigned", p.quiet && `is-${p.quiet}`)} data-track={tr.id} onPointerLeave={() => setHover(null)}>
        {p.group?.links.map((t) => <span key={`link-${t}`} className={cx("fl-link", (p.group!.inner ?? p.group!).last && "is-last")} style={{ left: pos(t) }} />)}
        {global.map((m) => <span key={m.id} className={m.end !== undefined ? "fl-mband" : "fl-mline"} style={{ left: pos(m.at), ...(m.end !== undefined ? { width: len(m.end - m.at) } : {}) }} />)}
        <MarkStrip {...p} markers={(flow.markers ?? []).filter((m) => m.trackId === tr.id)} trackId={tr.id} pos={pos} len={len} timeAt={p.timeAt} gesture={p.gesture} pressKf={p.pressKf} />
        {/* Margins (#426): a band before and after a keyframe that has one; a neighbour inside it is pushed. */}
        {ks.flatMap((k) => [
          k.marginBeforeMs ? <span key={`mb-${k.id}`} className={cx("fl-margin", p.sel.has(keyOf(tr.id, k.id)) && "is-selected")} style={{ left: pos(Math.max(0, k.at - k.marginBeforeMs)), width: len(Math.min(k.at, k.marginBeforeMs)) }} /> : null,
          k.marginAfterMs ? <span key={`ma-${k.id}`} className={cx("fl-margin", p.sel.has(keyOf(tr.id, k.id)) && "is-selected")} style={{ left: pos(k.at), width: len(Math.min(flow.durationMs - k.at, k.marginAfterMs)) }} /> : null,
        ])}
        {/* Fade in (#426): the stretch it keeps free, its curve as the light runs it, and its child keyframes. */}
        {shapes.map((r) => (
          <span key={`run-${r.id}`} className="fl-run" style={{ left: pos(r.from), width: len(Math.max(0, Math.min(flow.durationMs, r.until) - r.from)) }} title={`${r.label}: the light runs it by itself; keyframes stay out of it`}>
            <span className="fl-run__label">{r.label}</span>
          </span>
        ))}
        {shapes.length > 0 && (
          <svg className="fl-graph fl-run-curve" viewBox={`0 0 ${flow.durationMs} 1`} preserveAspectRatio="none" aria-hidden="true">
            {shapes.map((r) => (
              <g key={r.id} style={r.colour ? { "--run-c": r.colour } : undefined}>
                <polygon points={`${r.from},1 ${r.curve.map(([t, y]) => `${t},${y.toFixed(4)}`).join(" ")} ${r.curve[r.curve.length - 1][0]},1`} />
                <polyline points={r.curve.map(([t, y]) => `${t},${y.toFixed(4)}`).join(" ")} vector-effect="non-scaling-stroke" />
              </g>
            ))}
          </svg>
        )}
        {shapes.flatMap((r) => [
          <span key={`cp-${r.id}`} className="fl-child" style={{ left: pos(r.peak), top: yOf(r.level) }} title={`Fade in: ${fmtSeconds(r.peak - r.from)} up to ${Math.round(r.level * 100)} % (drag)`} onPointerDown={(e) => child(e, r, "peak")} />,
          r.holdEnd !== null ? <span key={`ch-${r.id}`} className={cx("fl-child", "is-time", r.holdEnd === r.peak && "is-tight")} style={{ left: pos(r.holdEnd), top: yOf(r.level) }} title={`End of the hold: ${fmtSeconds(r.holdEnd - r.peak)} (drag sideways)`} onPointerDown={(e) => child(e, r, "hold")} /> : null,
          <span key={`co-${r.id}`} className={cx("fl-child", "is-time", r.open && "is-ghost")} style={{ left: pos(r.outEnd), top: yOf(0) }} title={r.open ? "Drag later to fade out" : `End of the fade out: ${fmtSeconds(r.outEnd - (r.holdEnd ?? r.peak))} (drag sideways; back to the hold: stays on)`} onPointerDown={(e) => child(e, r, "out")} />,
        ])}
        {p.view.graph && !camera && (
          <svg className="fl-graph" viewBox={`0 0 ${flow.durationMs} 1`} preserveAspectRatio="none" aria-hidden="true">
            <polyline points={graphPoints(played, flow.durationMs)} vector-effect="non-scaling-stroke" />
          </svg>
        )}
        {!camera && ks.slice(1).map((k, i) => {
          const from = ks[i];
          const on = p.tile?.trackId === tr.id && p.tile.toId === k.id;
          // Stepped or run by the light is a distinction only while native fades are on (off since #426).
          const native = NATIVE_FADES && !!kind?.caps.fade;
          // Out of a Fade in it jumps (#426): a fade would start the effect again every 0.1 s.
          if (sampleTrack(played, from.at).effect?.id === "fade_in") return null;
          return (
            <button key={`gap-${k.id}`} type="button" className={cx("fl-gap", k.fadeIn && "is-fade", k.fadeIn && native && k.fadeStepped && "is-stepped", on && "is-selected")} style={{ left: pos(from.at), width: len(k.at - from.at) }}
              title={k.fadeIn ? `Fade ${fmtSeconds(from.at)}–${fmtSeconds(k.at)} (${CURVE_LABELS[k.fadeIn]})${native ? (k.fadeStepped ? ": in steps every 0.1 s" : ": the light runs it by itself") : ""}` : "Jump here; click to fade instead"}
              disabled={p.locked} onPointerDown={(e) => e.stopPropagation()} onClick={() => p.onTile(tr.id, k.id)}>
              {k.fadeIn ? <span className="fl-gap__label">{CURVE_LABELS[k.fadeIn]}{native && k.fadeStepped ? " · steps" : ""}</span> : <span className="fl-gap__add">+ Fade</span>}
            </button>
          );
        })}
        {ks.map((k) => {
          const key = keyOf(tr.id, k.id);
          const top = (p.view.graph || shapes.some((r) => r.id === k.id)) && !camera ? `calc(var(--g-top) + ${(1 - keyframeLevel(played, k)).toFixed(4)} * var(--g-h))` : undefined;
          const fill = p.view.fill && !camera ? lightColour(sampleTrack(played, k.at)) : null;
          const label = p.view.labels || camera ? shortLabel(tr.model, playedOf(k), !p.view.badges) : "";
          return [
            <button key={k.id} type="button" data-key={key}
              className={cx("fl-kf", k.id === START_KEYFRAME && "is-start", p.sel.has(key) && "is-selected", camera && "is-camera", camera && k.controls?.record === true && "is-rec", k.hue !== undefined && "is-colour", k.effect?.id && "is-effect", fill && "has-fill", p.view.badges && k.power === false && "is-off")}
              style={{ left: pos(k.at), ...(top ? { top } : {}), ...(fill ? { "--kf-fill": fill } : {}) }} title={`${k.id === START_KEYFRAME ? "Start · " : ""}${fmtSeconds(k.at)} · ${shortLabel(tr.model, playedOf(k)) || "sets nothing"}`}
              onPointerDown={(e) => p.pressKf(e, key)} onPointerEnter={() => setHover(key)} />,
            ...(trims(key) ? (["before", "after"] as const).filter((side) => side === "after" || k.id !== START_KEYFRAME).map((side) => {
              const ms = (side === "before" ? k.marginBeforeMs : k.marginAfterMs) ?? 0;
              return (
                <span key={`t-${side}-${k.id}`} className={cx("fl-trim", `is-${side}`, ms === 0 && "is-zero")} style={{ left: pos(side === "before" ? Math.max(0, k.at - ms) : Math.min(flow.durationMs, k.at + ms)), ...(top ? { top } : {}) }}
                  title={`Margin ${side}: ${fmtSeconds(ms)} (drag; to 0 removes it)`} onPointerDown={(e) => trim(e, k, side)} onPointerEnter={() => setHover(key)} />
              );
            }) : []),
            label ? <span key={`l-${k.id}`} className="fl-kf-label" style={{ left: pos(k.at), ...(top ? { top } : {}) }}>{label}</span> : null,
            p.view.badges && k.effect?.id ? <span key={`b-${k.id}`} className="fl-kf-badge" style={{ left: pos(k.at), ...(top ? { top } : {}) }}>{effectName(k.effect.id)}</span> : null,
          ];
        })}
        <span className="fl-playhead" style={{ left: pos(p.playhead) }} />
      </div>
    </div>
  );
}
