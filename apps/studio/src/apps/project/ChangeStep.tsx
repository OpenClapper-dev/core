// The migration step (#598; docs/features/properties.md, "Changing a definition"): the files whose value a changed
// property would lose, each with its old value and a control for the new one, rules for all of them at once, and a
// map of old values to new ones. Nothing is saved before its last button, and Cancel changes nothing.
import { useRef, useState } from "preact/hooks";
import { AppIcon, Button, Dialog, FormField, Icon, Select } from "@openclapper/design";
import { changeRules, conflictGroups, fitValue, isChoice, isEmptyValue, suggestValue, valueError, valueText, type HeldValue, type PropertyDef, type PropertyValue } from "@openclapper/model";
import type { FileRec } from "../../api";
import { count } from "../../count";
import { fileSlate, kindOf } from "../../fileKinds";
import { PropertyEditor } from "../../propertyEditors";
import { heldValues, labelOf, labelTip, newOption, type Definition } from "../../props";

/** A file whose value does not fit the change; named by the server when it is not in the list (the recycle bin). */
export interface ConflictRow extends HeldValue { name: string; type: string; binned?: boolean }
export interface Change {
  title: string;
  /** What the last button says, and whether something is deleted by it. */
  action: string;
  danger?: boolean;
  was: PropertyDef;
  to: PropertyDef;
  /** The values that fit, as they will be; the count is those that convert. */
  fits: ReadonlyMap<string, PropertyValue>;
  conflicts: ConflictRow[];
  /** What was settled before the server named more. */
  settled: Record<string, PropertyValue | null>;
}
/** A new value chosen here; null clears it. By hand: a rule leaves it alone. */
interface Chosen { v: PropertyValue | null; hand?: boolean }

const PAGE = 100;

