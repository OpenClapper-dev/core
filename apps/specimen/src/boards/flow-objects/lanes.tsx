// The lanes of the flow-objects board (#616, #631): the Studio's lanes rebuilt, since the real ones
// (`@studio/ext/flows/lanes`) know neither an object's group nor solo. They are drawn with the Studio's own classes
// (`fl-`, flows.css) and the flow model's rules for what a track plays, so a lane looks as it does today; what is new
// has the board's prefix (`fob-`). Keyframes are shown, not edited: the board is about the tracks, not the programming.
import { AppIcon, Badge, Button, ConnectionMark, Icon, Popover, Select, cx, type IconName } from "@openclapper/design";
import { fmtSeconds, graphPoints, keyframeLevel, lightColour, playedKeyframes, sampleTrack, START_KEYFRAME, TRACK_COLORS, type Keyframe } from "@openclapper/ext-flows";
import { count, DEVICES, deviceName, MODEL_NAMES, type FlowObject, type Kept, type PTrack } from "./data";

/** A flow object's icon: a file of the Flows app. */
export const OBJECT_SLATE = { kind: "file", glyph: "light-fixture", color: 11 } as const;
/** What the lanes and the flow's window call a thing placed whole on the stage, and its icon: a flow object here, a composition on the compositions board. */
export interface Words { one: string; many: string; Many: string; the: string; slate: { kind: "file"; glyph: IconName; color: number } }
export const OBJECT_WORDS: Words = { one: "flow object", many: "flow objects", Many: "Flow objects", the: "the object", slate: OBJECT_SLATE };
export const FLOW_SLATE = { kind: "file", glyph: "bulb", color: 11 } as const;

export interface LanesProps {
  tracks: PTrack[]; durationMs: number; playhead: number; onSeek: (t: number) => void;
  /** The placed objects, in the order they were placed: one without lights has a group too. */
  placed: FlowObject[];
  solo: string[]; folded: string[];
  /** Tracks whose device another track of the flow drives, with that track's name. */
  waits: Map<string, string>;
  /** What a waiting track says, from its device and the other track; and the words for what is placed. */
  waitsSays?: (device: string, other: string) => string; words?: Words;
  /** Tracks the flow has nothing for yet: lights the object got after the flow was made. */
  fresh: string[];
  /** Mute and Solo as letters beside the name (A), or as icons in the label's column (B). */
  buttons: "letters" | "icons";
  /** The object's head has a Mute for all its tracks. */
  groupMute: boolean;
  kept: Kept[];
  /** What the lanes show of a removed light's keyframes: a line that opens (A), nothing (B), its track greyed (C). */
  keptAs: "line" | "none" | "ghost";
  keptOpen: string[]; onKeptOpen: (obj: string) => void; onForget: (k: Kept) => void;
  /** The track whose label is selected, and the object selected on the stage. */
  picked: string | null; marked: string | null;
  graph: boolean;
  onPick: (track: string) => void; onPickObject: (obj: string) => void; onOpen: (obj: string) => void;
  onMute: (tracks: string[], muted: boolean) => void; onSolo: (track: string) => void; onFold: (obj: string) => void;
  onTrack: (track: string, fn: (t: PTrack) => PTrack) => void; onRemoveTrack: (track: string) => void;
}

const colourOf = (c: number | undefined) => (c !== undefined ? { "--track-c": `var(--cat-${c + 1})` } : {});
const sorted = (ks: readonly Keyframe[]) => [...ks].sort((a, b) => a.at - b.at);

/** Mute and Solo of one track. */
function MuteSolo({ tr, solo, as, onMute, onSolo }: { tr: PTrack; solo: boolean; as: "letters" | "icons"; onMute: () => void; onSolo: () => void }) {
  const mute = tr.muted ? "Unmute" : "Mute: left out of playback and Live, its device is free for another track";
  if (as === "icons") return <>
    <Button size="sm" variant={tr.muted ? "secondary" : "quiet"} selected={!!tr.muted} icon="bulb" label={mute} aria-pressed={!!tr.muted} onClick={onMute} />
    <Button size="sm" variant={solo ? "secondary" : "quiet"} selected={solo} icon="focus" label={solo ? "Solo off" : "Solo"} aria-pressed={solo} onClick={onSolo} />
  </>;
  return (
    <span className="fob-ms" role="group" aria-label={`Mute and solo ${tr.name}`}>
      <button type="button" className="fob-ms__b is-mute" aria-pressed={!!tr.muted} aria-label={tr.muted ? "Unmute" : "Mute"} title={mute} onClick={onMute}>M</button>
      <button type="button" className="fob-ms__b is-solo" aria-pressed={solo} aria-label={solo ? "Solo off" : "Solo"} title={solo ? "Solo off" : "Solo"} onClick={onSolo}>S</button>
    </span>
  );
}

