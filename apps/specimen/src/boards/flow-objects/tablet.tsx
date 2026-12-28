// A flow on the tablet (#616, #631): a web stand-in, not the phone app (React Native does not run here). Drawn 1 px
// to 1 dp at the tablet's font scale of 1.3, with the sizes of `apps/mobile/src/ui/theme.tsx` (touch 48, control 52,
// header 64) on the design tokens. The stage is the Studio's pane, read only, as the native one draws the same shapes.
// Mute, solo, folding, Clear and the remote run; keyframes are shown, not edited.
import "./tablet.css";
import { useState } from "preact/hooks";
import { BottomSheet, BottomTabs, Icon, cx, type IconName } from "@openclapper/design";
import { fmtClock, fmtSeconds } from "@openclapper/ext-flows";
import { count, deviceName, MODEL_NAMES, NIGHT, OBJECTS, type Doc, type FlowObject, type PTrack } from "./data";
import { LaneArt } from "./lanes";
import { drivenIn, ReadStage } from "./parts";

export interface TabletOpts {
  view?: "track" | "stage";
  solo?: string[]; muted?: string[]; folded?: string[];
  /** Mute and Solo in every label (A), or in the track's sheet only (B). */
  buttons?: boolean;
  /** The sheet of this track is open. */
  sheet?: string;
  /** The remote "Keys" is shown under the flow, with these levels in percent. */
  remote?: [number, number];
}

const TABS = [{ id: "camera", label: "Camera", icon: "camera" as const }, { id: "media", label: "Media", icon: "image" as const }, { id: "shots", label: "Shots", icon: "slate" as const }, { id: "flows", label: "Flows", icon: "timeline" as const }, { id: "hardware", label: "Hardware", icon: "bluetooth" as const }, { id: "settings", label: "Settings", icon: "settings" as const }];
const colourOf = (c: number | undefined) => (c !== undefined ? { "--track-c": `var(--cat-${c + 1})` } : {});
const IconButton = ({ icon, label, on, onPress, tone }: { icon: IconName; label: string; on?: boolean; onPress?: () => void; tone?: "accent" }) => <button type="button" className={cx("fot-ib", on && "is-on", tone && `is-${tone}`)} aria-label={label} title={label} aria-pressed={on} onClick={onPress}><Icon name={icon} size={24} /></button>;

