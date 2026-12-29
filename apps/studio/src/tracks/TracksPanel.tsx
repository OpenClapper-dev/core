// The tracks of a progression or a timeline (docs/features/timeline.md, "The tracks"): a ruler with the playhead, the
// chapters, and one row per track, the front one on top: its name, hidden or not, locked or not, and its clips as bars with
// their keyframes. Clips are dragged in time and to other tracks, their edges pulled, files dropped where they are to start.
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  AppIcon, autoScroll, Button, clickSelect, colorCss, cx, DropdownMenu, edgeSpeed, Icon, mayDrag, NameEdit, NumberInput, Playhead, Popover, Slider, startDrag, TimeRuler, useDropTargets, useMarquee, useSort, useTimeScrub, viewOf, type DropTarget,
} from "@openclapper/design";
import { allClips, chaptersOf, clipOf, CLIP_MS, endOf, insertClips, KEY_PROPS, keyTimes, lengthOf, moveClips, moveKey, patchClip, trackName, trimClip, type Clip, type KeyProp, type Track, type TracksBody } from "@openclapper/model";
import { count } from "../count";
import { contextMenu, type MenuEntry } from "../hosts";
import { fileSlate } from "../fileKinds";
import { keyFor, tip } from "../shortcuts";
import { useNow, usePlaying, type Clock } from "./clock";
import { barPicture } from "./shown";
import { PlayedTime } from "./StageView";
import { clock as time, onStep, STEP_MS } from "./time";
import { keyId, newClip, type Editor, type KeyRef } from "./useEditor";
import "./tracks.css";

/** The width of the tracks' heads, and the room before 0 s. */
const HEAD = 172, PAD = 12;
const SCALE = { min: 2, max: 400 };
/** How near an edge holds a dragged one, in px. */
const NEAR = 8;
export const PROP_NAMES: Record<KeyProp, string> = { place: "Position", size: "Size", rot: "Rotation", opacity: "Opacity" };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ICONS = { pen: "pencil", line: "line-tool", arrow: "arrow-up-right", rect: "square", ellipse: "circle", text: "text", stencil: "stencil" } as const;

/** The playhead over the tracks; it is drawn again as it runs, the tracks are not. */
function Head({ clock, scale, from, scrub, follow }: { clock: Clock; scale: number; /** Where 0 s is. */ from: number; scrub?: ReturnType<typeof useTimeScrub>; follow?: (x: number) => void }) {
  const now = useNow(clock), left = from + (now / 1000) * scale;
  useEffect(() => { if (clock.playing) follow?.(left); }, [now]);
  return <Playhead left={left} scrub={scrub} />;
}

/** The scale of the tracks, in px a second, and what fits them into their width. */
export function useScale(ed: Editor) {
  const pane = useRef<HTMLDivElement>(null), [scale, setScale] = useState(60);
  const put = (v: number) => setScale(clamp(v, SCALE.min, SCALE.max));
  // In a narrow panel the clips stay wide enough to take hold of, and the tracks scroll.
  const fit = () => { const w = pane.current?.clientWidth; if (w) put(Math.max(260, w - HEAD - 2 * PAD - 60) / Math.max(1, (lengthOf(ed.body) || 6000) / 1000)); };
  useEffect(() => { const el = pane.current; if (el) viewOf(el).requestAnimationFrame(fit); }, [ed.file?.id]);
  return { pane, scale, put, fit };
}
export type Scale = ReturnType<typeof useScale>;