/** A track's keyframes, fades and intensity as the Studio's lane draws them. `ghost`: of a light that is gone. */
export function LaneArt({ keyframes, durationMs, playhead, graph, ghost }: { keyframes: Keyframe[]; durationMs: number; playhead: number; graph: boolean; ghost?: boolean }) {
  const pct = (t: number) => `${(t / durationMs) * 100}%`;
  const ks = sorted(keyframes), played = sorted(playedKeyframes({ keyframes }));
  return <>
    {graph && <svg className="fl-graph" viewBox={`0 0 ${durationMs} 1`} preserveAspectRatio="none" aria-hidden="true"><polyline points={graphPoints(played, durationMs)} vector-effect="non-scaling-stroke" /></svg>}
    {ks.slice(1).map((k, i) => (k.fadeIn ? <span key={`g${k.id}`} className="fl-gap is-fade" style={{ left: pct(ks[i].at), width: pct(k.at - ks[i].at) }}><span className="fl-gap__label">Linear</span></span> : null))}
    {ks.map((k) => {
      const fill = ghost ? null : lightColour(sampleTrack(played, k.at)), off = sampleTrack(played, k.at).power === false;
      const top = graph ? `calc(var(--g-top) + ${(1 - keyframeLevel(played, k)).toFixed(4)} * var(--g-h))` : undefined;
      return <span key={k.id} className={cx("fl-kf", k.id === START_KEYFRAME && "is-start", fill && !off && "has-fill", off && "is-off")} title={fmtSeconds(k.at)}
        style={{ left: pct(k.at), ...(top ? { top } : {}), ...(fill ? { "--kf-fill": fill } : {}) }} />;
    })}
    <span className="fl-playhead" style={{ left: pct(playhead) }} />
  </>;
}

