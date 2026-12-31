// The properties of what is selected on the tracks (docs/features/timeline.md, "Keyframes"): when a clip is there, what it
// shows, where it stands. Position, size, rotation and opacity have one value until their diamond is pressed; from then on a
// change writes a keyframe at the playhead. With nothing selected, the stage.
import type { ComponentChildren } from "preact";
import { AppIcon, Button, Checkbox, ColorChooser, colorCss, cx, NumberInput, NumberSlider, Popover, PropertyLine, PropertySection, Segmented, Select, Switch, TextInput } from "@openclapper/design";
import { ColourButton, DrawInspector } from "@openclapper/draw";
import { ratioText } from "@openclapper/fov-math";
import { chaptersOf, clipOf, CLIP_MS, CLIP_SIZE, describePhotoFrame, endOf, framesOf, keyAt, keysOf, keyTimes, lengthOf, partLabel, roomOf, trackOf, trimClip, valueAt, type Clip, type Colour, type KeyProp } from "@openclapper/model";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { labelOf, labelTip } from "../props";
import { progressionsOf } from "../shots/progression";
import { tip } from "../shortcuts";
import { localOf } from "./onStage";
import { PROP_NAMES } from "./TracksPanel";
import { clock as time, onStep } from "./time";
import { usePlaying } from "./clock";
import type { Editor } from "./useEditor";

const ASPECTS: readonly (readonly [string, number])[] = [["16:9", 16 / 9], ["1.85:1", 1.85], ["2.39:1", 2.39], ["2:1", 2], ["3:2", 1.5], ["4:3", 4 / 3], ["1:1", 1], ["3:4", 3 / 4], ["9:16", 9 / 16]];
const seconds = (ms: number) => Math.round(ms) / 1000;
const pct = (v: number) => Math.round(v * 1000) / 10;

/** One property that may change over time: its fields, the diamond, and the way to its other keyframes. */
function KeyLine({ ed, c, prop, children }: { ed: Editor; c: Clip; prop: KeyProp; children: ComponentChildren }) {
  const at = localOf(c, ed.t), key = keyAt(c, prop, at), list = keysOf(c, prop), times = keyTimes(c, prop), on = list.length > 0, off = ed.readonly || !ed.free([c.id]).length;
  return (
    <div className="tk-prop">
      <PropertyLine label={PROP_NAMES[prop]}>
        {children}
        <span className="tk-prop__keys">
          {on && <Button size="sm" variant="quiet" icon="chevron-left" label="Previous keyframe" disabled={!times.some((x) => x < at)} onClick={() => ed.toKey(-1, prop)} />}
          <button type="button" className={cx("tk-dia", on && "is-on", key && "is-here")} aria-pressed={!!key} disabled={off} aria-label={`${key ? "Delete the keyframe" : "Keyframe at the playhead"}: ${PROP_NAMES[prop]}`} title={key ? "Delete the keyframe" : "Keyframe at the playhead"} onClick={() => ed.toggleKey(c, prop)}><i /></button>
          {on && <Button size="sm" variant="quiet" icon="chevron-right" label="Next keyframe" disabled={!times.some((x) => x > at)} onClick={() => ed.toKey(1, prop)} />}
        </span>
      </PropertyLine>
      {key && list[list.length - 1] !== key && <PropertyLine label="Then"><span inert={off || undefined}><Segmented label={`${PROP_NAMES[prop]} until the next keyframe`} value={key.hold ? "hold" : "smooth"} onChange={(v) => ed.setHold([{ clip: c.id, prop, at }], v === "hold")} options={[{ value: "smooth", label: "Smooth" }, { value: "hold", label: "Hold" }]} /></span></PropertyLine>}
    </div>
  );
}

