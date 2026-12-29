// The Project app's property catalogue (docs/features/properties.md, UX workshop U1): every property of
// the project in its sections, narrowed by file type, and the editor of the one chosen. Every change is
// saved at once, a text once its field is left. A change that some files' values do not fit asks first what becomes of them (ChangeStep.tsx).
import { useState } from "preact/hooks";
import { AppIcon, Button, Checkbox, Combobox, colorCss, FormField, Icon, ResizablePanel, Select, TextInput, cx } from "@openclapper/design";
import { FIELD_TYPES, fitValue, isChoice, isSystemOption, LIGHT_LABELS, systemProperty, LIGHT_SPANS, LIGHTS, MAX_SHORT, planChange, type FieldType, type PropertyDef, type PropertyValue } from "@openclapper/model";
import { ApiError, type FileRec } from "../../api";
import { count } from "../../count";
import { kindOf } from "../../fileKinds";
import { confirm, toast, toastError } from "../../hosts";
import { createDefinition, heldValues, newOption, PROPERTY_TYPES, saveDefinition, type Definition } from "../../props";
import { bin } from "../../files";
import { usePending } from "../../saving";
import { ColourButton, FIELD_ICON, fieldLabel, OnIcons } from "./parts";
import { AiEdit } from "./AiEdit";
import { ChangeStep, type Change, type ConflictRow } from "./ChangeStep";
import { PatternField } from "./PatternEditor";

/** Read-only properties every file has, and the facts a file type brings, so the catalogue shows the whole picture. */
const SYSTEM = ["Name", "Type", "Created", "Changed", "Created by"];
const FACTS: Record<string, string[]> = { photo: ["Size", "Taken", "Angle of view", "Lens", "Device", "EXIF"], collection: ["Photos", "Colour"] };

/** How many files have a value of a property (of one option, when given). */
export function usesOf(files: readonly FileRec[] | null, id: string, option?: string): number {
  let n = 0;
  for (const f of files ?? []) {
    const v = f.values?.[id];
    if (v === undefined) continue;
    if (option === undefined || v === option || (Array.isArray(v) && v.includes(option))) n++;
  }
  return n;
}

