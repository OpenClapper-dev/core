// INTERIM (#617): the Shot list tab (docs/features/shot-list.md): one shooting day's shots in shooting order with
// the day's light and forecast, for reading on set. It opens the next dated list; lists are made, named, dated,
// placed, filled, reordered and ticked here as in the Studio. Reads offline from the cached library; ticks made
// offline are kept on the device and sent later (shotlist/store.ts); other changes need a connection.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  addDays, fmtAhead, fmtDate, isDate, itemAt, localDate, newProgression, nextListDate, shotCover, shotFacts,
  type FrameValues, type Progression, type Ref, type ShotChip, type ShotListDoc,
} from "@openclapper/model";
import { canCall, putFile, type FileRec } from "../api";
import { loadLibrary, takeFile, useDefinitions, useLibraryMap, usePresets } from "../media/library";
import { isOfflineMode, useOnline } from "../net";
import { Picture, useFrameIds, useSeen, type PicRef } from "../places/picture";
import { useProject } from "../projects";
import { useBack } from "../shell/back";
import { openApp } from "../shell/nav";
import { Day, useNow } from "../shotlist/day";
import { ReorderList } from "../shotlist/reorder";
import { docOf, refreshForecast, saveList, shotListView, tick, useKeptForecasts, usePendingTicks } from "../shotlist/store";
import { Block, Button, Empty, FIXED, Header, Hint, Icon, IconButton, Input, ListRow, makeStyles, num, RADIUS, Screen, SectionLabel, Sheet, SheetList, SheetSearch, toast, type, useTheme } from "../ui";
import { registerApp } from "./registry";

type Defs = ReturnType<typeof useDefinitions>;
/** `list` with the item at `from` moved to `to`. */
const moved = <T,>(list: readonly T[], from: number, to: number): T[] => { const out = [...list], [x] = out.splice(from, 1); out.splice(to, 0, x); return out; };
const live = (files: ReadonlyMap<string, FileRec>, id: string | null | undefined) => { const x = id ? files.get(id) : undefined; return x && !x.deleted_at ? x : undefined; };
const isPos = (v: unknown): v is { lat: number; lng: number } => !!v && typeof v === "object" && typeof (v as { lat: unknown }).lat === "number" && typeof (v as { lng: unknown }).lng === "number";
/** A location's position: the value of its first position property that has one. */
const positionOf = (f: FileRec, defs: Defs) => { for (const d of defs) if (d.def.field === "position" && isPos(f.values?.[d.id])) return f.values![d.id] as { lat: number; lng: number }; return null; };
const factsOf = (f: FileRec | undefined, defs: Defs, files: ReadonlyMap<string, FileRec>) => shotFacts(f?.values, defs, (id) => files.get(id)?.name);
const countLabel = (d: ShotListDoc) => (d.entries.length === 0 ? "No shots" : `${d.entries.filter((e) => e.done).length} of ${d.entries.length} done`);

/** The picture a shot is shown by (as in Shots): the first photo, canvas or progression of its content. */
function coverRef(f: FileRec, files: ReadonlyMap<string, FileRec>, frameIds: (id: string) => string[]): { ref: PicRef; def: FrameValues | null } | null {
  const c = shotCover((f.refs ?? []) as Ref[], (id) => live(files, id)?.type ?? null, (id) => (live(files, id)?.refs ?? []) as Ref[]);
  if (!c) return null;
  if (!c.progression) return { ref: { to: c.to }, def: null };
  const a = itemAt(c.data ?? { ms: 1000 }, frameIds(c.to), 0);
  return { ref: { to: c.to, frame: a.frame, move: a.move }, def: ({ ...newProgression(), ...(live(files, c.progression)?.body as Partial<Progression> | undefined) }).frame };
}

/** A shot's picture fitted into a box, or its glyph. */
function Thumb({ shot, files, w, h, r = { to: "" }, def }: { shot: FileRec | undefined; files: ReadonlyMap<string, FileRec>; w: number; h: number; r?: PicRef; def?: FrameValues | null }) {
  const s = useStyles();
  const presets = usePresets();
  const frameIds = useFrameIds(files);
  const cover = shot ? coverRef(shot, files, frameIds) : null;
  const ref = r.to ? r : cover?.ref ?? null;
  const seen = useSeen(ref, files, presets, r.to ? def ?? null : cover?.def ?? null);
  if (!ref) return <View style={[s.noPic, { width: w, height: h }]}><Icon name={shot ? "slate" : "alert"} size={Math.min(32, h / 2)} color={FIXED.white} /></View>;
  return <View style={[s.noPic, { width: w, height: h }]}><Picture seen={seen} width={w} height={h} /></View>;
}

