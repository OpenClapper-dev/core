// The editor of a composed property (#609; docs/features/properties.md, "Composed"): its pattern as text with the
// parts as chips (typed braces become one), the settings of the part selected, and what it gives on real files.
import { Fragment } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Button, Checkbox, cx, DropdownMenu, FormField, Icon, Segmented, Select, Switch, TextInput, type MenuItemData } from "@openclapper/design";
import {
  attachedTo, BY_NAME, composedProblems, DATE_FORMATS, dateAs, FACT_LABELS, FACTS, isChoice, localDate, MAX_PART_DIGITS, MAX_PARTS, MAX_PATTERN_TEXT, partName, partReads, patternFromText, propertyReader, shownAsAmong,
  type CounterPart, type DateFormat, type FactId, type FieldType, type Pattern, type PatternPart, type PropertyDef,
} from "@openclapper/model";
import type { FileRec } from "../../api";
import { count } from "../../count";
import { Repeated } from "../../composed";
import type { Definition } from "../../props";

/** A pattern as the editor holds it: a text before every part and one after the last, empty ones too. */
interface Draft { texts: string[]; parts: PatternPart[] }
const toDraft = (p: Pattern): Draft => {
  const d: Draft = { texts: [""], parts: [] };
  for (const x of p) { if (typeof x === "string") d.texts[d.texts.length - 1] += x; else { d.parts.push(x); d.texts.push(""); } }
  return d;
};
const toPattern = (d: Draft): Pattern => d.texts.flatMap((t, i) => [...(t ? [t] : []), ...(d.parts[i] ? [d.parts[i]] : [])]);
const spliced = <T,>(list: readonly T[], at: number, gone: number, ...put: T[]): T[] => [...list.slice(0, at), ...put, ...list.slice(at + gone)];
/** Without the keys that are not set, so that what is stored says only what was chosen. */
const tidy = <T extends object>(p: T): T => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== false && v !== "")) as T;

/** What the short form is, per field type; none: it has no other. */
const SHORT: Partial<Record<FieldType, string>> = { choice: "Abbreviation", multi: "Abbreviations", number: "Without its unit", yesno: "Y or N", long: "First line only", position: "Three decimals", light: "“Golden” for golden hour" };
const PLAIN: readonly FieldType[] = ["number", "date", "position"];

