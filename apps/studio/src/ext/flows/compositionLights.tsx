// Lights on a composition (docs/features/compositions.md, "Lights"; #616): what the Flows extension adds to its window. A
// light is moved and turned on the drawing, no more; it names the device it drives. In a template it is a slot that each
// instance fills in its form. The devices are the account's.
import { useEffect, useMemo, useState } from "preact/hooks";
import { Button, cx, EmptyState, PropertyLine, PropertyRow, PropertySection, Segmented, Select, Slider, TextInput } from "@openclapper/design";
import { angleTo, inSteps, newId, norm, ObjectView, toEdit, toPx } from "@openclapper/draw";
import { CATALOGUE, compareNames, modelOf } from "@openclapper/ext-hardware";
import { addLightGroup, FLOW_GROUPS_MAX, GROUP_NAME_MAX, isMeshLight, removeLightGroup, renameLightGroup, setLightGroup, type CompLights, BEAM_MAX, BEAM_MIN, beamAngleOf, COMP_LIGHTS_MAX, devicesOf, isBlank, isCeiling, keptLights, LIGHTS_PART, lightsOf, programmed, round, tracksOfLight, TRACK_COLORS, widgetShape, type CompLight, type LightData, type StageMount } from "@openclapper/ext-flows";
import { BOARD_UNIT, holdsComposition, symbolsOf, type Mark } from "@openclapper/model";
import type { FileRec } from "../../api";
import { count } from "../../count";
import * as store from "../../files";
import { registerPartUi, type PartContext, type PartView } from "../../composition/partUi";
import { readerIn, type Files } from "../../composition/read";
import { confirm } from "../../hosts";
import { labelOf } from "../../props";
import { keyFor } from "../../shortcuts";
import { bodyOf } from "./facts";
import { MiniWidget, MOUNTS } from "./stage";
import "./compositionLights.css";

const LIGHTS = CATALOGUE.filter((m) => m.type === "light");
const pct = (v: number) => `${v * 100}%`;
const modelText = (id: string) => { const m = modelOf(id); return m ? `${m.brand} ${m.model}` : id; };
/** On screen: how far a light can be pressed around its middle, and how far off it is turned by. */
const REACH = 24, ARM = 46;

/** The compositions that name each device, by the device: their own lights, not those of what is nested. */
function namedBy(files: Files, but: string): Map<string, string[]> {
  const out = new Map<string, string[]>(), read = readerIn(files);
  for (const f of files.values()) {
    if (f.type !== "composition" || f.deleted_at || f.id === but) continue;
    for (const m of read.of(f.id)?.marks ?? []) { const d = m.id.includes(".") || m.part !== LIGHTS_PART ? null : (m.data as LightData).device; if (d) out.set(d, [...new Set([...(out.get(d) ?? []), labelOf(f)])]); }
  }
  return out;
}

/** The device of a light, of its model; one that another composition names is offered too, with that composition's name. */
function DeviceSelect({ l, value, devices, others, disabled, onChange }: { l: Pick<CompLight, "name" | "model">; value: string | null; devices: readonly FileRec[]; others: ReadonlyMap<string, string[]>; disabled: boolean; onChange: (id: string | null) => void }) {
  const fits = devices.filter((d) => (d.body as { model?: string }).model === l.model).sort((a, b) => compareNames(a.name, b.name));
  const options = [{ value: "", label: "No device" }, ...(value && !fits.some((d) => d.id === value) ? [{ value, label: "A device that is gone" }] : []), ...fits.map((d) => { const by = others.get(d.id); return { value: d.id, label: by ? `${d.name} · also ${by.join(", ")}` : d.name }; })];
  return <Select size="sm" aria-label={`Device for ${l.name}`} value={value ?? ""} disabled={disabled} options={options} onChange={(id: string) => onChange(id || null)} />;
}