export function Lanes(p: LanesProps) {
  const { tracks, durationMs } = p, soloOn = p.solo.length > 0, w = p.words ?? OBJECT_WORDS;
  const pct = (t: number) => `${(t / durationMs) * 100}%`;
  const step = durationMs <= 30_000 ? 2500 : 5000;
  const seek = (e: PointerEvent) => {
    const el = e.currentTarget as HTMLElement, at = (x: number) => { const r = el.getBoundingClientRect(); return Math.min(durationMs, Math.max(0, Math.round((((x - r.left) / r.width) * durationMs) / 500) * 500)); };
    const move = (ev: PointerEvent) => p.onSeek(at(ev.clientX)), end = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", end); };
    el.setPointerCapture(e.pointerId); p.onSeek(at(e.clientX));
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", end);
  };

  const row = (tr: PTrack, last: boolean) => {
    const own = !tr.obj, solo = p.solo.includes(tr.id), dark = soloOn && !solo && !tr.muted, waits = p.waits.get(tr.id), fresh = p.fresh.includes(tr.id);
    const taken = new Set(tracks.filter((t) => t.id !== tr.id && t.device && !t.obj).map((t) => t.device!));
    const ms = <MuteSolo tr={tr} solo={solo} as={p.buttons} onMute={() => p.onMute([tr.id], !tr.muted)} onSolo={() => p.onSolo(tr.id)} />;
    return (
      <div key={tr.id} className="fl-row" data-row={tr.id} style={{ minHeight: p.graph ? 96 : 58, ...colourOf(tr.color) }}>
        <div className={cx("fl-label has-colour fob-label", tr.obj && "in-group", p.picked === tr.id && "is-marked", solo && "is-solo")}
          onClick={(e) => { if (!(e.target as Element).closest("button, input, .oc-select, .oc-selectbox, .oc-popover")) p.onPick(tr.id); }}>
          {tr.obj && <span className={cx("fl-bracket", last && "is-last")} aria-hidden="true" />}
          {own && <span className="fl-label__grip" title="Drag to reorder the tracks"><Icon name="grip" size={14} /></span>}
          <div className="fl-label__text">
            <div className="fl-label__top">
              {own ? <input className="fl-name" aria-label="Track name" maxLength={60} value={tr.name} onInput={(e) => p.onTrack(tr.id, (t) => ({ ...t, name: e.currentTarget.value }))} /> : <b className="fob-name">{tr.name}</b>}
              {fresh && <Badge tone="accent">New</Badge>}
              {p.buttons === "letters" && ms}
            </div>
            {own
              ? <Select size="sm" aria-label={`Device for ${tr.name}`} value={tr.device ?? ""} onChange={(id: string) => p.onTrack(tr.id, (t) => ({ ...t, device: id || null }))}
                  options={[{ value: "", label: `No ${MODEL_NAMES[tr.model].split(" ").pop()} assigned` }, ...DEVICES.filter((d) => d.model === tr.model && !taken.has(d.id)).map((d) => ({ value: d.id, label: d.name }))]} />
              : <span className="fob-sub">{tr.device ? <><ConnectionMark tone={tr.muted ? "off" : "ok"} label={deviceName(tr.device) ?? "Device gone"} /><span>{MODEL_NAMES[tr.model]}</span></> : <><Icon name="ban" size={12} />No device: set in {w.the}</>}</span>}
            {waits && <span className="fob-warn"><Icon name="warning" size={12} />{p.waitsSays ? p.waitsSays(deviceName(tr.device) ?? "", waits) : <>{deviceName(tr.device)} is driven by “{waits}”</>}</span>}
            {fresh && !waits && <span className="fob-sub">No keyframes yet: off</span>}
          </div>
          {(p.buttons === "icons" || own) && <div className="fl-label__actions">
            {p.buttons === "icons" && ms}
            {own && <>
              <Popover align="end" trigger={<Button size="sm" variant="quiet" icon="palette" label="Track colour" />}>
                <div className="fl-swatches" role="radiogroup" aria-label="Track colour">{Array.from({ length: TRACK_COLORS }, (_, i) => <button key={i} type="button" role="radio" aria-checked={tr.color === i} aria-label={`Colour ${i + 1}`} className={cx("fl-swatch", tr.color === i && "is-on")} style={{ background: `var(--cat-${i + 1})` }} onClick={() => p.onTrack(tr.id, (t) => ({ ...t, color: i }))} />)}</div>
              </Popover>
              <Button size="sm" variant="quiet" icon="trash" label="Delete the track…" onClick={() => p.onRemoveTrack(tr.id)} />
            </>}
          </div>}
        </div>
        <div className={cx("fl-lane", !tr.device && "is-unassigned", tr.muted && "is-muted", dark && "fob-dark", waits && !tr.muted && "fob-waits")}>
          <LaneArt keyframes={tr.keyframes} durationMs={durationMs} playhead={p.playhead} graph={p.graph} />
        </div>
      </div>
    );
  };

  const group = (o: FlowObject) => {
    const mine = tracks.filter((t) => t.obj === o.id), kept = p.kept.filter((k) => k.obj === o.id), folded = p.folded.includes(o.id);
    const muted = mine.filter((t) => t.muted).length, all = mine.length > 0 && muted === mine.length;
    const keptShown = kept.length > 0 && (p.keptAs === "ghost" || (p.keptAs === "line" && p.keptOpen.includes(o.id)));
    const tail = !folded && kept.length > 0 && p.keptAs !== "none";
    const says = [mine.length ? count(mine.length, "light") : "", muted ? `${muted} muted` : "", mine.some((t) => p.solo.includes(t.id)) ? `${mine.filter((t) => p.solo.includes(t.id)).length} soloed` : ""].filter(Boolean).join(" · ");
    return [
      <div key={`h-${o.id}`} className={cx("fl-row fl-row--group fob-head", p.marked === o.id && "is-marked")} data-row={`h-${o.id}`}>
        <div className="fl-label fl-group-head">
          <span className={cx("fl-bracket is-head", (folded || (!mine.length && !tail)) && "fob-bracket--alone")} aria-hidden="true" />
          <button type="button" className="fob-fold" aria-expanded={!folded} aria-label={folded ? `Show the tracks of ${o.name}` : `Fold ${o.name}`} title={folded ? "Show its tracks" : "Fold"} onClick={() => p.onFold(o.id)}><Icon name={folded ? "chevron-right" : "chevron-down"} size={14} /></button>
          <AppIcon {...w.slate} size={18} />
          <button type="button" className="fob-head__name" title="Select it on the stage" onClick={() => p.onPickObject(o.id)} onDblClick={() => p.onOpen(o.id)}>{o.name}</button>
          {p.groupMute && mine.length > 0 && (p.buttons === "letters"
            ? <span className="fob-ms"><button type="button" className={cx("fob-ms__b is-mute", muted > 0 && !all && "is-some")} aria-pressed={all ? true : muted ? "mixed" : false} aria-label={all ? `Unmute all of ${o.name}` : `Mute all of ${o.name}`} title={all ? "Unmute all its tracks" : "Mute all its tracks"} onClick={() => p.onMute(mine.map((t) => t.id), !all)}>M</button></span>
            : <Button size="sm" variant={all ? "secondary" : "quiet"} selected={all} icon="bulb" label={all ? "Unmute all its tracks" : "Mute all its tracks"} aria-pressed={all} onClick={() => p.onMute(mine.map((t) => t.id), !all)} />)}
        </div>
        <div className="fl-group-lane fob-head__lane">
          {says && <span className="fob-head__says">{says}</span>}
          {folded && mine.flatMap((t) => t.keyframes.filter((k) => k.at > 0).map((k) => <i key={`${t.id}${k.id}`} className="fob-tick" style={{ left: pct(k.at), ...colourOf(t.color) }} />))}
          {folded && <span className="fl-playhead" style={{ left: pct(p.playhead) }} />}
        </div>
      </div>,
      ...(folded ? [] : mine.map((t, i) => row(t, i === mine.length - 1 && !tail))),
      !folded && !mine.length && !tail && <div key={`e-${o.id}`} className="fl-row fob-none"><div className="fl-label in-group"><span className="fl-bracket is-last" aria-hidden="true" /><span className="fob-sub">No lights on {w.the.replace("the", "this")}</span></div><div className="fl-group-lane fob-none__lane"><Button size="sm" variant="quiet" icon="external" onClick={() => p.onOpen(o.id)}>Open {w.the}</Button></div></div>,
      tail && p.keptAs === "line" && (
        <div key={`k-${o.id}`} className="fl-row fl-row--group fob-kept">
          <div className="fl-label in-group">
            <span className={cx("fl-bracket", !keptShown && "is-last")} aria-hidden="true" />
            <button type="button" className="fob-kept__open" aria-expanded={keptShown} onClick={() => p.onKeptOpen(o.id)}><Icon name={keptShown ? "chevron-down" : "chevron-right"} size={12} />{count(kept.length, "track")} without {kept.length === 1 ? "its" : "their"} light</button>
          </div>
          <div className="fl-group-lane" />
        </div>
      ),
      ...(tail && keptShown ? kept.map((k, i) => (
        <div key={`kept-${k.light}`} className="fl-row fob-ghost" style={{ minHeight: 52, ...colourOf(k.color) }}>
          <div className="fl-label in-group">
            <span className={cx("fl-bracket", i === kept.length - 1 && "is-last")} aria-hidden="true" />
            <div className="fl-label__text"><b className="fob-name">{k.name}</b><span className="fob-sub">Removed · {count(k.keyframes.length, "keyframe")} kept</span></div>
            <div className="fl-label__actions"><Button size="sm" variant="quiet" icon="trash" label="Delete its keyframes…" onClick={() => p.onForget(k)} /></div>
          </div>
          <div className="fl-lane fob-ghost__lane"><LaneArt keyframes={k.keyframes} durationMs={durationMs} playhead={p.playhead} graph={false} ghost /></div>
        </div>
      )) : []),
    ];
  };

  // The order: the flow's tracks as they stand; an object's tracks stand together where its first one is, and an object without lights comes last.
  const seen = new Set<string>(), rows = tracks.flatMap((t) => {
    if (!t.obj) return [row(t, false)];
    if (seen.has(t.obj)) return [];
    seen.add(t.obj);
    const o = p.placed.find((x) => x.id === t.obj);
    return o ? group(o) : [];
  });
  const rest = p.placed.filter((o) => !seen.has(o.id)).flatMap(group);
  return (
    <div className="fl-lanes fob-lanes">
      <div className="fl-row fl-row--ruler">
        <div className="fl-label fob-count">{count(tracks.length, "track")}</div>
        <div className="fl-ruler" onPointerDown={seek}>
          {Array.from({ length: Math.floor(durationMs / step) + 1 }, (_, i) => i * step).filter((t) => t % (step * 2) === 0).map((t) => <span key={t} className="fl-tick" style={{ left: pct(t) }}>{t / 1000}</span>)}
          <span className="fl-playhead" style={{ left: pct(p.playhead) }} /><span className="fl-thumb" style={{ left: pct(p.playhead) }} />
        </div>
      </div>
      {rows}{rest}
      {!tracks.length && !p.placed.length && <p className="fl-empty">Add a track, or drag a {w.one} from Files onto the stage.</p>}
    </div>
  );
}