export function PatternField({ self, def, defs, files, onSave }: { self: Definition; def: PropertyDef; defs: Definition[]; files: FileRec[] | null; onSave: (change: Partial<PropertyDef>) => void }) {
  const stored = def.pattern ?? [], key = JSON.stringify(stored);
  // Typed text is kept here until the field is left; a save elsewhere (or one refused) brings the stored pattern back.
  const [held, setHeld] = useState<{ of: string; draft: Draft } | null>(null);
  const draft = held?.of === key ? held.draft : toDraft(stored);
  const [sel, setSel] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null), caret = useRef<{ at: number; pos: number } | null>(null), back = useRef(false);
  const [inside, setInside] = useState(false);
  const part = sel === null ? undefined : draft.parts[sel];

  const others = defs.filter((d) => d.id !== self.id), shownAs = shownAsAmong(files ?? []);
  /** Whether a property can be read here without this one being made from itself. */
  const usable = (d: Definition) => !composedProblems(self, { ...def, pattern: [{ property: d.id }] }, defs, shownAs).cycle;
  const pattern = toPattern(draft);
  const unread = draft.texts.flatMap((t) => patternFromText(t, others).unknown), unknown = unread.filter((t) => /^\{[^{}]*\}$/.test(t));
  // A brace just opened is not wrong yet.
  const stray = unread.length > unknown.length && !inside;
  const { unknown: gone, cycle } = composedProblems(self, { ...def, pattern }, defs, shownAs);

  const put = (d: Draft) => setHeld({ of: key, draft: d });
  const save = (d: Draft) => {
    const next = toPattern(d), same = JSON.stringify(next) === key;
    // One that cannot be used stays in the field to be fixed; the stored one is in use meanwhile.
    if (!same && (d.texts.some((t) => /[{}]/.test(t)) || composedProblems(self, { ...def, pattern: next }, defs, shownAs).cycle)) { put(d); return; }
    setHeld(null);
    if (!same) onSave({ pattern: next });
  };
  // Taken away while it is typed in (its window closed by a key): what was typed is not lost.
  const last = useRef(() => {});
  last.current = () => save(draft);
  useEffect(() => () => last.current(), []);
  const setPart = (p: PatternPart) => save({ ...draft, parts: draft.parts.map((x, i) => (i === sel ? tidy(p) : x)) });
  const text = (i: number) => box.current?.querySelectorAll<HTMLInputElement>("input[data-text]")[i];
  const focus = (i: number, pos: number) => requestAnimationFrame(() => { const el = text(i); el?.focus(); el?.setSelectionRange(pos, pos); });

  /** Text `i` as typed: braces that name something become parts at once. */
  const type = (i: number, t: string) => {
    const typed = patternFromText(t, others).pattern, d = toDraft(typed);
    if (!d.parts.length || draft.parts.length + d.parts.length > MAX_PARTS) { put({ ...draft, texts: draft.texts.map((x, k) => (k === i ? t : x)) }); return; }
    put({ texts: spliced(draft.texts, i, 1, ...d.texts), parts: spliced(draft.parts, i, 0, ...d.parts) });
    setSel(null);
    focus(i + d.parts.length, 0);
  };
  const insert = (p: PatternPart) => {
    const at = Math.min(caret.current?.at ?? draft.texts.length - 1, draft.texts.length - 1), t = draft.texts[at], pos = Math.min(caret.current?.pos ?? t.length, t.length);
    save({ texts: spliced(draft.texts, at, 1, t.slice(0, pos), t.slice(pos)), parts: spliced(draft.parts, at, 0, p) });
    caret.current = { at: at + 1, pos: 0 };
    setSel(at);
  };
  const without = (i: number): Draft => ({ texts: spliced(draft.texts, i, 2, draft.texts[i] + draft.texts[i + 1]), parts: spliced(draft.parts, i, 1) });
  const remove = (i: number) => { const pos = draft.texts[i].length; save(without(i)); setSel(null); caret.current = { at: i, pos }; focus(i, pos); };
  const swap = (i: number, by: 1 | -1) => { const parts = [...draft.parts]; [parts[i], parts[i + by]] = [parts[i + by], parts[i]]; save({ ...draft, parts }); setSel(i + by); };

  const onKey = (i: number) => (e: KeyboardEvent & { currentTarget: HTMLInputElement }) => {
    const el = e.currentTarget, none = el.selectionStart === el.selectionEnd, start = none && el.selectionStart === 0, end = none && el.selectionStart === el.value.length;
    if (e.key === "Enter") { e.preventDefault(); el.blur(); }
    else if (e.key === "Escape") { e.stopPropagation(); back.current = true; setHeld(null); el.blur(); }
    else if (e.key === "Backspace" && start && i > 0) { e.preventDefault(); const pos = draft.texts[i - 1].length; put(without(i - 1)); setSel(null); focus(i - 1, pos); }
    else if (e.key === "Delete" && end && i < draft.parts.length) { e.preventDefault(); put(without(i)); setSel(null); focus(i, el.value.length); }
    else if (e.key === "ArrowLeft" && start && i > 0) { e.preventDefault(); focus(i - 1, draft.texts[i - 1].length); }
    else if (e.key === "ArrowRight" && end && i < draft.parts.length) { e.preventDefault(); focus(i + 1, 0); }
  };
  const keep = (i: number) => (e: { currentTarget: HTMLInputElement }) => { caret.current = { at: i, pos: e.currentTarget.selectionStart ?? 0 }; };
  const leave = (e: FocusEvent) => { if (box.current?.contains(e.relatedTarget as Node | null)) return; setInside(false); if (back.current) { back.current = false; return; } save(draft); };

  const menu: MenuItemData[] = [
    ...(others.length ? [{ heading: "Properties" } as MenuItemData, ...others.map((d): MenuItemData => ({ id: `p:${d.id}`, label: d.name, disabled: !usable(d) })), { separator: true } as MenuItemData] : []),
    { heading: "Of the file" }, ...FACTS.map((f): MenuItemData => ({ id: `f:${f}`, label: f === "taken" ? "Taken (photos)" : FACT_LABELS[f] })),
    { separator: true }, { heading: "Among its siblings" }, { id: "counter", label: "Counter (A, B, … or 1, 2, …)" },
  ];
  const pick = (id: string) => insert(id.startsWith("p:") ? { property: id.slice(2) } : id.startsWith("f:") ? { fact: id.slice(2) as FactId } : { counter: "letter", when: "several" });

  return (
    <>
      <FormField label="Pattern" hint={draft.parts.length ? undefined : "Text and parts, for example {Scene}-{Counter}. A part without a value goes with its separator."}
        error={unknown.length ? `Nothing is called ${unknown.map((t) => `“${t}”`).join(", ")}.` : stray ? "A brace without its partner." : cycle ? `It would be made from itself: ${cycle.join(" → ")}.` : gone.length ? "A property it names is gone; that part stays empty." : undefined}>
        <div ref={box} className={cx("pe-pattern", (unknown.length > 0 || stray || cycle) && "is-bad")} onFocusIn={() => setInside(true)} onFocusOut={leave} onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); focus(draft.texts.length - 1, draft.texts.at(-1)!.length); } }}>
          {draft.texts.map((t, i) => (
            <Fragment key={i}>
              <input data-text className={cx("pe-text", i === draft.texts.length - 1 && "is-last")} value={t} maxLength={MAX_PATTERN_TEXT} spellcheck={false}
                aria-label={draft.parts.length ? (i < draft.parts.length ? `Text before ${partName(draft.parts[i], defs)}` : "Text at the end") : "Pattern"}
                onInput={(e) => { keep(i)(e); type(i, e.currentTarget.value); }} onKeyDown={onKey(i)} onKeyUp={keep(i)} onClick={keep(i)} onFocus={() => setSel(null)} />
              {i < draft.parts.length && (
                <button type="button" className={cx("pe-part", sel === i && "is-current", partReads(draft.parts[i]).some((id) => gone.includes(id)) && "is-bad")} aria-pressed={sel === i} onClick={() => setSel(sel === i ? null : i)}
                  onKeyDown={(e) => { if (e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); remove(i); } }}>{partName(draft.parts[i], defs)}</button>
              )}
            </Fragment>
          ))}
        </div>
      </FormField>
      <div className="pe-insert"><DropdownMenu size="sm" icon="plus" label="Insert a part" items={menu} onSelect={pick} /></div>
      {part && sel !== null && (
        <section className="pe-settings" aria-label={`Settings of ${partName(part, defs)}`}>
          <header>
            <strong>{partName(part, defs)}</strong><span style={{ flex: 1 }} />
            <Button size="sm" variant="quiet" icon="arrow-left" label="Earlier" disabled={sel === 0} onClick={() => swap(sel, -1)} />
            <Button size="sm" variant="quiet" icon="arrow-right" label="Later" disabled={sel === draft.parts.length - 1} onClick={() => swap(sel, 1)} />
            <Button size="sm" variant="quiet" icon="close" label="Remove" onClick={() => remove(sel)} />
          </header>
          <PartSettings part={part} defs={others.filter(usable)} onChange={setPart} />
        </section>
      )}
      <FormField hint="Files with the same value are marked."><Switch checked={!!def.unique} onChange={(unique) => onSave({ unique: unique || undefined })}>Should be unique</Switch></FormField>
      <Preview self={self} def={{ ...def, pattern: unread.length || cycle ? stored : pattern }} defs={defs} files={files} />
    </>
  );
}

