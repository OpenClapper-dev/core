// The framing mode's two panels (docs/features/media.md): the photo's frames, and what the selected one is.
import { useState } from "preact/hooks";
import { Button, colorCss, cx, Icon, moved, NameEdit, NumberInput, NumberSlider, PropertyLine, PropertyRow, PropertySection, Segmented, Select, Switch, TextInput, useNameClick, useSort, type MenuItemData } from "@openclapper/design";
import { ColourButton } from "@openclapper/draw";
import { DELIVERIES, figureText, FORMATS, PRIMES, ratioText, sizeText, SQUEEZES } from "@openclapper/fov-math";
import { describePhotoFrame, focalsOf, takenFrameOf, TAKEN, throughFrame, type PhotoFrame, type PresetBody } from "@openclapper/model";
import { contextMenu } from "../hosts";
import type { Preset } from "../optics";
import { keyFor, tip } from "../shortcuts";
import type { FramesDraft } from "./draft";
import { autoName, boxOf, putBox, type Photo } from "./edit";

/** What one does with frames; the editor has the ways in (keys, the panel, the stage). */
export interface FrameActs {
  add: (kind: string) => void;
  patch: (id: string, c: Partial<PhotoFrame>) => void;
  duplicate: (id: string) => void;
  remove: (id: string) => void;
  pick: (id: string | null) => void;
  rename: (id: string | null) => void;
  presetFrom: (f: PhotoFrame) => void;
}
const nameError = (v: string) => (v.length > 80 ? "At most 80 characters" : null);

export function addMenu(photo: Photo, presets: readonly Preset[]): MenuItemData[] {
  const usable = presets.filter((p) => !p.body.archived);
  return [
    ...(photo.angle_of_view ? [{ heading: "From an optics preset" } as const, ...usable.map((p): MenuItemData => ({ id: p.id, label: p.name, icon: "lens" })), { id: "new", label: "New optics preset…", icon: "plus" } as const, { separator: true } as const, { id: "free", label: "Free-form optics", icon: "sliders" } as const] : []),
    { id: "aspect", label: "Aspect ratio", icon: "aspect" }, { id: "rect", label: "Rectangle", icon: "square", kbd: keyFor("framing", "rect") },
  ];
}

/** The menu of a frame, in the list and on the photo alike; it selects the frame. */
export function frameMenu(e: MouseEvent, f: PhotoFrame, acts: FrameActs) {
  const taken = f.id === TAKEN;
  acts.pick(f.id);
  contextMenu(e, [
    !taken && { id: "rename", label: "Rename", icon: "pencil", kbd: keyFor("framing", "rename"), run: () => acts.rename(f.id) },
    { id: "duplicate", label: "Duplicate", icon: "copy", kbd: keyFor("framing", "duplicate"), run: () => acts.duplicate(f.id) },
    { id: "show", label: f.visible ? "Hide" : "Show", icon: f.visible ? "eye-off" : "eye", run: () => acts.patch(f.id, { visible: !f.visible }) },
    !taken && { id: "delete", label: "Delete", icon: "trash", kbd: keyFor("framing", "remove"), danger: true, run: () => acts.remove(f.id) },
  ]);
}

