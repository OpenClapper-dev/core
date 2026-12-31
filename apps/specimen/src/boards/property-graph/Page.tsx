// Settings › Properties with the List / Graph switch, as a window of the Studio: the real frame, settings layout and
// form controls of the design system around the graph. The real page (`@studio/apps/project/Properties.tsx`) reaches
// the store, so its list and its form are rebuilt here on its own styles (`catalogue.css`); they change the frame's
// own copy of the catalogue. `Lone` is the graph alone, for the frames that compare one thing.
import "@studio/catalogue.css";
import "./property-graph.css";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppFrame, AppIcon, AppWindow, Button, Checkbox, Combobox, cx, FormField, Icon, ResizablePanel, Segmented, Select, SettingsLayout, TextInput, type CommandMenu } from "@openclapper/design";
import { FIELD_TYPES, type FieldType, type PropertyDef } from "@openclapper/model";
import { useParam } from "../../board";
import { byOrder, FIELD_ICON, fieldLabel, homeOf, isOn, kindOf, sectionsOf, TYPES, typeText, type Def } from "./catalogue";
import { Graph, OPTS, type Actions, type Force, type GraphOpts, type View } from "./Graph";
import type { Pt } from "./layout";

export interface Init {
  defs: readonly Def[];
  view?: "list" | "graph"; sel?: string | null; opts?: Partial<GraphOpts>; folded?: string[]; section?: string | null; scope?: string; empties?: boolean;
  pos?: Record<string, Pt>; at?: View; force?: Force;
  /** The window's View menu stands open. */
  viewMenu?: boolean;
  /** View › Depends on and made from, as a switch. */
  lightSwitch?: boolean;
  /** Drawn in the theme the board is not in. */
  otherTheme?: boolean;
}

/** A frame's own copy of a catalogue and what can be done to it. */
export function useCatalogue(start: readonly Def[]) {
  const [defs, setDefs] = useState<Def[]>(() => [...start]), made = useRef(0), latest = useRef(defs);
  latest.current = defs;
  const change = (id: string, fn: (d: PropertyDef) => PropertyDef) => setDefs((l) => l.map((d) => (d.id === id ? { ...d, def: fn(d.def) } : d)));
  const act: Actions = {
    attach: (id, type) => change(id, (d) => (d.attached.some((a) => a.type === type) ? d : { ...d, attached: [...d.attached, { type }] })),
    detach: (id, type) => change(id, (d) => ({ ...d, attached: d.attached.filter((a) => a.type !== type) })),
    hide: (id, type) => change(id, (d) => ({ ...d, attached: d.attached.map((a) => (a.type !== type ? a : a.hidden ? { type } : { type, hidden: true })) })),
    rename: (id, name) => setDefs((l) => l.map((d) => (d.id === id ? { ...d, name } : d))),
    remove: (id) => setDefs((l) => l.filter((d) => d.id !== id)),
    reorder: (ids) => setDefs((l) => { const places = ids.map((id) => l.find((d) => d.id === id)!.def.order).sort((a, b) => a - b); return l.map((d) => (ids.includes(d.id) ? { ...d, def: { ...d.def, order: places[ids.indexOf(d.id)] + ids.indexOf(d.id) * 1e-6 } } : d)); }),
    add: (type, field, to) => {
      const id = `new-${++made.current}`, l = latest.current, base = to ? kindOf(to).label : "New property";
      let name = base;
      for (let n = 2; l.some((d) => d.name === name); n++) name = `${base} ${n}`;
      const def: PropertyDef = { field, attached: [{ type }], order: Math.max(0, ...l.filter((d) => !d.def.system).map((d) => d.def.order)) + 1 };
      if (field === "reference") { def.targets = to ? [to] : []; def.many = false; }
      if (field === "choice" || field === "multi") def.options = [{ id: "option-1", label: "Option 1", color: 1 }];
      if (field === "composed") def.pattern = [];
      setDefs([...l, { id, name, def }]);
      return id;
    },
    retarget: (id, was, to) => change(id, (d) => ({ ...d, targets: [...new Set((d.targets ?? []).map((t) => (t === was ? to : t)))] })),
    target: (id, type, on) => change(id, (d) => ({ ...d, targets: on ? [...(d.targets ?? []), type] : (d.targets ?? []).filter((t) => t !== type) })),
  };
  return { defs, act, change };
}