export function TracksPanel({ ed, at }: { ed: Editor; at: Scale }) {
  const { body, doc, clock, readonly, sel, keys, draw, world } = ed, { pane, scale } = at;
  const px = (ms: number) => (ms / 1000) * scale;
  const total = lengthOf(body), rows = body.tracks.map((track, i) => ({ track, i })).reverse();
  const [open, setOpen] = useState<string[]>([]), [naming, setNaming] = useState<string | null>(null);
  const [line, setLine] = useState<{ at: number; track?: string } | null>(null);
  const anchor = useRef<string | null>(null);
  const width = HEAD + PAD + px(total) + Math.max(240, (pane.current?.clientWidth ?? 800) * 0.5);
  const scrub = useTimeScrub(scale, (ms) => ed.seek(ms), PAD);
  const follow = (x: number) => { const p = pane.current; if (p && (x > p.scrollLeft + p.clientWidth - 40 || x < p.scrollLeft + HEAD)) p.scrollLeft = x - HEAD - 60; };
  // The wheel zooms with Ctrl, at the pointer; not passive, or the page would zoom.
  useEffect(() => {
    const p = pane.current; if (!p) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const x = e.clientX - p.getBoundingClientRect().left - HEAD - PAD, was = (p.scrollLeft + x) / scale, to = clamp(scale * Math.exp(-e.deltaY * 0.002), SCALE.min, SCALE.max);
      at.put(to);
      viewOf(p).requestAnimationFrame(() => { p.scrollLeft = was * to - x; });
    };
    p.addEventListener("wheel", wheel, { passive: false });
    return () => p.removeEventListener("wheel", wheel);
  });

  // ---------- Where a drag is ----------
  /** The time under a point of the screen. */
  const timeAt = (x: number) => { const p = pane.current!; return Math.max(0, ((x - p.getBoundingClientRect().left + p.scrollLeft - HEAD - PAD) / scale) * 1000); };
  const lanes = () => [...pane.current!.querySelectorAll<HTMLElement>(".tk-row")];
  /** The track under a height of the screen, by its place from the back; above and below them the first and the last. */
  const trackAt = (y: number) => { const all = lanes(), n = all.findIndex((l) => y < l.getBoundingClientRect().bottom); return body.tracks.length - 1 - (n < 0 ? all.length - 1 : n); };
  /** What holds a dragged edge: the ends of the clips that stay, the playhead and the start. */
  const holds = (b: TracksBody, but: readonly string[]) => [0, onStep(clock.now), ...allClips(b).filter((c) => !but.includes(c.id)).flatMap((c) => [c.at, endOf(c)])];
  /** A time that is dragged: on what is near, unless snapping is off or Ctrl is held; else on a step. */
  const held = (ms: number, to: readonly number[], e: { ctrlKey: boolean; metaKey: boolean }) => {
    if (!draw.snap || e.ctrlKey || e.metaKey) return { ms: onStep(ms), on: false };
    const best = to.reduce((a, b) => (Math.abs(b - ms) < Math.abs(a - ms) ? b : a), Infinity);
    return Math.abs(px(best - ms)) <= NEAR ? { ms: best, on: true } : { ms: onStep(ms), on: false };
  };
  /** A drag on the tracks as one step of the history: `move` gets how far the pointer went in time, also when the pane scrolls under it. */
  const drag = (e: PointerEvent, d: { cursor?: "grabbing" | "col"; slop?: number; move: (by: number, m: PointerEvent) => void; tap?: () => void }) => {
    const p = pane.current!, x0 = e.clientX, s0 = p.scrollLeft;
    let last = e, stop = () => {};
    const go = () => d.move(((last.clientX - x0 + p.scrollLeft - s0) / scale) * 1000, last);
    startDrag(e, {
      cursor: d.cursor ?? "grabbing", slop: d.slop, tap: d.tap,
      start: () => {
        doc.steps.begin(); clock.pause();
        stop = autoScroll(viewOf(p), () => { const r = p.getBoundingClientRect(), x = edgeSpeed(last.clientX, r.left + HEAD, r.right), y = edgeSpeed(last.clientY, r.top + 40, r.bottom); return x || y ? [{ el: p, x, y }] : []; }, go);
      },
      move: (m) => { last = m; go(); }, keys: (m) => { last = m; go(); },
      drop: () => doc.steps.end(), cancel: () => doc.steps.cancel(), end: () => { stop(); setLine(null); },
    });
  };

  // ---------- Clips ----------
  const pressClip = (c: Clip, row: number) => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    if (!mayDrag(e)) return;
    const more = e.shiftKey || e.ctrlKey || e.metaKey, had = sel.includes(c.id), next = had && !more ? sel : clickSelect(body.tracks[row].clips.map((x) => x.id), sel, anchor.current, c.id, e);
    ed.select(next); if (!e.shiftKey) anchor.current = c.id;
    // To see and change what was clicked, the playhead has to be in it.
    const tap = () => { if (had && !more && sel.length > 1) ed.select([c.id]); if (!more && !clock.playing && (clock.now < c.at || clock.now > endOf(c))) ed.seek(c.at); };
    const ids = ed.free(next);
    if (readonly || !ids.includes(c.id)) { startDrag(e, { start: () => false, move: () => {}, tap }); return; }
    const from = doc.now(), hold = holds(from, ids), names = new Map(ids.map((x) => [x, newClip()]));
    let was = false;
    drag(e, {
      tap,
      move: (by, m) => {
        const start = held(c.at + by, hold, m), end = held(endOf(c) + by, hold, m), dt = start.on || !end.on ? start.ms - c.at : end.ms - endOf(c), up = trackAt(m.clientY) - row;
        setLine(start.on ? { at: start.ms } : end.on ? { at: end.ms } : null);
        // Alt copies, also when it is pressed on the way.
        const copying = m.altKey;
        doc.change(() => (copying ? copied(from, names, dt, up) : moveClips(from, ids, dt, up, ed.together)));
        if (copying !== was) { was = copying; ed.select(copying ? [...names.values()] : ids); }
      },
    });
  };
  /** Copies of clips, as far away as the pointer went; the clips themselves stay. */
  const copied = (b: TracksBody, names: ReadonlyMap<string, string>, by: number, up: number) => {
    let out = b;
    b.tracks.forEach((t, i) => { const block = t.clips.filter((c) => names.has(c.id)).map((c) => ({ ...c, id: names.get(c.id)! })), to = clamp(i + up, 0, b.tracks.length - 1); if (block.length && !b.tracks[to].locked) out = insertClips(out, to, block, Math.max(0, block[0].at + by), ed.together); });
    return out;
  };
  const pullEdge = (c: Clip, edge: "start" | "end") => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || readonly) return;
    e.stopPropagation();
    if (!sel.includes(c.id)) ed.select([c.id]);
    const from = doc.now(), hold = holds(from, [c.id]), was = edge === "start" ? c.at : endOf(c), plays = ed.plays(c);
    drag(e, { cursor: "col", slop: 0, move: (by, m) => { const to = held(was + by, hold, m); setLine(to.on ? { at: to.ms } : null); doc.change(() => trimClip(from, c.id, edge, to.ms, ed.together, plays)); } });
  };
  /** Keyframes dragged in time, inside their clips. */
  const pressKeys = (c: Clip, mine: KeyRef[]) => (e: JSX.TargetedPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const chosen = new Set(keys.map(keyId)), had = mine.every((k) => chosen.has(keyId(k))), more = e.shiftKey || e.ctrlKey || e.metaKey;
    const list = more ? (had ? keys.filter((k) => !mine.some((m) => keyId(m) === keyId(k))) : [...keys, ...mine]) : had ? keys : mine, at0 = c.at + mine[0].at;
    ed.selectKeys(list);
    const tap = () => { if (!more) { ed.selectKeys(mine); ed.seek(at0); } };
    if (readonly || !ed.free([c.id]).length) { startDrag(e, { start: () => false, move: () => {}, tap }); return; }
    const from = doc.now(), hold = holds(from, []);
    drag(e, {
      tap, cursor: "col",
      move: (by, m) => {
        const to = held(at0 + by, hold, m), dt = to.ms - at0, now: KeyRef[] = [];
        setLine(to.on ? { at: to.ms } : null);
        // In the order in which none runs into the next one that moves too.
        const inOrder = [...list].sort((a, b) => (dt > 0 ? b.at - a.at : a.at - b.at));
        doc.change(() => inOrder.reduce((b, k) => { const own = clipOf(b, k.clip); if (!own) return b; const n = clamp(k.at + dt, 0, own.ms); now.push({ ...k, at: n }); return patchClip(b, k.clip, (x) => moveKey(x, k.prop, k.at, n)); }, from));
        ed.selectKeys(now);
      },
    });
  };
  const keyMenu = (list: KeyRef[]) => (e: MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const mine = list.every((k) => keys.some((x) => keyId(x) === keyId(k))) ? keys : list;
    ed.selectKeys(mine);
    contextMenu(e, [
      { id: "smooth", label: "Smooth", disabled: readonly, run: () => ed.setHold(mine, false) }, { id: "hold", label: "Hold", disabled: readonly, run: () => ed.setHold(mine, true) }, { separator: true },
      { id: "remove", label: mine.length > 1 ? `Delete ${mine.length} keyframes` : "Delete the keyframe", icon: "trash", kbd: keyFor("tracks", "remove"), danger: true, disabled: readonly, run: () => ed.removeKeys(mine) },
    ]);
  };
  const clipMenu = (c: Clip) => (e: MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (!sel.includes(c.id)) ed.select([c.id]);
    const no = readonly || !ed.free([c.id]).length, first = sel.length > 1 && sel.includes(c.id) ? [] : ed.fileEntries(c, no);
    contextMenu(e, [
      ...first, first.length > 0 && { separator: true },
      { id: "split", label: "Split at the playhead", icon: "scissors", kbd: keyFor("tracks", "split"), disabled: no, run: ed.split },
      { id: "cut", label: "Cut", kbd: keyFor("tracks", "cut"), disabled: no, run: () => ed.copy(true) }, { id: "copy", label: "Copy", icon: "copy", kbd: keyFor("tracks", "copy"), run: () => ed.copy(false) },
      { id: "dup", label: "Duplicate", kbd: keyFor("tracks", "duplicate"), disabled: no, run: ed.duplicate },
      ed.kind === "timeline" && { id: "chapter", label: c.chapter ? "No chapter starts here" : "Start a chapter here", icon: "bookmark", kbd: keyFor("tracks", "chapter"), disabled: no, run: () => { ed.chapter(); } },
      { separator: true },
      { id: "remove", label: sel.length > 1 && sel.includes(c.id) ? `Delete ${sel.length} clips` : "Delete", icon: "trash", kbd: keyFor("tracks", "remove"), danger: true, disabled: no, run: () => ed.remove() },
    ] as MenuEntry[]);
  };
  const laneMenu = (i: number) => (e: MouseEvent) => {
    if ((e.target as Element).closest(".tk-clip, .tk-head")) return;
    e.preventDefault();
    const to = { track: i, at: onStep(timeAt(e.clientX)) }, no = readonly || !!body.tracks[i].locked;
    contextMenu(e, [
      { id: "paste", label: "Paste here", icon: "clipboard", kbd: keyFor("tracks", "paste"), disabled: no || !ed.canPaste, run: () => ed.paste(to) },
      ed.kind === "timeline" && { id: "placeholder", label: "Placeholder here", icon: "hourglass", disabled: no, run: () => ed.addPlaceholder(to) },
      { id: "all", label: "Select all", kbd: keyFor("tracks", "all"), run: () => ed.select(allClips(body).map((c) => c.id)) },
    ] as MenuEntry[]);
  };
  const marquee = useMarquee({ items: ".tk-clip", attr: "data-clip", selected: sel, onSelect: ed.select });

  // ---------- Files dropped on a track ----------
  const drops = useDropTargets();
  /** Where they would start: over a placeholder one file goes into it. */
  const spot = (i: number, n: number, e: PointerEvent) => {
    const b = doc.now(), ms = held(timeAt(e.clientX), holds(b, []), e).ms, over = b.tracks[i].clips.find((c) => c.at <= ms && endOf(c) > ms);
    if (over?.kind === "placeholder" && n === 1) return { at: over.at, into: over.id };
    return { at: over && ed.together ? (ms < over.at + over.ms / 2 ? over.at : endOf(over)) : ms, into: null };
  };
  const onto = (t: Track, i: number): DropTarget => ({
    takes: (d, _mode, e) => { const n = t.locked ? 0 : ed.pictures(d).length; return !n ? null : spot(i, n, e).into ? "Fill the placeholder" : `Place on ${t.name}`; },
    onOver: (d, e) => setLine(e ? { at: spot(i, ed.pictures(d).length, e).at, track: t.id } : null),
    onDrop: (d, e) => { const ids = ed.pictures(d), to = spot(i, ids.length, e); setLine(null); if (to.into) ed.showIn(to.into, ids[0]); else ed.insertFiles(ids, { track: i, at: to.at }); },
  });

  // ---------- Tracks ----------
  const setTrack = (i: number, fn: (t: Track) => Track) => doc.command((b) => ({ ...b, tracks: b.tracks.map((t, k) => (k === i ? fn(t) : t)) }));
  const flag = (i: number, k: "hidden" | "locked") => setTrack(i, (t) => { const { [k]: had, ...rest } = t; return had ? rest : { ...t, [k]: true as const }; });
  const reorder = useSort("y", (from, to) => doc.command((b) => { const list = [...b.tracks].reverse(), [x] = list.splice(from, 1); list.splice(to, 0, x); return { ...b, tracks: list.reverse() }; }));
  const trackMenu = (t: Track, i: number) => (a: string) => {
    if (a === "rename") setNaming(t.id);
    else if (a === "above" || a === "below") ed.addTrackAt(a === "above" ? i + 1 : i);
    else if (a === "keys") setOpen(open.includes(t.id) ? open.filter((x) => x !== t.id) : [...open, t.id]);
    else if (a === "delete") doc.command((b) => ({ ...b, tracks: b.tracks.filter((x) => x.id !== t.id) }));
  };
  const head = (t: Track, i: number, n: number) => (
    <div className={cx("tk-head", ed.inUse(body) === i && "is-current")} data-no-marquee onPointerDown={readonly || naming === t.id ? undefined : reorder.start(n)} onClick={() => ed.setCurrent(t.id)} onDblClick={() => { if (!readonly) setNaming(t.id); }}>
      <button type="button" data-nodrag className="tk-head__twist" aria-label={open.includes(t.id) ? "Hide the keyframes by property" : "Show the keyframes by property"} aria-expanded={open.includes(t.id)} onClick={(e) => { e.stopPropagation(); trackMenu(t, i)("keys"); }}><Icon name={open.includes(t.id) ? "chevron-down" : "chevron-right"} size={12} /></button>
      <span className="tk-head__name" title={t.name}>{naming === t.id ? <NameEdit name={t.name} aria-label="Name of the track" check={(v) => (v.length > 80 ? "At most 80 characters" : null)} onSave={(name) => setTrack(i, (x) => ({ ...x, name }))} onDone={() => setNaming(null)} /> : t.name}</span>
      <span data-nodrag className="tk-head__acts" inert={readonly || undefined}>
        <Button size="sm" variant="quiet" icon={t.hidden ? "eye-off" : "eye"} selected={!!t.hidden} label={t.hidden ? `Show ${t.name}` : `Hide ${t.name}`} onClick={(e) => { e.stopPropagation(); flag(i, "hidden"); }} />
        <Button size="sm" variant="quiet" icon={t.locked ? "lock" : "unlock"} selected={!!t.locked} label={t.locked ? `Unlock ${t.name}` : `Lock ${t.name}`} onClick={(e) => { e.stopPropagation(); flag(i, "locked"); }} />
        <DropdownMenu size="sm" variant="quiet" icon="more-vertical" items={[
          { id: "rename", label: "Rename", icon: "edit" }, { id: "above", label: "New track in front", icon: "plus" }, { id: "below", label: "New track behind", icon: "plus" }, { separator: true },
          { id: "delete", label: t.clips.length ? `Delete with ${count(t.clips.length, "clip")}` : "Delete", icon: "trash", danger: true, disabled: body.tracks.length < 2 || !!t.locked },
        ]} onSelect={trackMenu(t, i)} />
      </span>
    </div>
  );

  const picked = new Set(keys.map(keyId));
  const mark = (c: Clip, ms: number, prop?: KeyProp) => {
    const list = ed.keysAt(c, ms, prop), held_ = list.every((k) => (c.keys![k.prop] as { at: number; hold?: true }[]).find((x) => x.at === ms)?.hold);
    return <i key={`${c.id}${prop ?? ""}${ms}`} className={cx("tk-key", held_ && "is-hold", list.some((k) => picked.has(keyId(k))) && "is-current")} title={`${list.map((k) => PROP_NAMES[k.prop]).join(", ")} at ${time(c.at + ms)}`} data-no-marquee data-key={ms}
      style={{ left: prop ? px(ms) : clamp(px(ms), Math.min(7, px(c.ms) / 2), Math.max(px(c.ms) - 7, px(c.ms) / 2)) }} onPointerDown={pressKeys(c, list)} onContextMenu={keyMenu(list)} />;
  };
  const bar = (c: Clip, i: number) => {
    const s = ed.shown(c), art = barPicture(c, s, world), w = Math.max(3, px(c.ms)), t = body.tracks[i], icon = c.kind === "drawn" ? ICONS[c.drawn!.kind as keyof typeof ICONS] : c.kind === "placeholder" ? "hourglass" : "warning";
    const label = c.kind === "drawn" ? (c.drawn!.kind === "text" ? c.drawn!.text : "") || c.name || "Object" : s.label;
    return (
      <div key={c.id} data-clip={c.id} className={cx("tk-clip", `tk-clip--${c.kind}`, sel.includes(c.id) && "is-current", s.none === "missing" && "is-missing", t.hidden && "is-hidden")} style={{ left: PAD + px(c.at), width: w }}
        title={`${label} · ${time(c.ms)}`} onPointerDown={pressClip(c, i)} onContextMenu={clipMenu(c)} onDblClick={() => ed.openClip(c)}>
        <span className="tk-clip__face">
          {art && w > 34 ? <img className={cx(s.clear && "is-clear")} src={art} alt="" draggable={false} loading="lazy" /> : w > 20 && (s.file ? <AppIcon {...fileSlate(s.file)} size={16} /> : <Icon name={icon} size={14} />)}
          {w > 60 && <span className="tk-clip__text"><b>{label}</b><small className="oc-num">{time(c.ms)}{s.plays && s.plays.ms < (c.from ?? 0) + c.ms - 1 ? " · its last picture stays" : ""}</small></span>}
        </span>
        <span className="tk-clip__keys">{keyTimes(c).map((ms) => mark(c, ms))}</span>
        {!readonly && !t.locked && w >= 16 && <><i className="tk-edge tk-edge--start" data-no-marquee onPointerDown={pullEdge(c, "start")} /><i className="tk-edge tk-edge--end" data-no-marquee onPointerDown={pullEdge(c, "end")} /></>}
      </div>
    );
  };
  const chapters = chaptersOf(body);
  return (
    <div ref={pane} className="tk" onPointerDownCapture={() => { ed.area.current = "tracks"; }} onPointerDown={marquee.onPointerDown}>
      <div className="tk-inner" style={{ width }}>
        <div className="tk-top">
          <div className="tk-corner" data-no-marquee><Button size="sm" variant="quiet" icon="plus" disabled={readonly} title={`Adds “${trackName(body)}” in front`} onClick={() => ed.addTrackAt(body.tracks.length)}>Track</Button></div>
          <div className="tk-times" data-no-marquee>
            <TimeRuler scale={scale} seconds={(width - HEAD - PAD) / scale} pad={PAD} scrub={scrub} />
            <Head clock={clock} scale={scale} from={PAD} scrub={scrub} />
            {ed.kind === "timeline" && chapters.length > 0 && <div className="tk-chapters">{chapters.map((c) => <button type="button" key={c.clip} style={{ left: PAD + px(c.at), width: px(c.ms), "--c": colorCss(c.color) }} title={`Chapter “${c.title}”`} onClick={() => { ed.select([c.clip]); ed.seek(c.at); }}><Icon name="bookmark" size={10} />{c.title}</button>)}</div>}
          </div>
        </div>
        <div className="tk-rows">
          {rows.map(({ track: t, i }, n) => (
            <div key={t.id} data-sort data-track={t.id} className={cx("tk-row", t.locked && "is-locked")} style={reorder.style(n)} onContextMenu={laneMenu(i)} {...drops.target(t.id, onto(t, i))}>
              <div className="tk-line">
                {head(t, i, n)}
                <div className={cx("tk-lane", drops.over === t.id && "is-drop")}>
                  {t.clips.map((c) => bar(c, i))}
                  {!total && n === rows.length - 1 && <p className="tk-hint">{ed.kind === "timeline" ? "Drag photos, sketches, compositions and shots here." : "Drag photos, sketches and compositions here."}</p>}
                </div>
              </div>
              {open.includes(t.id) && KEY_PROPS.map((p) => (
                <div key={p} className="tk-line tk-line--keys"><div className="tk-head tk-head--key" data-no-marquee>{PROP_NAMES[p]}</div><div className="tk-lane">{t.clips.filter((c) => c.keys?.[p]).map((c) => <span key={c.id} className="tk-keyspan" style={{ left: PAD + px(c.at), width: px(c.ms) }}>{keyTimes(c, p).map((ms) => mark(c, ms, p))}</span>)}</div></div>
              ))}
            </div>
          ))}
          {reorder.ghost((n) => <div className="tk-head is-current">{rows[n].track.name}</div>)}
        </div>
        {line && <i className={cx("tk-snap", line.track && "is-drop")} style={{ left: HEAD + PAD + px(line.at) }} />}
        <Head clock={clock} scale={scale} from={HEAD + PAD} follow={follow} />
      </div>
      {marquee.band}
    </div>
  );
}