function PlaceSection({ ed, c }: { ed: Editor; c: Clip }) {
  const at = localOf(c, ed.t), [x, y] = valueAt(c, "place", at), off = ed.readonly || !ed.free([c.id]).length;
  const coord = (i: 0 | 1, v: number) => <label className="dr-field"><span>{"XY"[i]}</span><NumberInput size="sm" commitOnBlur disabled={off} unit="%" aria-label={`${i ? "Down" : "Right"} from the middle of the stage`} value={pct(v - 0.5)} min={-1000} max={1000} step={1} onChange={(n) => ed.setProp(c, "place", i ? [x, n / 100 + 0.5] : [n / 100 + 0.5, y])} /></label>;
  return (
    <PropertySection title="On the stage" icon="frame">
      <KeyLine ed={ed} c={c} prop="place">{coord(0, x)}{coord(1, y)}</KeyLine>
      <KeyLine ed={ed} c={c} prop="size"><NumberInput size="sm" className="dr-px" commitOnBlur disabled={off} unit="%" aria-label="Size" value={pct(valueAt(c, "size", at))} min={CLIP_SIZE.min * 100} max={CLIP_SIZE.max * 100} step={5} onChange={(v) => ed.setProp(c, "size", v / 100)} /></KeyLine>
      <KeyLine ed={ed} c={c} prop="rot"><NumberInput size="sm" className="dr-px" commitOnBlur disabled={off} unit="°" aria-label="Rotation" value={Math.round(valueAt(c, "rot", at) * 10) / 10} min={-36000} max={36000} step={15} onChange={(v) => ed.setProp(c, "rot", v)} /></KeyLine>
      <KeyLine ed={ed} c={c} prop="opacity"><span className="dr-grow" inert={off || undefined}><NumberSlider label="Opacity" min={0} max={1} step={0.01} factor={100} unit="%" value={valueAt(c, "opacity", at)} onChange={(v) => ed.setProp(c, "opacity", v)} /></span></KeyLine>
      {c.kind !== "drawn" && <div className="dr-bar"><Button size="sm" icon="frame" disabled={off} title="The whole picture on the stage" onClick={() => ed.toStage(c, "fit")}>Fit</Button><Button size="sm" icon="expand" disabled={off} title="Over the whole stage, cut at its edges" onClick={() => ed.toStage(c, "fill")}>Fill</Button></div>}
    </PropertySection>
  );
}

