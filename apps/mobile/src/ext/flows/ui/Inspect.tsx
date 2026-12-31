import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { CURVES, EFFECT_OPTIONS, effectHolds, effectLightKind, effectName, effectOptions, holdEffect, effectSettingsOf, fixtureKind, formatValue, hsiCss, modelOf, optionShown, type Control, type Curve, type EffectId, type Value } from "@openclapper/ext-hardware";
import { isMeshLight, ownDevice, setTrackDevice, clashes, FLOW_CAMERA_CONTROLS, fmtOffset, fmtSeconds, setOffset, setTrackFlag, shownLevel, heldLight, LIGHT_PARAMS, LIGHT_SUBLOCKS, LOCK_LABELS, LOCK_PARAMS, type LockParam, MARKER_NAME_MAX, NATIVE_FADES, snap, SNAP_MS, START_KEYFRAME, TRACK_COLORS, type FlowMarker, type FlowTrack, type Keyframe, type LightParam, NO_HIDES, type PanelHides, groupable, GROUP_NAME_MAX, type FlowGroup } from "@openclapper/ext-flows";
import { Banner, Button, catColor, Chip, Hint, HueSatField, Input, makeStyles, Seg, Slider, Toggle, type, useTheme } from "../../../ui";
import type { HardwareDevice } from "../../hardware/library";

/**
 * What is chosen in a flow on the device (docs/features/flows.md, "On the device"): a light's or a camera's keyframe,
 * the fade into one, a marker, a track. The same choices as the Studio's panel (apps/studio/src/ext/flows/inspect.tsx),
 * in the phone's controls.
 */
export const CURVE_LABELS: Record<Curve, string> = { linear: "Linear", exp: "Expo", log: "Log", s: "S-curve" };

function Part({ label, children }: { label: string; children: ReactNode }) {
  const s = useStyles();
  return <View style={s.part}><Text style={s.label}>{label}</Text>{children}</View>;
}
/**
 * A lock on the start keyframe (#426): locked, this value holds for the whole track and no other keyframe can set
 * it. The padlock shows the state.
 */
function Lock({ param, locked, onLock }: { param: LockParam; locked?: readonly LockParam[]; onLock?: (p: LockParam, on: boolean) => void }) {
  if (!onLock) return null;
  const on = !!locked?.includes(param);
  return <Chip label={on ? "Locked" : "Lock"} icon={on ? "lock" : "unlock"} selected={on} onPress={() => onLock(param, !on)} />;
}
/** A value a keyframe may set: on, it sets it; off, the value before holds. The start keyframe always sets it. */
function Channel({ label, on, fixed, toggle, lock, children }: { label: string; on: boolean; fixed?: boolean; toggle: (on: boolean) => void; /** The start keyframe's lock beside the label. */ lock?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.part}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>{fixed ? <Text style={s.label}>{label}</Text> : <Toggle label={label} value={on} onChange={toggle} />}</View>
        {lock}
      </View>
      {(on || fixed) && children}
    </View>
  );
}
/** A value held by the start keyframe's lock, on the other keyframes (#426). */
const Held = () => <Chip label="Locked" icon="lock" check={false} selected disabled onPress={() => undefined} />;
/** A slider with the start keyframe's lock beside it. */
function Locked({ lock, children }: { lock?: ReactNode; children: ReactNode }) {
  const s = useStyles();
  return lock ? <View style={s.head}><View style={{ flex: 1 }}>{children}</View>{lock}</View> : <>{children}</>;
}
function Choices<T extends string | number>({ value, options, onChange, disabled }: { value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void; disabled?: boolean }) {
  const s = useStyles();
  return <View style={s.chips}>{options.map((o) => <Chip key={String(o.value)} label={o.label} selected={o.value === value} disabled={disabled || o.disabled} onPress={() => onChange(o.value)} />)}</View>;
}
const At = ({ kf, durationMs, onChange }: { kf: Keyframe; durationMs: number; onChange: (at: number) => void }) => (
  <Slider label="At" value={kf.at} min={SNAP_MS} max={durationMs} step={SNAP_MS} format={fmtSeconds} onChange={(v) => onChange(snap(v))} />
);
/**
 * A keyframe's margins (#426), half seconds: the least distance to the keyframes before and after it on the track; a
 * neighbour inside one is pushed. 0 removes it; the start keyframe has none before.
 */
