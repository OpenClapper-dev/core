import { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { allowedOptions, isDate, isEmail, isPhone, LIGHT_LABELS, LIGHTS, partName, patternParts, REPEATED_VALUE, shownOn, sortFiles, valueError, valueText, withDependents, type ChoiceOption, type Period, type PropertyDef } from "@openclapper/model";
import { edit, useProjectFiles } from "../media/library";
import { reachOut } from "../team/contact";
import { PeriodsSheet } from "../team/PeriodsSheet";
import { useNames, usePropertyReader, useValues } from "../media/values";
import { Block, catColor, DateSheet, FieldRow, Hint, Icon, IconButton, ListRow, makeStyles, RADIUS, SectionLabel, Seg, Sheet, SheetList, type, useSaveOnLeave, useTheme } from "../ui";

/**
 * A photo's project properties on the phone (docs/features/properties.md): the same catalogue as in
 * the Studio, in its sections, each with a touch control. Choices open a sheet (a dependent choice
 * offers what its parent allows), a date the calendar; text, numbers and positions are typed. Saved at once, or
 * when the server can be reached.
 */
export function PhotoProperties({ fileId, type: fileType }: { fileId: string; type: string }) {
  const read = usePropertyReader(), file = useProjectFiles().find((f) => f.id === fileId);
  const defs = read.defs.filter((d) => shownOn(d.def, fileType));
  const values = useValues(fileId);
  const [open, setOpen] = useState<string | null>(null);
  const set = (id: string, v: unknown) => edit(fileId, Object.fromEntries(Object.entries(withDependents(read.defs, values, id, v)).map(([k, x]) => [`value:${k}`, x])));
  if (!defs.length) return null;
  const sections = [...new Set(defs.map((d) => d.def.section ?? ""))];
  const editing = defs.find((d) => d.id === open) ?? null;
  return (
    <>
      {sections.map((s) => (
        <View key={s || "none"}>
          <Block><SectionLabel>{s || "Properties"}</SectionLabel></Block>
          {defs.filter((d) => (d.def.section ?? "") === s).map((d) => (
            // A composed value is read, not typed: it follows its parts.
            d.def.field === "composed" ? <FieldRow key={d.id} label={`${d.name} · composed from ${[...new Set(patternParts(d.def.pattern).map((p) => partName(p, read.defs)))].join(", ") || "nothing yet"}`} value={file && read.text(file, d)} placeholder="No value"
              warning={file && read.repeated(file, d) ? REPEATED_VALUE : null} trailing={<Icon name="stencil" />} /> : <Row key={`${fileId} ${d.id}`} id={d.id} name={d.name} def={d.def} value={values[d.id]} parent={d.def.dependsOn ? values[d.def.dependsOn.property] : undefined}
              onOpen={() => setOpen(d.id)} onChange={(v) => set(d.id, v)} />
          ))}
        </View>
      ))}
      {editing?.def.field === "date" ? <DateSheet title={editing.name} value={isDate(values[editing.id]) ? (values[editing.id] as string) : null} clearable onClose={() => setOpen(null)} onPick={(v) => set(editing.id, v)} />
        : editing?.def.field === "periods" ? <PeriodsSheet name={editing.name} value={Array.isArray(values[editing.id]) ? (values[editing.id] as Period[]) : []} times={editing.def.times !== false} onChange={(v) => set(editing.id, v)} onClose={() => setOpen(null)} />
        : editing && <ChoiceSheet name={editing.name} def={editing.def} value={values[editing.id]} parent={editing.def.dependsOn ? values[editing.def.dependsOn.property] : undefined}
        onClose={() => setOpen(null)} onChange={(v) => set(editing.id, v)} />}
    </>
  );
}

function Row({ name, def, value, parent, onOpen, onChange }: { id: string; name: string; def: PropertyDef; value: unknown; parent: unknown; onOpen: () => void; onChange: (v: unknown) => void }) {
  const s = useStyles();
  const names = useNames(), files = useProjectFiles();
  switch (def.field) {
    case "text": case "long": case "number": case "position": case "phone": case "email":
      return <TypedRow name={name} def={def} value={value} onChange={onChange} />;
    case "yesno":
      return (
        <Block style={{ paddingVertical: 8 }}>
          <Text style={s.label}>{name}</Text>
          <Seg block options={[{ id: "none", label: "–" }, { id: "yes", label: "Yes" }, { id: "no", label: "No" }]} value={value === true ? "yes" : value === false ? "no" : "none"} onChange={(v) => onChange(v === "none" ? null : v === "yes")} accessibilityLabel={name} />
        </Block>
      );
    case "date":
      return <FieldRow label={name} value={valueText(def, value)} onPress={onOpen} trailing={<Icon name="calendar" />} />;
    case "periods":
      return <FieldRow label={name} lines={6} value={valueText(def, value).replaceAll("; ", "\n")} placeholder="None" onPress={onOpen} trailing={<Icon name="calendar" />} />;
    case "light":
      return <FieldRow label={name} value={valueText(def, value)} placeholder="Any time" onPress={onOpen} />;
    case "composed": return null;
    case "choice": case "multi": {
      const blocked = !!def.dependsOn && !allowedOptions(def, parent).length;
      return <FieldRow label={name} value={valueText(def, value)} placeholder={blocked ? "Choose what it depends on first" : "Not set"} onPress={blocked ? undefined : onOpen} trailing={<Swatches def={def} value={value} />} />;
    }
    case "reference":
      return <FieldRow label={name} value={valueText(def, value, (id) => { const f = files.find((x) => x.id === id); return f && names.label(f); })} onPress={onOpen} />;
  }
}

/** The colours of the chosen options, before the chevron. */
function Swatches({ def, value }: { def: PropertyDef; value: unknown }) {
  const { c } = useTheme();
  const ids = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const opts = ids.map((id) => def.options?.find((o) => o.id === id)).filter((o) => o && o.color !== 0);
  if (!opts.length) return null;
  return <View style={{ flexDirection: "row", gap: 3 }}>{opts.slice(0, 4).map((o) => <View key={o!.id} style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: catColor(c, o!.color) }} />)}</View>;
}