function ClipSection({ ed, c, onFill }: { ed: Editor; c: Clip; onFill?: () => void }) {
  const s = ed.shown(c), f = s.file, off = ed.readonly || !ed.free([c.id]).length, track = ed.body.tracks[trackOf(ed.body, c.id)], raw = c.file ? ed.world.files.get(c.file) : undefined;
  const frames = f?.photo ? framesOf(f.photo) : [], progs = f?.type === "shot" ? progressionsOf(f, ed.world.files) : [];
  const setMs = (v: number) => ed.doc.change((b) => trimClip(b, c.id, "end", c.at + onStep(v * 1000), ed.together));
  const field = (k: "frame" | "progression", v: string) => ed.patch(c.id, (x) => { const next = { ...x, [k]: v }; if (!v) delete next[k]; return next; });
  return (
    <PropertySection title={c.kind === "placeholder" ? "Placeholder" : "Clip"} icon={c.kind === "placeholder" ? "hourglass" : "tracks"}>
      {raw && <PropertyLine><span className="tk-of" title={labelTip(raw)}><AppIcon {...fileSlate(raw)} size={20} /><strong>{s.label}</strong></span>{f && <Button size="sm" onClick={() => ed.openClip(c)}>{f.type === "sketch" ? "Edit here" : "Open"}</Button>}{s.drawing && roomOf(s.drawing) && <Button size="sm" variant="quiet" icon="scissors" disabled={off} title="A drawn clip for each thing in it, which do not follow the composition any more" onClick={() => ed.detach(c)}>Detach</Button>}</PropertyLine>}
      {s.drawing && s.drawing.marks.length > 0 && <PropertyLine label={[...new Set(s.drawing.marks.map((m) => partLabel(m.part)))].join(", ")}><Switch checked={!c.bare} disabled={off} aria-label="Shown with its lights" onChange={(on) => ed.patch(c.id, ({ bare: _was, ...x }) => (on ? x : { ...x, bare: true }))} /></PropertyLine>}
      {!raw && c.kind === "file" && <PropertyLine><strong>Missing file</strong></PropertyLine>}
      {c.kind === "placeholder" && <><PropertyLine><TextInput size="sm" className="dr-grow" aria-label="What is missing here" value={c.name ?? ""} maxLength={200} disabled={off} onCommit={(name) => ed.patch(c.id, (x) => ({ ...x, name }))} /></PropertyLine>{onFill && <div className="dr-bar"><Button size="sm" icon="folder" disabled={off} onClick={onFill}>Fill it…</Button></div>}</>}
      <PropertyLine label="Starts at"><NumberInput size="sm" className="dr-px" commitOnBlur disabled={off} unit="s" aria-label="Starts at" value={seconds(c.at)} min={0} max={36000} step={0.1} onChange={(v) => ed.moveTo(c, v * 1000)} /></PropertyLine>
      <PropertyLine label="Lasts"><NumberInput size="sm" className="dr-px" commitOnBlur disabled={off} unit="s" aria-label="Lasts" value={seconds(c.ms)} min={CLIP_MS.min / 1000} max={CLIP_MS.max / 1000} step={0.1} onChange={setMs} />{s.plays && s.plays.ms > 0 && s.plays.ms - (c.from ?? 0) !== c.ms && <Button size="sm" disabled={off} title="As long as what it plays" onClick={() => setMs((s.plays!.ms - (c.from ?? 0)) / 1000)}>All {time(s.plays.ms - (c.from ?? 0))}</Button>}</PropertyLine>
      <PropertyLine label="Track">{track?.name}</PropertyLine>
      {f?.type === "shot" && (progs.length > 0 ? <PropertyLine label="Plays"><Select size="sm" disabled={off} value={c.progression ?? ""} onChange={(v) => field("progression", v)} options={[{ value: "", label: s.plays && !c.progression ? `Its first: ${labelOf(s.plays.file)}` : "What the shot is shown by" }, ...(c.progression && !progs.some((p) => p.id === c.progression) ? [{ value: c.progression, label: "A progression that is gone" }] : []), ...progs.map((p) => ({ value: p.id, label: labelOf(p) }))]} /></PropertyLine> : <p className="dr-note">This shot has no progression: its picture is shown.</p>)}
      {(frames.length > 0 || c.frame) && f?.photo && <PropertyLine label="Show"><Select size="sm" disabled={off} value={c.frame ?? ""} onChange={(v) => field("frame", v)} options={[{ value: "", label: "Whole picture" }, ...(c.frame && !frames.some((x) => x.id === c.frame) ? [{ value: c.frame, label: "A frame that is gone" }] : []), ...frames.map((x) => { const d = describePhotoFrame(x, f.photo!, (p) => ed.world.files.get(p)?.name); return { value: x.id, label: x.name.includes(d) ? x.name : `${x.name} · ${d}` }; })]} /></PropertyLine>}
      {s.lost && <p className="dr-note">This frame cannot be shown on the photo any more, so the whole picture is.</p>}
    </PropertySection>
  );
}

function ChapterSection({ ed, c }: { ed: Editor; c: Clip }) {
  const off = ed.readonly || !ed.free([c.id]).length, set = (v: Partial<NonNullable<Clip["chapter"]>>) => ed.patch(c.id, (x) => ({ ...x, chapter: { ...x.chapter!, ...v } }));
  return (
    <PropertySection title="Chapter" icon="bookmark">
      <PropertyLine><Checkbox checked={!!c.chapter} disabled={off} onChange={() => { ed.chapter(); }}>A chapter starts here</Checkbox></PropertyLine>
      {c.chapter && <PropertyLine>
        <Popover trigger={<button type="button" className="dr-swatch" disabled={off} aria-label="Colour of the chapter"><i style={{ background: colorCss(c.chapter.color) }} /></button>}><ColorChooser value={c.chapter.color} label="Colour of the chapter" onInput={(color) => set({ color: color as Colour })} onChange={(color) => set({ color: color as Colour })} /></Popover>
        <TextInput size="sm" className="dr-grow" aria-label="Title of the chapter" value={c.chapter.title} maxLength={120} disabled={off} onCommit={(title) => set({ title })} />
      </PropertyLine>}
    </PropertySection>
  );
}

