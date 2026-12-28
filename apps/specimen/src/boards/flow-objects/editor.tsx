// A flow object's editor (#616): a window of its own on `AppFrame`. The thing is drawn with the drawing module on the
// stage's dark paper (the Studio's `StagePane`, so tools, snapping, the light widgets, moving and turning a light are
// today's), its lights are listed beside it, each with its name, model, device and colour, and the flows that use it
// are named. Everything runs on a copy of the board's fake object.
import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Button, Confirm, ContextMenu, DropdownMenu, EmptyState, LockControl, Popover, PropertyList, PropertyRow, PropertySection, SavedMark, Segmented, Select, Slider, TextInput, Toast, cx,
  type DockLayout, type DockPanel,
} from "@openclapper/design";
import { DrawInspector, DrawLayers, History, useDraw, useDrawView, type DrawMenuEntry } from "@openclapper/draw";
import { BEAM_MAX, BEAM_MIN, beamAngleOf, STAGE_DRAW_COLOUR, stageScale, TRACK_COLORS, widgetShape, type Flow, type FlowStage, type StageMount } from "@openclapper/ext-flows";
import { MiniWidget, STAGE_CELL, STAGE_HINTS, STAGE_UNIT, StagePane, stagePaper, type StageSel } from "@studio/ext/flows/stage";
import { keyFor, tip } from "@studio/shortcuts";
import { count, DEVICES, deviceName, MODEL_NAMES, NEW_OBJECT, OBJECTS, usesOf, type FlowObject, type ObjLight } from "./data";
import { FLOW_SLATE, OBJECT_SLATE } from "./lanes";

export interface EditorOpts {
  object?: "new" | "car-a" | "office";
  /** The light selected at the start. */
  light?: string;
  /** The question before a light that flows use is removed. */
  asks?: boolean;
  /** After it: the light is listed as removed, to put back. */
  removed?: boolean;
}

type Doc = FlowObject & { removed: ObjLight[] };