/** The flow's editor on the tablet, upright. */
export function TabletFlow(o: TabletOpts) {
  const def = NIGHT;
  const [doc, setDoc] = useState<Doc>({ ...def.doc, solo: o.solo ?? [], tracks: def.doc.tracks.map((t) => (o.muted?.includes(t.id) ? { ...t, muted: true } : t)) });
  const [view, setView] = useState(o.view ?? "track"), [folded, setFolded] = useState(o.folded ?? []), [sheet, setSheet] = useState<string | null>(o.sheet ?? null);
  const [remote, setRemote] = useState(!!o.remote), [levels, setLevels] = useState<[number, number]>(o.remote ?? [70, 55]), [tags, setTags] = useState(false);
  const buttons = o.buttons ?? true, playhead = 22_000, driven = drivenIn(doc), soloOn = doc.solo.length > 0;
  const mute = (ids: string[], muted: boolean) => setDoc((d) => ({ ...d, tracks: d.tracks.map((t) => { if (!ids.includes(t.id)) return t; const { muted: _m, ...rest } = t; return muted ? { ...rest, muted: true } : rest; }) }));
  const solo = (id: string) => setDoc((d) => ({ ...d, solo: d.solo.includes(id) ? d.solo.filter((x) => x !== id) : [...d.solo, id] }));
  const objects = doc.drawn.flatMap((x) => { const ob = x.kind === "file" ? OBJECTS.find((y) => y.id === x.file) : undefined; return ob ? [ob] : []; });
  const names = doc.solo.map((id) => doc.tracks.find((t) => t.id === id)?.name);

  const ms = (t: PTrack) => <>
    <button type="button" className="fot-ms is-mute" aria-pressed={!!t.muted} aria-label={`${t.muted ? "Unmute" : "Mute"} ${t.name}`} onClick={() => mute([t.id], !t.muted)}>M</button>
    <button type="button" className="fot-ms is-solo" aria-pressed={doc.solo.includes(t.id)} aria-label={`Solo ${t.name}`} onClick={() => solo(t.id)}>S</button>
  </>;
  const row = (t: PTrack, last: boolean) => (
    <div key={t.id} className="fot-row" style={colourOf(t.color)}>
      <div className={cx("fot-label", t.obj && "in-group", last && "is-last")}>
        <button type="button" className="fot-label__text" onClick={() => setSheet(t.id)}>
          <b>{t.name}</b><span>{t.muted ? "Muted · " : ""}{deviceName(t.device) ?? "No device"}</span>
        </button>
        {buttons && ms(t)}
      </div>
      <div className={cx("fl-lane fot-lane", t.muted && "is-muted", soloOn && !doc.solo.includes(t.id) && !t.muted && "fob-dark")}><LaneArt keyframes={t.keyframes} durationMs={def.durationMs} playhead={playhead} graph={false} /></div>
    </div>
  );
  const group = (ob: FlowObject) => {
    const mine = doc.tracks.filter((t) => t.obj === ob.id), muted = mine.filter((t) => t.muted).length, all = muted === mine.length, shut = folded.includes(ob.id);
    return [
      <div key={`h-${ob.id}`} className="fot-row fot-head">
        <div className="fot-label">
          <button type="button" className="fot-head__fold" aria-expanded={!shut} aria-label={shut ? `Show the tracks of ${ob.name}` : `Fold ${ob.name}`} onClick={() => setFolded((f) => (f.includes(ob.id) ? f.filter((x) => x !== ob.id) : [...f, ob.id]))}><Icon name={shut ? "chevron-right" : "chevron-down"} size={24} /><b>{ob.name}</b></button>
          {buttons && <button type="button" className={cx("fot-ms is-mute", muted > 0 && !all && "is-some")} aria-pressed={all ? true : muted ? "mixed" : false} aria-label={all ? `Unmute all of ${ob.name}` : `Mute all of ${ob.name}`} onClick={() => mute(mine.map((t) => t.id), !all)}>M</button>}
        </div>
        <div className="fot-head__lane">{count(mine.length, "light")}{muted > 0 && ` · ${muted} muted`}{mine.some((t) => doc.solo.includes(t.id)) && ` · ${mine.filter((t) => doc.solo.includes(t.id)).length} soloed`}</div>
      </div>,
      ...(shut ? [] : mine.map((t, i) => row(t, i === mine.length - 1))),
    ];
  };
  const seen = new Set<string>(), rows = doc.tracks.flatMap((t) => { if (!t.obj) return [row(t, false)]; if (seen.has(t.obj)) return []; seen.add(t.obj); const ob = objects.find((x) => x.id === t.obj); return ob ? group(ob) : []; });
  const open = sheet ? doc.tracks.find((t) => t.id === sheet) : undefined, of = open?.obj ? objects.find((x) => x.id === open.obj) : undefined;
  const keys = doc.tracks.filter((t) => !t.obj);

  return (
    <div className="fot">
      <header className="fot-hd">
        <IconButton icon="arrow-left" label="Back" />
        <div className="fot-hd__t"><strong>{def.name}</strong><span>{fmtSeconds(def.durationMs)} · Saved</span></div>
        <IconButton icon="settings" label="Flow" />
      </header>
      <div className="fot-bar">
        <span className="fot-seg" role="radiogroup" aria-label="Track or stage">{(["track", "stage"] as const).map((v) => <button key={v} type="button" role="radio" aria-checked={view === v} className={cx(view === v && "is-on")} onClick={() => setView(v)}>{v === "track" ? "Track" : "Stage"}</button>)}</span>
        {view === "track" ? <span className="fot-seg" role="radiogroup" aria-label="Mode">{["Select", "Insert", "Edit"].map((m, i) => <button key={m} type="button" role="radio" aria-checked={i === 0} className={cx(i === 0 && "is-on")}>{m}</button>)}</span> : <span className="fot-grow" />}
        <span className="fot-grow" />
        {view === "stage" ? <IconButton icon="tag" label={tags ? "Hide the lights' labels" : "Show the lights' labels"} on={tags} onPress={() => setTags(!tags)} /> : <IconButton icon="eye" label="View" />}
        <IconButton icon="sliders" label={remote ? "Hide the remote Keys" : "Show the remote Keys"} on={remote} onPress={() => setRemote(!remote)} />
      </div>
      <div className="fot-bar">
        <span className="fot-time">{fmtClock(playhead)} / {fmtSeconds(def.durationMs)}</span>
        <span className="fot-grow" />
        <IconButton icon="skip-back" label="To the start" /><IconButton icon="repeat" label="Loop: off" /><IconButton icon="play" label="Play" tone="accent" /><IconButton icon="moon" label="Passive: put the flow's lights to 0" />
      </div>
      {soloOn && (
        <div className="fot-solo" role="status">
          <Icon name="focus" size={24} />
          <span><b>Solo is on</b>{names.length <= 2 ? `Only ${names.join(" and ")} ${names.length === 1 ? "is" : "are"} driven` : `Only ${names.length} of ${doc.tracks.length} tracks are driven`}; the other lights are dark.</span>
          <button type="button" className="fot-btn" onClick={() => setDoc((d) => ({ ...d, solo: [] }))}>Clear solo</button>
        </div>
      )}
      <div className="fot-main">
        {view === "track"
          ? <div className={cx("fot-lanes fl-lanes", !buttons && "is-narrow")}>
              <div className="fot-row fot-ruler"><div className="fot-label" /><div className="fl-ruler">{[0, 10, 20, 30, 40, 50, 60].map((s) => <span key={s} className="fl-tick" style={{ left: `${(s / 60) * 100}%` }}>{s}</span>)}<span className="fl-playhead" style={{ left: `${(playhead / def.durationMs) * 100}%` }} /><span className="fl-thumb" style={{ left: `${(playhead / def.durationMs) * 100}%` }} /></div></div>
              {rows}
            </div>
          : <div className="fot-stage">
              <ReadStage def={def} doc={doc} objects={OBJECTS} t={playhead} tags={tags} />
              <div className="fot-mini">{doc.tracks.filter(driven).map((t) => <span key={t.id} style={colourOf(t.color)}>{t.keyframes.map((k) => <i key={k.id} style={{ left: `${(k.at / def.durationMs) * 100}%` }} />)}</span>)}<b style={{ left: `${(playhead / def.durationMs) * 100}%` }} /></div>
            </div>}
      </div>
      {remote && (
        <section className="fot-remote" aria-label="Remote Keys">
          <header><Icon name="sliders" size={24} /><strong>Keys</strong><span className="fot-grow" /><IconButton icon="settings" label="Another remote, or where it shows" /><IconButton icon="close" label="Hide the remote" onPress={() => setRemote(false)} /></header>
          <div className="fot-remote__cards">
            {keys.map((t, i) => (
              <div key={t.id} className="fot-card" style={colourOf(t.color)}>
                <div className="fot-card__head"><b>{deviceName(t.device)}</b><span><i className="fot-dot" />Connected · by hand</span></div>
                <label><span>Intensity<b>{levels[i]} %</b></span><input type="range" min={0} max={100} value={levels[i]} aria-label={`Intensity of ${deviceName(t.device)}`} onInput={(e) => setLevels((l) => { const n: [number, number] = [...l]; n[i] = Number(e.currentTarget.value); return n; })} /></label>
                <label><span>White<b>5600 K</b></span><input type="range" min={2700} max={6500} value={5600} aria-label="White" readOnly /></label>
              </div>
            ))}
          </div>
        </section>
      )}
      <BottomTabs tabs={TABS} value="flows" />
      {open && (
        <BottomSheet title={open.name} onClose={() => setSheet(null)}>
          <div className="fot-sheet">
            {of && <p className="fot-sheet__of"><Icon name="light-fixture" size={20} />A light of “{of.name}”: its name, device and colour are the object’s.</p>}
            <dl><dt>Device</dt><dd>{deviceName(open.device) ?? "No device"} · {MODEL_NAMES[open.model]}</dd></dl>
            <label className="fot-toggle"><span><b>Mute</b><small>Left out of playback and Live; its device is free for another track</small></span><input type="checkbox" role="switch" checked={!!open.muted} onChange={() => mute([open.id], !open.muted)} /></label>
            <label className="fot-toggle"><span><b>Solo</b><small>Only soloed tracks are driven</small></span><input type="checkbox" role="switch" checked={doc.solo.includes(open.id)} onChange={() => solo(open.id)} /></label>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

/** A frame's component for the tablet with these options. */
export const tablet = (o: TabletOpts = {}) => () => <TabletFlow {...o} />;