/** The panel's own row: play, the time, what is done at the playhead, how it behaves, the scale. */
export function TracksBar({ ed, at }: { ed: Editor; at: Scale }) {
  const { clock, readonly, draw } = ed, on = usePlaying(clock), empty = !lengthOf(ed.body), { loop } = ed;
  // In a narrow place (the Files panel open beside it) the words go, so there is room for the tracks.
  return (
    <div className="tk-barbox"><div className="tk-bar">
      <Button size="sm" variant="quiet" icon="skip-back" label={tip("To the start", "tracks", "start")} disabled={empty} onClick={() => ed.seek(0)} />
      <Button size="sm" variant="primary" icon={on ? "pause" : "play"} label={tip(on ? "Pause" : "Play", "tracks", "play")} disabled={empty} onClick={() => clock.toggle()} />
      <Button size="sm" variant="quiet" icon="repeat" selected={loop} aria-pressed={loop} label="Loop" onClick={() => ed.setLoop(!loop)} />
      <PlayedTime clock={clock} />
      <span className="tk-bar__sep" />
      <Button size="sm" variant="quiet" icon="scissors" label={tip("Split at the playhead", "tracks", "split")} disabled={readonly || empty} onClick={ed.split} />
      <Button size="sm" variant="quiet" icon="trash" label={tip(ed.keys.length ? "Delete the keyframes" : "Delete", "tracks", "remove")} disabled={readonly || (!ed.keys.length && !ed.free(ed.sel).length)} onClick={() => (ed.keys.length ? ed.removeKeys() : ed.remove())} />
      {ed.kind === "timeline" && <>
        <Button size="sm" variant="quiet" icon="hourglass" label={tip("Placeholder", "tracks", "placeholder")} disabled={readonly} onClick={() => ed.addPlaceholder()} />
        <Button size="sm" variant="quiet" icon="bookmark" label={tip("Chapter", "tracks", "chapter")} selected={!!ed.one?.chapter} disabled={readonly || !ed.one} onClick={() => ed.chapter()} />
      </>}
      <span className="tk-bar__sep" />
      <Button size="sm" variant="quiet" icon="link" selected={ed.together} aria-pressed={ed.together} title="Keep together. On: clips that touch stay a sequence. Moving, pulling or deleting one takes the ones after it along" aria-label="Keep together" onClick={() => ed.setTogether(!ed.together)}><span className="tk-word">Keep together</span></Button>
      <Button size="sm" variant="quiet" icon="crosshair" selected={draw.snap} aria-pressed={draw.snap} title={`Snap. ${keyFor("tracks", "noSnap")} held: off`} aria-label="Snap" onClick={() => draw.setSnap(!draw.snap)}><span className="tk-word">Snap</span></Button>
      <span className="tk-bar__grow" />
      <Popover align="end" trigger={<Button size="sm" variant="quiet" icon="clock" iconAfter="chevron-down" title="How long new clips last"><span className="tk-word tk-word--less">New clips</span> {time(ed.ms)}</Button>}>
        <span className="sh-bar">For your account <NumberInput size="sm" commitOnBlur aria-label="Length of new clips" value={ed.ms / 1000} unit="s" min={STEP_MS / 1000} max={CLIP_MS.max / 1000} step={0.5} style={{ width: 96 }} onChange={(v) => ed.setMs(v * 1000)} /></span>
      </Popover>
      <Button size="sm" variant="quiet" icon="arrows-horizontal" label="Fit everything into the width" onClick={at.fit} />
      <span className="tk-bar__zoom" title={tip("Zoom", "tracks", "zoom")}><Icon name="zoom-out" size={12} /><Slider aria-label="Zoom of the tracks" min={0} max={100} step={1} value={Math.round((100 * Math.log(at.scale / SCALE.min)) / Math.log(SCALE.max / SCALE.min))} onChange={(v) => at.put(SCALE.min * (SCALE.max / SCALE.min) ** (v / 100))} /><Icon name="zoom-in" size={12} /></span>
    </div></div>
  );
}
