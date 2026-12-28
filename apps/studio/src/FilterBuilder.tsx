// The filter builder of the file browser (docs/features/properties.md#filters): a group of rules joined by
// all or any, groups nesting four deep, as the first app's Shots filter had it. Fields are the system
// properties, a photo's facts, the shot, set or location a file belongs to, its state in a shot list and the project's properties; each kind brings its operators and value
// controls. What it builds is a filter file's body, evaluated with the shared code.
import { Button, DateInput, DropdownMenu, NumberInput, Segmented, Select, TextInput } from "@openclapper/design";
import { entryField, isDate, isGroup, OP_LABELS, OPS_BY_KIND, ownerOf, propertyField, SYSTEM_FIELDS, type FilterField, type FilterGroup, type FilterOp, type FilterRule } from "@openclapper/model";
import type { FileRec } from "./api";
import { kindOf } from "./fileKinds";
import { inNameOrder, labelOf, type Definition } from "./props";

const needsValue = (op: FilterOp) => op !== "empty" && op !== "not_empty";
const isList = (op: FilterOp) => op === "in" || op === "not_in";
const isPair = (op: FilterOp) => op === "between";

/** Every field a rule can test in this project, with the options of the kinds that have them. */
export function filterFields(defs: readonly Definition[], files: readonly FileRec[]): FilterField[] {
  const types = [...new Set(files.filter((f) => !f.fixed && !["property", "naming"].includes(f.type)).map((f) => f.type))];
  const holders = files.filter((f) => kindOf(f.type).holds && !f.fixed);
  const named = (list: readonly FileRec[]) => inNameOrder(list).map((f) => ({ id: f.id, label: labelOf(f) }));
  /** A value of a list's entries: what it can be, and the lists of its type. */
  const entryOf = (f: FilterField) => { const e = entryField(f.id)!; return { ...f, options: e.field.options?.map((o) => ({ id: o.id, label: o.label })), lists: named(files.filter((x) => x.type === e.type)) }; };
  const ownersFor = (field: string) => { const type = ownerOf(field); return type && named(files.filter((f) => f.type === type && !f.internal_of)); };
  return [
    ...SYSTEM_FIELDS.map((f) => (f.kind === "entry" ? entryOf(f) : f.id === "type" ? { ...f, options: types.map((t) => ({ id: t, label: kindOf(t).label })) } : f.id === "container" ? { ...f, options: named(holders) } : f.id === "template" ? { ...f, options: named(files.filter((x) => x.type === "template")) } : { ...f, options: ownersFor(f.id) ?? undefined })),
    ...defs.map((d) => {
      const field = propertyField(d.id, d.name, d.def);
      if (d.def.field !== "reference") return field;
      const targets = d.def.targets ?? [];
      return { ...field, options: named(files.filter((f) => !f.fixed && !f.internal_of && (targets.length ? targets.includes(f.type) : true))) };
    }),
  ];
}

export function FilterBuilder({ group, fields, onChange }: { group: FilterGroup; fields: FilterField[]; onChange: (g: FilterGroup) => void }) {
  return <GroupEditor group={group} fields={fields} onChange={onChange} />;
}

function GroupEditor({ group, fields, onChange, onRemove, depth = 0 }: { group: FilterGroup; fields: FilterField[]; onChange: (g: FilterGroup) => void; onRemove?: () => void; depth?: number }) {
  const first = (): FilterRule => ({ field: "name", op: "contains", value: "" });
  const setRule = (i: number, r: FilterRule | FilterGroup) => onChange({ ...group, rules: group.rules.map((x, j) => (j === i ? r : x)) });
  const removeRule = (i: number) => onChange({ ...group, rules: group.rules.filter((_, j) => j !== i) });
  return (
    <div className={`st-fgroup${depth ? " st-fgroup--inner" : ""}`}>
      <div className="st-fgroup__head">
        <span>Match</span>
        <Segmented label="Match" value={group.match} onChange={(m) => onChange({ ...group, match: m as "all" | "any" })} options={[{ value: "all", label: "all" }, { value: "any", label: "any" }]} />
        <span>{depth === 0 ? "of these rules" : "of"}</span>
        <span style={{ flex: 1 }} />
        {onRemove && <Button size="sm" variant="quiet" icon="close" label="Delete group" onClick={onRemove} />}
      </div>
      {group.rules.length === 0 && <span className="st-note">No rules: every file matches.</span>}
      {group.rules.map((r, i) => (isGroup(r)
        ? <GroupEditor key={i} group={r} fields={fields} depth={depth + 1} onChange={(g) => setRule(i, g)} onRemove={() => removeRule(i)} />
        : <RuleRow key={i} rule={r} fields={fields} onChange={(x) => setRule(i, x)} onRemove={() => removeRule(i)} />))}
      <div className="st-fgroup__foot">
        <Button size="sm" variant={depth === 0 ? "secondary" : "quiet"} icon="plus" onClick={() => onChange({ ...group, rules: [...group.rules, first()] })}>Rule</Button>
        {depth < 3 && <Button size="sm" variant="quiet" icon="plus" onClick={() => onChange({ ...group, rules: [...group.rules, { match: group.match === "all" ? "any" : "all", rules: [first()] }] })}>Group</Button>}
      </div>
    </div>
  );
}