/** What both the window and the graph alone keep: what is selected, folded, where the nodes were dragged to. */
function useGraphState(init: Init) {
  const cat = useCatalogue(init.defs);
  const [sel, setSel] = useState<string | null>(init.sel ?? null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set(init.folded));
  const [pos, setPos] = useState<Record<string, Pt>>(init.pos ?? {});
  const [at, setAt] = useState<View | null>(init.at ?? null), [arranged, setArranged] = useState(0);
  const arrange = () => { setPos({}); setAt(null); setArranged((n) => n + 1); };
  const fold = (type: string) => setFolded((f) => { const next = new Set(f); if (!next.delete(type)) next.add(type); return next; });
  return { ...cat, sel, setSel, folded, fold, pos, setPos, at, setAt, arranged, arrange };
}

/** The graph alone on its ground. */
export const lone = (init: Init) => function Lone() {
  const s = useGraphState(init);
  return (
    <div className="pg-lone">
      <Graph defs={s.defs} act={s.act} opts={{ ...OPTS, ...init.opts }} sel={s.sel} onSel={s.setSel} folded={s.folded} onFold={s.fold} section={init.section ?? null} empties={!!init.empties} pos={s.pos} onPos={s.setPos} view={s.at} onView={s.setAt} force={init.force} />
    </div>
  );
};

const NAV = [
  { label: "You", items: [{ id: "appearance", label: "Appearance", icon: "palette" as const }, { id: "account", label: "Account", icon: "user" as const }, { id: "shortcuts", label: "Shortcuts", icon: "keyboard" as const }, { id: "about", label: "About", icon: "info" as const }] },
  { label: "This project", items: [{ id: "general", label: "General", icon: "slate" as const }, { id: "properties", label: "Properties", icon: "tag" as const }, { id: "naming", label: "Naming patterns", icon: "edit" as const }, { id: "extensions", label: "Extensions", icon: "extension" as const }, { id: "customizations", label: "Customizations", icon: "sliders" as const }] },
];

/** The file types a property is on, as their icons; hidden ones dimmed (the list's `OnIcons`). */
const OnIcons = ({ def }: { def: PropertyDef }) => <span className="pc-row__on">{def.attached.map((a) => { const k = kindOf(a.type); return <AppIcon key={a.type} kind="file" glyph={k.glyph} color={k.color} size={20} label={`${k.plural}${a.hidden ? " (hidden)" : ""}`} off={a.hidden} />; })}</span>;

