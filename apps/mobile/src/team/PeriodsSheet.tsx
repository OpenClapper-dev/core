import { View } from "react-native";
import { localDate, MAX_PERIODS, nextPeriod, withPart, type Period } from "@openclapper/model";
import { useEffect, useState } from "react";
import { Block, Button, DateField, Hint, IconButton, Input, Sheet, TimeField, useSaveOnLeave } from "../ui";

/** Periods in a sheet: the days of each, times where the property has them, a note. Every change is saved at once, as the other fields are. */
export function PeriodsSheet({ name, value, times, onChange, onClose }: { name: string; value: readonly Period[]; times: boolean; onChange: (v: Period[] | null) => void; onClose: () => void }) {
  const set = (v: Period[]) => onChange(v.length ? v : null), change = (i: number, part: Partial<Period>) => set(value.map((p, k) => (k === i ? withPart(p, part) : p)));
  return (
    <Sheet visible title={name} sub="Days, both included" onClose={onClose} height={0.8} keep="periods">
      {value.map((p, i) => (
        <Block key={i} style={{ gap: 8, paddingVertical: 12 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <DateField title="From" value={p.from} onPick={(from) => { if (from) change(i, { from }); }} />
            <DateField title="To" value={p.to} min={p.from} onPick={(to) => { if (to) change(i, { to }); }} />
          </View>
          {times && <View style={{ flexDirection: "row", gap: 8 }}>
            <TimeField title="From this time on the first day" value={p.start ?? null} clearable onPick={(t) => change(i, { start: t ?? undefined })} />
            <TimeField title="Until this time on the last day" value={p.end ?? null} clearable min={p.from === p.to ? p.start : undefined} onPick={(t) => change(i, { end: t ?? undefined })} />
          </View>}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}><Note value={p.note ?? ""} onSave={(note) => change(i, { note })} /></View>
            <IconButton plain icon="trash" label="Remove the period" onPress={() => set(value.filter((_, k) => k !== i))} />
          </View>
        </Block>
      ))}
      {!value.length && <Block><Hint>No periods yet.</Hint></Block>}
      <Block style={{ paddingTop: 8 }}><Button kind="secondary" icon="plus" label="Add a period" disabled={value.length >= MAX_PERIODS} onPress={() => set([...value, nextPeriod(value, localDate())])} /></Block>
    </Sheet>
  );
}
function Note({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const save = useSaveOnLeave(() => { const t = text.trim(); if (t !== value) onSave(t); });
  return <Input value={text} onChangeText={setText} onEndEditing={save} maxLength={200} placeholder="Note" returnKeyType="done" accessibilityLabel="Note" />;
}