/** One part's settings: where it reads, how it is written, what stands in when it is empty. */
function PartSettings({ part, defs, onChange }: { part: PatternPart; defs: Definition[]; onChange: (p: PatternPart) => void }) {
  const d = "property" in part ? defs.find((x) => x.id === part.property) : undefined;
  const of = "property" in part && part.of ? defs.find((x) => x.id === part.of) : undefined;
  const field: FieldType | null = "property" in part ? (d?.def.field === "reference" && of ? of.def.field : d?.def.field ?? null) : "fact" in part ? (part.fact === "created" || part.fact === "taken" ? "date" : "text") : null;
  const named = (list: Definition[]) => list.map((x) => ({ value: x.id, label: x.name }));
  const noShort = field && isChoice(field) && !(of ?? d)?.def.options?.some((o) => o.short);
  const cases = field ? !PLAIN.includes(field) : "counter" in part && part.counter === "letter";
  const digits = field === "number" || ("counter" in part && part.counter === "number");
  const fallback = part.fallback;
  return (
    <div className="pe-fields">
      {d?.def.field === "reference" && "property" in part && (
        <FormField label="Reads"><Select size="sm" value={part.of ?? ""} onChange={(v) => onChange({ property: part.property, of: v || undefined, fallback })}
          options={[{ value: "", label: "The file's name" }, ...named(defs.filter((x) => !d.def.targets?.length || d.def.targets.some((t) => attachedTo(x.def, t)))).map((o) => ({ ...o, label: `Its ${o.label}` }))]} /></FormField>
      )}
      {"counter" in part && <CounterSettings part={part} defs={defs} onChange={onChange} />}
      {field && SHORT[field] && <Checkbox checked={!!part.short} onChange={(on) => onChange({ ...part, short: on || undefined })}>{SHORT[field]}{noShort && <span className="st-note"> · no option has one yet</span>}</Checkbox>}
      {digits && <FormField label="Digits"><Select size="sm" value={String(part.digits ?? 1)} onChange={(v) => onChange({ ...part, digits: v === "1" ? undefined : Number(v) })}
        options={Array.from({ length: MAX_PART_DIGITS }, (_, i) => ({ value: String(i + 1), label: i ? `${"0".repeat(i)}1` : "As many as it has" }))} /></FormField>}
      {field === "date" && <FormField label="Date as"><Select size="sm" value={part.date ?? ""} onChange={(v) => onChange({ ...part, date: (v || undefined) as DateFormat | undefined })}
        options={[undefined, ...DATE_FORMATS].map((x) => ({ value: x ?? "", label: dateAs(localDate(), x) }))} /></FormField>}
      {cases && <FormField label="Letters"><Select size="sm" value={part.case ?? ""} onChange={(v) => onChange({ ...part, case: (v || undefined) as "upper" | "lower" | undefined })}
        options={[{ value: "", label: "As they are" }, { value: "upper", label: "UPPER CASE" }, { value: "lower", label: "lower case" }]} /></FormField>}
      {!("fact" in part && part.fact !== "taken") && (
        <FormField label="If empty">
          <Select size="sm" value={!fallback ? "" : "text" in fallback ? "text" : fallback.property} onChange={(v) => onChange({ ...part, fallback: !v ? undefined : v === "text" ? { text: "?" } : { property: v } })}
            options={[{ value: "", label: "Leave it out" }, { value: "text", label: "A text" }, ...named(defs.filter((x) => x !== d))]} />
          {fallback && "text" in fallback && <TextInput size="sm" aria-label="Text if empty" required maxLength={40} value={fallback.text} check={(t) => (/[{}]/.test(t) ? "Without { and }" : null)} onCommit={(t) => onChange({ ...part, fallback: { text: t } })} />}
        </FormField>
      )}
    </div>
  );
}