/** Settings › Properties in its window. */
export const page = (init: Init) => function Page() {
  const s = useGraphState(init), { defs, act, change, sel, setSel } = s;
  const [view, setShown] = useState<string>(init.view ?? "graph");
  const zoom = useRef<((by: number) => void) | null>(null);
  const [scope, setScope] = useState(init.scope ?? "all"), [section, setSection] = useState<string | null>(init.section ?? null);
  const [light, setLight] = useState(init.opts?.light ?? OPTS.light), [empties, setEmpties] = useState(!!init.empties);
  const [theme] = useParam("theme", "light");
  const root = useRef<HTMLDivElement>(null);
  const opts: GraphOpts = { ...OPTS, ...init.opts, light };
  const graph = view === "graph";
  const menus: CommandMenu[] = [{ id: "view", label: "View", entries: [
    { id: "shown", label: "Shown as", inline: true, value: view, pick: setShown, options: [{ value: "list", label: "List", icon: "list" }, { value: "graph", label: "Graph", icon: "route" }] },
    "-",
    init.lightSwitch && { id: "light", label: "Depends on and made from", checked: light === "always", disabled: !graph, run: () => setLight(light === "always" ? "selected" : "always") },
    { id: "empties", label: "File types without properties", checked: empties, disabled: !graph, run: () => setEmpties(!empties) },
    "-",
    { id: "zoom-in", label: "Zoom in", icon: "zoom-in", disabled: !graph, run: () => zoom.current?.(1.25) },
    { id: "zoom-out", label: "Zoom out", icon: "zoom-out", disabled: !graph, run: () => zoom.current?.(0.8) },
    { id: "fit", label: "Fit", icon: "maximize", disabled: !graph, run: () => s.setAt(null) },
    { id: "arrange", label: "Arrange", icon: "wand", disabled: !graph, run: s.arrange },
    "-",
    ...NAV.map((x) => ({ id: `pages-${x.label}`, label: x.label, button: false, value: "properties", pick: () => {}, options: x.items.map((i) => ({ value: i.id, label: i.label })) })),
  ] }];
  // The title bar's menus are there a moment after the frame.
  useEffect(() => { const t = init.viewMenu ? setTimeout(() => root.current?.querySelector<HTMLElement>('[data-top="view"]')?.click(), 150) : undefined; return () => clearTimeout(t); }, []);

  const inScope = useMemo(() => byOrder(defs).filter((d) => (scope === "all" || isOn(d, scope)) && (section === null || (d.def.section ?? "") === section)), [defs, scope, section]);
  const provided = inScope.filter((d) => d.def.system), own = inScope.filter((d) => !d.def.system);
  const sections = [...new Set(own.map((d) => d.def.section ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : 0));
  const def = defs.find((d) => d.id === sel) ?? null;
  const row = (d: Def) => (
    <button type="button" key={d.id} className={cx("pc-row", sel === d.id && "is-current")} onClick={() => setSel(d.id)}>
      <Icon name={FIELD_ICON[d.def.field]} /><span className="pc-row__name">{d.name}</span><span className="pc-row__type">{typeText(d.def)}</span><OnIcons def={d.def} />
    </button>
  );
  const add = () => setSel(act.add(scope === "all" ? "shot" : scope, "text"));

  return (
    <div ref={root} className="pg-desk" data-theme={init.otherTheme ? (theme === "dark" ? "light" : "dark") : undefined}>
      <AppWindow title="Settings" focused resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ inset: 0, minWidth: 0 }}>
        <AppFrame slate={{ kind: "app", glyph: "settings", color: 0 }} name="Settings · Properties" menus={menus}>
          <SettingsLayout sections={NAV} value="properties" title="Properties" wide>
            <div className="pc-props"><div className="pc-split">
              <div className="pg-main">
                <div className="pc-listhead pg-head">
                  <Segmented label="Shown as" value={view} onChange={setShown} options={[{ value: "list", label: "List", icon: "list" }, { value: "graph", label: "Graph", icon: "route" }]} />
                  <Select size="sm" value={scope} onChange={setScope} aria-label="Narrow to a file type" options={[{ value: "all", label: "All file types" }, ...TYPES.map((t) => ({ value: t, label: `On ${kindOf(t).plural.toLowerCase()}` }))]} />
                  <Select size="sm" value={section ?? "*"} onChange={(v) => setSection(v === "*" ? null : v)} aria-label="Narrow to a section" options={[{ value: "*", label: "All sections" }, ...sectionsOf(defs).map((x) => ({ value: x, label: x })), { value: "", label: "No section" }]} />
                  <span style={{ flex: 1 }} />
                  {graph && <Button size="sm" variant="quiet" icon="wand" onClick={s.arrange}>Arrange</Button>}
                  <Button size="sm" icon="sparkles">Edit with AI…</Button>
                  <Button size="sm" variant="primary" icon="plus" onClick={add}>New property</Button>
                </div>
                {graph
                  ? <Graph defs={scope === "all" ? defs : defs.filter((d) => isOn(d, scope))} act={act} opts={opts} sel={sel} onSel={setSel} folded={s.folded} onFold={s.fold} section={section} empties={empties} pos={s.pos} onPos={s.setPos} view={s.at} onView={s.setAt} force={init.force} zoomBy={zoom} arranged={s.arranged} />
                  : <div className="pg-list">
                    {sections.map((x) => <section key={x || "none"} className="pc-group"><h3>{x || "No section"}</h3>{own.filter((d) => (d.def.section ?? "") === x).map(row)}</section>)}
                    <section className="pc-group"><h3><Icon name="extension" size={12} /> Provided by apps and extensions</h3>{provided.length ? provided.map(row) : <p className="pc-empty">None.</p>}</section>
                  </div>}
              </div>
              <ResizablePanel side="right" defaultSize={340} min={300} max={560} className="pc-editpanel" aria-label="Property">
                <div className="pc-edit pg-edit">{!def ? <p className="pc-empty">Choose a property to edit it.</p> : <Form key={def.id} d={def} defs={defs} act={act} change={change} onGone={() => setSel(null)} />}</div>
              </ResizablePanel>
            </div></div>
          </SettingsLayout>
        </AppFrame>
      </AppWindow>
    </div>
  );
};

