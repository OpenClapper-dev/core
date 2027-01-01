// The project's property catalogue (docs/features/properties.md, UX workshop U1): every property of the project as a list in
// its sections or as a graph, narrowed by file type and section, and the editor of the one selected. Every change is
// saved at once, a text once its field is left; how, and what is asked first: changes.tsx.
import { useEffect, useMemo, useState } from "preact/hooks";
import { AppIcon, Button, Checkbox, Combobox, colorCss, FormField, Icon, ResizablePanel, Segmented, Select, Switch, TextInput, cx } from "@openclapper/design";
import { FIELD_TYPES, isChoice, isSystemOption, LIGHT_LABELS, systemProperty, LIGHT_SPANS, LIGHTS, MAX_SHORT, PERIODS_MEAN, type FieldType, type PeriodsMean, type PropertyDef } from "@openclapper/model";
import type { FileRec } from "../../api";
import { kindOf } from "../../fileKinds";
import { toastError } from "../../hosts";
import { newOption, PROPERTY_TYPES, type Definition } from "../../props";
import { ColourButton, FIELD_ICON, fieldLabel, OnIcons, typeText } from "./parts";
import { AiEdit } from "./AiEdit";
import { startOf, useCatalogueChanges, usesOf, type Ask, type Changes } from "./changes";
import { Graph } from "./graph/Graph";
import { attach, detach, flipHidden, refer, type Edit } from "./graph/rules";
import type { PropertiesView } from "./graph/view";
import { PatternField } from "./PatternEditor";

/** Read-only properties every file has, and the facts a file type brings, so the catalogue shows the whole picture. */
const SYSTEM = ["Name", "Type", "Created", "Changed", "Created by"];
const FACTS: Record<string, string[]> = { photo: ["Size", "Taken", "Angle of view", "Lens", "Device", "EXIF"], collection: ["Photos", "Colour"] };