function useLights(ctx: PartContext): PartView {
  const { at, draw, marks, locked, zoom } = ctx, inst = at === "instance", editing = !locked && !inst;
  const { files: home } = store.useRoot("home"), devices = useMemo(() => (home ?? []).filter((d) => d.type === "device" && !d.deleted_at), [home]);
  const others = useMemo(() => namedBy(ctx.files, ctx.f.id), [ctx.files, ctx.f.id]);
  const [sel, setSel] = useState<string | null>(null);
  const kept = lightsOf(inst ? ctx.base : ctx.data), set = devicesOf(ctx.data), light = kept.lights.find((l) => l.id === sel) ?? null;
  // One selection: a drawing that is chosen lets go of the light.
  useEffect(() => { if (draw.ids.length) setSel(null); }, [draw.ids.join()]);
  const pick = (id: string | null) => { if (id && draw.ids.length) draw.select([]); setSel(id); if (id) ctx.show(inst ? "set" : "properties"); };
  const change = (fn: (ls: CompLight[]) => CompLight[], step = true) => ctx.change((data) => { const d = lightsOf(data); return keptLights({ ...d, lights: fn(d.lights) }); }, step);
  const regroup = (fn: (d: CompLights) => CompLights) => ctx.change((data) => keptLights(fn(lightsOf(data))));
  const groupOf = (l: CompLight) => kept.groups?.find((g) => g.lights.includes(l.id));
  const patch = (id: string, c: Partial<CompLight>, step = true) => change((ls) => ls.map((l) => { if (l.id !== id) return l; const n = { ...l, ...c }; for (const k of ["mount", "angle", "color"] as const) if (n[k] === undefined) delete n[k]; return n; }), step);
  const deviceOf = (l: CompLight) => (inst ? set[l.id] : l.device) ?? null;
  const setDevice = (l: CompLight, id: string | null) => {
    if (!inst) { patch(l.id, { device: id }); return; }
    const { [l.id]: _was, ...rest } = devicesOf(ctx.data), known = new Set([...kept.lights, ...(kept.removed ?? [])].map((x) => x.id));
    const next = { ...Object.fromEntries(Object.entries(rest).filter(([k]) => known.has(k))), ...(id ? { [l.id]: id } : {}) };
    ctx.change(() => (Object.keys(next).length ? { devices: next } : undefined));
  };
  const add = (model: string) => {
    if (kept.lights.length >= COMP_LIGHTS_MAX) return;
    const id = newId("l"), base = modelOf(model)?.model ?? "Light", names = [...kept.lights, ...(kept.removed ?? [])].map((l) => l.name);
    let n = 1;
    while (names.includes(`${base} ${n}`)) n++;
    const used = new Set(kept.lights.map((l) => l.color)), [x, y] = ctx.middle();
    const color = Array.from({ length: TRACK_COLORS }, (_, i) => i).find((i) => !used.has(i)) ?? kept.lights.length % TRACK_COLORS;
    change((ls) => [...ls, { id, name: `${base} ${n}`, model, color, x: round(x), y: round(y), rot: 0, ...(at === "template" ? {} : { device: null }) }]);
    draw.setTool("select"); pick(id);
  };
  /** The flows that have something for a light, here or in what this one is placed in. */
  const flowsOf = (id: string) => [...ctx.files.values()].flatMap((x) => {
    if (x.type !== "flow" || x.deleted_at) return [];
    const ts = tracksOfLight(bodyOf(x), id, (comp) => holdsComposition(comp, ctx.f.id, ctx.files)).filter((t) => !isBlank(t));
    return ts.length ? [{ flow: x, keys: ts.reduce((n, t) => n + programmed(t), 0) }] : [];
  });
  /** Taken off. One that flows have keyframes for is asked about and listed, so it can be put back and finds them again. */
  const remove = async (id: string) => {
    const l = kept.lights.find((x) => x.id === id), by = flowsOf(id);
    if (!l || locked) return;
    if (by.length && !(await confirm({ title: `Remove “${l.name}”?`, message: `${by.map((x) => `“${labelOf(x.flow)}” (${count(x.keys, "keyframe")})`).join(", ")} ${by.length > 1 ? "use" : "uses"} it. What is programmed is kept there, hidden; put back, the light has it again.`, confirmLabel: "Remove the light", danger: true }))) return;
    ctx.change((data) => { const d = lightsOf(data), x = d.lights.find((y) => y.id === id); return x ? keptLights({ ...d, lights: d.lights.filter((y) => y !== x), removed: [...(d.removed ?? []), ...(by.length ? [x] : [])].slice(-COMP_LIGHTS_MAX) }) : data; });
    setSel(null);
  };
  const putBack = (id: string) => { ctx.change((data) => { const d = lightsOf(data), x = d.removed?.find((y) => y.id === id); return x ? keptLights({ ...d, lights: [...d.lights, x], removed: d.removed!.filter((y) => y !== x) }) : data; }); pick(id); };
  const forGood = async (l: CompLight) => {
    if (!(await confirm({ title: `Delete “${l.name}” for good?`, message: "It cannot be put back any more. The flows show its track without a light until its keyframes are deleted there.", confirmLabel: "Delete for good", danger: true }))) return;
    ctx.change((data) => { const d = lightsOf(data); return keptLights({ ...d, removed: d.removed?.filter((y) => y.id !== l.id) }); });
  };

  const grab = (e: PointerEvent, m: Mark, how: "move" | "turn") => {
    if (e.button !== 0 || (editing && !draw.pointing)) return;
    e.stopPropagation(); pick(m.id);
    if (!editing) return;
    if (how === "turn") { draw.drag(e, { slop: 0, cursor: "grabbing", apply: (q, k) => patch(m.id, { rot: Math.round(norm(inSteps(angleTo(toPx([m.x, m.y], draw.paper), toPx(q, draw.paper)), k.shift ? 1 : 15))) }, false) }); return; }
    const from = draw.at(e), rest = marks.filter((x) => x !== m), to = draw.targets(undefined, { xs: rest.map((x) => x.x), ys: rest.map((x) => x.y) });
    draw.drag(e, { cursor: "grabbing", apply: (q, k) => { const d = draw.snapped({ x: m.x, y: m.y, w: 0, h: 0 }, [q[0] - from[0], q[1] - from[1]], to, k); patch(m.id, { x: round(m.x + d[0]), y: round(m.y + d[1]) }, false); } });
  };
  const symbols = useMemo(() => symbolsOf({ marks: [...marks] }, { letters: 12 / zoom / BOARD_UNIT }), [marks, zoom]);
  const over = (
    <span className={cx("cl-lights", draw.pointing || inst || locked ? "" : "is-off")}>
      {symbols.map((o) => <ObjectView key={o.id} o={toEdit(o)} vh={1000} />)}
      {marks.map((m) => {
        const on = m.id === sel, a = (m.rot * Math.PI) / 180, l = m.data as LightData;
        return [
          <span key={m.id} className={cx("cl-hit", on && "is-on", editing && "is-movable")} data-light={m.id} style={{ left: pct(m.x), top: pct(m.y), "--r": `${REACH}px` }} title={l.name} onPointerDown={(e) => grab(e, m, "move")} />,
          on && editing && !isCeiling(l) && <span key={`${m.id}t`} className="cl-turn" style={{ left: `calc(${pct(m.x)} + ${Math.cos(a) * ARM}px * var(--inv, 1))`, top: `calc(${pct(m.y)} + ${Math.sin(a) * ARM}px * var(--inv, 1))` }} title={`Turn (${keyFor("flows", "turnFree")}: free)`} onPointerDown={(e) => grab(e, m, "turn")} />,
        ];
      })}
    </span>
  );

  const rows = kept.lights.map((l) => (
    <li key={l.id} className={cx("is-link", sel === l.id && "is-current")} onClick={() => pick(l.id)} style={l.color !== undefined ? { "--track-c": `var(--cat-${l.color + 1})` } : undefined}>
      <span className="cl-colour" /><span className="cl-mini"><MiniWidget tr={{ ...l, device: null, keyframes: [] }} mount={l.mount} /></span>
      <span className="cp-list__text"><strong>{l.name}</strong><small>{modelText(l.model)}{at === "template" ? "" : ` · ${deviceOf(l) ? devices.find((d) => d.id === deviceOf(l))?.name ?? "Device gone" : "No device"}`}{groupOf(l) ? ` · in “${groupOf(l)!.name}”` : ""}</small></span>
      {!inst && <Button size="sm" variant="quiet" icon="trash" label={`Remove ${l.name}`} disabled={locked} onClick={(e) => { e.stopPropagation(); void remove(l.id); }} />}
    </li>
  ));
  const used = light && !inst ? flowsOf(light.id) : [];
  const removed = inst || !kept.removed?.length ? null : (
    <>
      <p className="cl-heading">Removed, kept by flows</p>
      <ul className="cp-list">{kept.removed.map((l) => { const by = flowsOf(l.id); return (
        <li key={l.id} style={l.color !== undefined ? { "--track-c": `var(--cat-${l.color + 1})` } : undefined}>
          <span className="cl-colour" />
          <span className="cp-list__text"><strong>{l.name}</strong><small>{by.length ? by.map((x) => `${labelOf(x.flow)}: ${count(x.keys, "keyframe")}`).join(", ") : "No flow has anything for it any more"}</small></span>
          <Button size="sm" disabled={locked} onClick={() => putBack(l.id)}>Put back</Button>
          <Button size="sm" variant="quiet" icon="trash" label={`Delete ${l.name} for good`} disabled={locked} onClick={() => void forGood(l)} />
        </li>
      ); })}</ul>
    </>
  );
  const mine = light && groupOf(light);
  const beam = light ? light.angle ?? beamAngleOf(widgetShape(light.model)) : 0;
  return {
    over,
    adds: inst ? undefined : { id: "add-light", label: "Add a light", icon: "light-fixture", disabled: !editing, button: { text: true }, items: LIGHTS.map((m) => ({ id: `add-light-${m.id}`, label: `${m.brand} ${m.model}`, run: () => add(m.id) })) },
    panel: {
      id: "lights", title: `Lights · ${kept.lights.length}`, icon: "light-fixture",
      body: rows.length || removed ? <>{rows.length > 0 && <ul className="cp-list">{rows}</ul>}{removed}</> : <EmptyState icon="light-fixture" title="No lights">{inst ? "The template has none." : "Add a light above: in a flow each one is a track."}</EmptyState>,
    },
    properties: light && !inst ? (
      <PropertySection title="Light" icon="light-fixture">
        <PropertyLine label="Name"><TextInput size="sm" className="dr-grow" aria-label="Name of the light" value={light.name} maxLength={60} required onCommit={(name) => patch(light.id, { name })} /></PropertyLine>
        <PropertyRow label="Model" value={modelText(light.model)} />
        {at === "template" ? <PropertyRow label="Device" value="Set in each instance" /> : <PropertyLine label="Device"><DeviceSelect l={light} value={light.device ?? null} devices={devices} others={others} disabled={locked} onChange={(id) => setDevice(light, id)} /></PropertyLine>}
        <PropertyLine label="Colour"><span className="fl-swatches" role="radiogroup" aria-label="Colour">{Array.from({ length: TRACK_COLORS }, (_, i) => <button key={i} type="button" role="radio" aria-checked={light.color === i} aria-label={`Colour ${i + 1}`} className={cx("fl-swatch", light.color === i && "is-on")} style={{ background: `var(--cat-${i + 1})` }} onClick={() => patch(light.id, { color: i })} />)}</span></PropertyLine>
        <PropertyLine label="Mounted"><Segmented label="Mounted" value={isCeiling(light) ? "ceiling" : "aimed"} options={MOUNTS} onChange={(v) => patch(light.id, { mount: v === "ceiling" ? (v as StageMount) : undefined })} /></PropertyLine>
        {!isCeiling(light) && <>
          <PropertyLine label="Beam"><Slider aria-label="Beam angle" value={beam} min={BEAM_MIN} max={BEAM_MAX} step={5} onChange={(v: number) => patch(light.id, { angle: Math.round(v) }, false)} /><b className="fl-num">{beam}°</b></PropertyLine>
          <PropertyLine label="Turned"><Button size="sm" variant="quiet" icon="rotate" label="Turn left 15°" onClick={() => patch(light.id, { rot: (light.rot + 345) % 360 })} /><b className="fl-num">{light.rot}°</b><Button size="sm" variant="quiet" icon="rotate-cw" label="Turn right 15°" onClick={() => patch(light.id, { rot: (light.rot + 15) % 360 })} /></PropertyLine>
        </>}
        {/* Groups (#709): mesh lights a flow sends as one message, as with its own groups. */}
        {isMeshLight(light.model) && <>
          <PropertyLine label="Group"><Select size="sm" aria-label="Group" value={mine?.id ?? ""} disabled={locked} onChange={(v: string) => regroup((d) => (v === "new" ? addLightGroup(d, newId("g"), light.id) : setLightGroup(d, light.id, v || null)))}
            options={[{ value: "", label: "No group" }, ...(kept.groups ?? []).map((g) => ({ value: g.id, label: g.name })), { value: "new", label: "New group", disabled: (kept.groups?.length ?? 0) >= FLOW_GROUPS_MAX }]} /></PropertyLine>
          {mine && <PropertyLine label="Its name"><TextInput size="sm" className="dr-grow" aria-label="Group name" value={mine.name} maxLength={GROUP_NAME_MAX} required disabled={locked} onCommit={(name) => regroup((d) => renameLightGroup(d, mine.id, name))} /></PropertyLine>}
          <p className="cl-note">In a flow, lights of a group change at the same moment where they change the same way.</p>
          {mine && <div className="dr-bar"><Button size="sm" variant="quiet" icon="trash" disabled={locked} onClick={() => regroup((d) => removeLightGroup(d, mine.id))}>Delete the group</Button></div>}
        </>}
        {used.length > 0 && <PropertyRow label="Flows" value={used.map((x) => `${labelOf(x.flow)} (${count(x.keys, "keyframe")})`).join(", ")} />}
        <div className="dr-bar"><Button size="sm" variant="quiet" icon="trash" onClick={() => void remove(light.id)}>Remove the light</Button></div>
      </PropertySection>
    ) : null,
    form: inst && kept.lights.length ? (
      <PropertySection title="Lights" icon="light-fixture">
        {kept.lights.map((l) => <div key={l.id} className={cx("cp-row", sel === l.id && "is-current")} onPointerDown={() => setSel(l.id)}><PropertyRow label={l.name}><DeviceSelect l={l} value={set[l.id] ?? null} devices={devices} others={others} disabled={locked} onChange={(id) => setDevice(l, id)} /></PropertyRow></div>)}
        {kept.groups?.map((g) => { const ls = kept.lights.filter((l) => g.lights.includes(l.id)); return ls.length > 0 && <p key={g.id} className="cl-note">Group <strong>{g.name}</strong>, set in the template: {ls.map((l) => l.name).join(", ")}</p>; })}
      </PropertySection>
    ) : undefined,
    remove: () => { if (!light || !editing) return false; void remove(light.id); return true; },
    clear: () => { if (!sel) return false; setSel(null); return true; },
    status: kept.lights.length ? count(kept.lights.length, "light") : undefined,
  };
}
registerPartUi({ extension: "flows", use: useLights });
