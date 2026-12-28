// The sheet for a shot list's name, date, crew call and location, for a new list too.
import { useMemo, useState } from "react";
import { Text, View } from "react-native";
import { addDays, dayMinutes, fmtAhead, fmtDate, localDate, type Named } from "@openclapper/model";
import type { FileRec } from "../api";
import { useNames } from "../media/values";
import { positionOf } from "../places/position";
import { Button, DateField, IconButton, Input, ListRow, makeStyles, Sheet, SheetList, type } from "../ui";
import { live } from "./rows";
import { CrewCall } from "./timing";

/** What the sheet edits. */
export interface ListHead { name: string; date: string; location: string | null; call: string | null }

export function EditSheet({ title, start, files, defs, done, onDone, onClose }: { title: string; start: ListHead; files: ReadonlyMap<string, FileRec>; defs: readonly Named[]; done: string; onDone: (h: ListHead) => void; onClose: () => void }) {
  const s = useStyles(), names = useNames(), today = localDate();
  const [h, setH] = useState(start), set = (c: Partial<ListHead>) => setH((x) => ({ ...x, ...c }));
  const where = live(files, h.location), pos = where ? positionOf(where, defs) : null;
  const sun = useMemo(() => (pos ? dayMinutes(h.date, pos.lat, pos.lng) : null), [h.date, pos?.lat, pos?.lng]);
  const locations = [...files.values()].filter((f) => f.type === "location" && !f.deleted_at && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <Sheet visible title={title} onClose={onClose} height={0.86} keep="shotlist.edit" leadLabel="Cancel" doneLabel={done} onDone={() => onDone({ ...h, name: h.name.trim().slice(0, 120) })}>
      <Text style={s.label}>Name</Text>
      <Input value={h.name} onChangeText={(name) => set({ name })} placeholder={start.name ? undefined : "Named by the project's pattern"} maxLength={120} />
      <Text style={[s.label, { marginTop: 12 }]}>Date</Text>
      <View style={s.line}>
        <IconButton icon="arrow-left" label="A day earlier" onPress={() => set({ date: addDays(h.date, -1) })} />
        <View style={s.grow}><DateField title="Date" value={h.date} onPick={(date) => { if (date) set({ date }); }} /></View>
        <IconButton icon="arrow-right" label="A day later" onPress={() => set({ date: addDays(h.date, 1) })} />
        <Button kind="secondary" label="Today" onPress={() => set({ date: today })} />
      </View>
      <Text style={s.hint}>{`${fmtDate(h.date, today, true)} (${fmtAhead(h.date, today)})`}</Text>
      <CrewCall value={h.call} onChange={(call) => set({ call })} sun={sun} />
      <Text style={[s.label, { marginTop: 12 }]}>Location</Text>
      <SheetList flushTop={false}>
        <ListRow icon="close" title="No location" selected={h.location === null} trailing={null} onPress={() => set({ location: null })} />
        {locations.map((l) => <ListRow key={l.id} icon="location" title={names.label(l)} meta={positionOf(l, defs) ? names.own(l) : "No Position: no sun times and no forecast until it has one"} selected={h.location === l.id} trailing={null} onPress={() => set({ location: l.id })} />)}
      </SheetList>
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  label: { ...type("small", "semibold"), color: c.textDim, marginBottom: 6 },
  hint: { ...type("small"), color: c.textDim, marginTop: 4 },
  // The last control goes below where a phone has no room for all four.
  line: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  grow: { flexDirection: "row", flexGrow: 1, flexBasis: 190 },
}));
