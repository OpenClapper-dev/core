// Property values in the Studio's properties panel (docs/features/properties.md): one control per field
// type, for one file or several ticked at once (bulk edit), saved as soon as a value is committed. The
// shared rules check every value; the server checks again.
import { AppIcon, Banner, Button, Combobox, colorCss, DateInput, DropdownMenu, Icon, NumberInput, PeriodsInput, PeriodsList, PeriodsStrip, PropertyBlock, PropertyRow, PropertySection, Select, TextArea, TextInput } from "@openclapper/design";
import { allowedOptions, editTargets, isDate, isEmail, isEmptyValue, isPhone, LIGHT_LABELS, LIGHTS, localDate, nextPeriod, shownOn, startersFor, TEAM_STARTERS, type Period, type PropertyDef, type TeamStarter } from "@openclapper/model";
import type { FileRec } from "./api";
import { launch } from "./apps/registry";
import { counted } from "./bulk";
import { photosOf } from "./collections";
import { ContactButton } from "./contact";
import { fileSlate, kindOf } from "./fileKinds";
import { openFile } from "./fileOps";
import { openDialog, toastError } from "./hosts";
import { PinDialog } from "./places/map";
import { addStarters, inNameOrder, labelOf, labelTip, ownNameOf, setValues, type Definition } from "./props";
import { useState } from "preact/hooks";
import { usePending } from "./saving";
import { ComposedValue } from "./composed";

const MIXED = Symbol("mixed");
type Shown = unknown | typeof MIXED;

/** The value of a property across files: the one value, nothing, or "mixed". */
function common(files: readonly FileRec[], id: string): Shown {
  const vals = files.map((f) => JSON.stringify(f.values?.[id] ?? null));
  return new Set(vals).size === 1 ? files[0].values?.[id] ?? null : MIXED;
}