/** A flow object in its window. */
export function ObjectEditor(o: EditorOpts) {
  const first: Doc = { ...(o.object === "new" ? NEW_OBJECT : OBJECTS.find((x) => x.id === (o.object ?? "car-a"))!), removed: [] };
  const start: Doc = o.removed ? { ...first, lights: first.lights.filter((l) => l.id !== "tail"), removed: first.lights.filter((l) => l.id === "tail") } : first;
  const [doc, setDoc] = useState(start), [sel, setSel] = useState<StageSel>(o.light ? { kind: "light", track: o.light } : null);
  const [ask, setAsk] = useState<string | null>(o.asks ? o.light ?? null : null), [said, setSaid] = useState<string | null>(o.removed ? "“Tail” removed from “Car A”" : null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: DrawMenuEntry[] } | null>(null);
  const [tags, setTags] = useState(false), [over, setOver] = useState<string | null>(null);
  const panels0: DockLayout = { left: { tabs: ["lights", "layers"] }, right: { dir: "col", kids: [{ tabs: ["props"] }, { tabs: ["uses"] }], sizes: [0.62, 0.38] } };
  const [layout, setLayout] = useState(panels0);
  const now = useRef(doc), hist = useRef<History<Doc> | null>(null), history = (hist.current ??= new History<Doc>());
  const show = (d: Doc | undefined) => { if (d) { now.current = d; setDoc(d); } };
  const change = (fn: (d: Doc) => Doc) => { history.record(now.current); show(fn(now.current)); };
  const undo = () => show(history.undo(now.current)), redo = () => show(history.redo(now.current));

  // The paper as a stage with one track per light, lit at a level of its own so the beams show: the object has no keyframes.
  const stage: FlowStage = { id: "paper", name: doc.name, aspect: doc.aspect, cols: doc.cols, objects: doc.objects, lights: doc.lights.map((l) => ({ track: l.id, x: l.x, y: l.y, rot: l.rot, ...(l.mount ? { mount: l.mount } : {}), ...(l.angle ? { angle: l.angle } : {}) })) };
  const flow: Flow = { id: doc.id, name: doc.name, durationMs: 1000, loop: false, updatedAt: "", tracks: doc.lights.map((l) => ({ id: l.id, name: l.name, model: l.model, device: l.device, color: l.color, keyframes: [{ id: "start", at: 0, power: true, intensity: 0.35, kelvin: 5600, gm: 0 }] })) };
  const changeStage = (fn: (s: FlowStage) => FlowStage) => change((d) => {
    const cur: FlowStage = { ...stage, objects: d.objects, lights: d.lights.map((l) => ({ track: l.id, x: l.x, y: l.y, rot: l.rot, ...(l.mount ? { mount: l.mount } : {}), ...(l.angle ? { angle: l.angle } : {}) })) }, n = fn(cur);
    return { ...d, objects: n.objects, lights: d.lights.map((l) => { const at = n.lights.find((x) => x.track === l.id); if (!at) return l; const { mount: _m, angle: _a, ...rest } = l; return { ...rest, x: at.x, y: at.y, rot: at.rot, ...(at.mount ? { mount: at.mount } : {}), ...(at.angle ? { angle: at.angle } : {}) }; }) };
  });
  const draw = useDraw({
    objects: doc.objects, onObjects: (objects) => change((d) => ({ ...d, objects })), steps: { begin: () => history.begin(), end: () => history.end(), cancel: () => show(history.cancel()) },
    paper: stagePaper(stage), scale: stageScale(stage), unit: STAGE_UNIT, readonly: false,
    selection: sel?.kind === "obj" ? sel.ids : [], onSelect: (ids) => setSel(ids.length ? { kind: "obj", ids } : null),
    grid: STAGE_CELL, lines: () => ({ xs: doc.lights.map((l) => l.x), ys: doc.lights.map((l) => l.y) }),
    theme: "dark", hint: (h) => keyFor("flows", STAGE_HINTS[h]), start: { stroke: STAGE_DRAW_COLOUR }, menu: (e, items) => setMenu({ x: e.clientX, y: e.clientY, items }),
  });
  const view = useDrawView({ abort: () => draw.abort() });

  const uses = usesOf(doc.id), patch = (id: string, p: Partial<ObjLight>) => change((d) => ({ ...d, lights: d.lights.map((l) => (l.id === id ? { ...l, ...p } : l)) }));
  const add = (model: string) => {
    const n = doc.lights.length + doc.removed.length + 1, id = `l${n}`;
    change((d) => ({ ...d, lights: [...d.lights, { id, name: `Light ${n}`, model, device: null, color: (n - 1) % TRACK_COLORS, x: 0.5, y: 0.5, rot: 0 }] }));
    draw.setTool("select"); setSel({ kind: "light", track: id });
  };
  const usedBy = (id: string) => usesOf(doc.id, id);
  const remove = (id: string) => {
    const l = doc.lights.find((x) => x.id === id);
    if (!l) return;
    const kept = usedBy(id).length > 0;
    change((d) => ({ ...d, lights: d.lights.filter((x) => x.id !== id), removed: kept ? [...d.removed, l] : d.removed }));
    setSel(null); setAsk(null); setSaid(`“${l.name}” removed from “${doc.name}”`);
  };
  const askRemove = (id: string) => (usedBy(id).length ? setAsk(id) : remove(id));
  const putBack = (id: string) => change((d) => ({ ...d, lights: [...d.lights, ...d.removed.filter((l) => l.id === id)], removed: d.removed.filter((l) => l.id !== id) }));
  const taken = (id: string) => new Set(doc.lights.filter((l) => l.id !== id && l.device).map((l) => l.device!));
  const devicesFor = (l: ObjLight) => [{ value: "", label: `No ${MODEL_NAMES[l.model].split(" ").pop()} assigned` }, ...DEVICES.filter((d) => d.model === l.model && !taken(l.id).has(d.id)).map((d) => ({ value: d.id, label: d.name }))];
  const swatches = (l: ObjLight) => (
    <div className="fl-swatches" role="radiogroup" aria-label="Colour">{Array.from({ length: TRACK_COLORS }, (_, i) => <button key={i} type="button" role="radio" aria-checked={l.color === i} aria-label={`Colour ${i + 1}`} className={cx("fl-swatch", l.color === i && "is-on")} style={{ background: `var(--cat-${i + 1})` }} onClick={() => patch(l.id, { color: i })} />)}</div>
  );

  // ── Lights ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const addMenu = (variant: "primary" | "secondary") => <DropdownMenu size="sm" variant={variant} icon="plus" label="Add a light" align="end" items={Object.entries(MODEL_NAMES).map(([id, label]) => ({ id, label, icon: "light-fixture" as const }))} onSelect={add} />;
  const lights = doc.lights.length || doc.removed.length ? (
    <div className="fob-lights">
      <ul>
        {doc.lights.map((l) => {
          const on = sel?.kind === "light" && sel.track === l.id, tr = flow.tracks.find((t) => t.id === l.id)!;
          return (
            <li key={l.id} className={cx("fob-light", on && "is-selected")} onPointerEnter={() => setOver(l.id)} onPointerLeave={() => setOver(null)} style={{ "--track-c": `var(--cat-${l.color + 1})` }} onClick={(e) => { if (!(e.target as Element).closest("button, input, .oc-popover, [role=listbox], [role=option]")) setSel({ kind: "light", track: l.id }); }}>
              <Popover trigger={<button type="button" className="fob-light__colour" aria-label={`Colour of ${l.name}`} title="Colour" />}>{swatches(l)}</Popover>
              <MiniWidget tr={tr} mount={l.mount} />
              <div className="fob-light__text">
                <TextInput size="sm" aria-label="Name" value={l.name} maxLength={60} required onCommit={(name: string) => patch(l.id, { name })} />
                <span className="fob-light__dev"><small>{MODEL_NAMES[l.model]}</small><Select size="sm" aria-label={`Device of ${l.name}`} value={l.device ?? ""} options={devicesFor(l)} onChange={(id: string) => patch(l.id, { device: id || null })} /></span>
              </div>
              <Button size="sm" variant="quiet" icon="close" label="Remove the light…" onClick={() => askRemove(l.id)} />
            </li>
          );
        })}
      </ul>
      {doc.removed.length > 0 && <>
        <h4 className="fob-palhead">Removed, kept by flows</h4>
        <ul>
          {doc.removed.map((l) => { const u = usedBy(l.id); return (
            <li key={l.id} className="fob-light is-removed" style={{ "--track-c": `var(--cat-${l.color + 1})` }}>
              <span className="fob-light__colour" />
              <div className="fob-light__text"><b>{l.name}</b><small>{MODEL_NAMES[l.model]} · keyframes in {u.map((x) => `“${x.flow.name}”`).join(" and ")}</small></div>
              <Button size="sm" icon="undo" onClick={() => putBack(l.id)}>Put back</Button>
              <Button size="sm" variant="quiet" icon="trash" label="Delete for good…" />
            </li>
          ); })}
        </ul>
      </>}
    </div>
  ) : <EmptyState icon="light-fixture" title="No lights yet" action={addMenu("secondary")}>Each light is a track in the flows that use this object.</EmptyState>;

  // ── Properties ─────────────────────────────────────────────────────────────────────────────────────────────────
  const l = sel?.kind === "light" ? doc.lights.find((x) => x.id === sel.track) : undefined;
  let props: JSX.Element;
  if (l) {
    const beam = l.angle ?? beamAngleOf(widgetShape(l.model)), ceiling = l.mount === "ceiling", u = usedBy(l.id);
    props = (
      <div className="fob-insp">
        <strong className="fob-insp__name"><span className="fob-dot" style={{ "--track-c": `var(--cat-${l.color + 1})` }}>{l.name}</span></strong>
        <PropertyList>
          <PropertySection title="Light">
            <PropertyRow label="Name"><TextInput size="sm" aria-label="Name" value={l.name} maxLength={60} required onCommit={(name: string) => patch(l.id, { name })} /></PropertyRow>
            <PropertyRow label="Model" value={MODEL_NAMES[l.model]} />
            <PropertyRow label="Device"><Select size="sm" aria-label="Device" value={l.device ?? ""} options={devicesFor(l)} onChange={(id: string) => patch(l.id, { device: id || null })} /></PropertyRow>
            <PropertyRow label="Colour">{swatches(l)}</PropertyRow>
          </PropertySection>
          <PropertySection title="On the object">
            <PropertyRow label="Mounted"><Segmented label="Mounted" value={ceiling ? "ceiling" : "aimed"} options={[{ value: "aimed", label: "Aimed" }, { value: "ceiling", label: "Top-down" }]} onChange={(v) => patch(l.id, { mount: v === "ceiling" ? ("ceiling" as StageMount) : undefined })} /></PropertyRow>
            {!ceiling && <PropertyRow label="Beam"><span className="hw-row fl-beam"><Slider aria-label="Beam angle" value={beam} min={BEAM_MIN} max={BEAM_MAX} step={5} onChange={(v: number) => patch(l.id, { angle: Math.round(v) })} /><b className="fl-num">{beam}°</b></span></PropertyRow>}
            {!ceiling && <PropertyRow label="Turned"><span className="hw-row"><Button size="sm" variant="quiet" icon="rotate" label="Turn left 15°" onClick={() => patch(l.id, { rot: (l.rot + 345) % 360 })} /><b className="fl-num">{l.rot}°</b><Button size="sm" variant="quiet" icon="rotate-cw" label="Turn right 15°" onClick={() => patch(l.id, { rot: (l.rot + 15) % 360 })} /></span></PropertyRow>}
          </PropertySection>
          <PropertySection title="In flows">
            {u.map((x) => <PropertyRow key={x.flow.id} label={<span className="fob-of"><AppIcon {...FLOW_SLATE} size={16} />{x.flow.name}</span>} value={`${count(x.keyframes, "keyframe")}${x.driven ? "" : " · muted"}`} />)}
            {!u.length && <p className="fl-note fob-pad">No flow uses this light yet.</p>}
          </PropertySection>
        </PropertyList>
        <div className="fob-insp__acts"><Button size="sm" variant="quiet" icon="close" onClick={() => askRemove(l.id)}>Remove the light…</Button></div>
      </div>
    );
  } else if (sel?.kind === "obj") props = <PropertyList><DrawInspector draw={draw} /></PropertyList>;
  else props = (
    <PropertyList>
      <PropertySection title="Flow object">
        <PropertyRow label="Paper" value={`${Math.round(doc.cols)} × ${(doc.cols / doc.aspect).toFixed(1)} squares`} />
        <PropertyRow label="Drawing" value={count(doc.objects.filter((x) => x.kind !== "group").length, "object")} />
        <PropertyRow label="Lights" value={doc.lights.length ? `${doc.lights.length} · ${doc.lights.filter((x) => x.device).length} with a device` : "None"} />
      </PropertySection>
    </PropertyList>
  );
  const usesPanel = uses.length ? (
    <ul className="fob-uses">
      {uses.map((u) => <li key={u.flow.id}><AppIcon {...FLOW_SLATE} size={24} /><span className="fob-uses__text"><b>{u.flow.name}</b><small>{u.driven === u.tracks ? `All ${count(u.tracks, "light")}` : `${u.driven} of ${count(u.tracks, "light")}`} driven</small></span><Button size="sm" variant="quiet" icon="external" label={`Open “${u.flow.name}”`} onClick={() => setSaid(`“${u.flow.name}” opens in its own window`)} /></li>)}
    </ul>
  ) : <EmptyState icon="bulb" title="In no flow yet">Drag it from Files onto a flow’s stage.</EmptyState>;

  const panels: DockPanel[] = [
    { id: "lights", title: "Lights", icon: "light-fixture", actions: <small className="fl-st__count">{count(doc.lights.length, "light")}{doc.removed.length > 0 && <> · {doc.removed.length} removed</>}</small>, body: lights },
    { id: "layers", title: "Layers", icon: "layers", body: <PropertyList><DrawLayers draw={draw} /></PropertyList> },
    { id: "props", title: "Properties", icon: "info", body: props },
    { id: "uses", title: "Used in", icon: "bulb", actions: <small className="fl-st__count">{count(uses.length, "flow")}</small>, body: usesPanel },
  ];
  const asked = ask ? doc.lights.find((x) => x.id === ask) : undefined, askedIn = ask ? usedBy(ask) : [];
  const keys = (e: KeyboardEvent) => {
    if ((e.target as Element).closest("input, textarea, [contenteditable]")) return;
    if (e.key === "Delete" || e.key === "Backspace") { if (l) askRemove(l.id); else draw.keys.remove(e); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  };
  return (
    <div className="fob-win fob-editor" onKeyDown={keys}>
      <AppFrame slate={OBJECT_SLATE} name={doc.name} onRename={(name) => change((d) => ({ ...d, name }))}
        lock={<LockControl what="flow object" editing by={null} onStop={() => {}} />} saved={<SavedMark state={history.canUndo ? "changed" : "saved"} />}
        tools={<>
          <Button size="sm" variant="quiet" icon="undo" label={tip("Undo", "flows", "undo")} disabled={!history.canUndo} onClick={undo} />
          <Button size="sm" variant="quiet" icon="redo" label={tip("Redo", "flows", "redo")} disabled={!history.canRedo} onClick={redo} />
          <Button size="sm" variant={tags ? "secondary" : "quiet"} selected={tags} icon="tag" label="Light labels on the paper" onClick={() => setTags(!tags)} />
        </>}
        action={addMenu("primary")}
        menu={[{ id: "paper", label: "Paper size…", icon: "maximize", run: () => {} }, { separator: true }, { id: "dup", label: "Duplicate", icon: "copy", run: () => {} }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => {} }]}
        dock={{ panels, layout, onLayoutChange: setLayout, zoneSizes: { left: 340, right: 300 }, onReset: () => setLayout(panels0) }}
        status={<>{count(doc.lights.length, "light")} · {doc.lights.filter((x) => x.device).length} with a device · {uses.length ? `used in ${count(uses.length, "flow")}` : "in no flow yet"} · paper {Math.round(doc.cols)} × {(doc.cols / doc.aspect).toFixed(1)} squares</>}>
        <div className="fl-stage fob-mid">
          <StagePane tags={tags} deviceName={(id) => deviceName(id)} flow={flow} stage={stage} picker={<span className="fl-st__pick"><b className="fl-st__title">{Math.round(doc.cols)} × {(doc.cols / doc.aspect).toFixed(1)} squares</b></span>} t={0} editing draw={draw} view={view} sel={sel} onSel={setSel}
            marked={over} flash={null} height={400} photos={[]} onChange={changeStage} />
          {!doc.lights.length && !doc.objects.length && <span className="fob-hint">Draw the thing, then add its lights.</span>}
          {said && <div className="fob-toast"><Toast tone="success" action={{ label: "Undo", onClick: () => { undo(); setSaid(null); } }} onDismiss={() => setSaid(null)}>{said}</Toast></div>}
        </div>
      </AppFrame>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} onSelect={(id) => { setMenu(null); menu.items.forEach((i) => { if ("id" in i && i.id === id) i.run(); }); }} style={{ position: "fixed", left: menu.x, top: menu.y }} />}
      {asked && (
        <Confirm title={`Remove “${asked.name}” from “${doc.name}”?`} confirmLabel="Remove" danger onConfirm={() => remove(asked.id)} onCancel={() => setAsk(null)}
          message={<>
            {count(askedIn.length, "flow")} {askedIn.length === 1 ? "uses" : "use"} this light:
            <ul className="fob-asklist">{askedIn.map((u) => <li key={u.flow.id}><AppIcon {...FLOW_SLATE} size={16} /><b>{u.flow.name}</b>{count(u.keyframes, "keyframe")}{u.driven ? "" : ", muted"}</li>)}</ul>
            Its track leaves {askedIn.length === 1 ? "that flow" : "these flows"}. The keyframes are kept there and come back when the light is put back.
          </>} />
      )}
    </div>
  );
}

/** A frame's component for an object's editor with these options. */
export const objectEditor = (o: EditorOpts = {}) => () => <ObjectEditor {...o} />;