const Margins = ({ kf, durationMs, hide, onChange }: { kf: Keyframe; durationMs: number; hide: PanelHides; onChange: (k: Keyframe) => void }) => (
  <>
    {kf.id !== START_KEYFRAME && !hide.fields.includes("marginBefore") && <Slider label="Margin before" value={kf.marginBeforeMs ?? 0} min={0} max={durationMs} step={SNAP_MS} format={(v) => (v ? fmtSeconds(v) : "none")} onChange={(v) => onChange({ ...kf, marginBeforeMs: v })} />}
    {!hide.fields.includes("marginAfter") && <Slider label="Margin after" value={kf.marginAfterMs ?? 0} min={0} max={durationMs} step={SNAP_MS} format={(v) => (v ? fmtSeconds(v) : "none")} onChange={(v) => onChange({ ...kf, marginAfterMs: v })} />}
  </>
);

export function LightKeyframe({ kf, track, readout, durationMs, hide = NO_HIDES, onChange, onDelete, onLock }: { kf: Keyframe; track: FlowTrack; /** What the track shows at the playhead, in words. */ readout: string; durationMs: number; /** What the account leaves out (#426). */ hide?: PanelHides; onChange: (k: Keyframe) => void; onDelete: () => void; /** A track lock set or cleared (#426), from the start keyframe. */ onLock?: (p: LockParam, on: boolean) => void }) {
  const s = useStyles();
  const [picking, setPicking] = useState(false);
  const [fxPicking, setFxPicking] = useState(false);
  const kind = fixtureKind(track.model), caps = kind?.caps, m = modelOf(track.model);
  const isStart = kf.id === START_KEYFRAME;
  // The start keyframe sets the locks; on the others a locked parameter is not shown (the start's value holds).
  // Hidden for the model or left out of the sheet (#426): not shown, its lock neither; its value stays.
  const lock = (p: LockParam) => (isStart ? <Lock param={p} locked={track.locked} onLock={onLock} /> : null);
  const isLocked = (p: LockParam) => !!track.locked?.includes(p);
  // The light's locks (#426, a hierarchy): on the start keyframe a lock beside each; on the others what is held shows, disabled.
  const start = track.keyframes.find((k) => k.id === START_KEYFRAME);
  const lightHeld = !isStart && isLocked("light") ? heldLight(track) : null;
  const sub = (p: LockParam) => (isStart ? lock(p) : lightHeld && isLocked(p) ? <Held /> : null);
  const subHeld = (p: LockParam) => !isStart && !!lightHeld && isLocked(p);
  const forModel = (p: LightParam) => !hide.params.includes(p);
  const inPanel = (p: LightParam) => forModel(p) && !hide.fields.includes(p);
  const shown = (p: LightParam) => inPanel(p) && (isStart || !(LOCK_PARAMS as readonly string[]).includes(p) || !isLocked(p as LockParam));
  const lockedHere = (isStart ? [] : (track.locked ?? [])).filter((p): p is LightParam & LockParam => (LIGHT_PARAMS as readonly string[]).includes(p) && !LIGHT_SUBLOCKS.includes(p)).filter(forModel);
  const set = (patch: Partial<Keyframe>) => onChange({ ...kf, ...patch });
  const drop = (...keys: (keyof Keyframe)[]) => { const n = { ...kf }; for (const k of keys) delete n[k]; onChange(n); };
  const mode = kf.hue !== undefined ? "colour" : kf.kelvin !== undefined ? "white" : "leave";
  const cct = caps?.cct;
  const fx = kf.effect?.id ?? null;
  // A locked white or colour (#426) is the light of every effect that can show it; the others are not offered.
  const held = isStart ? null : heldLight(track);
  const holds = !!fx && !!held && effectHolds(fx, held);
  const settings = fx ? (holds ? effectSettingsOf(fx, holdEffect(fx, kf.effect?.settings, held!)) : effectSettingsOf(fx, kf.effect?.settings)) : {};
  const heldText = !held ? "" : held.mode === "white" ? `the locked white${held.kelvin !== undefined ? `, ${held.kelvin} K` : ""}`
    : `the locked colour${[held.h !== undefined ? `hue ${Math.round(held.h)}°` : "", held.s !== undefined ? `saturation ${Math.round(held.s * 100)} %` : ""].filter(Boolean).map((x) => `, ${x}`).join("")}`;
  // Which of the effect's light options the lock holds: white or colour always; a value where it is locked too.
  const isLightOpt = (id: string) => !!held && (id === "colorMode" || ((id === "kelvin" || id === "colorKelvin") && held.mode === "white" && held.kelvin !== undefined)
    || (id === "colorHue" && held.mode === "colour" && held.h !== undefined) || (id === "colorSat" && held.mode === "colour" && held.s !== undefined) || (id === "choice" && !!fx && effectLightKind(fx) === "whiteChoice"));
  const fxOpts = fx && m ? effectOptions(m, fx).filter((o) => optionShown(o, settings)) : [];
  const satOpt = fxOpts.find((o) => o.control.id === "colorSat");
  return (
    <View style={s.wrap}>
      {isStart ? <Hint>What the light shows when the flow starts: always power, intensity and the light.</Hint>
        : !hide.fields.includes("at") && <At kf={kf} durationMs={durationMs} onChange={(at) => set({ at })} />}
      <Margins kf={kf} durationMs={durationMs} hide={hide} onChange={onChange} />
      {lockedHere.length > 0 && <Hint>{`Locked on the start keyframe for the whole track: ${lockedHere.map((p) => LOCK_LABELS[p]).join(", ")}.`}</Hint>}
      {shown("power") && <Channel label="Power" fixed={isStart} on={kf.power !== undefined} toggle={(on) => (on ? set({ power: true }) : drop("power"))} lock={lock("power")}>
        <Seg accessibilityLabel="Power" value={kf.power ? "on" : "off"} onChange={(v) => set({ power: v === "on" })} options={[{ id: "off", label: "Off" }, { id: "on", label: "On" }]} block />
      </Channel>}
      {shown("intensity") && <Channel label="Intensity" fixed={isStart} on={kf.intensity !== undefined} toggle={(on) => (on ? set({ intensity: 0.5 }) : drop("intensity"))} lock={lock("intensity")}>
        <Slider label="Intensity" value={Math.round((kf.intensity ?? 0.5) * 100)} min={0} max={100} format={(x) => `${x} %`} onChange={(x) => set({ intensity: x / 100 })} />
        {!!track.offset && kf.intensity !== undefined && <Hint>{`Shown and sent as ${Math.round(shownLevel(track, kf.intensity) * 100)} %: the track's offset is ${fmtOffset(track.offset)}.`}</Hint>}
      </Channel>}
      {/* A keyframe that turns an effect on (#426): the effect's own options are its light. */}
      {!(fx && !isStart) && ((cct && (inPanel("kelvin") || inPanel("gm"))) || (caps?.hsi && inPanel("colour"))) && (
        <Part label="Light">
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Seg accessibilityLabel="White or colour" value={mode} block
                onChange={(v) => {
                  const n: Keyframe = { ...kf };
                  delete n.kelvin; delete n.gm; delete n.hue; delete n.sat;
                  if (v === "white") Object.assign(n, { kelvin: start?.kelvin ?? (cct ? Math.round((cct.min + cct.max) / 200) * 100 : 5600), gm: start?.gm ?? 0 });
                  if (v === "colour") Object.assign(n, { hue: start?.hue ?? 0, sat: start?.sat ?? 1 });
                  onChange(n);
                }}
                options={[...(isStart ? [] : [{ id: "leave" as const, label: "As before" }]),
                  ...(cct && (mode === "white" || inPanel("kelvin") || inPanel("gm")) && (!lightHeld || lightHeld.mode === "white") ? [{ id: "white" as const, label: "White" }] : []),
                  ...(caps?.hsi && (mode === "colour" || inPanel("colour")) && (!lightHeld || lightHeld.mode === "colour") ? [{ id: "colour" as const, label: "Colour" }] : [])]} />
            </View>
            {isStart ? lock("light") : lightHeld && <Held />}
          </View>
          {lightHeld && mode === "leave" && <Hint>{lightHeld.mode === "white" ? "White" : "Colour"} is locked on the start keyframe: setting the light here sets {lightHeld.mode === "white" ? "white" : "a colour"}.</Hint>}
          {mode === "white" && cct && <>
            {inPanel("kelvin") && <Locked lock={sub("kelvin")}><Slider label="White" value={subHeld("kelvin") ? start?.kelvin ?? 5600 : kf.kelvin ?? 5600} min={cct.min} max={cct.max} step={100} disabled={subHeld("kelvin")} format={(x) => `${x} K`} onChange={(x) => set({ kelvin: x })} /></Locked>}
            {cct.gm && inPanel("gm") && <Locked lock={sub("gm")}><Slider label="Green / magenta" value={subHeld("gm") ? start?.gm ?? 0 : kf.gm ?? 0} min={cct.gm.min} max={cct.gm.max} disabled={subHeld("gm")} format={(x) => (x > 0 ? `+${x} M` : x < 0 ? `${-x} G` : "neutral")} onChange={(x) => set({ gm: x })} /></Locked>}
          </>}
          {/* The colour the sliders make, live, drawn as the lanes draw it (#426); hue and saturation each lockable. */}
          {mode === "colour" && inPanel("colour") && (() => {
            const h = subHeld("hue") ? start?.hue ?? 0 : kf.hue ?? 0, sv = subHeld("sat") ? start?.sat ?? 1 : kf.sat ?? 1, both = subHeld("hue") && subHeld("sat");
            return (
              <View style={s.colourWrap}>
                <View style={s.colour}>
                  <View style={s.colourSliders}>
                    <Locked lock={sub("hue")}><Slider label="Hue" value={Math.round(h)} min={0} max={360} disabled={subHeld("hue")} format={(x) => `${x}°`} onChange={(x) => set({ hue: x })} /></Locked>
                    <Locked lock={sub("sat")}><Slider label="Saturation" value={Math.round(sv * 100)} min={0} max={100} disabled={subHeld("sat")} format={(x) => `${x} %`} onChange={(x) => set({ sat: x / 100 })} /></Locked>
                  </View>
                  {/* A tap opens the field to pick the colour by eye (#426). */}
                  <Pressable style={[s.swatch, { backgroundColor: hsiCss(h, sv) }]} disabled={both} onPress={() => setPicking(!picking)} accessibilityRole="button" accessibilityLabel={picking ? "Close the colour field" : "Pick the colour"} />
                </View>
                {picking && !both && <HueSatField hue={h} sat={sv} onChange={(hue, sat) => set({ ...(subHeld("hue") ? {} : { hue }), ...(subHeld("sat") ? {} : { sat }) })} />}
              </View>
            );
          })()}
        </Part>
      )}
      {!!caps?.effects?.length && m && shown("effect") && (
        <Channel label="Effect" on={kf.effect !== undefined} toggle={(on) => (on ? set({ effect: { id: caps.effects![0], settings: effectSettingsOf(caps.effects![0]) } }) : drop("effect"))} lock={lock("effect")}>
          <Choices value={fx ?? "off"} onChange={(v) => { const id = v === "off" ? null : (v as EffectId); set({ effect: id ? { id, settings: effectSettingsOf(id) } : { id: null } }); }}
            options={[{ value: "off", label: "Off (stop)" }, ...caps.effects.map((id) => ({ value: id as string, label: effectName(id), disabled: !!held && !effectHolds(id, held) && id !== fx }))]} />
          {held && !fx && <Hint>{held.mode === "white" ? "Effects that cannot show the locked white" : "Effects that cannot show the locked colour"} are greyed out.</Hint>}
          {fx && held && !holds && <Hint>{effectName(fx)} brings its own light: it cannot show {heldText}. It plays as it is; pick another effect to keep the lock.</Hint>}
          {holds && <Hint>Its light is {heldText}, locked on the start keyframe.</Hint>}
          {fx && EFFECT_OPTIONS[fx] && fxOpts.map((o) => {
            const off = holds && isLightOpt(o.control.id);
            if (o.control.id === "colorSat") return null;
            // The effect's colour as Light's (#426): hue and saturation beside the swatch that opens the colour field.
            if (o.control.id === "colorHue" && satOpt) return (
              <View key="fxcolour" style={s.colourWrap}>
                <View style={s.colour}>
                  <View style={s.colourSliders}>
                    <Slider label="Hue" value={Math.round(o.read(settings))} min={0} max={360} disabled={off} format={(x) => `${x}°`} onChange={(v) => set({ effect: { id: fx, settings: o.write(settings, v) } })} />
                    <Slider label="Saturation" value={Math.round(satOpt.read(settings) * 100)} min={0} max={100} disabled={off} format={(x) => `${x} %`} onChange={(v) => set({ effect: { id: fx, settings: satOpt.write(settings, v / 100) } })} />
                  </View>
                  <Pressable style={[s.swatch, { backgroundColor: hsiCss(o.read(settings), satOpt.read(settings)) }]} disabled={off} onPress={() => setFxPicking(!fxPicking)} accessibilityRole="button" accessibilityLabel={fxPicking ? "Close the colour field" : "Pick the effect's colour"} />
                </View>
                {fxPicking && !off && <HueSatField hue={o.read(settings)} sat={satOpt.read(settings)} onChange={(h, sv) => set({ effect: { id: fx, settings: { ...settings, color: { h, s: sv } } } })} />}
              </View>
            );
            return o.control.kind === "choice"
              ? <Part key={o.control.id} label={o.control.label}><Choices disabled={off} value={o.read(settings)} onChange={(v) => set({ effect: { id: fx, settings: o.write(settings, v) } })} options={o.control.options.map((x) => ({ value: x.value as number, label: x.label }))} /></Part>
              : o.control.kind === "range" ? <Slider key={o.control.id} label={o.control.label} value={o.read(settings)} min={o.control.min} max={o.control.max} step={o.control.step} disabled={off}
                format={(v) => ((o.control as { max: number }).max === 11 && v === 11 ? "Random" : formatValue((o.control as { format: "plain" }).format, v))} onChange={(v) => set({ effect: { id: fx, settings: o.write(settings, v) } })} /> : null;
          })}
        </Channel>
      )}
      {caps?.curves && shown("curve") && (
        <Channel label="Dimming curve" on={kf.curve !== undefined} toggle={(on) => (on ? set({ curve: "linear" }) : drop("curve"))} lock={lock("curve")}>
          <Choices value={kf.curve ?? "linear"} onChange={(v) => set({ curve: v as Curve })} options={CURVES.map((c) => ({ value: c as string, label: CURVE_LABELS[c] }))} />
        </Channel>
      )}
      <Hint>{`At the playhead: ${readout}`}</Hint>
      <Hint>Values jump at the keyframe; a fade on the strip before it blends into them instead.</Hint>
      {!isStart && <Button kind="danger" icon="trash" label="Delete keyframe" onPress={onDelete} />}
    </View>
  );
}

