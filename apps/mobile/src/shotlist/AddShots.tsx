// Shots for a shot list on the phone (docs/features/shot-list.md): Files in a sheet, narrowed to the shots that are not in
// the list yet: its folders, a search, and the filters: a shot's state in a shot list, and the project's saved ones. A tap
// selects, several at once; Add puts them at the end of the list in the order they were selected.
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { belongings, defaultFolderOf, entriesIn, evaluate, shotId, STATE_LABELS, stateInList, type FilterBody, type FilterGroup, type ShotState } from "@openclapper/model";
import type { FileRec } from "../api";
import { countOf } from "../browse/kinds";
import { listed } from "../browse/listing";
import { Listing, useLibraryRefresh, useShelf } from "../browse/parts";
import { useProjectFiles } from "../media/library";
import { usePropertyReader } from "../media/values";
import { IdPill } from "./timing";
import { Block, Chip, Empty, Hint, ListRow, SearchStrip, Sheet } from "../ui";

export function AddShots({ have, onAdd, onClose }: { /** The shots in the list. */ have: ReadonlySet<string>; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const shelf = useShelf(), all = useProjectFiles(), read = usePropertyReader(), refresh = useLibraryRefresh();
  const [q, setQ] = useState(""), [folder, setFolder] = useState<string | null>(() => { const at = defaultFolderOf(shelf.files, "shot"); return at && shelf.files.some((f) => f.type === "shot" && f.container === at.id) ? at.id : null; }), [picked, setPicked] = useState<string[]>([]);
  /** A state in a shot list (any, or one), or a saved filter. */
  const [state, setState] = useState<ShotState | null>(null), [list, setList] = useState<string | null>(null), [saved, setSaved] = useState<string | null>(null);
  const files = useMemo(() => shelf.files.filter((f) => f.type !== "shot" || !have.has(f.id)), [shelf.files, have]);
  const belongs = useMemo(() => belongings(read.defs, all), [read, all]), entries = useMemo(() => entriesIn(all), [all]);
  const lists = shelf.files.filter((f) => f.type === "shotlist"), filters = shelf.files.filter((f) => f.type === "filter" && f.body);
  const chosen = filters.find((f) => f.id === saved)?.body as unknown as FilterBody | undefined;
  const group: FilterGroup | null = state ? stateInList(state, list) : chosen ?? null;
  const passes = (f: FileRec) => !group || evaluate(group, {
    name: f.name, type: f.type, created_at: f.created_at, updated_at: f.updated_at ?? f.created_at, container: f.container, taken: f.photo?.taken_at ?? null, aov: f.photo?.angle_of_view?.horizontal ?? null,
    valueOf: (id) => { const d = read.defs.find((x) => x.id === id); return d && read.value(f, d); }, belongsTo: () => belongs(f.id), entriesOf: () => entries(f.id),
  });
  const text = [q.trim(), chosen?.q ?? ""].filter(Boolean).join(" "), found = shelf.matches(text), narrowed = !!text || !!group;
  const items = listed(files, { folder, type: "shot", matches: narrowed ? (f) => f.type === "shot" && found(f) && passes(f) : null, order: shelf.names.order });
  /** Its ID, where that is not what it is called anyway. */
  const idOf = (f: FileRec) => { const id = f.type === "shot" ? shotId(f, read) : null; return id && (id.repeated || id.text !== shelf.names.label(f)) ? { text: id.text, body: (query: string) => <IdPill id={id} query={query} /> } : null; };
  const here = folder ? shelf.map.get(folder) : undefined, n = picked.length;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const pick = (s: ShotState) => { setSaved(null); setList(null); setState((x) => (x === s ? null : s)); };
  const chips = (key: string, kids: React.ReactNode) => <ScrollView key={key} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>{kids}</ScrollView>;
  return (
    <Sheet visible scroll={false} title="Add shots" sub={n ? `${n} selected` : here ? shelf.names.label(here) : "Files · shots"} onClose={onClose} height={0.88} keep="shotlist.add" leadLabel="Cancel" doneLabel={n ? `Add ${n}` : null} onDone={() => onAdd(picked)}>
      <SearchStrip value={q} onChangeText={setQ} placeholder="Search shots" autoCorrect={false} returnKeyType="search" />
      <Listing items={items} shelf={shelf} view="list" query={q.trim()} picked={picked} tag={idOf} where={narrowed} here={folder ?? undefined} refresh={refresh}
        onPress={(f) => { if (f.type === "folder") setFolder(f.id); else toggle(f.id); }}
        head={<>
          {lists.length + filters.length > 0 && chips("filters", <>
            {lists.length > 0 && (["skipped", "left", "done"] as const).map((s) => <Chip key={s} label={`${STATE_LABELS[s]} in a list`} selected={state === s} onPress={() => pick(s)} />)}
            {filters.map((f) => <Chip key={f.id} icon="filter" label={shelf.names.label(f)} selected={saved === f.id} onPress={() => { setState(null); setSaved((x) => (x === f.id ? null : f.id)); }} />)}
          </>)}
          {state && lists.length > 1 && chips("lists", [null, ...lists].map((l) => <Chip key={l?.id ?? "any"} check={false} label={l ? shelf.names.label(l) : "Any list"} selected={list === (l?.id ?? null)} onPress={() => setList(l?.id ?? null)} />))}
          {here && !narrowed && <ListRow icon="arrow-left" title={here.container && shelf.map.has(here.container) ? shelf.names.label(shelf.map.get(here.container)!) : "All folders"} onPress={() => setFolder(here.container)} trailing={null} />}
        </>}
        foot={have.size > 0 && <Block><Hint>{countOf(have.size, "shot")} already in this list {have.size === 1 ? "is" : "are"} not shown.</Hint></Block>}
        empty={<View>{narrowed ? <Empty icon="search" title="Nothing matches" /> : <Empty icon="film-frame" title={have.size ? "Every shot is in this list" : "No shots yet"} />}</View>} />
    </Sheet>
  );
}