/** The list's form, on the frame's copy of the catalogue: the same controls in the same order, without the migration step. */
function Form({ d, defs, act, change, onGone }: { d: Def; defs: readonly Def[]; act: Actions; change: (id: string, fn: (d: PropertyDef) => PropertyDef) => void; onGone: () => void }) {
  const own = !!d.def.system, home = homeOf(d), def = d.def;
  const setField = (field: FieldType) => change(d.id, (now) => ({ field, attached: now.attached, order: now.order, ...(now.section ? { section: now.section } : {}), ...(field === "reference" ? { targets: [], many: false } : {}), ...(field === "choice" || field === "multi" ? { options: now.options ?? [{ id: "option-1", label: "Option 1", color: 1 }] } : {}), ...(field === "composed" ? { pattern: [] } : {}) }));
  const parent = def.dependsOn ? defs.find((x) => x.id === def.dependsOn!.property) : null;
  const parts = (def.pattern ?? []).map((p) => (typeof p === "string" ? p : "property" in p ? `{${defs.find((x) => x.id === p.property)?.name ?? "?"}${p.of ? ` → ${defs.find((x) => x.id === p.of)?.name ?? "?"}` : ""}}` : "fact" in p ? `{${p.fact}}` : "{Counter}")).join("");
  return (
    <>
      <FormField label="Name"><TextInput value={d.name} required maxLength={120} onCommit={(to) => act.rename(d.id, to)} /></FormField>
      <FormField label="Field type" hint={own ? "Fixed: this property comes with the app." : def.field === "reference" ? "Refers to files; search, filters and groups work with it." : def.field === "composed" ? "Made from other properties by a pattern, never typed." : undefined}>
        <Select value={def.field} disabled={own} onChange={(v) => setField(v as FieldType)} options={FIELD_TYPES.map((f) => ({ value: f, label: fieldLabel(f) }))} />
      </FormField>
      {def.field === "reference" && (
        <FormField label="Refers to" hint="Nothing selected: any file of the project.">
          <div className="pc-on pg-types">
            {TYPES.map((t) => { const k = kindOf(t); return <Checkbox key={t} disabled={own} checked={!!def.targets?.includes(t)} onChange={(c) => act.target(d.id, t, c)}><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> {k.plural}</Checkbox>; })}
          </div>
          <Checkbox disabled={own} checked={!!def.many} onChange={(c) => change(d.id, (now) => ({ ...now, many: c }))}>Several files</Checkbox>
        </FormField>
      )}
      {def.field === "composed" && <FormField label="Pattern" hint="The pattern editor of the list stands here."><TextInput readOnly value={parts} /></FormField>}
      {def.options && <FormField label="Options" hint="As in the list: colour, name, abbreviation, order."><div className="pc-tags">{def.options.map((o) => <span key={o.id} className="pc-tag">{o.label}</span>)}</div></FormField>}
      {def.field === "choice" && !own && (
        <FormField label="Depends on" hint="Its options then follow another choice.">
          <Select value={def.dependsOn?.property ?? ""} onChange={(v) => change(d.id, ({ dependsOn: _d, ...now }) => (v ? { ...now, dependsOn: { property: v, map: {} } } : now))} options={[{ value: "", label: "Nothing" }, ...defs.filter((x) => x.id !== d.id && x.def.field === "choice").map((x) => ({ value: x.id, label: x.name }))]} />
          {parent && <p className="pc-empty">Which of its options each option of “{parent.name}” allows is set here, as in the list.</p>}
        </FormField>
      )}
      <FormField label="On" hint="The file types that carry it. Hidden keeps the values.">
        <div className="pc-on pg-types">
          {TYPES.map((t) => { const a = def.attached.find((x) => x.type === t), k = kindOf(t); return (
            <div key={t} className="pc-onrow">
              <Checkbox checked={!!a} disabled={home.includes(t)} onChange={(c) => (c ? act.attach(d.id, t) : act.detach(d.id, t))}><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> {k.plural}</Checkbox>
              {a && <Button size="sm" variant="quiet" icon={a.hidden ? "eye-off" : "eye"} selected={!!a.hidden} label={a.hidden ? "Hidden: show again" : "Hide here"} onClick={() => act.hide(d.id, t)} />}
            </div>
          ); })}
        </div>
      </FormField>
      <FormField label="Section" hint="A heading in the properties list.">
        <Combobox value={def.section ?? ""} placeholder="No section" options={[{ value: "", label: "No section" }, ...sectionsOf(defs).map((x) => ({ value: x, label: x }))]}
          onChange={(v) => change(d.id, ({ section: _s, ...rest }) => (v ? { ...rest, section: v } : rest))} onCreate={(v) => change(d.id, (now) => ({ ...now, section: v.slice(0, 60) }))} />
      </FormField>
      {!own && <div className="pc-foot"><Button variant="danger" icon="trash" onClick={() => { act.remove(d.id); onGone(); }}>Delete</Button></div>}
    </>
  );
}