/** The shot's filled short properties. */
function Chips({ chips, wrap }: { chips: ShotChip[]; wrap?: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  if (!chips.length) return null;
  return (
    <View style={[s.chips, wrap && { flexWrap: "wrap" }]}>
      {chips.map((p) => (
        <View key={p.name} style={s.chip}>
          {"yes" in p ? <><Icon name={p.yes ? "check" : "close"} size={16} /><Text style={s.chipText}>{p.name}</Text></> : <><Text style={[s.chipText, { color: c.textDim }]}>{p.name}</Text><Text style={s.chipText}>{p.value}</Text></>}
        </View>
      ))}
    </View>
  );
}

/** The large tick for done. Works offline: the tick is kept on the tablet and sent later. */
function Tick({ done, onPress }: { done: boolean; onPress: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="checkbox" accessibilityLabel="Done" accessibilityState={{ checked: done }}
      style={({ pressed }) => [s.tick, done && s.tickOn, pressed && { opacity: 0.7 }]}>
      <Icon name="check" size={28} color={done ? c.onOk : "transparent"} />
    </Pressable>
  );
}

function ShotListApp({ active }: { active: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const project = useProject();
  const files = useLibraryMap();
  const defs = useDefinitions();
  const pending = usePendingTicks();
  const view = shotListView.use();
  const kept = useKeptForecasts();
  const online = useOnline() && !isOfflineMode();
  const { width, height } = useWindowDimensions();
  const portrait = height > width;
  const now = useNow(active);
  const today = localDate(now);
  const lists = [...files.values()].filter((f) => f.type === "shotlist" && !f.deleted_at && f.project_id === project?.id).map((f) => ({ f, doc: docOf(f, pending) })).sort((a, b) => a.doc.date.localeCompare(b.doc.date));
  const [chosen, setChosen] = useState<string | null>(null);
  const cur = lists.find((l) => l.f.id === chosen) ?? nextListDate(lists.map((l) => ({ ...l, date: l.doc.date })), today) ?? lists.at(-1) ?? null;
  const [sheet, setSheet] = useState<"lists" | "edit" | "new" | "add" | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [scrollOn, setScrollOn] = useState(true);
  const [slim, setSlim] = useState(false);
  const dayH = useRef(0);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  useBack(open !== null ? () => setOpen(null) : null, active);

  const doc = cur?.doc ?? null;
  const location = doc ? live(files, doc.location) : undefined;
  const pos = location ? positionOf(location, defs) : null;
  const place = location ? { name: location.name, position: pos } : null;
  useEffect(() => { if (active && cur && pos) void refreshForecast(cur.f.id, pos, cur.doc.date); }, [active, cur?.f.id, cur?.doc.date, pos?.lat, pos?.lng, online]);

  /** Order, shots, name, date or location: saved at once, needs a connection. */
  const change = async (next: ShotListDoc, what: { body?: boolean; refs?: boolean; name?: string }) => {
    if (!cur) return;
    try { await saveList(cur.f, next, what); } catch (e) { toast(`Not saved: ${(e as Error).message}`, "danger"); }
  };
  const setEntries = (entries: ShotListDoc["entries"]) => doc && void change({ ...doc, entries }, { refs: true });
  const make = async (name: string, date: string, loc: string | null) => {
    if (!project || !canCall()) { toast("A new shot list needs a connection", "danger"); return; }
    try {
      const id = randomUUID();
      takeFile(await putFile(id, { type: "shotlist", project_id: project.id, ...(name ? { name } : {}), body: { date }, refs: loc ? [{ kind: "target", to: loc }] : [] }));
      setChosen(id);
    } catch (e) { toast(`Not made: ${(e as Error).message}`, "danger"); }
  };
  const waiting = cur ? Object.keys(pending[cur.f.id] ?? {}).length : 0;

  const header = cur && doc
    ? <Header title={`${fmtDate(doc.date, today)} · ${cur.f.name}`}
        sub={`${place?.name ?? "No location"} · ${countLabel(doc)}${waiting ? ` · ${waiting} ${waiting === 1 ? "tick" : "ticks"} not sent yet` : ""}${online ? "" : " · offline: as last loaded, ticks are kept"}`}
        actions={[
          { icon: "calendar-event", label: "Shot lists", onPress: () => setSheet("lists") },
          { icon: view === "list" ? "rows" : "list", label: view === "list" ? "Show as cards" : "Show as a list", onPress: () => shotListView.set(view === "list" ? "cards" : "list") },
          online && { icon: "edit", label: "Name, date and location", onPress: () => setSheet("edit") },
          online && { icon: "plus", label: "Add shots", onPress: () => setSheet("add") },
        ]} />
    : <Header title="Shot list" sub={project?.name} actions={[online && { icon: "plus", label: "New shot list", onPress: () => setSheet("new") }]} />;

  const row = (i: number, grip: ReactNode, lifted: boolean) => {
    const e = doc!.entries[i], shot = live(files, e.shot), facts = factsOf(shot, defs, files);
    const name = shot?.name ?? "A shot that is gone";
    const tickIt = () => tick(cur!.f.id, e.shot, !e.done);
    const more = online && <IconButton plain icon="more-vertical" label="More" onPress={() => setMenu(i)} />;
    if (view === "cards") {
      // The card's width: the list's padding off (its outline is drawn over it).
      const w = width - 32 - (portrait ? 0 : 88);
      return (
        <Pressable onPress={() => setOpen(i)} style={[s.card, e.done && s.done]} accessibilityRole="button" accessibilityLabel={name}>
          {/* The picture takes the card's top corners (the card itself does not clip). */}
          <View style={s.cardPic}><Thumb shot={shot} files={files} w={w} h={Math.round(w / 3)} /></View>
          <View style={s.cardBar}>
            {grip ?? <View style={{ width: 8 }} />}
            <Text style={[s.no, e.done && s.dim]}>{i + 1}</Text>
            <View style={s.main}>
              <Text style={[s.name, e.done && s.dim]} numberOfLines={1}>{name}</Text>
              <Text style={s.set} numberOfLines={1}>{facts.set ?? (shot ? "No set" : "")}</Text>
              <Chips chips={facts.chips} wrap />
            </View>
            {more}
            <Tick done={e.done} onPress={tickIt} />
          </View>
          {/* The outline is drawn last, over the picture and the bar: drawn by the card itself, Android lost its bottom edge. */}
          <View pointerEvents="none" style={[s.cardEdge, lifted && { borderColor: c.accent }]} />
        </Pressable>
      );
    }
    return (
      <Pressable onPress={() => setOpen(i)} style={[s.row, { height: portrait ? 108 : 80 }, lifted && s.lifted]} accessibilityRole="button" accessibilityLabel={name}>
        {grip ?? <View style={{ width: 16 }} />}
        <Text style={[s.no, e.done && s.dim]}>{i + 1}</Text>
        <View style={e.done && { opacity: 0.5 }}><Thumb shot={shot} files={files} w={104} h={58} /></View>
        <View style={s.main}>
          <Text style={[s.name, e.done && s.dim]} numberOfLines={1}>{name}</Text>
          <Text style={s.set} numberOfLines={1}>{facts.set ?? (shot ? "No set" : "")}</Text>
          {portrait && <View style={e.done && { opacity: 0.5 }}><Chips chips={facts.chips} /></View>}
        </View>
        {!portrait && <View style={[{ maxWidth: "40%" }, e.done && { opacity: 0.5 }]}><Chips chips={facts.chips} /></View>}
        {more}
        <Tick done={e.done} onPress={tickIt} />
      </Pressable>
    );
  };

  return (
    <Screen scroll={false} header={header}>
      {!cur || !doc ? (
        <Empty icon="list" title={lists.length ? "Loading" : "No shot list yet"} body="A shot list is one shooting day: its shots in the order they are shot, with the day's light and the forecast at its location.">
          {online && <Button icon="plus" label="New shot list" onPress={() => setSheet("new")} />}
        </Empty>
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView scrollEnabled={scrollOn} contentContainerStyle={{ paddingBottom: 32 }} scrollEventThrottle={32}
            onScroll={(e) => { const y = e.nativeEvent.contentOffset.y; const on = dayH.current > 0 && y > dayH.current - 40; if (on !== slim) setSlim(on); }}>
            <View onLayout={(e) => { dayH.current = e.nativeEvent.layout.height; }}>
              <Day date={doc.date} place={place} now={now} forecast={kept[cur.f.id] ?? null} offline={!online} portrait={portrait} onChoosePlace={online ? () => setSheet("edit") : undefined} />
            </View>
            {doc.entries.length ? (
              <View style={view === "cards" ? { padding: 16 } : null}>
                <ReorderList items={doc.entries} keyOf={(e) => e.shot} gap={view === "cards" ? 12 : 0} enabled={online} onDragging={(on) => setScrollOn(!on)}
                  onMove={(from, to) => setEntries(moved(doc.entries, from, to))} render={(_e, i, grip, lifted) => row(i, grip, lifted)} />
              </View>
            ) : (
              <Empty icon="film" title="No shots in this list" body="Add the shots of this day, then drag them into the order they are shot.">
                {online && <Button icon="plus" label="Add shots" onPress={() => setSheet("add")} />}
              </Empty>
            )}
          </ScrollView>
          {slim && <View style={s.sticky}><Day slim date={doc.date} place={place} now={now} forecast={null} offline={!online} portrait={portrait} /></View>}
        </View>
      )}
      {sheet === "lists" && <ListsSheet lists={lists} cur={cur?.f.id ?? null} today={today} online={online} files={files} onPick={(id) => { setChosen(id); setSheet(null); }} onNew={() => setSheet("new")} onClose={() => setSheet(null)} />}
      {sheet === "edit" && cur && doc && <EditSheet title="Name, date and location" name={cur.f.name} doc={doc} files={files} defs={defs} done="Done" onClose={() => setSheet(null)}
        onDone={(name, date, loc) => { setSheet(null); const next = { ...doc, date, location: loc }; void change(next, { body: date !== doc.date, refs: loc !== doc.location, ...(name && name !== cur.f.name ? { name } : {}) }); }} />}
      {sheet === "new" && <EditSheet title="New shot list" name="" doc={{ date: today, notes: "", location: doc?.location ?? null, entries: [] }} files={files} defs={defs} done="Create" onClose={() => setSheet(null)}
        onDone={(name, date, loc) => { setSheet(null); void make(name, date, loc); }} />}
      {sheet === "add" && doc && <AddSheet doc={doc} files={files} defs={defs} onClose={() => setSheet(null)}
        onAdd={(ids) => { setSheet(null); setEntries([...doc.entries, ...ids.map((shot) => ({ shot, done: false }))]); }} />}
      {menu !== null && doc && doc.entries[menu] && (
        <Sheet visible title={live(files, doc.entries[menu].shot)?.name ?? "A shot that is gone"} onClose={() => setMenu(null)} doneLabel={null}>
          <SheetList>
            {live(files, doc.entries[menu].shot) && <ListRow icon="slate" title="Open the shot" onPress={() => { const i = menu; setMenu(null); setOpen(i); }} />}
            {menu > 0 && <ListRow icon="arrow-up" title="Move to the top" trailing={null} onPress={() => { const i = menu; setMenu(null); setEntries(moved(doc.entries, i, 0)); }} />}
            <ListRow icon="close" title="Remove from the list" trailing={null} onPress={() => { const i = menu; setMenu(null); setEntries(doc.entries.filter((_, k) => k !== i)); }} />
          </SheetList>
        </Sheet>
      )}
      {open !== null && cur && doc && doc.entries[open] && <ShotSheet listId={cur.f.id} doc={doc} index={open} files={files} defs={defs} portrait={portrait} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </Screen>
  );
}

/** The project's lists: coming days first, the next one marked; past days after them. */
function ListsSheet({ lists, cur, today, online, files, onPick, onNew, onClose }: { lists: { f: FileRec; doc: ShotListDoc }[]; cur: string | null; today: string; online: boolean; files: ReadonlyMap<string, FileRec>; onPick: (id: string) => void; onNew: () => void; onClose: () => void }) {
  const next = nextListDate(lists.map((l) => ({ ...l, date: l.doc.date })), today);
  const row = (l: { f: FileRec; doc: ShotListDoc }) => (
    <ListRow key={l.f.id} icon="calendar-event" selected={l.f.id === cur} title={`${fmtDate(l.doc.date, today)} · ${l.f.name}${l.f.id === next?.f.id ? " · next" : ""}`}
      meta={`${fmtAhead(l.doc.date, today)} · ${live(files, l.doc.location)?.name ?? "No location"} · ${countLabel(l.doc)}`} trailing={null} onPress={() => onPick(l.f.id)} />
  );
  const past = lists.filter((l) => l.doc.date < today).reverse();
  return (
    <Sheet visible title="Shot lists" onClose={onClose} height={0.7} keep="shotlist.lists" doneLabel={online ? "New" : null} onDone={onNew}>
      <SheetList>
        {lists.filter((l) => l.doc.date >= today).map(row)}
        {past.length > 0 && <Block style={{ paddingBottom: 0 }}><SectionLabel>Past</SectionLabel></Block>}
        {past.map(row)}
        {!lists.length && <Block><Hint>No shot list yet.</Hint></Block>}
      </SheetList>
    </Sheet>
  );
}

/** Name, date and location of a list, or a new one. The date as YYYY-MM-DD, with a day back and forth. */
function EditSheet({ title, name: name0, doc, files, defs, done, onDone, onClose }: { title: string; name: string; doc: ShotListDoc; files: ReadonlyMap<string, FileRec>; defs: Defs; done: string; onDone: (name: string, date: string, location: string | null) => void; onClose: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const today = localDate();
  const [name, setName] = useState(name0);
  const [date, setDate] = useState(doc.date);
  const [loc, setLoc] = useState<string | null>(doc.location);
  const good = isDate(date);
  const locations = [...files.values()].filter((f) => f.type === "location" && !f.deleted_at && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <Sheet visible title={title} onClose={onClose} height={0.86} keep="shotlist.edit" leadLabel="Cancel" doneLabel={done} onDone={() => { if (good) onDone(name.trim().slice(0, 120), date, loc); else toast("The date is a day as YYYY-MM-DD", "danger"); }}>
      <Text style={s.label}>Name</Text>
      <Input value={name} onChangeText={setName} placeholder={name0 ? undefined : "Named by the project's pattern"} maxLength={120} />
      <Text style={[s.label, { marginTop: 12 }]}>Date · one list is one shooting day</Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <IconButton icon="arrow-left" label="A day earlier" disabled={!good} onPress={() => setDate(addDays(date, -1))} />
        <Input value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" maxLength={10} style={[{ flex: 1 }, !good && { borderColor: c.danger }]} />
        <IconButton icon="arrow-right" label="A day later" disabled={!good} onPress={() => setDate(addDays(date, 1))} />
        <Button kind="secondary" label="Today" onPress={() => setDate(today)} />
      </View>
      <Text style={s.hint}>{good ? `${fmtDate(date, today, true)} (${fmtAhead(date, today)})` : "Not a day yet"}</Text>
      <Text style={[s.label, { marginTop: 12 }]}>Location · the sun times and the forecast are for it</Text>
      <SheetList flushTop={false}>
        <ListRow icon="close" title="No location" selected={loc === null} trailing={null} onPress={() => setLoc(null)} />
        {locations.map((l) => <ListRow key={l.id} icon="location" title={l.name} meta={positionOf(l, defs) ? undefined : "No Position: no sun times and no forecast until it has one"} selected={loc === l.id} trailing={null} onPress={() => setLoc(l.id)} />)}
      </SheetList>
    </Sheet>
  );
}

/** Adding shots: the project's shots; those already in the list are shown and not offered. */
function AddSheet({ doc, files, defs, onAdd, onClose }: { doc: ShotListDoc; files: ReadonlyMap<string, FileRec>; defs: Defs; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const have = new Set(doc.entries.map((e) => e.shot));
  const all = [...files.values()].filter((f) => f.type === "shot" && !f.deleted_at && !f.internal_of).map((f) => ({ f, facts: factsOf(f, defs, files) }))
    .filter((x) => `${x.f.name} ${x.facts.set ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.f.name.localeCompare(b.f.name, undefined, { numeric: true }));
  const shots = [...all.filter((x) => !have.has(x.f.id)), ...all.filter((x) => have.has(x.f.id))];
  const n = picked.length;
  const chipText = (c: ShotChip) => ("yes" in c ? `${c.yes ? "" : "no "}${c.name}` : `${c.name} ${c.value}`);
  return (
    <Sheet visible title="Add shots" sub={n ? `${n} chosen` : "Pick several"} onClose={onClose} height={0.86} keep="shotlist.add" leadLabel="Cancel" doneLabel={n === 0 ? "Add" : `Add ${n}`} onDone={() => (n ? onAdd(picked) : onClose())}>
      <SheetSearch value={q} onChangeText={setQ} placeholder="Search shots and sets" />
      <SheetList flushTop={false}>
        {!shots.length && <Block><Hint>{q ? "No shot matches." : "No shots in this project yet."}</Hint></Block>}
        {shots.map(({ f, facts }) => {
          const taken = have.has(f.id);
          return <ListRow key={f.id} icon="slate" title={f.name} disabled={taken} selected={picked.includes(f.id)} trailing={null}
            meta={taken ? "In this list" : [facts.set ?? "No set", ...facts.chips.map(chipText)].join(" · ")}
            onPress={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))} />;
        })}
      </SheetList>
    </Sheet>
  );
}

/**
 * A tap on a shot: the shot over the list, nearly the whole screen. Its pictures large, everything it holds, the
 * tick, and the shot before and after it in shooting order; "Edit in Shots" opens its form there. Only the tick
 * is changed here.
 */
function ShotSheet({ listId, doc, index, files, defs, portrait, onIndex, onClose }: { listId: string; doc: ShotListDoc; index: number; files: ReadonlyMap<string, FileRec>; defs: Defs; portrait: boolean; onIndex: (i: number) => void; onClose: () => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  // The sheet is drawn under the status and navigation bars (translucent): keep it clear of both.
  const ins = useSafeAreaInsets();
  const frameIds = useFrameIds(files);
  const [pic, setPic] = useState(0);
  const e = doc.entries[index], shot = live(files, e.shot), facts = factsOf(shot, defs, files);
  // The cover first, then the shot's other photos and canvases.
  const cover = shot ? coverRef(shot, files, frameIds) : null;
  const pics: { r: PicRef; def: FrameValues | null }[] = [
    ...(cover ? [{ r: cover.ref, def: cover.def }] : []),
    ...(shot?.refs ?? []).filter((r) => r.kind === "content" && r.to !== cover?.ref.to && ["photo", "canvas"].includes(live(files, r.to)?.type ?? "")).map((r) => ({ r: { to: r.to }, def: null })),
  ];
  const shown = pics[Math.min(pic, pics.length - 1)];
  const go = (i: number) => { setPic(0); onIndex(i); };
  const near = (i: number) => live(files, doc.entries[i]?.shot)?.name ?? "A shot that is gone";
  const panelW = width - 32 - ins.left - ins.right, bodyW = portrait ? panelW - 48 : ((panelW - 72) * 3) / 5;
  const picH = Math.min(bodyW * 0.6, (height - ins.top - ins.bottom) * (portrait ? 0.38 : 0.5));
  const edit = () => { if (openApp("shots", e.shot)) onClose(); else toast("Shots is not a tab on this device", "danger"); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={[s.scrim, { paddingTop: 16 + ins.top, paddingBottom: 16 + ins.bottom, paddingLeft: 16 + ins.left, paddingRight: 16 + ins.right }]} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={s.panel} onPress={() => undefined}>
          <View style={s.panelHead}>
            <Text style={s.bigNo}>{index + 1}</Text>
            <View style={s.main}>
              <Text style={s.panelName} numberOfLines={1}>{shot?.name ?? "A shot that is gone"}</Text>
              <Text style={s.set} numberOfLines={1}>{index + 1} of {doc.entries.length} · {facts.set ?? "No set"}</Text>
            </View>
            {shot && <Button kind="secondary" icon="slate" label="Edit in Shots" onPress={edit} />}
            <IconButton plain icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={[s.panelBody, !portrait && { flexDirection: "row" }]}>
            <View style={{ width: bodyW, gap: 8 }}>
              {shown ? <Thumb shot={shot} files={files} w={bodyW} h={picH} r={shown.r} def={shown.def} /> : <Thumb shot={shot} files={files} w={bodyW} h={picH / 2} />}
              {pics.length > 1 && (
                <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
                  {pics.map((p, k) => (
                    <Pressable key={k} onPress={() => setPic(k)} accessibilityLabel={`Picture ${k + 1}`} style={[s.stripItem, k === pic && { borderColor: c.accent }]}>
                      <Thumb shot={shot} files={files} w={104} h={58} r={p.r} def={p.def} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
            <View style={{ flex: 1, gap: 16, minWidth: 0 }}>
              <View style={s.facts}>
                <View style={s.fact}><Text style={s.factName}>Set</Text><Text style={s.factValue}>{facts.set ?? "–"}</Text></View>
                {facts.all.map((x) => <View key={x.name} style={s.fact}><Text style={s.factName}>{x.name}</Text><Text style={s.factValue}>{x.text}</Text></View>)}
              </View>
              {facts.notes.map((x) => <View key={x.name} style={s.note}><Text style={s.factName}>{x.name}</Text><Text style={s.noteText}>{x.text}</Text></View>)}
            </View>
          </ScrollView>
          <View style={s.panelFoot}>
            <Button kind="secondary" icon="arrow-left" label={index === 0 ? "First shot" : near(index - 1)} disabled={index === 0} onPress={() => go(index - 1)} style={{ flex: 1 }} />
            <Button kind={e.done ? "secondary" : "primary"} icon="check" label={e.done ? "Done: undo" : "Mark as done"} onPress={() => tick(listId, e.shot, !e.done)} style={{ flex: 1 }} />
            <Button kind="secondary" icon="arrow-right" label={index === doc.entries.length - 1 ? "Last shot" : near(index + 1)} disabled={index === doc.entries.length - 1} onPress={() => go(index + 1)} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  noPic: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg, borderRadius: RADIUS.xs, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingRight: 14, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  lifted: { borderWidth: 2, borderColor: c.accent, borderRadius: RADIUS.sm },
  // No overflow: "hidden" here: with it, the tablet drew the cards empty (seen on Android; cause not pinned down).
  card: { borderRadius: RADIUS.md, backgroundColor: c.surface },
  cardEdge: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: RADIUS.md, borderWidth: 2, borderColor: c.border },
  cardPic: { overflow: "hidden", borderTopLeftRadius: RADIUS.md, borderTopRightRadius: RADIUS.md },
  done: { opacity: 0.85 },
  cardBar: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingRight: 14 },
  no: { ...type("heading", "bold"), ...num, minWidth: 30, textAlign: "right", color: c.textDim },
  main: { flex: 1, minWidth: 0, gap: 2 },
  name: { ...type("title", "bold"), color: c.text },
  dim: { color: c.textDim, fontFamily: type("title").fontFamily },
  set: { ...type("small"), color: c.textDim },
  chips: { flexDirection: "row", gap: 6, marginTop: 2, overflow: "hidden" },
  chip: { flexDirection: "row", alignItems: "center", gap: 4, height: 30, paddingHorizontal: 10, borderRadius: RADIUS.pill, borderWidth: 1.5, borderColor: c.border },
  chipText: { ...type("small", "semibold"), color: c.text },
  tick: { width: 56, height: 56, borderRadius: RADIUS.pill, borderWidth: 3, borderColor: c.border, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  tickOn: { borderColor: c.ok, backgroundColor: c.ok },
  sticky: { position: "absolute", top: 0, left: 0, right: 0, elevation: 4 },
  label: { ...type("small", "semibold"), color: c.textDim, marginBottom: 6 },
  hint: { ...type("small"), color: c.textDim, marginTop: 4 },
  scrim: { flex: 1, padding: 16, backgroundColor: c.scrim },
  panel: { flex: 1, overflow: "hidden", borderRadius: RADIUS.lg, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  panelHead: { flexDirection: "row", alignItems: "center", gap: 14, paddingLeft: 20, paddingRight: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  bigNo: { ...type("display", "bold"), ...num, color: c.textDim },
  panelName: { ...type("heading", "bold"), color: c.text },
  panelBody: { gap: 24, padding: 24 },
  stripItem: { padding: 2, borderWidth: 3, borderColor: "transparent", borderRadius: RADIUS.sm },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  fact: { minWidth: 150, gap: 2 },
  factName: { ...type("small"), color: c.textDim },
  factValue: { ...type("title", "bold"), color: c.text },
  note: { gap: 4, paddingLeft: 14, borderLeftWidth: 3, borderLeftColor: c.border },
  noteText: { ...type("body"), color: c.text },
  panelFoot: { flexDirection: "row", gap: 8, padding: 12, borderTopWidth: 2, borderTopColor: c.border },
}));

registerApp({ id: "shotlist", label: "Shot list", icon: "list", needsProject: true, Screen: ShotListApp });