function RuleRow({ rule, fields, onChange, onRemove }: { rule: FilterRule; fields: FilterField[]; onChange: (r: FilterRule) => void; onRemove: () => void }) {
  const f = fields.find((x) => x.id === rule.field) ?? { id: rule.field, label: "A deleted property", kind: "presence" as const };
  const ops = OPS_BY_KIND[f.kind];
  const setField = (id: string) => { const nf = fields.find((x) => x.id === id)!; onChange({ field: id, op: OPS_BY_KIND[nf.kind][0], value: undefined }); };
  const setOp = (op: FilterOp) => onChange({ ...rule, op, value: isList(op) ? (Array.isArray(rule.value) ? rule.value : []) : isPair(op) ? ["", ""] : op === "within" ? 7 : Array.isArray(rule.value) || rule.op === "within" ? undefined : rule.value });
  const pair = Array.isArray(rule.value) && rule.value.length === 2 ? rule.value : ["", ""];
  const options = f.options ?? [];
  let value = null;
  if (needsValue(rule.op)) {
    if ((f.kind === "enum" || f.kind === "set" || f.kind === "ref" || f.kind === "belongs" || f.kind === "entry") && isList(rule.op)) {
      const sel = Array.isArray(rule.value) ? rule.value.map(String) : [];
      value = <DropdownMenu size="sm" variant="secondary" label={sel.length ? sel.map((id) => options.find((o) => o.id === id)?.label ?? "?").join(", ") : "Choose…"} items={options.map((o) => ({ id: o.id, label: o.label, checked: sel.includes(o.id) }))} onSelect={(id) => onChange({ ...rule, value: sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id] })} />;
    } else if (f.kind === "enum" || f.kind === "ref" || f.kind === "set") {
      value = <Select size="sm" value={typeof rule.value === "string" ? rule.value : ""} onChange={(v) => onChange({ ...rule, value: v })} options={[{ value: "", label: "Choose…" }, ...options.map((o) => ({ value: o.id, label: o.label }))]} />;
    } else if (f.kind === "number") {
      const num = (x: unknown) => (typeof x === "number" ? x : null);
      value = isPair(rule.op)
        ? <span className="st-inline"><NumberInput size="sm" value={num(pair[0])} style={{ width: 90 }} onChange={(n) => onChange({ ...rule, value: [n, pair[1]] })} />–<NumberInput size="sm" value={num(pair[1])} style={{ width: 90 }} onChange={(n) => onChange({ ...rule, value: [pair[0], n] })} /></span>
        : <NumberInput size="sm" value={num(rule.value)} style={{ width: 110 }} onChange={(n) => onChange({ ...rule, value: n })} />;
    } else if (f.kind === "date") {
      const day = (x: unknown) => (isDate(x) ? x : null);
      value = rule.op === "within" ? <NumberInput size="sm" aria-label="Days" value={typeof rule.value === "number" ? rule.value : null} unit={rule.value === 1 ? "day" : "days"} min={1} max={3650} style={{ width: 110 }} onChange={(n) => onChange({ ...rule, value: n })} />
        : isPair(rule.op)
        ? <span className="st-inline"><DateInput size="sm" aria-label="From" value={day(pair[0])} onCommit={(d) => onChange({ ...rule, value: [d ?? "", pair[1]] })} />–<DateInput size="sm" aria-label="To" value={day(pair[1])} onCommit={(d) => onChange({ ...rule, value: [pair[0], d ?? ""] })} /></span>
        : <DateInput size="sm" aria-label="Date" value={day(rule.value)} onCommit={(d) => onChange({ ...rule, value: d ?? undefined })} />;
    } else {
      value = <TextInput size="sm" placeholder="Text" style={{ width: 150 }} value={String(rule.value ?? "")} onInput={(e) => onChange({ ...rule, value: e.currentTarget.value })} />;
    }
  }
  const lists = f.lists && [{ value: "", label: "in any list" }, ...f.lists.map((l) => ({ value: l.id, label: `in “${l.label}”` })), ...(rule.list && !f.lists.some((l) => l.id === rule.list) ? [{ value: rule.list, label: "in a list that is gone" }] : [])];
  return (
    <div className="st-frule">
      <Select size="sm" value={f.id} onChange={setField} options={fields.map((x) => ({ value: x.id, label: x.label }))} aria-label="Field" />
      <Select size="sm" value={rule.op} onChange={(o) => setOp(o as FilterOp)} options={ops.map((o) => ({ value: o, label: OP_LABELS[o] }))} aria-label="Operator" />
      {value}
      {lists && <Select size="sm" value={rule.list ?? ""} options={lists} aria-label="Shot list" onChange={(id) => { const { list: _was, ...rest } = rule; onChange(id ? { ...rest, list: id } : rest); }} />}
      <span style={{ flex: 1 }} />
      <Button size="sm" variant="quiet" icon="close" label="Delete rule" onClick={onRemove} />
    </div>
  );
}

/** How many rules a group holds, nested ones included. */
export const ruleCount = (g: FilterGroup): number => g.rules.reduce((n, r) => n + (isGroup(r) ? ruleCount(r) : 1), 0);