export function PropertiesPage({ projectId, files, defs }: { projectId: string; files: FileRec[] | null; defs: Definition[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [scope, setScope] = useState("all");
  const [ai, setAi] = useState(false);
  const def = defs.find((d) => d.id === open) ?? null;
  const inScope = defs.filter((d) => scope === "all" || d.def.attached.some((a) => a.type === scope)), provided = inScope.filter((d) => d.def.system), shown = inScope.filter((d) => !d.def.system);
  const sections = [...new Set(shown.map((d) => d.def.section ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : 0));

  const add = async () => {
    try {
      const id = await createDefinition(projectId, files, "New property", { field: "text", attached: [{ type: scope === "all" ? "shot" : scope }] });
      setOpen(id);
    } catch (e) { toastError(e); }
  };

  const row = (d: Definition) => (
    <button type="button" key={d.id} className={cx("pc-row", open === d.id && "is-current")} onClick={() => setOpen(d.id)}>
      <Icon name={FIELD_ICON[d.def.field]} />
      <span className="pc-row__name">{d.name}</span>
      <span className="pc-row__type">{fieldLabel(d.def.field)}{d.def.field === "reference" && d.def.targets?.length ? ` → ${d.def.targets.map((t) => kindOf(t).label).join(", ")}` : ""}{d.def.options ? ` · ${d.def.options.length}` : ""}{d.def.dependsOn ? " · depends" : ""}</span>
      <OnIcons def={d.def} />
    </button>
  );

  return (
    <div className="pc-props">
      <div className="pc-split">
        <div className="pc-list">
          <div className="pc-listhead">
            <Select size="sm" value={scope} onChange={setScope} aria-label="Narrow to a file type" options={[{ value: "all", label: "All file types" }, ...PROPERTY_TYPES.map((t) => ({ value: t, label: `On ${kindOf(t).plural.toLowerCase()}` }))]} />
            <span style={{ flex: 1 }} />
            <Button size="sm" icon="sparkles" onClick={() => setAi(true)}>Edit with AI…</Button>
            <Button size="sm" variant="primary" icon="plus" onClick={() => void add()}>New property</Button>
          </div>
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
          <section className="pc-group"><h3><Icon name="extension" size={12} /> Provided by apps and extensions</h3>{provided.length ? provided.map(row) : <p className="pc-empty">{scope === "all" ? "Come with the first script or scene." : "None."}</p>}</section>
        </div>
        <ResizablePanel side="right" defaultSize={380} min={300} max={560} className="pc-editpanel" aria-label="Property">
          <div className="pc-edit">
            {!def ? <p className="pc-empty">Choose a property to edit it.</p> : <Editor key={def.id} d={def} defs={defs} files={files} onGone={() => setOpen(null)} />}
          </div>
        </ResizablePanel>
      </div>
      {ai && <AiEdit projectId={projectId} files={files} defs={defs} onClose={() => setAi(false)} />}
    </div>
  );
}

/** A choice has at least one option: a new one gets its first when the change of type made none. */
const withOption = (def: PropertyDef): PropertyDef => (isChoice(def.field) && !def.options?.length ? { ...def, options: [newOption({ ...def, options: [] }, "Option 1")] } : def);

function Editor({ d, defs, files, onGone }: { d: Definition; defs: Definition[]; files: FileRec[] | null; onGone: () => void }) {
  const [draft, change] = usePending(d.def);
  const [step, setStep] = useState<Change | null>(null);
  const dependents = defs.filter((x) => x.def.dependsOn?.property === d.id);

  /** What a saved change did to values, as a notice; nothing when it touched none. */
  const tell = (converted: number, changed = 0, cleared = 0) => {
    const parts = [converted && `${count(converted, "value")} converted`, changed && `${count(changed, "value")} changed`].filter(Boolean);
    if (cleared) parts.push(parts.length ? `${cleared} cleared` : `${count(cleared, "value")} cleared`);
    if (parts.length) toast(parts.join(", "));
  };
  /** The server refused: it knows values this list does not (the recycle bin, a value set meanwhile), so the step asks about those. */
  const refused = (e: unknown, c: Change) => {
    if (e instanceof ApiError && e.status === 409 && Array.isArray(e.body.conflicts)) setStep({ ...c, conflicts: e.body.conflicts as ConflictRow[] });
    else toastError(e);
  };
  /**
   * Saves a change of the definition, tried on the files' values first (#598): at once when nothing is lost, else the
   * migration step opens and saves it. `ask` is what that says.
   */
  const save = (fn: (now: PropertyDef) => PropertyDef, ask: Pick<Change, "title" | "action" | "danger"> = { title: `Change “${d.name}”?`, action: "Change" }) => {
    // The stored definition, not the draft: the values at hand were read with it.
    const was = d.def, to = fn(draft);
    const { values, conflicts } = planChange(was, to, heldValues(files, d.id, to.dependsOn?.property));
    const c: Change = { ...ask, was, to, fits: values, conflicts, settled: {} };
    const follows = dependents.some((x) => heldValues(files, x.id, d.id).some((h) => fitValue(x.def, h.value, h.parent) !== null && values.has(h.id) && fitValue(x.def, h.value, values.get(h.id)) === null));
    if (conflicts.length || follows) { setStep(c); return; }
    void change((now) => withOption(fn(now)), (def) => saveDefinition(d, { def }).then(() => tell(was.field === to.field ? 0 : values.size), (e) => refused(e, { ...c, to: def })));
  };
  const apply = async (c: Change, to: PropertyDef, values: Record<string, PropertyValue | null>) => {
    try {
      await change(() => withOption(to), (def) => saveDefinition(d, { def, values }));
      setStep(null);
      const n = Object.values(values).filter((v) => v !== null).length, type = c.was.field !== to.field;
      tell(type ? c.fits.size + n : 0, type ? 0 : n, Object.keys(values).length - n);
    } catch (e) { refused(e, { ...c, to, settled: values }); }
  };
  const setOption = (id: string, c: Partial<{ label: string; color: number | string; short: string | undefined }>) => save((x) => ({ ...x, options: x.options?.map((o) => (o.id === id ? { ...o, ...c } : o)) }));
  const used = usesOf(files, d.id);
  /** A property the app brings: what the app relies on in it is shown and cannot be changed here. */
  const own = systemProperty(d.def.system), home = new Set(own?.def.attached.map((a) => a.type));

  const setField = (f: FieldType) => {
    if (f === draft.field) return;
    save((now) => {
      const keepOptions = isChoice(f) && isChoice(now.field);
      const next: PropertyDef = { field: f, attached: now.attached, order: now.order, ...(now.section ? { section: now.section } : {}) };
      if (isChoice(f)) next.options = keepOptions ? now.options : [];
      if (keepOptions && f === "choice" && now.dependsOn) next.dependsOn = now.dependsOn;
      if (f === "reference") { next.targets = []; next.many = false; }
      if (f === "composed") next.pattern = [];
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
  const remove = async () => {
    if (!(await confirm({ title: `Delete “${d.name}”?`, message: used ? `${used} file${used === 1 ? " has" : "s have"} a value. The property goes to the recycle bin with its values; restoring it brings both back.` : "It goes to the recycle bin and can be restored.", confirmLabel: "Delete", danger: true }))) return;
    try { await bin({ project: d.file.project_id! }, [d.id]); onGone(); toast(`“${d.name}” is in the recycle bin`); } catch (e) { toastError(e); }
  };
  const attach = (t: string, on: boolean) => save((now) => ({ ...now, attached: on ? [...now.attached, { type: t }] : now.attached.filter((a) => a.type !== t) }));
  const hide = (t: string) => save((now) => ({ ...now, attached: now.attached.map((a) => (a.type === t ? { ...a, hidden: !a.hidden || undefined } : a)).map((a) => (a.hidden ? a : { type: a.type })) }));
  const sections = [...new Set(defs.map((x) => x.def.section).filter((x): x is string => !!x))];

  return (
    <>
      <FormField label="Name"><TextInput value={d.name} required maxLength={120} onCommit={(to) => saveDefinition(d, { name: to }).catch(toastError)} /></FormField>
      <FormField label="Field type" hint={own ? "Fixed: this property comes with the app." : draft.field === "reference" ? "Refers to files; search, filters and groups work with it." : draft.field === "position" ? "A place as latitude and longitude."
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
            {PROPERTY_TYPES.map((t) => { const k = kindOf(t); return <Checkbox key={t} disabled={!!own} checked={!!draft.targets?.includes(t)} onChange={(c) => save((now) => ({ ...now, targets: c ? [...(now.targets ?? []), t] : (now.targets ?? []).filter((x) => x !== t) }))}><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> {k.plural}</Checkbox>; })}
            <Checkbox disabled={!!own} checked={!!draft.many} onChange={(c) => save((now) => ({ ...now, many: c }), { title: `Change “${d.name}” to one file?`, action: "Change" })}>Several files</Checkbox>
          </div>
        </FormField>
      )}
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
              <Checkbox checked={!!a} disabled={home.has(t)} onChange={(c) => attach(t, c)}><AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} /> {k.plural}</Checkbox>
              {a && <Button size="sm" variant="quiet" icon={a.hidden ? "eye-off" : "eye"} selected={!!a.hidden} label={a.hidden ? "Hidden: show again" : "Hide here"} onClick={() => hide(t)} />}
            </div>
          ); })}
        </div>
      </FormField>
      <FormField label="Section" hint="A heading in the properties list.">
        <Combobox value={draft.section ?? ""} placeholder="No section" options={[{ value: "", label: "No section" }, ...sections.map((x) => ({ value: x, label: x }))]}
          onChange={(v) => save(({ section: _s, ...rest }) => (v ? { ...rest, section: v } : rest))} onCreate={(v) => save((now) => ({ ...now, section: v.slice(0, 60) }))} />
      </FormField>
      <p className="pc-empty">{draft.field === "composed" ? "Its values are calculated, not stored." : used ? `${used} file${used === 1 ? " has" : "s have"} a value.` : "No file has a value yet."}</p>
      {!own && <div className="pc-foot"><Button variant="danger" icon="trash" onClick={() => void remove()}>Delete</Button></div>}
      {step && <ChangeStep key={step.conflicts.map((c) => c.id).join()} d={d} change={step} dependents={dependents} files={files} onApply={(to, values) => apply(step, to, values)} onClose={() => setStep(null)} />}
    </>
  );
}