export function CameraKeyframe({ kf, durationMs, hide = NO_HIDES, onChange, onDelete }: { kf: Keyframe; durationMs: number; /** What the account leaves out (#426): its time and margins. */ hide?: PanelHides; onChange: (k: Keyframe) => void; onDelete: () => void }) {
  const s = useStyles();
  const isStart = kf.id === START_KEYFRAME;
  const controls = kf.controls ?? {};
  const put = (id: string, v: Value | undefined) => { const c = { ...controls }; if (v === undefined) delete c[id]; else c[id] = v; onChange({ ...kf, controls: c }); };
  const first = (c: Control): Value => (c.kind === "switch" ? true : c.kind === "choice" ? c.options[0].value : c.kind === "range" || c.kind === "number" ? c.min : 0);
  return (
    <View style={s.wrap}>
      {isStart ? <Hint>What the camera does when the flow starts: it stops recording, so a flow never starts in the middle of a take.</Hint>
        : !hide.fields.includes("at") && <At kf={kf} durationMs={durationMs} onChange={(at) => onChange({ ...kf, at })} />}
      <Margins kf={kf} durationMs={durationMs} hide={hide} onChange={onChange} />
      {FLOW_CAMERA_CONTROLS.map((c) => {
        const on = controls[c.id] !== undefined, v = controls[c.id];
        return (
          <Channel key={c.id} label={`${c.group} · ${c.label}`} on={on} toggle={(x) => put(c.id, x ? first(c) : undefined)}>
            {c.kind === "switch" ? <Seg accessibilityLabel={c.label} value={v ? "on" : "off"} onChange={(x) => put(c.id, x === "on")} options={[{ id: "off", label: c.id === "record" ? "Stop" : "Off" }, { id: "on", label: c.id === "record" ? "Record" : "On" }]} block />
              : c.kind === "choice" ? <Choices value={v as number} onChange={(x) => put(c.id, x)} options={c.options.map((o) => ({ value: o.value as number, label: o.label }))} />
              : c.kind === "range" || c.kind === "number" ? <Slider label={c.label} value={Number(v)} min={c.min} max={c.max} step={c.kind === "range" ? c.step : 1} format={(x) => (c.kind === "range" ? formatValue(c.format, x) : String(x))} onChange={(x) => put(c.id, x)} /> : null}
          </Channel>
        );
      })}
      <Hint>A camera's values jump at the keyframe; they never fade.</Hint>
      {!isStart && <Button kind="danger" icon="trash" label="Delete keyframe" onPress={onDelete} />}
    </View>
  );
}