function CounterSettings({ part, defs, onChange }: { part: CounterPart; defs: Definition[]; onChange: (p: PatternPart) => void }) {
  const orders = defs.filter((d) => ["number", "text", "date"].includes(d.def.field));
  return (
    <>
      <Segmented label="Counts with" value={part.counter} onChange={(v) => onChange({ ...part, counter: v as CounterPart["counter"], digits: undefined, case: undefined })} options={[{ value: "letter", label: "A, B, C" }, { value: "number", label: "1, 2, 3" }]} />
      <FormField label="Grouped by" hint={part.groupBy ? undefined : "Without a group it counts every file of the type."}><Select size="sm" value={part.groupBy ?? ""} onChange={(v) => onChange({ ...part, groupBy: v || undefined })} options={[{ value: "", label: "No group" }, ...defs.map((d) => ({ value: d.id, label: d.name }))]} /></FormField>
      <FormField label="Ordered by"><Select size="sm" value={part.orderBy ?? ""} onChange={(v) => onChange({ ...part, orderBy: v || undefined })} options={[{ value: "", label: "When created" }, { value: BY_NAME, label: "Name" }, ...orders.map((d) => ({ value: d.id, label: d.name }))]} /></FormField>
      <FormField label="Shown"><Select size="sm" value={part.when ?? ""} onChange={(v) => onChange({ ...part, when: v === "several" ? v : undefined })} options={[{ value: "", label: "Always" }, { value: "several", label: "Only if there are several" }]} /></FormField>
    </>
  );
}

const SAMPLE = 6;
/** What the pattern gives on the files it is on, as it is typed: those with a value first. */
function Preview({ self, def, defs, files }: { self: Definition; def: PropertyDef; defs: Definition[]; files: FileRec[] | null }) {
  const { rows, repeated } = useMemo(() => {
    const d = { ...self, def }, read = propertyReader(defs.map((x) => (x.id === self.id ? d : x)), files ?? [], shownAsAmong(files ?? []));
    const all = (files ?? []).filter((f) => attachedTo(def, f.type) && !f.internal_of).map((f) => ({ f, text: read.text(f, d), repeated: read.repeated(f, d) }));
    return { rows: [...all.filter((r) => r.text), ...all.filter((r) => !r.text)].slice(0, SAMPLE), repeated: all.filter((r) => r.repeated).length };
  }, [files, JSON.stringify(def)]);
  return (
    <FormField label="What it gives" hint={rows.length ? undefined : "No file it is on yet."}>
      {repeated > 0 && <span className="pe-repeated"><Icon name="warning" size={12} />{count(repeated, "file shares its value", "files share their value")} with another.</span>}
      {rows.length > 0 && <div className="pe-values">{rows.map((r) => <div key={r.f.id}>{r.text ? <strong>{r.text}</strong> : <span className="st-note">No value</span>}{r.repeated && <Repeated />}<span className="pe-values__file">{r.f.name}</span></div>)}</div>}
    </FormField>
  );
}