export function ChangeStep({ d, change, dependents, files, onApply, onClose }: {
  d: Definition; change: Change; dependents: Definition[]; files: FileRec[] | null;
  onApply: (to: PropertyDef, values: Record<string, PropertyValue | null>) => Promise<void>; onClose: () => void;
}) {
  const { was, conflicts } = change;
  const [to, setTo] = useState(change.to);
  // As it is now: an option made in a control is chosen in the same go, before the next render.
  const now = useRef(to);
  const [chosen, setChosen] = useState<Record<string, Chosen>>({});
  // A removed option of a multiple choice → the option it becomes.
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [shown, setShown] = useState(PAGE);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const all = files ?? [], byId = new Map(all.map((f) => [f.id, f])), nameOf = (id: string) => { const f = byId.get(id); return f && labelOf(f); };
  const holds = to.field !== "composed"; // Its value is made, not stored.
  /** The new value of a file: null is cleared, undefined still open. */
  const valueOf = (r: ConflictRow): PropertyValue | null | undefined => (r.id in chosen ? chosen[r.id].v : suggestValue(was, to, r.value, r.parent, nameOf) ?? undefined);
  const open = conflicts.filter((r) => valueOf(r) === undefined);
  const rules = changeRules(was, to);
  const byOption = was.field === "multi" && to.field === "multi";
  // Few old values: all of them. Texts, numbers and sets of options can all differ: only what files share.
  const few = byOption || was.field === "choice" || was.field === "yesno";
  const groups = holds ? conflictGroups(was, to, conflicts).filter((g) => few || g.ids.length > 1) : [];

  /** Sets the files a value is found for; those changed by hand stay as they are. */
  const setMany = (rows: ConflictRow[], valueFor: (r: ConflictRow) => PropertyValue | null) =>
    setChosen((c) => ({ ...c, ...Object.fromEntries(rows.filter((r) => !c[r.id]?.hand).flatMap((r) => { const v = valueFor(r); return v === null ? [] : [[r.id, { v }]]; })) }));
  const fits = (v: unknown, r: ConflictRow) => (isEmptyValue(v) || valueError(now.current, v, r.parent) ? null : (v as PropertyValue));
  const mapGroup = (ids: string[], v: unknown) => setMany(conflicts.filter((r) => ids.includes(r.id)), (r) => fits(v, r));
  const moveOption = (ids: string[], from: string, target: string) => {
    const next = { ...moved, [from]: target };
    setMoved(next);
    setMany(conflicts.filter((r) => ids.includes(r.id)), (r) => fitValue(to, [...new Set((r.value as string[]).map((x) => next[x] || x))], r.parent));
  };
  // A dependent choice offers its options by the parent's: a new one would be in none of them.
  const addOption = isChoice(to.field) && !to.dependsOn ? (label: string) => {
    const o = newOption(now.current, label.slice(0, 80));
    now.current = { ...now.current, options: [...(now.current.options ?? []), o] };
    setTo(now.current);
    return o.id;
  } : undefined;

  const next = (id: string): unknown => { const r = conflicts.find((x) => x.id === id); return r ? valueOf(r) : id in change.settled ? change.settled[id] : change.fits.get(id); };
  const lost = dependents.map((x) => ({ name: x.name, n: heldValues(files, x.id, d.id).filter((h) => { const v = next(h.id); return v !== undefined && fitValue(x.def, h.value, h.parent) !== null && fitValue(x.def, h.value, v) === null; }).length })).filter((x) => x.n);

  const apply = async () => {
    if (open.length) { setTried(true); return; }
    setBusy(true);
    try { await onApply(to, { ...change.settled, ...Object.fromEntries(conflicts.map((r) => [r.id, valueOf(r) ?? null])) }); } finally { setBusy(false); }
  };
  const converts = was.field === to.field ? 0 : change.fits.size;

  return (
    <Dialog fixed className="cs" title={change.title} onClose={onClose}
      footer={<>
        {tried && open.length > 0 && <span className="cs-open"><Icon name="warning" size={12} /> {count(open.length, "file has", "files have")} no new value yet</span>}
        <span style={{ flex: 1 }} />
        <Button onClick={onClose}>Cancel</Button>
        {open.length > 0 && <Button onClick={() => setChosen((c) => ({ ...c, ...Object.fromEntries(open.map((r) => [r.id, { v: null }])) }))}>Clear the rest ({open.length})</Button>}
        <Button variant={change.danger ? "danger" : "primary"} disabled={busy} onClick={() => void apply()}>{change.action}</Button>
      </>}>
      {/* Esc in a field is the field's own (a list closes, a text goes back), not the dialog's. */}
      <div className="cs-body" onKeyDown={(e) => { if (e.key === "Escape" && (e.target as Element).closest("input, textarea, [role=listbox], [role=menu]")) e.stopPropagation(); }}>
        {conflicts.length > 0 && <p className="cs-lead">{count(conflicts.length, "file has a value that does", "files have values that do")} not fit.{converts > 0 && ` ${count(converts, "other value is", "other values are")} converted.`}{!holds && " A composed property is made from its pattern and holds no value."}</p>}
        {lost.map((x) => <p key={x.name} className="cs-lead">“{x.name}” depends on it: {count(x.n, "file loses its value", "files lose their value")}.</p>)}
        {rules.length > 0 && <div className="cs-rules">{rules.map((r) => <Button key={r.id} size="sm" onClick={() => setMany(conflicts, (row) => r.pick(row.value, row.parent))}>{r.label}</Button>)}</div>}
        {groups.length > 0 && (
          <FormField label={was.field === to.field && isChoice(to.field) ? "Move them to" : "Old values to new ones"}>
            <div className="cs-map">
              {groups.map((g) => {
                const rows = conflicts.filter((r) => g.ids.includes(r.id)), values = new Set(rows.map((r) => JSON.stringify(valueOf(r) ?? null)));
                return (
                  <div key={g.key} className="cs-map__row">
                    <span className="cs-old">{valueText(was, g.old, nameOf)}<span className="cs-n">{count(g.ids.length, "file")}</span></span>
                    <Icon name="arrow-right" />
                    {byOption
                      ? <Select size="sm" aria-label={`New value for ${valueText(was, g.old, nameOf)}`} value={moved[(g.old as string[])[0]] ?? ""} onChange={(x) => moveOption(g.ids, (g.old as string[])[0], x)} options={[{ value: "", label: "–" }, ...(to.options ?? []).map((o) => ({ value: o.id, label: o.label }))]} />
                      : <PropertyEditor name={`New value for ${valueText(was, g.old, nameOf)}`} def={{ ...to, dependsOn: null }} value={values.size === 1 ? valueOf(rows[0]) ?? null : null} mixed={values.size > 1} files={all} onChange={(v) => mapGroup(g.ids, v)} onCreateOption={addOption} />}
                  </div>
                );
              })}
            </div>
          </FormField>
        )}
        {conflicts.length > 0 && (
          <div className="cs-files">
            <div className="cs-row cs-row--head"><span>File</span><span>Old value</span><span /><span>New value</span></div>
            {conflicts.slice(0, shown).map((r) => {
              const f = byId.get(r.id), k = kindOf(r.type), v = valueOf(r), old = valueText(was, r.value, nameOf);
              return (
                <div key={r.id} className="cs-row">
                  <span className="cs-file">{f ? <AppIcon {...fileSlate(f)} size={20} /> : <AppIcon kind="file" glyph={k.glyph} color={k.color} size={20} />}<span title={f ? labelTip(f) : r.name}>{f ? labelOf(f) : r.name}</span>{r.binned && <span className="cs-n">in the recycle bin</span>}</span>
                  <span className="cs-old" title={old}>{old}</span>
                  <Icon name="arrow-right" />
                  <span className="cs-new">
                    <PropertyEditor name={`New value of ${f ? labelOf(f) : r.name}`} def={to} value={v ?? null} parent={r.parent} files={all} onChange={(x) => setChosen((c) => ({ ...c, [r.id]: { v: isEmptyValue(x) ? null : (x as PropertyValue), hand: true } }))} onCreateOption={addOption} />
                    {v === null ? <span className="cs-n">Cleared</span> : v === undefined && tried && <Icon name="warning" size={12} />}
                  </span>
                </div>
              );
            })}
            {conflicts.length > shown && <Button size="sm" variant="quiet" onClick={() => setShown(shown + PAGE)}>Show more ({conflicts.length - shown})</Button>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