export function FadeInspect({ kf, track, onChange, onStepped }: { kf: Keyframe; track: FlowTrack; onChange: (curve: Curve | null) => void; onStepped: (stepped: boolean) => void }) {
  const s = useStyles();
  // How the fade runs is a choice only while native fades are on (off since #426).
  const native = NATIVE_FADES && !!fixtureKind(track.model)?.caps.fade;
  return (
    <View style={s.wrap}>
      <Seg accessibilityLabel="Transition" value={kf.fadeIn ? "fade" : "jump"} onChange={(v) => onChange(v === "fade" ? kf.fadeIn ?? "linear" : null)} options={[{ id: "jump", label: "Jump" }, { id: "fade", label: "Fade" }]} block />
      {kf.fadeIn && <Part label="Curve"><Choices value={kf.fadeIn} onChange={(c) => onChange(c as Curve)} options={CURVES.map((c) => ({ value: c as string, label: CURVE_LABELS[c] }))} /></Part>}
      {kf.fadeIn && native && <Part label="Run by"><Seg accessibilityLabel="How the fade runs" value={kf.fadeStepped ? "steps" : "light"} onChange={(v) => onStepped(v === "steps")} options={[{ id: "light", label: "The light" }, { id: "steps", label: "Steps" }]} block /></Part>}
      <Hint>{kf.fadeIn ? "Everything that differs between the two keyframes blends over the gap." : "The light keeps the earlier values and jumps to these at the keyframe."}</Hint>
    </View>
  );
}

