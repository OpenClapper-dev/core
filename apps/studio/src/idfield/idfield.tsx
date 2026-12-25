// INTERIM (#617): the ID field type in the Studio (docs/features/properties.md, "ID"): its pattern editor in the
// Project app and its read-only value in the properties panel. Quick and minimal for the shot list; composed
// properties (#609) replace it.
import "./idfield.css";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, FormField, Icon, TextInput } from "@openclapper/design";
import { ID_PART_TYPES, idOf, patternFromNames, patternToNames, type PropertyDef } from "@openclapper/model";
import type { FileRec } from "../api";
import type { Definition } from "../props";

/**
 * The pattern typed with property names (`{Scene}.{Shot no.}`), stored with their ids so a rename breaks nothing. A
 * name that is no property an ID can use is flagged and the pattern is not saved until it is fixed. Below it, what it
 * gives on the first files of the type it is on.
 */
export function IdPatternField({ def, self, defs, files, onSave }: { def: PropertyDef; self: string; defs: readonly Definition[]; files: readonly FileRec[] | null; onSave: (pattern: string) => void }) {
  const stored = def.pattern ?? "";
  const [text, setText] = useState(() => patternToNames(stored, defs));
  useEffect(() => setText(patternToNames(stored, defs)), [stored]);
  // Its own draft, not the field's `onCommit`: what is typed shows below as it is typed, and one with an unknown name stays to be fixed.
  const back = useRef(false);
  const parts = defs.filter((d) => d.id !== self && ID_PART_TYPES.includes(d.def.field));
  const { pattern, unknown } = patternFromNames(text, parts);
  const commit = (t = text) => { const r = patternFromNames(t, parts); if (!r.unknown.length && r.pattern !== stored) onSave(r.pattern); };
  const type = def.attached[0]?.type ?? "shot";
  const sample = (files ?? []).filter((f) => f.type === type && !f.deleted_at && !f.internal_of).slice(0, 4);
  return (
    <>
      <FormField label="Pattern" hint="{Name} stands for that property's value (text, number, single choice or light); everything else is kept as typed. A part without a value is left out; no part with a value: no ID."
        error={unknown.length ? `No property an ID can use is called ${unknown.map((t) => `“${t}”`).join(", ")}.` : undefined}>
        <TextInput className="idf-pattern" value={text} invalid={unknown.length > 0} maxLength={200} placeholder="{Scene}.{Shot no.}"
          onInput={(e) => setText(e.currentTarget.value)} onBlur={() => { if (!back.current) commit(); back.current = false; }}
          onKeyDown={(e) => { if (e.key === "Escape") { back.current = true; setText(patternToNames(stored, defs)); } if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }} />
      </FormField>
      {parts.length > 0 && <div className="idf-insert"><span>Insert</span>{parts.map((p) => <Button key={p.id} size="sm" icon="plus" onClick={() => { const t = `${text}{${p.name}}`; setText(t); commit(t); }}>{p.name}</Button>)}</div>}
      <FormField label="What it gives" hint={sample.length ? "On the first files it is on." : "No file of this type yet."}>
        <div className="idf-values">
          {sample.map((f) => { const id = unknown.length ? null : idOf(pattern, f.values, defs); return <div key={f.id}><strong className="idf-v">{id ?? "–"}</strong><span>{f.name}{id == null && " · no ID: none of its parts has a value"}</span></div>; })}
        </div>
      </FormField>
    </>
  );
}

/** A file's ID in the properties panel: read, not typed; it follows its parts. */
export function IdValue({ def, targets, defs }: { def: PropertyDef; targets: readonly FileRec[]; defs: readonly Definition[] }) {
  const ids = [...new Set(targets.map((f) => idOf(def.pattern ?? "", f.values, defs)))];
  const id = ids.length === 1 ? ids[0] : undefined;
  return (
    <span className="idf-readonly" title="Made from other properties by its pattern (Settings › Properties); not typed here">
      <Icon name="lock" size={12} />
      {id === undefined ? <span>Mixed</span> : id == null ? <span>No ID: its parts are empty</span> : <strong className="idf-v">{id}</strong>}
    </span>
  );
}

