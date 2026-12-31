// Every change of the project's property catalogue, from the form, the list and the graph: one way to save it. A change is
// tried on the files' values first; where some would be lost, the migration step asks what becomes of them (ChangeStep.tsx).
import type { ComponentChildren } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import { fitValue, isChoice, planChange, type FieldType, type PropertyDef, type PropertyValue } from "@openclapper/model";
import { ApiError, type FileRec } from "../../api";
import { count } from "../../count";
import { bin } from "../../files";
import { confirm, toast, toastError } from "../../hosts";
import { createDefinition, heldValues, newOption, saveDefinition, type Definition } from "../../props";
import { ChangeStep, type Change, type ConflictRow } from "./ChangeStep";
import type { Edit } from "./graph/rules";

/** A choice has at least one option: a new one gets its first when the change of type made none. */
const withOption = (def: PropertyDef): PropertyDef => (isChoice(def.field) && !def.options?.length ? { ...def, options: [newOption({ ...def, options: [] }, "Option 1")] } : def);
/** What a field type brings from the start. */
export const startOf = (field: FieldType): Pick<PropertyDef, "options" | "targets" | "many" | "pattern"> => (isChoice(field) ? { options: [] } : field === "reference" ? { targets: [], many: false } : field === "composed" ? { pattern: [] } : {});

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

export type Ask = Pick<Change, "title" | "action" | "danger">;
export interface Changes {
  /** The catalogue in its order, with every change as it is being saved. */
  defs: Definition[];
  /** Saves a change of a definition: at once when nothing is lost, else the migration step opens and saves it. `ask` is what that says. */
  save: (id: string, fn: Edit, ask?: Ask) => void;
  rename: (id: string, name: string) => Promise<void>;
  /** Asks, then moves it to the recycle bin; whether it did. */
  remove: (id: string) => Promise<boolean>;
  /** A new property at the end of the catalogue; its id, null when the server refused it. */
  add: (name: string, field: FieldType, more: Partial<PropertyDef> & Pick<PropertyDef, "attached">) => Promise<string | null>;
  /** The migration step while it is open. */
  step: ComponentChildren;
}

export function useCatalogueChanges(projectId: string, files: FileRec[] | null, stored: Definition[]): Changes {
  const [version, setVersion] = useState(0), tick = () => setVersion((n) => n + 1);
  const [step, setStep] = useState<{ id: string; change: Change } | null>(null);
  // As `usePending`, for all of them: what was changed shows at once and stays until its saves have settled.
  const under = useRef(new Map<string, { now: PropertyDef; saves: number }>()).current;
  const latest = useRef({ files, stored });
  latest.current = { files, stored };
  const defs = useMemo(() => (under.size ? stored.map((d) => { const p = under.get(d.id); return p ? { ...d, def: p.now } : d; }).sort((a, b) => a.def.order - b.def.order || a.name.localeCompare(b.name)) : stored), [stored, version]);

  const storedOf = (id: string) => latest.current.stored.find((d) => d.id === id);
  const change = async (d: Definition, fn: Edit, send: (def: PropertyDef) => Promise<unknown>) => {
    const p = under.get(d.id) ?? { now: d.def, saves: 0 }, next = (p.now = fn(p.now));
    p.saves++; under.set(d.id, p); tick();
    try { await send(next); } finally { if (--p.saves === 0) { under.delete(d.id); tick(); } }
  };

  /** What a saved change did to values, as a notice; nothing when it touched none. */
  const tell = (converted: number, changed = 0, cleared = 0) => {
    const parts = [converted && `${count(converted, "value")} converted`, changed && `${count(changed, "value")} changed`].filter(Boolean);
    if (cleared) parts.push(parts.length ? `${cleared} cleared` : `${count(cleared, "value")} cleared`);
    if (parts.length) toast(parts.join(", "));
  };
  /** The server refused: it knows values this list does not (the recycle bin, a value set meanwhile), so the step asks about those. */
  const refused = (e: unknown, id: string, c: Change) => {
    if (e instanceof ApiError && e.status === 409 && Array.isArray(e.body.conflicts)) setStep({ id, change: { ...c, conflicts: e.body.conflicts as ConflictRow[] } });
    else toastError(e);
  };
  const dependentsOf = (id: string) => latest.current.stored.filter((x) => x.def.dependsOn?.property === id);

  const save: Changes["save"] = (id, fn, ask) => {
    const d = storedOf(id), { files } = latest.current;
    if (!d) return;
    // The stored definition, not the one that is being saved: the values at hand were read with it.
    const was = d.def, to = fn(under.get(id)?.now ?? was);
    const { values, conflicts } = planChange(was, to, heldValues(files, id, to.dependsOn?.property));
    const c: Change = { ...(ask ?? { title: `Change “${d.name}”?`, action: "Change" }), was, to, fits: values, conflicts, settled: {} };
    const follows = dependentsOf(id).some((x) => heldValues(files, x.id, id).some((h) => fitValue(x.def, h.value, h.parent) !== null && values.has(h.id) && fitValue(x.def, h.value, values.get(h.id)) === null));
    if (conflicts.length || follows) { setStep({ id, change: c }); return; }
    void change(d, (now) => withOption(fn(now)), (def) => saveDefinition(d, { def }).then(() => tell(was.field === to.field ? 0 : values.size), (e) => refused(e, id, { ...c, to: def })));
  };
  const apply = async (d: Definition, c: Change, to: PropertyDef, values: Record<string, PropertyValue | null>) => {
    try {
      await change(d, () => withOption(to), (def) => saveDefinition(d, { def, values }));
      setStep(null);
      const n = Object.values(values).filter((v) => v !== null).length, type = c.was.field !== to.field;
      tell(type ? c.fits.size + n : 0, type ? 0 : n, Object.keys(values).length - n);
    } catch (e) { refused(e, d.id, { ...c, to, settled: values }); }
  };

  const asked = step && storedOf(step.id);
  return {
    defs, save,
    rename: async (id, name) => { const d = storedOf(id); if (d) await saveDefinition(d, { name }); },
    remove: async (id) => {
      const d = storedOf(id), used = usesOf(latest.current.files, id);
      if (!d || !(await confirm({ title: `Delete “${d.name}”?`, message: used ? `${used} file${used === 1 ? " has" : "s have"} a value. The property goes to the recycle bin with its values; restoring it brings both back.` : "It goes to the recycle bin and can be restored.", confirmLabel: "Delete", danger: true }))) return false;
      try { await bin({ project: d.file.project_id! }, [id]); toast(`“${d.name}” is in the recycle bin`); return true; } catch (e) { toastError(e); return false; }
    },
    add: async (name, field, more) => {
      try { return await createDefinition(projectId, latest.current.files, name, withOption({ field, ...startOf(field), ...more, order: 0 })); }
      catch (e) { toastError(e); return null; }
    },
    step: step && asked && <ChangeStep key={step.id + step.change.conflicts.map((c) => c.id).join()} d={asked} change={step.change} dependents={dependentsOf(step.id)} files={files} onApply={(to, values) => apply(asked, step.change, to, values)} onClose={() => setStep(null)} />,
  };
}