export function PropertiesPage({ projectId, files, defs: stored, view }: { projectId: string; files: FileRec[] | null; defs: Definition[]; view: PropertiesView }) {
  const [open, setOpen] = useState<string | null>(null);
  const [ai, setAi] = useState(false);
  const changes = useCatalogueChanges(projectId, files, stored), { defs } = changes, { scope, section, graph } = view;
  const def = defs.find((d) => d.id === open) ?? null;
  const inScope = useMemo(() => defs.filter((d) => (scope === "all" || d.def.attached.some((a) => a.type === scope)) && (section === null || (d.def.section ?? "") === section)), [defs, scope, section]);
  const provided = inScope.filter((d) => d.def.system), shown = inScope.filter((d) => !d.def.system);
  const sections = [...new Set(shown.map((d) => d.def.section ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : 0));
  const named = [...new Set(defs.map((d) => d.def.section).filter((x): x is string => !!x))];
  // The last property of a section went elsewhere: the page is not narrowed to nothing.
  useEffect(() => { if (files && section && !named.includes(section)) view.setSection(null); });

  const add = async () => { const id = await changes.add("New property", "text", { attached: [{ type: scope === "all" ? "shot" : scope }], ...(section ? { section } : {}) }); if (id) setOpen(id); };

  const row = (d: Definition) => (
    <button type="button" key={d.id} className={cx("pc-row", open === d.id && "is-current")} onClick={() => setOpen(d.id)}>
      <Icon name={FIELD_ICON[d.def.field]} />
      <span className="pc-row__name">{d.name}</span>
      <span className="pc-row__type">{typeText(d.def)}</span>
      <OnIcons def={d.def} />
    </button>
  );

  return (
    <div className="pc-props">
      <div className="pc-split">
        <div className="pc-main">
          <div className="pc-listhead">
            <Segmented label="Shown as" value={view.shown} onChange={view.setShown} options={[{ value: "list", label: "List", icon: "list" }, { value: "graph", label: "Graph", icon: "graph" }]} />
            <Select size="sm" value={scope} onChange={view.setScope} aria-label="Narrow to a file type" options={[{ value: "all", label: "All file types" }, ...PROPERTY_TYPES.map((t) => ({ value: t, label: `On ${kindOf(t).plural.toLowerCase()}` }))]} />
            {(named.length > 0 || section !== null) && <Select size="sm" value={section === null ? "all" : `=${section}`} onChange={(v) => view.setSection(v === "all" ? null : v.slice(1))} aria-label="Narrow to a section" options={[{ value: "all", label: "All sections" }, ...named.map((x) => ({ value: `=${x}`, label: x })), { value: "=", label: "No section" }]} />}
            <span style={{ flex: 1 }} />
            {graph && <Button size="sm" variant="quiet" icon="grid" onClick={() => view.handle.current?.arrange()}>Arrange</Button>}
            <Button size="sm" icon="sparkles" onClick={() => setAi(true)}>Edit with AI…</Button>
            <Button size="sm" variant="primary" icon="plus" onClick={() => void add()}>New property</Button>
          </div>
          {graph ? <Graph view={view} files={files} changes={changes} defs={inScope} sel={open} onSel={setOpen} /> : (
            <div className="pc-list">
              {scope !== "all" && (
                <section className="pc-group">
                  <h3><Icon name="lock" size={12} /> Always there</h3>
                  <p className="pc-fixed">{SYSTEM.map((n) => <span key={n}>{n}</span>)}</p>
                  {FACTS[scope] && <><h3><Icon name="lock" size={12} /> Facts of a {kindOf(scope).label.toLowerCase()} · read-only</h3><p className="pc-fixed">{FACTS[scope].map((n) => <span key={n}>{n}</span>)}</p></>}
                </section>
              )}
              {defs.every((d) => d.def.system) && (
                <section className="pc-group">
                  <p className="pc-empty">This project has no properties of its own yet.</p>
                </section>
              )}
              {sections.map((s) => (
                <section key={s || "none"} className="pc-group">
                  <h3>{s || "No section"}</h3>
                  {shown.filter((d) => (d.def.section ?? "") === s).map(row)}
                </section>
              ))}
              <section className="pc-group"><h3><Icon name="extension" size={12} /> Provided by apps and extensions</h3>{provided.length ? provided.map(row) : <p className="pc-empty">{scope === "all" && section === null ? "Come with the first script or scene." : "None."}</p>}</section>
            </div>
          )}
        </div>
        <ResizablePanel side="right" defaultSize={380} min={300} max={560} className="pc-editpanel" aria-label="Property">
          <div className="pc-edit">
            {!def ? <p className="pc-empty">Choose a property to edit it.</p> : <Editor key={def.id} d={def} files={files} changes={changes} onGone={() => setOpen(null)} />}
          </div>
        </ResizablePanel>
      </div>
      {changes.step}
      {ai && <AiEdit projectId={projectId} files={files} defs={defs} onClose={() => setAi(false)} />}
    </div>
  );
}

function Editor({ d, files, changes, onGone }: { d: Definition; files: FileRec[] | null; changes: Changes; onGone: () => void }) {
  const { defs } = changes, draft = d.def, save = (fn: Edit, ask?: Ask) => changes.save(d.id, fn, ask);
  const setOption = (id: string, c: Partial<{ label: string; color: number | string; short: string | undefined }>) => save((x) => ({ ...x, options: x.options?.map((o) => (o.id === id ? { ...o, ...c } : o)) }));
  const used = usesOf(files, d.id);
  /** A property the app brings: what the app relies on in it is shown and cannot be changed here. */
  const own = systemProperty(d.def.system), home = new Set(own?.def.attached.map((a) => a.type));

  const setField = (f: FieldType) => {
    if (f === draft.field) return;
    save((now) => {
      const keepOptions = isChoice(f) && isChoice(now.field);
      const next: PropertyDef = { field: f, attached: now.attached, order: now.order, ...(now.section ? { section: now.section } : {}), ...startOf(f) };
      if (keepOptions) next.options = now.options;
      if (keepOptions && f === "choice" && now.dependsOn) next.dependsOn = now.dependsOn;
      return next;
    }, { title: `Change “${d.name}” to ${fieldLabel(f)}?`, action: "Change" });
  };
  const removeOption = (id: string) => {
    const label = draft.options?.find((o) => o.id === id)?.label ?? "";
    save((now) => {
      const map = now.dependsOn ? Object.fromEntries(Object.entries(now.dependsOn.map).map(([k, v]) => [k, v.filter((x) => x !== id)])) : null;
      return { ...now, options: now.options!.filter((o) => o.id !== id), ...(map ? { dependsOn: { ...now.dependsOn!, map } } : {}) };
    }, { title: `Delete “${label}”?`, action: "Delete", danger: true });
  };
  const moveOption = (i: number, by: -1 | 1) => save((now) => { const o = [...now.options!]; const j = i + by; if (j < 0 || j >= o.length) return now; [o[i], o[j]] = [o[j], o[i]]; return { ...now, options: o }; });
  const parents = defs.filter((x) => x.id !== d.id && x.def.field === "choice" && x.def.dependsOn?.property !== d.id);
  const parent = draft.dependsOn ? defs.find((x) => x.id === draft.dependsOn!.property) ?? null : null;
  const sections = [...new Set(defs.map((x) => x.def.section).filter((x): x is string => !!x))];

  return (
    <>
      <FormField label="Name"><TextInput value={d.name} required maxLength={120} onCommit={(to) => changes.rename(d.id, to).catch(toastError)} /></FormField>
      <FormField label="Field type" hint={own ? "Fixed: this property comes with the app." : draft.field === "reference" ? "Refers to files; search, filters and groups work with it." : draft.field === "position" ? "A place as latitude and longitude." : draft.field === "phone" ? "A number to call." : draft.field === "email" ? "An address to write to." : draft.field === "periods" ? "Stretches of days, each with a note. They are kept and shown; nothing plans with them."
        : draft.field === "light" ? "The light a file needs. Its values are fixed."
          : draft.field === "composed" ? "Made from other properties by a pattern, never typed." : undefined}>
        <Select value={draft.field} disabled={!!own} onChange={(v) => setField(v as FieldType)} options={FIELD_TYPES.map((f) => ({ value: f, label: fieldLabel(f) }))} />
      </FormField>
      {draft.field === "number" && (
        <FormField label="Unit" hint="Shown after the number, e.g. mm or m."><TextInput size="sm" value={draft.unit ?? ""} maxLength={12} style={{ width: 120 }} onCommit={(u) => save(({ unit: _u, ...rest }) => (u ? { ...rest, unit: u } : rest))} /></FormField>
      )}
      {draft.field === "reference" && (
        <FormField label="Refers to" hint="Nothing selected: any file of the project.">
          <div className="pc-on">
            {PROPERTY_TYPES.map((t) => { const k = kindOf(t); return <Checkbox key={t} disabled={!!own} checked={!!draft.targets?.includes(t)} onChange={(c) => save(refer(t, c))}><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> {k.plural}</Checkbox>; })}
            <Checkbox disabled={!!own} checked={!!draft.many} onChange={(c) => save((now) => ({ ...now, many: c }), { title: `Change “${d.name}” to one file?`, action: "Change" })}>Several files</Checkbox>
          </div>
        </FormField>
      )}
      {draft.field === "periods" && (
        <FormField label="Its periods mean">
          <span><Segmented label="Its periods mean" value={draft.means ?? "out"} onChange={(m) => save((now) => ({ ...now, means: m as PeriodsMean }))} options={(Object.keys(PERIODS_MEAN) as PeriodsMean[]).map((m) => ({ value: m, label: PERIODS_MEAN[m] }))} /></span>
        </FormField>
      )}
      {draft.field === "periods" && <Switch checked={draft.times !== false} onChange={(times) => save((now) => ({ ...now, times }), { title: `“${d.name}” without times?`, action: "Change" })}>Periods can have times</Switch>}
      {draft.field === "light" && (
        <FormField label="Values" hint="Fixed. No value on a file: any time.">
          <div className="pc-lights">{LIGHTS.map((l) => <div key={l}><strong>{LIGHT_LABELS[l]}</strong><span>{LIGHT_SPANS[l]}</span></div>)}</div>
        </FormField>
      )}
      {draft.field === "composed" && <PatternField self={d} def={draft} defs={defs} files={files} onSave={(c) => save((now) => ({ ...now, ...c }))} />}
      {draft.options && (
        <FormField label="Options" hint="A colour each, and an abbreviation for composed properties (“CU”). The order here is the order in menus, groups and lanes. Renaming keeps the values.">
          <div className="pc-options">
            {draft.options.map((o, i) => (
              <div key={o.id} className="pc-option">
                <ColourButton value={o.color} label={`Colour of ${o.label}`} onChange={(color) => setOption(o.id, { color })} />
                <TextInput size="sm" value={o.label} maxLength={80} aria-label="Option" required onCommit={(label) => setOption(o.id, { label })} />
                <TextInput size="sm" value={o.short ?? ""} maxLength={MAX_SHORT} placeholder="Short" aria-label={`Abbreviation of ${o.label}`} onCommit={(short) => setOption(o.id, { short: short || undefined })} />
                <span className="pc-option__acts">
                  <Button size="sm" variant="quiet" icon="arrow-up" label="Earlier" disabled={i === 0} onClick={() => moveOption(i, -1)} />
                  <Button size="sm" variant="quiet" icon="arrow-down" label="Later" disabled={i === draft.options!.length - 1} onClick={() => moveOption(i, 1)} />
                  <Button size="sm" variant="quiet" icon="close" label={`Delete ${o.label}`} disabled={draft.options!.length <= 1 || isSystemOption(draft, o.id)} onClick={() => removeOption(o.id)} />
                </span>
              </div>
            ))}
            <Button size="sm" variant="quiet" icon="plus" onClick={() => save((now) => ({ ...now, options: [...now.options!, newOption(now, `Option ${now.options!.length + 1}`)] }))}>Add option</Button>
          </div>
        </FormField>
      )}
      {draft.field === "choice" && !own && (
        <FormField label="Depends on" hint="Its options then follow another choice: picking a line limits the stations.">
          <Select value={draft.dependsOn?.property ?? ""} onChange={(v) => save(({ dependsOn: _d, ...now }) => (v ? { ...now, dependsOn: { property: v, map: Object.fromEntries((defs.find((x) => x.id === v)?.def.options ?? []).map((po) => [po.id, (now.options ?? []).map((o) => o.id)])) } } : now))}
            options={[{ value: "", label: "Nothing" }, ...parents.map((x) => ({ value: x.id, label: x.name }))]} />
          {parent && draft.dependsOn && (
            <div className="pc-depends">
              {(parent.def.options ?? []).map((po) => (
                <div key={po.id} className="pc-depends__row">
                  <span className="pc-tag"><i style={{ background: colorCss(po.color) }} />{po.label}</span>
                  <span className="pc-depends__opts">
                    {(draft.options ?? []).map((o) => { const on = draft.dependsOn!.map[po.id]?.includes(o.id) ?? false; return (
                      <Checkbox key={o.id} checked={on} onChange={(c) => save((now) => ({ ...now, dependsOn: { ...now.dependsOn!, map: { ...now.dependsOn!.map, [po.id]: c ? [...(now.dependsOn!.map[po.id] ?? []), o.id] : (now.dependsOn!.map[po.id] ?? []).filter((x) => x !== o.id) } } }))}>{o.label}</Checkbox>
                    ); })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </FormField>
      )}
      <FormField label="On" hint="The file types that carry it. Hidden keeps the values.">
        <div className="pc-on">
          {PROPERTY_TYPES.map((t) => { const a = draft.attached.find((x) => x.type === t), k = kindOf(t); return (
            <div key={t} className="pc-onrow">
              <Checkbox checked={!!a} disabled={home.has(t)} onChange={(c) => save(c ? attach(t) : detach(t))}><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> {k.plural}</Checkbox>
              {a && <Button size="sm" variant="quiet" icon={a.hidden ? "eye-off" : "eye"} selected={!!a.hidden} label={a.hidden ? "Hidden: show again" : "Hide here"} onClick={() => save(flipHidden(t))} />}
            </div>
          ); })}
        </div>
      </FormField>
      <FormField label="Section" hint="A heading in the properties list.">
        <Combobox value={draft.section ?? ""} placeholder="No section" options={[{ value: "", label: "No section" }, ...sections.map((x) => ({ value: x, label: x }))]}
          onChange={(v) => save(({ section: _s, ...rest }) => (v ? { ...rest, section: v } : rest))} onCreate={(v) => save((now) => ({ ...now, section: v.slice(0, 60) }))} />
      </FormField>
      <p className="pc-empty">{draft.field === "composed" ? "Its values are calculated, not stored." : used ? `${used} file${used === 1 ? " has" : "s have"} a value.` : "No file has a value yet."}</p>
      {!own && <div className="pc-foot"><Button variant="danger" icon="trash" onClick={() => void changes.remove(d.id).then((gone) => { if (gone) onGone(); })}>Delete</Button></div>}
    </>
  );
}