export function MarkerInspect({ m, durationMs, onChange, onDelete }: { m: FlowMarker; durationMs: number; onChange: (fn: (m: FlowMarker) => FlowMarker) => void; onDelete: () => void }) {
  const s = useStyles();
  return (
    <View style={s.wrap}>
      <Part label="Name"><Input value={m.name} maxLength={MARKER_NAME_MAX} onChangeText={(name) => onChange((x) => ({ ...x, name }))} /></Part>
      <Slider label="At" value={m.at} min={0} max={durationMs} step={SNAP_MS} format={fmtSeconds} onChange={(at) => onChange((x) => ({ ...x, at, ...(x.end !== undefined && x.end <= at ? { end: Math.min(durationMs, at + SNAP_MS) } : {}) }))} />
      <Toggle label="A range" value={m.end !== undefined} onChange={(on) => onChange((x) => { const n = { ...x }; if (on) n.end = Math.min(durationMs, x.at + 2000); else delete n.end; return n; })} />
      {m.end !== undefined && <Slider label="Until" value={m.end} min={Math.min(durationMs, m.at + SNAP_MS)} max={durationMs} step={SNAP_MS} format={fmtSeconds} onChange={(end) => onChange((x) => ({ ...x, end }))} />}
      <Button kind="danger" icon="trash" label="Delete marker" onPress={onDelete} />
    </View>
  );
}