export function FramesPanel({ photo, draft, frames, presets, sel, naming, acts, linked, onLinked }: { photo: Photo; draft: FramesDraft; frames: readonly PhotoFrame[]; presets: readonly Preset[]; sel: string | null; naming: string | null; acts: FrameActs; linked: boolean; onLinked: (on: boolean) => void }) {
  const own = draft.doc.frames, map = new Map(presets.map((p) => [p.id, p.body])), nameOf = (id: string) => presets.find((p) => p.id === id)?.name;
  const sort = useSort("y", (from, to) => draft.change((d) => ({ ...d, frames: moved(d.frames, from, to) })));
  const click = useNameClick((id) => { if (id !== TAKEN) acts.rename(id); });
  const row = (f: PhotoFrame) => {
    const t = throughFrame(photo, f, map), taken = f.id === TAKEN, what = taken ? "When taken" : f.kind === "preset" && f.preset ? nameOf(f.preset) ?? "A preset that is gone" : f.kind === "free" ? `Free-form${f.format ? ` · ${sizeText(f.format)}` : ""}` : f.kind === "rect" ? describePhotoFrame(f, photo) : "Aspect ratio";
    return (
      <div className={cx("dr-row fr-row", sel === f.id && "is-current", (!f.visible || !t) && "is-hidden")} onClick={(e) => { click(e, f.id, sel === f.id); acts.pick(f.id); }} onContextMenu={(e) => frameMenu(e, f, acts)}>
        {taken ? <Icon name="camera" /> : <i className="fr-dot" style={{ background: colorCss(f.color) }} />}
        {naming === f.id ? <NameEdit name={f.name} aria-label="Name of the frame" check={nameError} onSave={(name) => acts.patch(f.id, { name })} onDone={() => acts.rename(null)} />
          : <span className="dr-row__name"><span data-filename onDblClick={() => { if (!taken) acts.rename(f.id); }}>{f.name}</span><small>{what}{!t && " · cannot be drawn"}</small></span>}
        <Button data-nodrag size="sm" variant="quiet" icon={f.visible ? "eye" : "eye-off"} label={f.visible ? "Hide" : "Show"} onClick={(e) => { e.stopPropagation(); acts.patch(f.id, { visible: !f.visible }); }} />
      </div>
    );
  };
  const taken = frames.find((f) => f.id === TAKEN);
  return (
    <PropertySection title={`Frames · ${frames.length}`} icon="frame">
      {!photo.angle_of_view && <p className="dr-note">The angle of view of this photo is unknown, so only aspect ratios and rectangles can be drawn on it.</p>}
      {taken && <div className="dr-stack">{row(taken)}</div>}
      <div className="dr-stack">
        {own.map((f, i) => <div key={f.id} data-sort className="dr-block" tabIndex={0} aria-label={f.name} style={sort.style(i)} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i)} onFocus={(e) => { if (e.target === e.currentTarget && e.currentTarget.matches(":focus-visible")) acts.pick(f.id); }}>{row(f)}</div>)}
        {sort.ghost((i) => <div className="dr-ghost">{row(own[i])}</div>)}
      </div>
      {!frames.length && <p className="dr-note">What would this place look like through another camera and lens? Add a frame.</p>}
      {own.length > 1 && <div className="dr-bar"><Switch checked={linked} onChange={onLinked}>Link centres</Switch></div>}
    </PropertySection>
  );
}

const optics = (b: Pick<PresetBody, "format" | "multiplier" | "squeeze" | "delivery">) => `${sizeText(b.format)}${b.multiplier !== 1 ? ` · ×${figureText(b.multiplier)}` : ""}${b.squeeze > 1 ? ` · ${figureText(b.squeeze)}× squeeze` : ""}${b.delivery ? ` · ${ratioText(b.delivery)}` : ""}`;