/** The stage: its shape and what is behind everything. */
function StageSection({ ed }: { ed: Editor }) {
  const { aspect, color } = ed.body.stage, known = ASPECTS.find(([, v]) => Math.abs(v - aspect) < 0.005), off = ed.readonly;
  const set = (v: Partial<typeof ed.body.stage>) => ed.doc.change((b) => ({ ...b, stage: { ...b.stage, ...v } }));
  return (
    <PropertySection title="Stage" icon="aspect">
      <PropertyLine label="Shape"><Select size="sm" disabled={off} value={known ? String(known[1]) : "own"} onChange={(v) => { if (v !== "own") set({ aspect: Number(v) }); }} options={[...(known ? [] : [{ value: "own", label: ratioText(aspect) }]), ...ASPECTS.map(([label, v]) => ({ value: String(v), label }))]} /><NumberInput size="sm" className="dr-px" commitOnBlur disabled={off} unit=":1" aria-label="Width over height" value={Math.round(aspect * 1000) / 1000} min={0.1} max={10} step={0.05} onChange={(v) => set({ aspect: v })} /></PropertyLine>
      <PropertyLine label="Behind"><span inert={off || undefined}><ColourButton value={color} label="Colour behind everything" draw={ed.draw} onChange={(c) => set({ color: c })} /></span></PropertyLine>
      <PropertyLine label="Lasts"><span className="oc-num">{time(lengthOf(ed.body))}</span></PropertyLine>
    </PropertySection>
  );
}

/** Drawn clips can become a composition (#616). */
const MakeBar = ({ ed }: { ed: Editor }) => (!ed.readonly && ed.gatherable(ed.sel) ? <div className="dr-bar"><Button size="sm" icon="composition" onClick={() => void ed.makeComposition(ed.sel)}>Make a composition of it…</Button></div> : null);

/** What is selected, or the stage. `children`: what the window adds for one clip (its file's facts and properties). */
export function ClipPanel({ ed, onFill, children }: { ed: Editor; onFill?: () => void; children?: ComponentChildren }) {
  const playing = usePlaying(ed.clock), { one, chosen } = ed, off = ed.readonly || !ed.free(ed.sel).length;
  if (!chosen.length) return <StageSection ed={ed} />;
  if (!one) return (
    <PropertySection title={`${count(chosen.length, "clip")} selected`} icon="tracks">
      <PropertyLine label="From"><span className="oc-num">{time(Math.min(...chosen.map((c) => c.at)))} to {time(Math.max(...chosen.map(endOf)))}</span></PropertyLine>
      <PropertyLine label="Each lasts"><NumberInput size="sm" className="dr-px" commitOnBlur disabled={off} unit="s" aria-label="Each lasts" placeholder="Mixed" value={chosen.every((c) => c.ms === chosen[0].ms) ? seconds(chosen[0].ms) : null} min={CLIP_MS.min / 1000} max={CLIP_MS.max / 1000} step={0.1} onChange={(v) => ed.doc.command((b) => ed.free(ed.sel, b).reduce((x, id) => trimClip(x, id, "end", clipOf(x, id)!.at + onStep(v * 1000), ed.together), b))} /></PropertyLine>
      <MakeBar ed={ed} />
      <div className="dr-bar"><Button size="sm" variant="quiet" icon="copy" disabled={off} onClick={ed.duplicate}>Duplicate</Button><Button size="sm" variant="quiet" icon="trash" disabled={off} onClick={() => ed.remove()}>Delete</Button></div>
    </PropertySection>
  );
  return (
    <div key={one.id} className={cx("tk-props", playing && "is-playing")} inert={playing || undefined}>
      {one.kind === "drawn" && ed.draw.one && <div inert={off || undefined}><DrawInspector draw={ed.draw} look /></div>}
      <ClipSection ed={ed} c={one} onFill={onFill} />
      <MakeBar ed={ed} />
      <PlaceSection ed={ed} c={one} />
      {ed.kind === "timeline" && <ChapterSection ed={ed} c={one} />}
      {children}
    </div>
  );
}

/** The chapters of a timeline, to go to one. */
export function ChapterList({ ed }: { ed: Editor }) {
  const list = chaptersOf(ed.body);
  if (!list.length) return <p className="sh-note">No chapters. Select a clip and press {tip("Chapter", "tracks", "chapter")}.</p>;
  return <ul className="tl-files">{list.map((c) => <li key={c.clip} className={cx("tl-file", ed.t >= c.at && ed.t < c.at + c.ms && "is-on")} onClick={() => { ed.select([c.clip]); ed.seek(c.at); }}><i className="tl-dot" style={{ background: colorCss(c.color) }} /><span className="sh-pickrow__name">{c.title}<small className="oc-num">{time(c.at)} · {time(c.ms)} long</small></span></li>)}</ul>;
}