/** Text, long text, number and position: typed, saved when the field is left; a value that does not fit is not saved. */
function TypedRow({ name, def, value, onChange }: { name: string; def: PropertyDef; value: unknown; onChange: (v: unknown) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const shown = def.field === "position" && value && typeof value === "object" ? `${(value as { lat: number }).lat}, ${(value as { lng: number }).lng}` : value === undefined || value === null ? "" : String(value);
  const [text, setText] = useState(shown);
  useEffect(() => setText(shown), [shown]);
  const parse = (t: string): unknown => {
    const x = t.trim();
    if (!x) return null;
    if (def.field === "number") return Number(x.replace(",", "."));
    if (def.field === "position") { const m = /^(-?\d+(?:[.,]\d+)?)\s*[,; ]\s*(-?\d+(?:[.,]\d+)?)$/.exec(x); return m ? { lat: Number(m[1].replace(",", ".")), lng: Number(m[2].replace(",", ".")) } : x; }
    return def.field === "long" ? t : x;
  };
  const next = parse(text);
  const wrong = next !== null && valueError(def, next);
  const commit = useSaveOnLeave(() => { if (!wrong && JSON.stringify(next) !== JSON.stringify(value ?? null)) onChange(next); });
  return (
    <Block style={{ paddingVertical: 8 }}>
      <Text style={s.label}>{name}{def.unit ? ` (${def.unit})` : ""}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><TextInput value={text} onChangeText={setText} onEndEditing={commit} multiline={def.field === "long"} returnKeyType={def.field === "long" ? "default" : "done"}
        keyboardType={def.field === "number" ? "decimal-pad" : def.field === "phone" ? "phone-pad" : def.field === "email" ? "email-address" : "default"} autoCapitalize={def.field === "email" ? "none" : undefined} placeholder={def.field === "position" ? "Latitude, longitude" : "Not set"} placeholderTextColor={c.textDim}
        style={[s.input, def.field === "long" && { minHeight: 96, textAlignVertical: "top" }, !!wrong && { borderColor: c.danger }, { flex: 1 }]} />
        {def.field === "phone" && isPhone(value) && <IconButton plain icon="phone" label={`Call ${value}`} onPress={() => void reachOut("phone", value)} />}
        {def.field === "email" && isEmail(value) && <IconButton plain icon="mail" label={`Write to ${value}`} onPress={() => void reachOut("email", value)} />}</View>
      {!!wrong && <Hint>{`Not saved: ${wrong}.`}</Hint>}
    </Block>
  );
}

/** A choice, several choices, or files to point at, in a sheet. */
function ChoiceSheet({ name, def, value, parent, onClose, onChange }: { name: string; def: PropertyDef; value: unknown; parent: unknown; onClose: () => void; onChange: (v: unknown) => void }) {
  const { c } = useTheme();
  const names = useNames(), all = useProjectFiles();
  const files = def.field === "reference" ? all.filter((f) => !f.fixed && !f.internal_of && !f.deleted_at && (def.targets?.length ? def.targets.includes(f.type) : !["property", "naming"].includes(f.type))) : [];
  const list = Array.isArray(value) ? (value as string[]) : [];
  if (def.field === "reference") {
    return (
      <Sheet visible title={name} sub={def.many ? "Pick several" : "Pick one"} onClose={onClose}>
        <SheetList>
          {list.length > 0 && <ListRow icon="close" title="Clear" trailing={null} onPress={() => { onChange(null); onClose(); }} />}
          {!files.length ? <Block><Hint>Nothing to pick yet.</Hint></Block>
            : sortFiles(files, names.order).map((f) => <ListRow key={f.id} title={names.label(f)} meta={names.own(f)} selected={list.includes(f.id)} trailing={null}
              onPress={() => { if (def.many) onChange(list.includes(f.id) ? list.filter((x) => x !== f.id) : [...list, f.id]); else { onChange([f.id]); onClose(); } }} />)}
        </SheetList>
      </Sheet>
    );
  }
  // The light has fixed values: offered like a choice, without colours.
  const opts: ChoiceOption[] = def.field === "light" ? LIGHTS.map((l) => ({ id: l, label: LIGHT_LABELS[l], color: 0 })) : allowedOptions(def, parent);
  const dot = (color: number | string) => <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: color === 0 ? "transparent" : catColor(c, color), borderWidth: color === 0 ? 2 : 0, borderColor: c.border }} />;
  return (
    <Sheet visible title={name} sub={def.field === "multi" ? "Pick several" : undefined} onClose={onClose}>
      <SheetList>
        <ListRow icon="close" title={def.field === "light" ? "No value: any time" : "None"} trailing={null} selected={value === undefined || value === null || (Array.isArray(value) && !value.length)} onPress={() => { onChange(null); onClose(); }} />
        {opts.map((o) => {
          const on = def.field === "multi" ? list.includes(o.id) : value === o.id;
          return <ListRow key={o.id} title={o.label} selected={on} trailing={def.field === "light" ? null : dot(o.color)}
            onPress={() => { if (def.field === "multi") onChange(on ? list.filter((x) => x !== o.id) : [...list, o.id]); else { onChange(o.id); onClose(); } }} />;
        })}
      </SheetList>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  label: { ...type("small", "semibold"), fontSize: 14, color: c.textDim, marginBottom: 6 },
  input: { ...type("body"), minHeight: 48, backgroundColor: c.surface, color: c.text, borderWidth: 2, borderColor: c.border, borderRadius: RADIUS.sm, paddingHorizontal: 14, paddingVertical: 8 },
}));
