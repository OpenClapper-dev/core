// The window of a composition and of a template (docs/features/compositions.md): the drawing module (packages/draw) on a
// surface without edges, on the theme's ground, which is no part of what is drawn. A template also says what it exposes; an
// instance shows its template's drawing, which it cannot change, beside the form of what it sets. The app saves it.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  AppIcon, BAR_GAP, Badge, Button, colorCss, cx, dockShow, EmptyState, Icon, LockControl, PropertyLine, PropertyList, PropertyRow, PropertySection, SavedMark, Switch, TextArea, TextInput, ToolRail, useDropTargets, viewOf,
  type DockLayout, type DockPanel, type Dragged, type CommandEntry, type CommandMenu, type IconName, type SavedState,
  useView,
} from "@openclapper/design";
import { boxOf, ColourButton, DrawInspector, DrawLayers, DrawObjects, DrawOptions, DrawOverlay, fitText, measureIn, newId, StencilPicker, seenIn, toEdit, toPx, underPoint, useDraw, useDrawView, viewOn, type Draft, type From, type Obj, type P, type Steps } from "@openclapper/draw";
import {
  BOARD_REACH, BOARD_UNIT, colourOf, emptyTemplate, EXPOSED_NAME, exposable, isInstance, leaveParts, ownObjects, TEXT_SIZE,
  type CompositionBody, type CompositionParts, type DrawnBody, type DrawObject, type Exposed, type Exposes, type InstanceBody, type InstanceValue, type TemplateBody,
} from "@openclapper/model";
import "../board/board.css";
import "./composition.css";
import type { FileRec } from "../api";
import type { BrowserSession } from "../browser";
import { count } from "../count";
import { drawBar, drawEdit, drawTools, drawZoom } from "../drawCommands";
import { fileSlate, kindOf } from "../fileKinds";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { openFile, restoreFiles } from "../fileOps";
import { Frame, historyCommands } from "../Frame";
import { confirm, contextMenu, toastError } from "../hosts";
import { bind, useKeys } from "../keys";
import { usePanels } from "../panels";
import { picksIn } from "../picking";
import { setPrefs, usePrefs } from "../prefs";
import { PropertySections } from "../propertyEditors";
import { labelOf, readerOf } from "../props";
import { keyFor } from "../shortcuts";
import { asCompositions, makeInstance, placing, type Placing } from "./placing";
import { partUis, withPart } from "./partUi";
import { circleIn, drawingOf, fitted, instanceName, instancesOf, PLACES, placesOf, sizeText, type Files } from "./read";
import { placeRoot } from "../place";

const PLANE = { w: BOARD_UNIT, h: BOARD_UNIT }, ZOOM = { min: 0.02, max: 8 } as const;
const EVERYWHERE = { x: -1e6, y: -1e6, w: 2e6, h: 2e6 };
/** What a view of the whole leaves free around it, in px of the screen: the line around the drawing and its size stand there. */
const ROOM = 70;
const TAKES = PLACES;
type ToolKey = Parameters<typeof keyFor<"composition">>[1];
const pct = (v: number) => `${v * 100}%`;
const boxCss = (o: { x: number; y: number; w: number; h: number; rot?: number }) => ({ left: pct(o.x), top: pct(o.y), width: pct(o.w), height: pct(o.h), transform: o.rot ? `rotate(${o.rot}deg)` : undefined });

const WHAT: Record<Exposes, { label: string; icon: IconName; of: string }> = {
  text: { label: "Text", icon: "text", of: "Text" }, colour: { label: "Colour", icon: "palette", of: "Colour" }, shown: { label: "Shown", icon: "eye", of: "Whether shown" }, swap: { label: "Swap", icon: "composition", of: "Composition" },
};

export interface CompositionEditorProps {
  f: FileRec; files: FileRec[]; map: Files; bin: Files; projectId: string;
  body: CompositionBody | TemplateBody;
  onChange: (b: CompositionBody | TemplateBody) => void;
  steps: Steps;
  access: { editing: true; onStop: () => void } | { editing: false; by: string | null; onEdit: () => void; onTakeOver?: () => void };
  undo: { can: boolean; run: () => void }; redo: { can: boolean; run: () => void };
  onRename?: (to: string) => Promise<unknown>;
  /** Its File menu. */
  file: CommandEntry[];
  saved: SavedState;
  onDraft: (d: Draft | null) => void; remoteDraft: Draft | null;
  status: ComponentChildren;
  page: { current: Document | null };
  active: boolean;
  /** The extensions the project has on: what they add stands in the window (partUi.ts). A window that is open is made anew when they change. */
  extensions: readonly string[];
}