/** Parses "lat, lng", or a map link with "@lat,lng" or "q=lat,lng" in it. */
export function parsePosition(text: string): { lat: number; lng: number } | null {
  const m = /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(text) ?? /[?&](?:q|ll|query)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(text) ?? /^\s*(-?\d+(?:\.\d+)?)\s*[,; ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

interface EditorProps {
  name: string; def: PropertyDef; value: unknown; files: readonly FileRec[]; onChange: (v: unknown) => void;
  /** The files' values differ. */
  mixed?: boolean;
  parent?: unknown;
  /** Makes an option of a choice from what is typed and gives its id (the migration step of a changed property). */
  onCreateOption?: (label: string) => string;
}

/** The control of a property's field type, for one value. */
export function PropertyEditor({ name, def, value, mixed, parent, files, onChange, onCreateOption }: EditorProps) {
  const v = mixed ? null : value;
  const hint = mixed ? "Mixed" : undefined;
  switch (def.field) {
    case "text": return <TextInput size="sm" value={typeof v === "string" ? v : ""} placeholder={hint ?? "–"} onCommit={(t) => onChange(t || null)} />;
    case "long": return <TextArea rows={3} value={typeof v === "string" ? v : ""} placeholder={hint ?? "–"} onCommit={(t) => onChange(t || null)} />;
    case "number": return (
      <span className="st-inline">
        <NumberInput size="sm" commitOnBlur mixed={mixed} value={typeof v === "number" ? v : null} unit={def.unit} placeholder="–" style={{ width: 130 }} onChange={onChange} onClear={() => onChange(null)} />
        {typeof v === "number" && <Button size="sm" variant="quiet" icon="close" label="Clear" onClick={() => onChange(null)} />}
      </span>
    );
    case "date": return <DateInput size="sm" aria-label={name} value={isDate(v) ? v : null} placeholder={hint ?? "–"} onCommit={onChange} />;
    case "phone": case "email": {
      const field = def.field, wrong = (t: string) => (field === "phone" ? (isPhone(t) ? null : "No phone number: at least three digits, no letters") : isEmail(t) ? null : "No e-mail address: one @ with something before and after it, no spaces");
      return (
        <span className="st-inline st-contact">
          <TextInput size="sm" type={field === "phone" ? "tel" : "email"} aria-label={name} value={typeof v === "string" ? v : ""} placeholder={hint ?? "–"} check={wrong} onCommit={(t) => onChange(t || null)} />
          {typeof v === "string" && <ContactButton field={field} value={v} />}
        </span>
      );
    }
    case "periods": return <PeriodsField name={name} def={def} value={v} mixed={mixed} onChange={onChange} />;
    case "position": {
      const p = v as { lat: number; lng: number } | null;
      // Typed (or pasted from a map link), or placed on a map.
      return (
        <span className="st-inline">
          <TextInput size="sm" value={p ? `${p.lat}, ${p.lng}` : ""} placeholder={hint ?? "Latitude, longitude or a map link"} check={(t) => (parsePosition(t) ? null : "No position: latitude and longitude as 52.52, 13.405, or a map link with them")} onCommit={(t) => onChange(t ? parsePosition(t) : null)} />
          <Button size="sm" variant="quiet" icon="pin" label={p ? "Move the pin on a map" : "Place a pin on a map"} onClick={() => openDialog((close) => <PinDialog title="Position on the map" value={mixed ? null : p} onSave={(at) => { close(); onChange(at); }} onClose={close} />)} />
        </span>
      );
    }
    case "yesno": return <Select size="sm" value={v === true ? "yes" : v === false ? "no" : ""} onChange={(x) => onChange(x === "" ? null : x === "yes")} options={[{ value: "", label: hint ?? "–" }, { value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />;
    case "light": return <Select size="sm" value={typeof v === "string" ? v : ""} onChange={(x) => onChange(x || null)} options={[{ value: "", label: hint ?? "Any time" }, ...LIGHTS.map((l) => ({ value: l as string, label: LIGHT_LABELS[l] }))]} />;
    // Read, not edited: `PropertySections` shows it.
    case "composed": return null;
    case "choice": {
      const opts = allowedOptions(def, parent);
      if (def.dependsOn && !opts.length) return <span className="st-note">Choose the property it depends on first</span>;
      if (onCreateOption) return (
        <span className="st-inline">
          <Combobox size="sm" value={typeof v === "string" ? v : ""} placeholder={hint ?? "Pick or type an option"} options={opts.map((o) => ({ value: o.id, label: o.label }))} onChange={onChange} onCreate={(label) => onChange(onCreateOption(label))} />
          {typeof v === "string" && <Button size="sm" variant="quiet" icon="close" label="Clear" onClick={() => onChange(null)} />}
        </span>
      );
      return <Select size="sm" value={typeof v === "string" ? v : ""} onChange={(x) => onChange(x || null)} options={[{ value: "", label: hint ?? "–" }, ...opts.map((o) => ({ value: o.id, label: o.label }))]} />;
    }
    case "multi": {
      const list = Array.isArray(v) ? (v as string[]) : [];
      const opts = allowedOptions(def, parent);
      return (
        <span className="st-tags">
          {mixed && <span className="st-note">Mixed</span>}
          {list.map((id) => { const o = def.options?.find((x) => x.id === id); return o ? <button type="button" key={id} className="st-tag" title={`Remove ${o.label}`} onClick={() => onChange(list.filter((x) => x !== id))}><i style={{ background: colorCss(o.color) }} />{o.label}<Icon name="close" size={12} /></button> : null; })}
          {onCreateOption ? <Combobox size="sm" value="" placeholder="Pick or type an option" options={opts.filter((o) => !list.includes(o.id)).map((o) => ({ value: o.id, label: o.label }))} onChange={(id) => { if (id) onChange([...list, id]); }} onCreate={(label) => onChange([...list, onCreateOption(label)])} />
            : <DropdownMenu size="sm" variant="quiet" icon="plus" label={list.length ? undefined : "Add"} items={opts.map((o) => ({ id: o.id, label: o.label, checked: list.includes(o.id) }))}
            onSelect={(id) => onChange(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])} />}
        </span>
      );
    }
    case "reference": {
      const list = Array.isArray(v) ? (v as string[]) : [];
      const byId = new Map(files.map((f) => [f.id, f]));
      const targets = def.targets ?? [];
      const candidates = inNameOrder(files.filter((f) => !f.internal_of && !f.fixed && !list.includes(f.id) && (targets.length ? targets.includes(f.type) : !["property", "naming", "preferences"].includes(f.type))));
      return (
        <span className="st-tags">
          {mixed && <span className="st-note">Mixed</span>}
          {list.map((id) => { const f = byId.get(id); return (
            // The chip opens the file; its cross takes it out of the value.
            <span key={id} className="st-tag st-tag--ref">
              <button type="button" className="st-tag__open" title={f ? `Open ${labelTip(f)}` : "The file is gone"} disabled={!f} onClick={() => f && openFile(f, byId)}>{f && <AppIcon {...fileSlate(f)} size={16} />}{f ? labelOf(f) : "Missing file"}</button>
              <button type="button" className="st-tag__x" aria-label={`Remove ${f ? labelOf(f) : "the missing file"}`} onClick={() => onChange(list.filter((x) => x !== id))}><Icon name="close" size={12} /></button>
            </span>
          ); })}
          {(def.many || !list.length) && (
            <Combobox size="sm" value="" placeholder={candidates.length ? `Pick ${targets.length === 1 ? `a ${kindOf(targets[0]).label.toLowerCase()}` : "a file"}` : `No ${targets.length === 1 ? kindOf(targets[0]).plural.toLowerCase() : "files"} yet`}
              disabled={!candidates.length} options={candidates.map((f) => ({ value: f.id, label: labelOf(f), also: ownNameOf(f) ?? undefined }))} onChange={(id) => { if (id) onChange(def.many ? [...list, id] : [id]); }} />
          )}
        </span>
      );
    }
  }
}

/** Periods in the panel: as they read, with the small calendar; the rows to change them open in their place. */
function PeriodsField({ name, def, value, mixed, onChange }: Pick<EditorProps, "name" | "def" | "value" | "mixed" | "onChange">) {
  const list = Array.isArray(value) ? (value as Period[]) : [], [editing, setEditing] = useState(false);
  const add = () => { setEditing(true); onChange([nextPeriod([], localDate())]); };
  return (
    <div className="st-periods">
      {editing && list.length > 0 ? <PeriodsInput label={name} value={list} times={def.times !== false} onChange={onChange} /> : mixed ? <span className="st-note">Mixed</span> : list.length > 0 && <PeriodsList value={list} />}
      {list.length > 0 && <PeriodsStrip value={list} means={def.means} />}
      {!list.length ? <Button size="sm" variant="quiet" icon="plus" title={mixed ? "Takes the place of what each has" : undefined} onClick={add}>Add a period</Button>
        : <Button size="sm" variant="quiet" icon={editing ? "check" : "edit"} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit the periods"}</Button>}
    </div>
  );
}
/** Values that take the width of the panel, under their label. */
const WIDE: readonly PropertyDef["field"][] = ["periods"];

/**
 * What a file type is offered of the team's starters (docs/features/team.md) and does not have: people, a location's
 * "Not available", the head count of an extra. Quiet, under the properties; a project that wants none leaves it there.
 */
function StarterOffer({ projectId, type, defs, files }: { projectId: string; type: string; defs: readonly Definition[]; files: readonly FileRec[] }) {
  const open = startersFor(type, defs), [busy, setBusy] = useState(false);
  if (!open.length) return null;
  const add = (keys: TeamStarter[]) => { setBusy(true); void addStarters(projectId, files, type, keys).catch(toastError).finally(() => setBusy(false)); };
  return (
    <div className="st-offer">
      <DropdownMenu size="sm" variant="quiet" icon="plus" disabled={busy} label="Add a property" onSelect={(id) => (id === "own" ? void launch({ app: "settings", state: { tab: "properties" } }) : add(id === "all" ? open : [id as TeamStarter]))}
        items={[...(open.length > 1 ? [{ id: "all", label: `All of these`, icon: "plus" as const }, { separator: true as const }] : []), ...open.map((k) => ({ id: k, label: TEAM_STARTERS[k].name, icon: "tag" as const })), { separator: true as const }, { id: "own", label: "Your own, in Settings › Properties", icon: "settings" as const }]} />
    </div>
  );
}
/** Over a list of people without any of the properties one sorts them by: what they are, and the one click that adds them. */
export function TeamOffer({ projectId, defs, files }: { projectId: string; defs: readonly Definition[]; files: readonly FileRec[] }) {
  const open = startersFor("person", defs), [busy, setBusy] = useState(false);
  if (open.length < Object.values(TEAM_STARTERS).filter((s) => s.def.attached.some((a) => a.type === "person")).length) return null;
  return (
    <Banner icon="tag" title="People have no properties yet" action={<Button size="sm" variant="primary" icon="plus" loading={busy} onClick={() => { setBusy(true); void addStarters(projectId, files, "person", open).catch(toastError).finally(() => setBusy(false)); }}>Add them</Button>}>
      Group, department and position with the usual jobs of a set, phone and e-mail, the agency, the roles somebody plays, when they are not available. Each can be changed or deleted afterwards in Settings › Properties.
    </Banner>
  );
}

/**
 * The project's properties of the given files, in their sections: those shown on every one of their
 * types. One file, or several (bulk edit: a value set here goes to all; differing values show "Mixed").
 * `files`: the store's list of the project (`readerOf`).
 *
 * A collection among them stands for its photos (#580); the properties it carries itself have sections of their own.
 */
export function PropertySections({ targets, ...p }: Omit<SectionsProps, "title">) {
  const { files, collections } = editTargets(targets, (c) => photosOf(c, p.files)), n = files.length;
  const title = collections.length && targets.length === 1 ? (n === 1 ? "Properties of its photo" : `Properties of its ${n} photos`) : null;
  const own = collections.length === 1 ? "Of the collection" : `Of the ${collections.length} collections`;
  // Other files: every field starts afresh, so nothing typed or on its way for one shows on the next.
  return (
    <>
      {n > 0 && <Sections key={files.map((f) => f.id).join()} {...p} targets={files} title={(s) => (title ? [title, s].filter(Boolean).join(" · ") : s || (n > 1 ? `Properties · ${counted(files)}` : "Properties"))} />}
      {targets.length === 1 && !collections.length && <StarterOffer projectId={p.projectId} type={targets[0].type} defs={p.defs} files={p.files} />}
      {collections.length > 0 && <Sections key={`own:${collections.map((f) => f.id).join()}`} {...p} targets={collections} title={(s) => [own, s].filter(Boolean).join(" · ")} />}
    </>
  );
}

interface SectionsProps {
  projectId: string; targets: readonly FileRec[]; defs: readonly Definition[]; files: readonly FileRec[];
  /** The heading over the properties of a section; "": those in none. */
  title: (section: string) => string;
}
const NOTHING: Record<string, unknown> = {};

function Sections({ projectId, targets, defs, files, title }: SectionsProps) {
  // The values set here and not stored yet, over the stored ones.
  const [pending, change] = usePending(NOTHING);
  const types = [...new Set(targets.map((f) => f.type))];
  const shown = defs.filter((d) => types.every((t) => shownOn(d.def, t)));
  if (!shown.length) return null;
  const sections = [...new Set(shown.map((d) => d.def.section ?? ""))];
  const ids = targets.map((f) => f.id);
  const valueOf = (id: string): Shown => (id in pending ? pending[id] : common(targets, id));
  const set = (d: Definition, v: unknown) => { const to = isEmptyValue(v) ? null : v; void change((x) => ({ ...x, [d.id]: to }), () => setValues(projectId, ids, { [d.id]: to }).catch(toastError)); };
  return (
    <>
      {sections.map((s) => (
        <PropertySection key={s || "none"} title={title(s)} icon="tag">
          {shown.filter((d) => (d.def.section ?? "") === s).map((d) => {
            const parent = d.def.dependsOn ? valueOf(d.def.dependsOn.property) : undefined;
            const Place = WIDE.includes(d.def.field) ? PropertyBlock : PropertyRow;
            return (
              <Place key={d.id} label={d.name}>
                {d.def.field === "composed" ? <ComposedValue d={d} targets={targets} files={files} /> : <PropertyEditor name={d.name} def={d.def} value={valueOf(d.id)} mixed={valueOf(d.id) === MIXED} parent={parent === MIXED ? undefined : parent} files={files} onChange={(v) => set(d, v)} />}
              </Place>
            );
          })}
        </PropertySection>
      ))}
    </>
  );
}