/** The selected frame, to change it; the one the photo was taken with to read. */
export function FrameProperties({ photo, f, presets, acts, draft }: { photo: Photo; f: PhotoFrame; presets: readonly Preset[]; acts: FrameActs; draft: FramesDraft }) {
  // "Own width and height" is a choice of its own (#562), also while the numbers match a format of the list.
  const [ownFormat, setOwnFormat] = useState(false);
  const map = new Map(presets.map((p) => [p.id, p.body])), t = throughFrame(photo, f, map), set = (c: Partial<PhotoFrame>) => acts.patch(f.id, c);
  const preset = f.kind === "preset" ? presets.find((p) => p.id === f.preset) : undefined;
  const sees = t?.view && <PropertyRow label="Sees" value={`${t.view.horizontal.toFixed(0)}° × ${t.view.vertical.toFixed(0)}° · like ${t.view.fullFrame.toFixed(0)} mm on full frame`} />;
  const foot = (
    <div className="dr-bar dr-bar--wraps">
      <Button size="sm" variant="quiet" icon="copy" title={tip("Duplicate", "framing", "duplicate")} onClick={() => acts.duplicate(f.id)}>Duplicate</Button>
      {f.kind === "free" && f.id !== TAKEN && <Button size="sm" variant="quiet" icon="plus" onClick={() => acts.presetFrom(f)}>New preset from it</Button>}
      {f.id !== TAKEN && <Button size="sm" variant="quiet" icon="trash" title={tip("Delete", "framing", "remove")} onClick={() => acts.remove(f.id)}>Delete</Button>}
    </div>
  );
  if (f.id === TAKEN) {
    const taken = takenFrameOf(photo)!;
    return (
      <PropertySection title="The frame when taken" icon="camera">
        <PropertyRow label="Frame" value={taken.name} />
        {taken.format && <PropertyRow label="Optics" value={optics({ format: taken.format, multiplier: taken.multiplier ?? 1, squeeze: taken.squeeze ?? 1, delivery: taken.delivery ?? null })} />}
        {sees}
        <p className="dr-note">It is a fact of the photo and stays as it is. Duplicate it to try something else from here.</p>
        {foot}
      </PropertySection>
    );
  }
  const known = FORMATS.find((x) => x.w === f.format?.[0] && x.h === f.format?.[1]), listed = !ownFormat && known;
  const ratio = DELIVERIES.find((a) => Math.abs(a.ratio - (f.aspect ?? 0)) < 0.001);
  const box = f.kind === "rect" ? boxOf(photo, f, map) : null;
  const side = (k: "x" | "y" | "w" | "h", label: string) => box && (
    <label className="dr-field"><span>{k.toUpperCase()}</span><NumberInput size="sm" aria-label={`${label} (px)`} commitOnBlur value={Math.round(box[k])} min={k === "w" || k === "h" ? 1 : 0} max={k === "x" || k === "w" ? photo.width : photo.height}
      onChange={(v) => {
        // Moved, it keeps its size; made larger, it grows from its top left corner as far as the photo goes.
        const to = { ...box, [k]: k === "x" ? Math.min(v, photo.width - box.w) : k === "y" ? Math.min(v, photo.height - box.h) : v };
        draft.change((d) => ({ ...d, frames: d.frames.map((x) => (x.id === f.id ? putBox(photo, x, to) : x)) }));
      }} /></label>
  );
  return (
    <PropertySection title={f.name} icon={f.kind === "rect" ? "square" : f.kind === "aspect" ? "aspect" : "lens"}>
      <PropertyLine><ColourButton value={f.color} label="Frame colour" onChange={(color) => set({ color })} /><TextInput size="sm" className="dr-grow" aria-label="Name" value={f.name} required maxLength={80} onCommit={(name) => set({ name })} /></PropertyLine>
      {f.kind === "preset" && (preset ? (
        <>
          <PropertyRow label="Preset"><Select size="sm" value={preset.id} onChange={(v) => { const p = presets.find((x) => x.id === v)!, all = focalsOf(p.body.lenses); set({ preset: p.id, focal: all.includes(f.focal ?? 0) ? f.focal : all[0] }); }} options={presets.filter((p) => !p.body.archived || p.id === preset.id).map((p) => ({ value: p.id, label: p.name }))} /></PropertyRow>
          <PropertyRow label="Focal length">
            {preset.body.lenses.kind === "primes" ? <Focals list={focalsOf(preset.body.lenses)} now={f.focal} onPick={(focal) => set({ focal })} />
              : <NumberSlider label="Focal length" unit="mm" min={preset.body.lenses.from} max={preset.body.lenses.to} value={f.focal ?? preset.body.lenses.from} onChange={(mm) => set({ focal: Math.round(mm) })} />}
          </PropertyRow>
          <PropertyRow label="Optics" value={optics(preset.body)} />
        </>
      ) : <p className="dr-note">The preset of this frame is gone, so it cannot be drawn. Delete the frame, or restore the preset from the recycle bin.</p>)}
      {f.kind === "free" && (
        <>
          <PropertyRow label="Format"><Select size="sm" value={listed ? listed.name : "own"} onChange={(v) => { const x = FORMATS.find((y) => y.name === v); setOwnFormat(!x); if (x) set({ format: [x.w, x.h] }); }} options={[...FORMATS.map((x) => ({ value: x.name, label: x.name })), { value: "own", label: "Own width and height…" }]} /></PropertyRow>
          {!listed && <PropertyLine label="Size"><NumberInput size="sm" className="dr-px" aria-label="Format width" value={f.format?.[0] ?? 36} unit="mm" min={0.5} max={200} step={0.01} commitOnBlur onChange={(w) => set({ format: [w, f.format?.[1] ?? 24] })} /><NumberInput size="sm" className="dr-px" aria-label="Format height" value={f.format?.[1] ?? 24} unit="mm" min={0.5} max={200} step={0.01} commitOnBlur onChange={(h) => set({ format: [f.format?.[0] ?? 36, h] })} /></PropertyLine>}
          <PropertyRow label="Focal length"><NumberInput size="sm" aria-label="Focal length" value={f.focal ?? 35} unit="mm" min={1} max={2000} commitOnBlur onChange={(mm) => set({ focal: Math.round(mm) })} /></PropertyRow>
          <PropertyRow label="Primes"><Focals list={PRIMES} now={f.focal} onPick={(focal) => set({ focal })} /></PropertyRow>
          <PropertyRow label="Multiplier"><NumberInput size="sm" aria-label="Multiplier" value={f.multiplier ?? 1} step={0.01} min={0.2} max={5} commitOnBlur onChange={(multiplier) => set({ multiplier })} /></PropertyRow>
          <PropertyRow label="Squeeze"><Select size="sm" value={String(f.squeeze ?? 1)} onChange={(v) => set({ squeeze: Number(v) })} options={[...new Set([...SQUEEZES, f.squeeze ?? 1])].map((s) => ({ value: String(s), label: s === 1 ? "Spherical" : `${s}×` }))} /></PropertyRow>
          <PropertyRow label="Delivery"><Select size="sm" value={f.delivery ? String(f.delivery) : ""} onChange={(v) => set({ delivery: v ? Number(v) : null })} options={[{ value: "", label: "As the camera sees" }, ...DELIVERIES.map((a) => ({ value: String(a.ratio), label: a.label })), ...(f.delivery && !DELIVERIES.some((a) => a.ratio === f.delivery) ? [{ value: String(f.delivery), label: ratioText(f.delivery) }] : [])]} /></PropertyRow>
        </>
      )}
      {f.kind === "aspect" && (
        <>
          <PropertyLine label="Ratio">
            <Select size="sm" value={ratio ? String(ratio.ratio) : "own"} onChange={(v) => { if (v !== "own") set({ aspect: Number(v) }); }} options={[...DELIVERIES.map((a) => ({ value: String(a.ratio), label: a.label })), ...(ratio ? [] : [{ value: "own", label: autoName({ kind: "aspect", aspect: f.aspect }) }])]} />
            <NumberInput size="sm" className="dr-px" aria-label="Ratio, width to 1" unit=":1" value={Number((f.aspect ?? 1).toFixed(3))} min={0.1} max={10} step={0.01} commitOnBlur onChange={(aspect) => set({ aspect })} />
          </PropertyLine>
          <PropertyLine label="Size"><NumberSlider label="Size" unit="%" factor={100} min={0.05} max={1} step={0.01} value={f.size ?? 1} onChange={(size) => set({ size })} /></PropertyLine>
        </>
      )}
      {box && <div className="dr-place">{side("x", "Left")}<span className="dr-place__unit">px</span>{side("y", "Top")}{side("w", "Width")}<span />{side("h", "Height")}</div>}
      {(f.kind === "preset" || f.kind === "free") && <PropertyRow label="Orientation"><Segmented label="Orientation" value={f.portrait ? "p" : "l"} onChange={(v) => set({ portrait: v === "p" })} options={[{ value: "l", label: "Landscape" }, { value: "p", label: "Portrait" }]} /></PropertyRow>}
      {sees}
      {foot}
    </PropertySection>
  );
}

const Focals = ({ list, now, onPick }: { list: readonly number[]; now?: number; onPick: (mm: number) => void }) => <span className="fr-chips">{list.map((mm) => <button type="button" key={mm} aria-pressed={now === mm} className={cx(now === mm && "is-on")} onClick={() => onPick(mm)}>{mm}</button>)}</span>;