export function CompositionEditor(props: CompositionEditorProps) {
  const { f, files, map, bin, projectId, body, access, steps, undo, redo, page, active } = props, locked = !access.editing;
  const inst = isInstance(body) ? body : null, isTemplate = f.type === "template", mode = inst ? "instance" : isTemplate ? "template" : "composition";
  const template = inst?.of ? map.get(inst.of) : undefined, tpl = useMemo((): TemplateBody => ({ ...emptyTemplate(), ...(inst ? (template?.body as Partial<TemplateBody> | undefined) : isTemplate ? (body as TemplateBody) : {}) }), [body, template]);
  const what = kindOf(f.type).label.toLowerCase();
  const now = useRef(body);
  now.current = body;
  const change = (b: CompositionBody | TemplateBody) => {
    if (locked) return;
    let next = b;
    if (!isInstance(b)) {
      const { colours, ...rest } = b as TemplateBody, there = new Set(rest.objects.map((o) => o.id));
      // What is exposed of an object goes with it, and comes back with it by Undo.
      next = { ...rest, ...(colours?.length ? { colours } : {}), ...(isTemplate ? { exposed: rest.exposed.filter((e) => there.has(e.object)) } : {}) } as TemplateBody;
    }
    now.current = next;
    props.onChange(next);
  };
  const patch = (c: Partial<TemplateBody>) => { if (!isInstance(now.current)) change({ ...now.current, ...c } as DrawnBody); };
  const command = (fn: () => void) => { steps.begin(); fn(); steps.end(); };

  // ---------- What is drawn ----------
  const own = useMemo(() => ownObjects(body as unknown as Record<string, unknown>, map), [body, map]);
  const objects = useMemo(() => fitted(own ?? [], map, 1), [own, map]);
  const whole = useMemo(() => drawingOf(body as unknown as Record<string, unknown>, map), [body, map]);

  const [sel, setSel] = useState<string[]>([]);
  /** In an instance: the exposed property whose row is in use, and the one the next file chosen in the Files panel is for. */
  const [row, setRow] = useState<string | null>(null), [asking, setAsking] = useState<string | null>(null);
  const first: DockLayout = inst
    ? { left: { tabs: ["files"], collapsed: true }, right: { dir: "col", kids: [{ tabs: ["set"] }, { tabs: ["uses"] }], sizes: [3, 1] } }
    : { left: { dir: "row", kids: [{ tabs: ["tools"] }, { tabs: ["files"], collapsed: true }], sizes: [1, 1] }, right: { dir: "col", kids: [{ tabs: ["properties", "layers"] }, { tabs: isTemplate ? ["exposed", "uses"] : ["uses"] }], sizes: isTemplate ? [1, 1] : [5, 3] } };
  const uis = partUis(props.extensions);
  if (uis.length && !inst) (first.right as { kids: { tabs: string[] }[] }).kids[1].tabs.unshift("lights");
  const [panels, setPanels, resetPanels] = usePanels("composition", first, mode === "composition" ? undefined : mode);

  // ---------- The surface ----------
  const [room, setRoom] = useState<{ w: number; h: number } | null>(null), win = useView();
  const viewAll = (b = whole?.box) => (room && b ? viewOn({ x: b[0] * BOARD_UNIT, y: b[1] * BOARD_UNIT, w: b[2] * BOARD_UNIT, h: b[3] * BOARD_UNIT }, room, { min: ZOOM.min, max: 2 }, ROOM) : { z: 1, x: 0, y: 0 });
  const view = useDrawView({ abort: () => draw.abort(), space: true, active: active && !locked, ...ZOOM, home: () => viewAll() }), { z } = view.view;
  useEffect(() => {
    const el = view.fit.current;
    if (!el) return;
    page.current = el.ownerDocument;
    const read = () => setRoom({ w: el.clientWidth, h: el.clientHeight }), watch = new win.ResizeObserver(read);
    read(); watch.observe(el);
    return () => watch.disconnect();
  }, [!!own, win]);
  const opened = useRef(false);
  useEffect(() => { if (room && room.w > 0 && !opened.current) { opened.current = true; view.reset(); } }, [room]);

  function onSelect(ids: string[], from: From): void { setSel(ids); if (ids.length && from !== "layers") setPanels(dockShow(panels, "properties", false)); }
  const put: Placing = placing({
    f, projectId, files: map, bin, what, paper: PLANE, locked: locked || !!inst, endless: true,
    now: () => (isInstance(now.current) ? [] : now.current.objects), composition: true,
    command: (fn, parts) => command(() => { if (isInstance(now.current)) return; const { ext: was, ...b } = now.current, ext = parts ? parts(was) : was; change({ ...b, objects: fn(b.objects), ...(ext ? { ext } : {}) } as DrawnBody); }), undo: undo.run, select: setSel,
  });
  const colours = isInstance(body) ? undefined : body.colours;
  const draw = useDraw({
    objects, onObjects: (os) => patch({ objects: os }), steps, paper: PLANE, endless: { near: room ? seenIn(view.view, room) : EVERYWHERE, reach: BOARD_REACH }, readonly: locked || !!inst, selection: sel, onSelect,
    colours, onColours: (c) => patch({ colours: c }), menu: contextMenu, hint: (h) => keyFor("composition", h),
    textSize: usePrefs().textSize, onTextSize: (textSize) => setPrefs({ textSize }), stencils: usePrefs().stencils, onStencils: (stencils) => setPrefs({ stencils }),
    own: { view: put.view, name: put.label, icon: put.icon, open: put.open, menu: put.menu },
  });
  const { tool, setTool, objs, one } = draw, pointing = draw.pointing;
  const seenNow = useRef(view.view), extNow = () => (now.current as { ext?: CompositionParts }).ext;
  seenNow.current = view.view;
  const middle = (): P => { const v = seenNow.current; return [-v.x / v.z / BOARD_UNIT, -v.y / v.z / BOARD_UNIT]; };
  // ---------- What extensions add: as many hooks as there are parts, for as long as the window is there ----------
  const added = uis.map((u) => u.use({
    f, files: map, projectId, at: mode, data: (body as { ext?: CompositionParts }).ext?.[u.extension], base: inst ? tpl.ext?.[u.extension] : undefined, marks: (whole?.marks ?? []).filter((m) => m.part === u.extension && !m.id.includes(".")),
    change: (fn, step = true) => { if (locked) return; const put_ = () => { const { ext: was, ...b } = now.current as DrawnBody, ext = withPart(was, u.extension, fn(extNow()?.[u.extension])); change({ ...b, ...(ext ? { ext } : {}) } as DrawnBody); }; if (step) command(put_); else put_(); },
    draw, zoom: z, middle, locked, show: (id) => setPanels(dockShow(panels, id, false)),
  })), theirs = added.map((a) => a.properties).filter(Boolean);
  useEffect(() => { if (!locked) props.onDraft(draw.draft); }, [draw.draft]);
  useEffect(() => { if (locked) setAsking(null); }, [locked]);

  // ---------- What a template exposes ----------
  const { exposed } = tpl, instances = useMemo(() => (isTemplate ? instancesOf(f.id, files) : []), [files, f.id]);
  const nameIn = (id: string) => { const o = objs.find((x) => x.id === id); return o ? draw.nameOf(o) : "a drawing that is gone"; };
  const setBy = (e: Exposed) => instances.filter((i) => (i.body as unknown as InstanceBody).values[e.id] !== undefined);
  const expose = (o: Obj, w: Exposes) => {
    const base = w === "text" ? "Text" : w === "colour" ? `${draw.nameOf(o)} colour` : draw.nameOf(o), taken = exposed.map((e) => e.name), cut = base.slice(0, EXPOSED_NAME - 4);
    let name = cut;
    for (let n = 2; taken.includes(name); n++) name = `${cut} ${n}`;
    command(() => patch({ exposed: [...exposed, { id: newId("e"), name, object: o.id, what: w }] }));
    setPanels(dockShow(panels, "exposed", false));
  };
  const hide = async (e: Exposed) => {
    const by = setBy(e), names = by.map((i) => `“${labelOf(i)}”`);
    if (by.length && !(await confirm({ title: `Stop exposing “${e.name}”?`, message: `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} set` : `${names[0]} sets`} it. From then on ${by.length > 1 ? "they show" : "it shows"} what the template has.`, confirmLabel: "Stop exposing", danger: true }))) return;
    command(() => patch({ exposed: (now.current as TemplateBody).exposed.filter((x) => x.id !== e.id) }));
  };
  const rename = (e: Exposed, name: string) => patch({ exposed: exposed.map((x) => (x.id === e.id ? { ...x, name } : x)) });
  const exposing = (o: Obj) => (
    <PropertySection title="Set in each instance" icon="template">
      {exposable(o).map((w) => {
        const e = exposed.find((x) => x.object === o.id && x.what === w);
        return (
          <PropertyLine key={w} label={WHAT[w].label}>
            <Switch checked={!!e} aria-label={`${WHAT[w].of}: set in each instance`} onChange={(on) => { if (on) expose(o, w); else if (e) void hide(e); }} />
            {e && <TextInput size="sm" className="dr-grow" aria-label="Name of the property" value={e.name} maxLength={EXPOSED_NAME} required onCommit={(v) => rename(e, v)} />}
          </PropertyLine>
        );
      })}
    </PropertySection>
  );
  /** What the template itself has, in words. */
  const said = (e: Exposed, objects_: readonly DrawObject[] = tpl.objects): ComponentChildren => {
    const o = objects_.find((x) => x.id === e.object);
    if (!o) return "nothing";
    if (e.what === "text") return `“${o.text ?? ""}”`;
    if (e.what === "shown") return o.visible ? "Shown" : "Hidden";
    if (e.what === "swap") return put.label(o);
    return <Swatch colour={colourOf(o)} />;
  };
  const exposedPanel = exposed.length ? (
    <ul className="cp-list">
      {exposed.map((e) => { const by = setBy(e); return (
        <li key={e.id} className={cx("is-link", sel.includes(e.object) && "is-current")} onClick={() => setSel([e.object])}>
          <Icon name={WHAT[e.what].icon} />
          <span className="cp-list__text"><strong>{e.name}</strong><small>{WHAT[e.what].of} of “{nameIn(e.object)}” · {said(e)}</small>{by.length > 0 && <small title={by.map(labelOf).join(", ")}>Set by {by.map(labelOf).join(", ")}</small>}</span>
          <Button size="sm" variant="quiet" icon="close" label={`Stop exposing ${e.name}`} disabled={locked} onClick={(ev) => { ev.stopPropagation(); void hide(e); }} />
        </li>
      ); })}
    </ul>
  ) : <EmptyState icon="template" title="Nothing exposed yet">Select a drawing, then switch on in Properties what each instance sets itself.</EmptyState>;

  // ---------- An instance's form ----------
  const values = inst?.values ?? {};
  const setValue = (e: Exposed, v: InstanceValue | undefined) => {
    if (!isInstance(now.current)) return;
    // Values of what the template does not expose any more go with the first change.
    const known = new Set(exposed.map((x) => x.id)), { [e.id]: _was, ...rest } = now.current.values;
    change({ ...now.current, values: { ...Object.fromEntries(Object.entries(rest).filter(([k]) => known.has(k))), ...(v ? { [e.id]: v } : {}) } });
  };
  /** A text with its layout: measured as the template's text would be if it were typed there. */
  const textValue = (o: DrawObject, text: string): InstanceValue => {
    const doc = page.current ?? document, n = fitText(toEdit({ ...o, text }), measureIn(doc), PLANE);
    return { text, em: Math.round(((n.w * BOARD_UNIT) / (n.size ?? TEXT_SIZE)) * 1e4) / 1e4, ...(n.lines ? { lines: n.lines } : {}) };
  };
  const mine = inst ? own ?? [] : [];
  const swapIn = async (e: Exposed, id: string) => {
    const x = map.get(id), no = x && circleIn(x, f, map);
    if (!x || no) { if (no) toastError(new Error(no)); return; }
    try { const [file] = await asCompositions([id], projectId, map, f.container); setValue(e, { file }); setAsking(null); } catch (err) { toastError(err); }
  };
  const drops = useDropTargets();
  const line = (e: Exposed) => {
    const o = mine.find((x) => x.id === e.object), base = tpl.objects.find((x) => x.id === e.object), set = values[e.id] !== undefined;
    if (!o || !base) return null;
    const single = (d: Dragged) => { const ids = locked ? [] : picksIn(d, map, TAKES); return ids.length === 1 ? ids[0] : null; };
    return (
      <div key={e.id} data-row={e.id} className={cx("cp-row", row === e.id && "is-current", drops.over === e.id && "is-drop")} onFocusCapture={() => setRow(e.id)} onPointerDown={() => setRow(e.id)} {...(e.what === "swap" ? drops.target(e.id, { takes: (d) => (single(d) ? `Use for ${e.name}` : null), onDrop: (d) => void swapIn(e, single(d)!) }) : {})}>
        <PropertyRow label={e.name}>
          <span className="cp-value" inert={locked || undefined}>
            {e.what === "text" && (base.lines || (base.text ?? "").includes("\n") ? <TextArea rows={2} aria-label={e.name} maxLength={5000} value={o.text ?? ""} onCommit={(v) => setValue(e, textValue(base, v))} /> : <TextInput size="sm" aria-label={e.name} maxLength={500} value={o.text ?? ""} onCommit={(v) => setValue(e, textValue(base, v))} />)}
            {e.what === "colour" && <ColourButton value={colourOf(o)} label={e.name} onChange={(colour) => setValue(e, { colour })} />}
            {e.what === "shown" && <Switch checked={o.visible} aria-label={e.name} onChange={(shown) => setValue(e, { shown })} />}
            {e.what === "swap" && <><span className="cp-value__name" title={put.label(o)}>{put.label(o)}</span><Button size="sm" selected={asking === e.id} aria-pressed={asking === e.id} onClick={() => { if (asking === e.id) { setAsking(null); return; } setAsking(e.id); setPanels(dockShow(panels, "files")); }}>Choose…</Button></>}
            {set && <Button size="sm" variant="quiet" icon="undo" label="Back to the template's" onClick={() => setValue(e, undefined)} />}
          </span>
        </PropertyRow>
        {asking === e.id && <p className="dr-note">Choose the composition in the Files panel.</p>}
      </div>
    );
  };
  const openTemplate = () => { if (template) openFile(template, map); };
  /** From now on a drawing of its own, as it looks now; compositions in it go on following theirs. */
  const leaveTemplate = () => { const ext = leaveParts(inst?.ext, tpl.ext); if (own) command(() => change({ objects: own, ...(tpl.colours?.length ? { colours: tpl.colours } : {}), ...(ext ? { ext } : {}) })); };
  const form = (
    <div className="cp-form">
      <div className="cp-from">
        <span className="bd-of">{template && <AppIcon {...fileSlate(template)} size={20} />}<strong>{template ? labelOf(template) : "Missing file"}</strong></span>
        <span className="dr-bar--wraps" style={{ display: "flex", gap: "var(--space-3)" }}><Button size="sm" icon="external" disabled={!template} onClick={openTemplate}>Open the template</Button><Button size="sm" variant="quiet" icon="scissors" disabled={locked || !own} title="It becomes a drawing of its own and does not follow the template any more" onClick={leaveTemplate}>Detach from the template</Button></span>
      </div>
      <PropertyList>
        <PropertySection title="Set here" icon="sliders">
          {exposed.map(line)}
          {template && !exposed.length && !tpl.ext && <p className="dr-note">The template exposes nothing: this instance is the template as it is.</p>}
        </PropertySection>
        {added.map((a) => a.form)}
        <PropertySections projectId={projectId} targets={[f]} defs={readerOf(files).defs} files={files} />
      </PropertyList>
    </div>
  );
  /** A click on a part of the drawing: its row in the form. */
  const pick = (e: MouseEvent) => {
    if (!inst || !draw.el.current) return;
    const under = underPoint(objs.map((o) => ({ ...o, locked: false })), toPx(draw.at(e), PLANE), PLANE), o = under && objs.find((x) => x.id === under.id), hit = o && (exposed.find((x) => x.object === o.id) ?? exposed.find((x) => x.object === o.group));
    setRow(hit?.id ?? null);
    if (hit) { setPanels(dockShow(panels, "set", false)); const doc = draw.el.current.ownerDocument; viewOf(draw.el.current).requestAnimationFrame(() => { const at = doc.querySelector<HTMLElement>(`[data-row="${hit.id}"]`); at?.scrollIntoView({ block: "nearest" }); at?.querySelector<HTMLElement>("input, textarea, button")?.focus(); }); }
  };

  // ---------- Files ----------
  const session = useRef<BrowserSession | null>(null);
  const refuse = (x: FileRec) => circleIn(x, f, map), asked = exposed.find((e) => e.id === asking), usedIn = (id: string) => objs.filter((o) => o.kind === "file" && o.file === id).length;
  const target: FilesTarget = asked
    ? { id: "swap", where: `“${asked.name}”`, act: `Use for “${asked.name}”`, one: true, takes: TAKES, again: true, refuse, used: usedIn, add: ([id]) => void swapIn(asked, id) }
    : { id: what, where: `the ${what}`, takes: TAKES, again: true, refuse, used: usedIn, add: (ids) => void put.place(ids, middle()) };
  const dropped = (d: Dragged) => (locked || inst ? [] : picksIn(d, map, TAKES));
  const onto = drops.target("surface", { takes: (d) => (dropped(d).some((id) => !refuse(map.get(id)!)) ? `Place in the ${what}` : null), onDrop: (d, e) => void put.place(dropped(d), draw.at(e)) });
  const filesPanel = <FilesPanel about={f} files={files} projectId={projectId} targets={[target]} takes={asked ? `the next one is used for “${asked.name}”` : "compositions; a template makes an instance"} disabled={locked || (!!inst && !asked)} session={session} />;

  // ---------- Where it is used, its instances ----------
  const newInstance_ = async () => { try { const x = await makeInstance(f, projectId, map, instanceName(f, files), f.container); openFile(x, new Map(map).set(x.id, x)); } catch (e) { toastError(e); } };
  const places = isTemplate ? instances : placesOf(f.id, files);
  const usesPanel = places.length ? (
    <ul className="cp-list">{places.map((x) => <li key={x.id} className="is-link" onClick={() => openFile(x, map)} title={`Open “${labelOf(x)}”`}><AppIcon {...fileSlate(x)} size={20} /><span className="cp-list__text"><strong>{labelOf(x)}</strong><small>{kindOf(x.type).label}{x.internal_of && map.has(x.internal_of) ? ` of ${labelOf(map.get(x.internal_of)!)}` : ""}</small></span></li>)}</ul>
  ) : isTemplate ? <EmptyState icon="composition" title="No instance yet" action={<Button size="sm" icon="plus" onClick={() => void newInstance_()}>New instance</Button>} />
    : <EmptyState icon="composition" title="Placed nowhere yet">Drag it from Files into a sketch, onto a board or a stage, or into another composition.</EmptyState>;

  // ---------- Keys, panels ----------
  const toSelection = () => { const os = objects.filter((o) => draw.ids.includes(o.id) || (!!o.group && draw.ids.includes(o.group))), b = os.length ? boundsAll(os) : null; if (!b) return false; view.setView(viewAll(b)); };
  /** An instance's drawing is read-only to the module, its values are not. */
  const history = (run: () => void) => (inst ? () => { if (locked) return false; run(); } : draw.key(run));
  useKeys(bind("composition", {
    undo: history(undo.run), redo: history(redo.run),
    select: draw.keys.select, scale: draw.keys.scale, nudge: draw.keys.nudge, nudgeMore: draw.keys.nudge, pen: draw.keys.pen, eraser: draw.keys.eraser, line: draw.keys.line, arrow: draw.keys.arrow, rect: draw.keys.rect, ellipse: draw.keys.ellipse, text: draw.keys.text, stencil: draw.keys.stencil,
    remove: (e) => added.some((a) => a.remove()) || draw.keys.remove(e), duplicate: draw.keys.duplicate, group: draw.keys.group, ungroup: draw.keys.ungroup, type: draw.keys.type,
    front: draw.keys.front, forward: draw.keys.forward, backward: draw.keys.backward, back: draw.keys.back, clear: (e) => added.some((a) => a.clear()) || draw.keys.clear(e),
    zoomIn: view.zoomIn, zoomOut: view.zoomOut, fit: view.reset, full: () => view.zoomTo(1), toSelection,
  }), active);
  const ro = locked ? { inert: true, className: "dr-readonly" } : {};
  const properties = (
    <PropertyList {...ro}>
      {theirs}
      {!draw.marks.length && !theirs.length && <>
        <PropertySection title={kindOf(f.type).label} icon={isTemplate ? "template" : "composition"}>
          <PropertyRow label="Size" value={sizeText(whole)} />
          {isTemplate && <PropertyRow label="Exposed" value={exposed.length ? exposed.map((e) => e.name).join(", ") : "Nothing"} />}
        </PropertySection>
        <PropertySections projectId={projectId} targets={[f]} defs={readerOf(files).defs} files={files} />
      </>}
      {isTemplate && one && exposing(one)}
      {one?.kind === "file" && put.section(one)}
      <DrawInspector draw={draw} />
      {draw.marks.length > 0 && put.makeBar(draw.ids)}
    </PropertyList>
  );
  const [move, scaleTool, ...rest] = draw.tools.map((t) => ({ ...t, kbd: keyFor("composition", t.id as ToolKey) }));
  const dock: DockPanel[] = [
    ...(inst ? [{ id: "set", title: "Instance", icon: "sliders" as const, body: form }] : [
      { id: "tools", title: "Tools", icon: "brush" as const, slim: true, body: <div {...ro}><ToolRail value={tool} onChange={setTool} tools={[move, scaleTool, { separator: true }, ...rest.slice(0, 6), { separator: true }, ...rest.slice(6)]} /></div> },
      { id: "properties", title: "Properties", icon: "info" as const, body: properties },
      { id: "layers", title: "Layers", icon: "layers" as const, body: <PropertyList {...ro}><DrawLayers draw={draw} /></PropertyList> },
    ]),
    { id: "files", title: "Files", icon: "folder", tall: true, body: filesPanel },
    ...(inst ? [] : added.flatMap((a) => a.panel ?? [])),
    ...(isTemplate ? [{ id: "exposed", title: `Exposed · ${exposed.length}`, icon: "sliders" as const, body: exposedPanel }] : []),
    { id: "uses", title: isTemplate ? `Instances · ${instances.length}` : `Placed in · ${places.length}`, icon: "link", ...(isTemplate && instances.length ? { actions: <Button size="sm" variant="quiet" icon="plus" onClick={() => void newInstance_()}>New instance</Button> } : {}), body: usesPanel },
  ];
  const box = whole?.box, current = inst && exposed.find((e) => e.id === row), marked = current && objs.find((o) => o.id === current.object), drawn = objs.filter((o) => o.kind !== "group" && o.kind !== "file").length, nested = objs.filter((o) => o.kind === "file").length;
  const gone = inst && !own;
  const tools = drawTools("composition", draw, setTool), taken = added.some((a) => a.properties);
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [isTemplate && { id: "new-instance", label: "New instance", icon: "plus", run: () => void newInstance_() }, ...props.file] },
    inst ? { id: "edit", label: "Edit", entries: historyCommands(locked ? undefined : undo, locked ? undefined : redo, { undo: keyFor("composition", "undo"), redo: keyFor("composition", "redo") }) } : drawEdit("composition", draw, locked ? undefined : undo, locked ? undefined : redo, [], { can: !locked && taken, run: () => void added.some((a) => a.remove()) }),
    { id: "view", label: "View", entries: [...drawZoom("composition", view, "Show everything", true), { id: "to-selection", label: "Show the selected objects", icon: "crosshair", kbd: keyFor("composition", "toSelection"), disabled: !draw.ids.length, run: () => void toSelection() }] },
    ...(inst ? [] : [{ ...tools, entries: [...tools.entries, "-" as const, ...added.map((a) => a.adds)] }]),
  ];
  return (
    <Frame app="composition" file={f} slate={fileSlate(f)} name={f.name} onRename={props.onRename} menus={menus}
      lock={<>{inst && <Badge icon="template">Instance of “{template ? labelOf(template) : "Missing file"}”</Badge>}<LockControl what={what} {...access} /></>} saved={<SavedMark state={props.saved} />}
      bar={drawBar(false, inst ? [] : [...added.flatMap((a) => a.adds?.id ?? []), BAR_GAP, "snap"])}
      options={locked || inst ? undefined : <DrawOptions draw={draw} />}
      dock={{ layout: panels, onLayoutChange: setPanels, onReset: resetPanels, oneSide: true, zoneSizes: { left: 440, right: 340 }, panels: dock }}
      status={<>{count(drawn, "drawn object")}{nested > 0 && <> · {count(nested, "composition")}</>}{added.map((a) => a.status && <> · {a.status}</>)} · {sizeText(whole)}{isTemplate && <> · {count(instances.length, "instance")}</>}{draw.ids.length > 0 && <> · <strong>{draw.ids.length} selected</strong></>}{props.status}</>}>
      {gone ? (
        <EmptyState icon="warning" title="Its template is missing" action={inst.of && bin.has(inst.of) ? <Button size="sm" icon="undo" onClick={() => void restoreFiles(placeRoot(projectId), [bin.get(inst.of!)!]).catch(toastError)}>Restore “{labelOf(bin.get(inst.of)!)}”</Button> : undefined}>{inst.of && bin.has(inst.of) ? "It is in the recycle bin. What is set here is kept." : "It was deleted for good, and the drawing with it."}</EmptyState>
      ) : (
        <div ref={view.fit} className={cx("bd-view dr-view", inst && "is-instance", drops.over === "surface" && "is-drop")} onClick={pick} {...view.props} {...onto}>
          <div className="bd-zero" style={{ transform: `translate(${view.view.x}px, ${view.view.y}px) scale(${z})`, "--inv": 1 / z }}>
            <DrawObjects draw={draw} remote={locked ? props.remoteDraft : null} over={added.map((a) => a.over)} />
            <DrawOverlay draw={draw} zoom={z}>
              {box && <span className="cp-extent" style={{ left: pct(box[0]), top: pct(box[1]), width: pct(box[2]), height: pct(box[3]) }}><small>{sizeText(whole)}</small></span>}
              {isTemplate && pointing && [...new Set(exposed.map((e) => e.object))].map((id) => { const o = draw.byId.get(id), b = o && (o.kind === "group" ? draw.boundsOf(o) : o); return b && o && draw.shown(o) ? <i key={id} className="cp-mark" title={`Exposed: ${exposed.filter((e) => e.object === id).map((e) => e.name).join(", ")}`} style={{ left: pct(b.x + b.w), top: pct(b.y) }} /> : null; })}
              {marked && <span className="cp-part" style={boxCss(marked.kind === "group" ? draw.boundsOf(marked) : marked)} />}
            </DrawOverlay>
          </div>
          {!objs.length && !draw.draft && !draw.typing && <div className="bd-empty"><EmptyState icon={isTemplate ? "template" : "composition"} title={inst ? "The template is empty" : `An empty ${what}`}>{locked || inst ? "" : "Draw it, or drag compositions here. It has no paper: it is as large as what is drawn."}</EmptyState></div>}
          <StencilPicker draw={draw} />
        </div>
      )}
    </Frame>
  );
}

/** A colour in a line of text. */
const Swatch = ({ colour }: { colour: DrawObject["stroke"] }) => <i className="cp-swatch" style={{ background: colorCss(colour) }} />;
/** The box around objects, in the plane's units. */
const boundsAll = (os: readonly DrawObject[]): [number, number, number, number] => { const bs = os.filter((o) => o.kind !== "group").map((o) => boxOf(toEdit(o), { w: 1, h: 1 })), x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return [x, y, Math.max(...bs.map((b) => b.x + b.w)) - x, Math.max(...bs.map((b) => b.y + b.h)) - y]; };