/** A group's name as typed: a name emptied while typing is kept here, not saved. */
function GroupName({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(name);
  return <Input value={text} maxLength={GROUP_NAME_MAX} accessibilityLabel="Group name" onChangeText={(v) => { setText(v); if (v.trim()) onRename(v); }} />;
}

/** What a track's sheet does with groups (#518): put the track into one (null: out of it; "new": a new one), rename or remove its group. */
export interface GroupActions { groups: readonly FlowGroup[]; /** The group its composition has it in (#709), which only the composition changes. */ theirs?: string; onGroup: (id: string | null) => void; onRename: (id: string, name: string) => void; onRemoveGroup: (id: string) => void }

export function TrackInspect({ t, called, tracks, readout, devices, onChange, onDelete, group }: { t: FlowTrack; /** A track by name, with the nested composition its light is on. */ called: (t: FlowTrack) => string; /** The flow's tracks: a device another unmuted one has is not offered. */ tracks: readonly FlowTrack[]; /** What the track shows at the playhead, in words. */ readout: string; devices: HardwareDevice[]; onChange: (fn: (t: FlowTrack) => FlowTrack) => void; onDelete: () => void; group: GroupActions }) {
  const s = useStyles();
  const { c } = useTheme();
  const m = modelOf(t.model);
  const fits = devices.filter((d) => d.body.model === t.model), own = ownDevice(t), nameOf = (id: string) => devices.find((d) => d.id === id)?.name ?? "a device that is gone";
  const mine = group.groups.find((g) => g.tracks.includes(t.id)), other = clashes(tracks).get(t.id)?.[0];
  return (
    <View style={s.wrap}>
      {other && <Banner kind="warn" title={`${devices.find((d) => d.id === t.device)?.name ?? "Its device"} is also on ${called(other)}`} meta="Neither track drives it until one is muted or gets another device." />}
      {t.from ? <Text style={s.label}>{called(t)}</Text> : <Part label="Name"><Input value={t.name} maxLength={60} onChangeText={(name) => onChange((x) => ({ ...x, name }))} /></Part>}
      <Text style={s.note}>{m ? `${m.brand} ${m.model}` : t.model}</Text>
      {t.from && <Hint>A light of a composition: its name and colour are set there, in the Studio.</Hint>}
      <Part label="Drives">
        {/* A composition's light: the composition's device until this flow picks another one, for itself only (#709). */}
        <Choices value={(t.from ? own : t.device) ?? ""} onChange={(id) => onChange((x) => setTrackDevice(x, id || null))} options={[{ value: "", label: !t.from ? "Nothing yet" : t.base ? `As the composition (${nameOf(t.base)})` : "As the composition (no device)" },
          ...(own && !fits.some((d) => d.id === own) ? [{ value: own, label: nameOf(own) }] : []),
          ...fits.filter((d) => !t.from || d.id !== t.base).map((d) => { const by = tracks.find((x) => x.id !== t.id && x.device === d.id && !x.muted); return { value: d.id, label: by ? `${d.name} · on ${called(by)}` : d.name, disabled: !!by && d.id !== t.device }; })]} />
        {!fits.length && <Hint>No device of this model yet: add one in Hardware.</Hint>}
        {own && <Hint>Picked in this flow only: the composition and other flows keep theirs.</Hint>}
      </Part>
      <Toggle label="Muted" meta="Left out of playback and Live; its device is free for another track" value={!!t.muted} onChange={(on) => onChange((x) => setTrackFlag(x, "muted", on))} />
      <Toggle label="Solo" meta="Only soloed tracks are driven, the flow's other lights are dark" value={!!t.solo} onChange={(on) => onChange((x) => setTrackFlag(x, "solo", on))} />
      {m?.type === "light" && <>
        <Slider label="Intensity offset" value={t.offset ?? 0} min={-100} max={100} step={1} format={fmtOffset} onChange={(v) => onChange((x) => setOffset(x, v))} />
        <Hint>{`Added to every keyframe as it plays, between 0 and 100 %; the keyframes stay as they are. At the playhead: ${readout}`}</Hint>
        {!!t.offset && <Button kind="secondary" icon="undo" label="No offset" onPress={() => onChange((x) => setOffset(x, 0))} />}
      </>}
      {/* Groups (#518): lights in a mesh that get one message where they all change the same way. */}
      {groupable(t) && <Part label="Group">
        <Choices value={mine?.id ?? ""} onChange={(id) => group.onGroup(id || null)} options={[{ value: "", label: "No group" }, ...group.groups.map((g) => ({ value: g.id, label: g.name })), { value: "new", label: "New group" }]} />
        {mine && <GroupName key={mine.id} name={mine.name} onRename={(name) => group.onRename(mine.id, name)} />}
        <Hint>Lights of a group change at the same moment where they change the same way.</Hint>
        {mine && <Button kind="secondary" icon="trash" label="Delete the group" onPress={() => group.onRemoveGroup(mine.id)} />}
      </Part>}
      {t.from && isMeshLight(t.model) && <Part label="Group"><Text style={s.label}>{group.theirs ?? "No group"}</Text><Hint>Set in the composition, in the Studio. Lights of a group change at the same moment where they change the same way.</Hint></Part>}
      {!t.from && <Part label="Colour">
        <View style={s.chips}>{Array.from({ length: TRACK_COLORS }, (_, i) => <Chip key={i} label={String(i + 1)} swatch={catColor(c, i + 1)} selected={(t.color ?? 0) === i} onPress={() => onChange((x) => ({ ...x, color: i }))} />)}</View>
      </Part>}
      {!t.from && <Button kind="danger" icon="trash" label="Delete track" onPress={onDelete} />}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 14, paddingBottom: 8 },
  part: { gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { ...type("label", "semibold"), color: c.text },
  note: { ...type("caption"), color: c.textDim },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  colourWrap: { gap: 12 },
  colour: { flexDirection: "row", alignItems: "stretch", gap: 12 },
  colourSliders: { flex: 1, gap: 8 },
  // A light's colour is content, like a photo: only its frame is a token.
  swatch: { width: 80, minHeight: 64, borderRadius: 8, borderWidth: 1, borderColor: c.border },
}));
