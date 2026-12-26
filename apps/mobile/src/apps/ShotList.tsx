// INTERIM (#617): the Shot list tab (docs/features/shot-list.md): one shooting day's shots in shooting order with
// the day's light and forecast, for reading on set. It opens the next dated list; lists are made, named, dated,
// placed, filled, reordered and ticked here as in the Studio. Reads offline from the cached library; ticks made
// offline are kept on the device and sent later (shotlist/store.ts); other changes need a connection.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  addDays, dayMinutes, fileType, fmtAhead, fmtDate, itemAt, lightProperty, localDate, matchesSearch, minutesNow, newBlockId, newProgression, nextListDate, parseClock, planDay, planEntries,
  rowKey, shotCover, shotFacts, shotId, shotLight, shotRows, slotProblem,
  type FrameValues, type Named, type Progression, type PropertyReader, type Ref, type ShotChip, type ShotListDoc, type ShotListRow,
} from "@openclapper/model";
import { canCall, putFile, type FileRec } from "../api";
import { loadLibrary, takeFile, useLibraryMap, usePresets } from "../media/library";
import { useNames, usePropertyReader } from "../media/values";
import { isOfflineMode, useOnline } from "../net";
import { Picture, useFrameIds, useSeen, type PicRef } from "../places/picture";
import { ProgressionControls, ProgressionPicture, useProgression } from "../places/progression";
import { useProject } from "../projects";
import { useBack } from "../shell/back";
import { openApp } from "../shell/nav";
import { Day, useNow } from "../shotlist/day";
import { Budgets, CrewCall, DurSheet, IdPill, LightTag, Marks, PlanLine, PlanStrip, Stepper, Summary, When, type StripItem } from "../shotlist/timing";
import { docOf, refreshForecast, saveList, shotListView, tick, useKeptForecasts, usePendingTicks } from "../shotlist/store";
import { Block, Button, DateField, Empty, FIXED, Header, Highlight, Hint, Icon, IconButton, Input, ListRow, makeStyles, num, RADIUS, ReorderList, Screen, SectionLabel, Sheet, SheetList, SheetSearch, toast, type, useTheme, type IconName } from "../ui";
import { registerApp } from "./registry";

type Defs = readonly Named[];
/** `list` with the item at `from` moved to `to`. */
const moved = <T,>(list: readonly T[], from: number, to: number): T[] => { const out = [...list], [x] = out.splice(from, 1); out.splice(to, 0, x); return out; };
const live = (files: ReadonlyMap<string, FileRec>, id: string | null | undefined) => { const x = id ? files.get(id) : undefined; return x && !x.deleted_at ? x : undefined; };
const isPos = (v: unknown): v is { lat: number; lng: number } => !!v && typeof v === "object" && typeof (v as { lat: unknown }).lat === "number" && typeof (v as { lng: unknown }).lng === "number";
/** A location's position: the value of its first position property that has one. */
const positionOf = (f: FileRec, defs: Defs) => { for (const d of defs) if (d.def.field === "position" && isPos(f.values?.[d.id])) return f.values![d.id] as { lat: number; lng: number }; return null; };
const countLabel = (d: ShotListDoc) => { const shots = shotRows(d.rows); return shots.length === 0 ? "No shots" : `${shots.filter((e) => e.done).length} of ${shots.length} done`; };

// INTERIM (#617): the tab a file of a shot's content opens in (with the file open), and the glyph of each type.
const OPENS: Record<string, { app: string; tab: string }> = {
  flow: { app: "flows", tab: "Flows" }, canvas: { app: "canvas", tab: "Canvas" }, photo: { app: "media", tab: "Media" },
  shot: { app: "shots", tab: "Shots" }, set: { app: "sets", tab: "Sets" }, location: { app: "locations", tab: "Locations" },
};
const GLYPHS: Record<string, IconName> = { photo: "image", canvas: "brush", progression: "slideshow", flow: "timeline", timeline: "film", shot: "slate", set: "home", location: "location", shotlist: "list" };
const PICTURES = ["photo", "canvas", "progression"];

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
      <Icon name="check" size={28} color={done ? c.onAccent : "transparent"} />
    </Pressable>
  );
}

function ShotListApp({ active }: { active: boolean }) {
  const s = useStyles();
  const { c } = useTheme();
  const project = useProject();
  const files = useLibraryMap();
  const read = usePropertyReader(), defs = read.defs;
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
  /** The row whose duration (a shot) or block is being set; `fresh`: a block just added. */
  const [dur, setDur] = useState<{ key: string; fresh?: boolean } | null>(null);
  const [scrollOn, setScrollOn] = useState(true);
  const [slim, setSlim] = useState(false);
  const dayH = useRef(0);
  useEffect(() => { if (active) void loadLibrary(); }, [active, project?.id]);
  useBack(open !== null ? () => setOpen(null) : null, active);

  const doc = cur?.doc ?? null;
  const location = doc ? live(files, doc.location) : undefined;
  const pos = location ? positionOf(location, defs) : null;
  const place = location ? { name: read.label(location), position: pos } : null;
  useEffect(() => { if (active && cur && pos) void refreshForecast(cur.f.id, pos, cur.doc.date); }, [active, cur?.f.id, cur?.doc.date, pos?.lat, pos?.lng, online]);

  /** Rows, name, date, crew call or location: saved at once, needs a connection. */
  const change = async (next: ShotListDoc, name?: string) => {
    if (!cur) return;
    try { await saveList(cur.f, next, name); } catch (e) { toast(`Not saved: ${(e as Error).message}`, "danger"); }
  };
  const setRows = (rows: ShotListRow[]) => doc && void change({ ...doc, rows });
  const patch = (key: string, c: { minutes?: number | null; name?: string }) => doc && setRows(doc.rows.map((r) => (rowKey(r) === key ? ({ ...r, ...c } as ShotListRow) : r)));
  const newBlock = (): ShotListRow => ({ kind: "block", id: newBlockId(), name: "Pause", minutes: 15, done: false });
  const addBlock = () => { if (!doc) return; const b = newBlock(); setRows([...doc.rows, b]); setDur({ key: rowKey(b), fresh: true }); };
  const make = async (name: string, date: string, loc: string | null, call: string | null) => {
    if (!project || !canCall()) { toast("A new shot list needs a connection", "danger"); return; }
    try {
      const id = randomUUID();
      takeFile(await putFile(id, { type: "shotlist", project_id: project.id, ...(name ? { name } : {}), body: { date, ...(call ? { call } : {}) }, refs: loc ? [{ kind: "target", to: loc }] : [] }));
      setChosen(id);
    } catch (e) { toast(`Not made: ${(e as Error).message}`, "danger"); }
  };
  const waiting = cur ? Object.keys(pending[cur.f.id] ?? {}).length : 0;

  // The plan: the rows from the crew call (or, on the list's own day, what is left from now) in their light.
  const sun = useMemo(() => (doc && pos ? dayMinutes(doc.date, pos.lat, pos.lng) : null), [doc?.date, pos?.lat, pos?.lng]);
  const lightOf = (shot: string) => shotLight(live(files, shot), read);
  const callMin = doc?.call ? parseClock(doc.call) : null;
  const nowMin = doc && doc.date === today ? minutesNow(now) : null;
  const p = doc && sun ? planDay(planEntries(doc.rows, lightOf), sun, callMin, nowMin) : null;
  let n = 0;
  /** Per row: its running number among the shots, and its ID (null: none, the number is shown). */
  const names = (doc?.rows ?? []).map((r) => (r.kind === "shot" ? { no: ++n, id: shotId(live(files, r.shot), read) } : { no: 0, id: null }));
  const pillOf = (i: number) => names[i].id?.text ?? `#${names[i].no}`;
  const noLight = !lightProperty(defs);
  const planHead = p && sun && doc ? {
    from: p.from, wrap: p.wrap, mark: nowMin == null && callMin != null,
    band: (at: (m: number) => number, slim: boolean) => <PlanStrip at={at} slim={slim} call={nowMin == null ? callMin : null} items={doc.rows.flatMap((r, i): StripItem[] => {
      const sl = p.slots[i];
      return sl ? [{ key: rowKey(r), start: sl.start, end: sl.end, label: pillOf(i), block: r.kind === "block", light: r.kind === "shot" ? lightOf(r.shot) : null, out: sl.state !== "ok" }] : [];
    })} />,
    after: <><Budgets p={p} sun={sun} portrait={portrait} /><Summary p={p} call={callMin} live={nowMin != null} noLight={noLight} /></>,
    slimAfter: <Summary p={p} call={callMin} live={nowMin != null} problems />,
  } : undefined;

  const header = cur && doc
    ? <Header title={`${fmtDate(doc.date, today)} · ${cur.f.name}`}
        sub={`${place?.name ?? "No location"} · crew call ${doc.call ?? "not set"} · ${countLabel(doc)}${waiting ? ` · ${waiting} ${waiting === 1 ? "tick" : "ticks"} not sent yet` : ""}${online ? "" : " · offline: as last loaded, ticks are kept"}`}
        actions={[
          { icon: "calendar-event", label: "Shot lists", onPress: () => setSheet("lists") },
          { icon: view === "list" ? "rows" : "list", label: view === "list" ? "Show as cards" : "Show as a list", onPress: () => shotListView.set(view === "list" ? "cards" : "list") },
          online && { icon: "edit", label: "Name, date, crew call and location", onPress: () => setSheet("edit") },
          online && { icon: "hourglass", label: "Add a block", onPress: addBlock },
          online && { icon: "plus", label: "Add shots", onPress: () => setSheet("add") },
        ]} />
    : <Header title="Shot list" sub={project?.name} actions={[online && { icon: "plus", label: "New shot list", onPress: () => setSheet("new") }]} />;

  const before = (i: number) => { for (let k = i - 1; k >= 0; k--) if (p?.slots[k]) return p.slots[k]!.start; return (p?.from ?? 0) - 1; };
  const firstPlanned = p ? p.slots.findIndex((x) => x) : -1;

  const row = (i: number, grip: ReactNode, lifted: boolean) => {
    const r = doc!.rows[i], key = rowKey(r), sl = p?.slots[i];
    const tickIt = () => tick(cur!.f.id, key, !r.done);
    const more = online && <IconButton plain icon="more-vertical" label="More" onPress={() => setMenu(i)} />;
    const when = (out?: boolean) => <When slot={sl} minutes={r.minutes} out={out} live={nowMin != null} onPress={() => setDur({ key })} />;
    const marks = sl && sun ? <Marks first={i === firstPlanned && nowMin == null} call={callMin} sun={sun} after={before(i)} slot={sl} light={r.kind === "shot" ? lightOf(r.shot) : undefined} /> : null;
    if (r.kind === "block") {
      return (
        <View>
          {marks}
          <Pressable onPress={() => setDur({ key })} style={[s.row, s.block, view === "cards" && s.blockCard, lifted && view !== "cards" && s.lifted]} accessibilityRole="button" accessibilityLabel={`Block: ${r.name}`}>
            {grip ?? <View style={{ width: 16 }} />}
            <View style={s.noCol} />
            <View style={[s.blockTile, r.done && { opacity: 0.5 }]}><Icon name="hourglass" size={24} /></View>
            <View style={s.main}>
              <Text style={[s.blockName, r.done && s.dim]} numberOfLines={1}>{r.name || "Block"}</Text>
              <Text style={s.set} numberOfLines={1}>Block · no light</Text>
            </View>
            {when()}{more}
            <Tick done={r.done} onPress={tickIt} />
            {view === "cards" && <View pointerEvents="none" style={[s.cardEdge, { borderStyle: "dashed" }, lifted && { borderColor: c.accent }]} />}
          </Pressable>
        </View>
      );
    }
    const shot = live(files, r.shot), facts = shotFacts(shot, read);
    const name = shot ? read.label(shot) : "A shot that is gone", own = shot && read.ownName(shot);
    const light = lightOf(r.shot), prob = sl ? slotProblem(light, sl) : null;
    const sub = prob
      ? <View style={s.prob}><Icon name="warning" size={16} color={c.danger} /><Text style={s.probText} numberOfLines={1}>{prob}</Text></View>
      : <Text style={s.set} numberOfLines={1}>{own && `${own} · `}{facts.set ?? (shot ? "No set" : "")}</Text>;
    const tag = !noLight && <LightTag light={light} />;
    const pill = <View style={s.noCol}><IdPill id={names[i].id} no={names[i].no} done={r.done} /></View>;
    if (view === "cards") {
      // The card's width: the list's padding off (its outline is drawn over it).
      const w = width - 32 - (portrait ? 0 : 88);
      return (
        <View>
          {marks}
          <Pressable onPress={() => setOpen(i)} style={[s.card, r.done && s.done, prob && { backgroundColor: c.dangerTint }]} accessibilityRole="button" accessibilityLabel={name}>
            <View style={s.cardPic}>
              <Thumb shot={shot} files={files} w={w} h={Math.round(w / 3)} />
              {tag && <View style={s.cardLight}>{tag}</View>}
            </View>
            <View style={s.cardBar}>
              {grip ?? <View style={{ width: 8 }} />}
              {pill}
              <View style={s.main}>
                <Text style={[s.name, r.done && s.dim]} numberOfLines={1}>{name}</Text>
                {sub}
                <Chips chips={facts.chips} wrap />
              </View>
              {when(!!prob)}{more}
              <Tick done={r.done} onPress={tickIt} />
            </View>
            {/* The outline is drawn last, over the picture and the bar: drawn by the card itself, Android lost its bottom edge. */}
            <View pointerEvents="none" style={[s.cardEdge, prob && { borderColor: c.danger }, lifted && { borderColor: c.accent }]} />
          </Pressable>
        </View>
      );
    }
    return (
      <View>
        {marks}
        <Pressable onPress={() => setOpen(i)} style={[s.row, { height: portrait ? 112 : 84 }, lifted && s.lifted, prob && s.rowOut]} accessibilityRole="button" accessibilityLabel={name}>
          {prob && <View pointerEvents="none" style={s.outBar} />}
          {grip ?? <View style={{ width: 16 }} />}
          {pill}
          <View style={r.done && { opacity: 0.5 }}><Thumb shot={shot} files={files} w={104} h={58} /></View>
          <View style={s.main}>
            <Text style={[s.name, r.done && s.dim]} numberOfLines={1}>{name}</Text>
            {sub}
            {portrait && <View style={[{ flexDirection: "row", gap: 6, alignItems: "center", overflow: "hidden" }, r.done && { opacity: 0.5 }]}>{tag}<Chips chips={facts.chips} /></View>}
          </View>
          {!portrait && <View style={[{ maxWidth: "34%", flexDirection: "row", gap: 6, alignItems: "center", overflow: "hidden" }, r.done && { opacity: 0.5 }]}>{tag}<Chips chips={facts.chips} /></View>}
          {when(!!prob)}{more}
          <Tick done={r.done} onPress={tickIt} />
        </Pressable>
      </View>
    );
  };

  const durRow = dur && doc ? doc.rows.find((r) => rowKey(r) === dur.key) : undefined;
  const durIndex = durRow && doc ? doc.rows.indexOf(durRow) : -1;
  const menuRow = menu !== null && doc ? doc.rows[menu] : undefined;
  return (
    <Screen scroll={false} header={header}>
      {!cur || !doc ? (
        <Empty icon="list" title={lists.length ? "Loading" : "No shot list yet"} body="One shooting day: its shots in order, with the day's light and forecast.">
          {online && <Button icon="plus" label="New shot list" onPress={() => setSheet("new")} />}
        </Empty>
      ) : (
        <View style={{ flex: 1 }}>
          <ScrollView scrollEnabled={scrollOn} contentContainerStyle={{ paddingBottom: 32 }} scrollEventThrottle={32}
            onScroll={(e) => { const y = e.nativeEvent.contentOffset.y; const on = dayH.current > 0 && y > dayH.current - 40; if (on !== slim) setSlim(on); }}>
            <View onLayout={(e) => { dayH.current = e.nativeEvent.layout.height; }}>
              <Day date={doc.date} place={place} now={now} forecast={kept[cur.f.id] ?? null} offline={!online} portrait={portrait} plan={planHead} onChoosePlace={online ? () => setSheet("edit") : undefined} />
            </View>
            {doc.rows.length ? (
              <View style={view === "cards" ? { padding: 16 } : null}>
                <ReorderList items={doc.rows} keyOf={rowKey} gap={view === "cards" ? 12 : 0} enabled={online} onDragging={(on) => setScrollOn(!on)}
                  onMove={(from, to) => setRows(moved(doc.rows, from, to))} render={(_r, i, grip, lifted) => row(i, grip, lifted)} />
              </View>
            ) : (
              <Empty icon="film" title="No shots in this list" body="Add the shots of this day, then drag them into the order they are shot.">
                {online && <Button icon="plus" label="Add shots" onPress={() => setSheet("add")} />}
              </Empty>
            )}
          </ScrollView>
          {slim && <View style={s.sticky}><Day slim date={doc.date} place={place} now={now} forecast={null} offline={!online} portrait={portrait} plan={planHead} /></View>}
        </View>
      )}
      {sheet === "lists" && <ListsSheet lists={lists} cur={cur?.f.id ?? null} today={today} online={online} files={files} onPick={(id) => { setChosen(id); setSheet(null); }} onNew={() => setSheet("new")} onClose={() => setSheet(null)} />}
      {sheet === "edit" && cur && doc && <EditSheet title="Name, date, crew call and location" name={cur.f.name} doc={doc} files={files} defs={defs} done="Done" onClose={() => setSheet(null)}
        onDone={(name, date, loc, call) => { setSheet(null); void change({ ...doc, date, location: loc, call }, name && name !== cur.f.name ? name : undefined); }} />}
      {sheet === "new" && <EditSheet title="New shot list" name="" doc={{ date: today, notes: "", call: null, location: doc?.location ?? null, rows: [] }} files={files} defs={defs} done="Create" onClose={() => setSheet(null)}
        onDone={(name, date, loc, call) => { setSheet(null); void make(name, date, loc, call); }} />}
      {sheet === "add" && doc && <AddSheet doc={doc} files={files} read={read} onClose={() => setSheet(null)}
        onAdd={(ids) => { setSheet(null); setRows([...doc.rows, ...ids.map((shot): ShotListRow => ({ kind: "shot", shot, done: false, minutes: null }))]); }} />}
      {menu !== null && doc && menuRow && (
        <Sheet visible title={menuRow.kind === "block" ? `Block: ${menuRow.name}` : (live(files, menuRow.shot) ? read.label(live(files, menuRow.shot)!) : "A shot that is gone")} onClose={() => setMenu(null)} doneLabel={null}>
          <SheetList>
            {menuRow.kind === "shot" && live(files, menuRow.shot) && <ListRow icon="slate" title="Open the shot" onPress={() => { const i = menu; setMenu(null); setOpen(i); }} />}
            <ListRow icon="hourglass" title={menuRow.kind === "shot" ? "How long it takes" : "Name and duration"} onPress={() => { setMenu(null); setDur({ key: rowKey(menuRow) }); }} />
            <ListRow icon="hourglass" title="Add a block after this" trailing={null} onPress={() => { const i = menu, b = newBlock(); setMenu(null); setRows([...doc.rows.slice(0, i + 1), b, ...doc.rows.slice(i + 1)]); setDur({ key: rowKey(b) }); }} />
            {menu > 0 && <ListRow icon="arrow-up" title="Move to the top" trailing={null} onPress={() => { const i = menu; setMenu(null); setRows(moved(doc.rows, i, 0)); }} />}
            <ListRow icon="close" title={menuRow.kind === "block" ? "Delete the block" : "Remove from the list"} trailing={null} onPress={() => { const i = menu; setMenu(null); setRows(doc.rows.filter((_, k) => k !== i)); }} />
          </SheetList>
        </Sheet>
      )}
      {durRow && cur && doc && (
        <DurSheet row={durRow} fresh={dur?.fresh} online={online} onClose={() => setDur(null)}
          title={durRow.kind === "block" ? (dur?.fresh ? "New block" : "Block") : `How long does ${live(files, durRow.shot) ? read.label(live(files, durRow.shot)!) : "this shot"} take?`}
          planLine={<PlanLine row={durRow} slot={p?.slots[durIndex]} light={durRow.kind === "shot" ? lightOf(durRow.shot) : null} sun={sun} live={nowMin != null} />}
          onPatch={(ch) => patch(rowKey(durRow), ch)} onTick={() => tick(cur.f.id, rowKey(durRow), !durRow.done)} onRemove={() => setRows(doc.rows.filter((r) => r !== durRow))} />
      )}
      {open !== null && cur && doc && doc.rows[open]?.kind === "shot" && (
        <ShotSheet listId={cur.f.id} doc={doc} index={open} files={files} read={read} portrait={portrait} names={names} online={online}
          planLine={<PlanLine row={doc.rows[open]} slot={p?.slots[open]} light={lightOf((doc.rows[open] as { shot: string }).shot)} sun={sun} live={nowMin != null} />}
          onMinutes={(m) => patch(rowKey(doc.rows[open]), { minutes: m })} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </Screen>
  );
}

/** The project's lists: coming days first, the next one marked; past days after them. */
function ListsSheet({ lists, cur, today, online, files, onPick, onNew, onClose }: { lists: { f: FileRec; doc: ShotListDoc }[]; cur: string | null; today: string; online: boolean; files: ReadonlyMap<string, FileRec>; onPick: (id: string) => void; onNew: () => void; onClose: () => void }) {
  const next = nextListDate(lists.map((l) => ({ ...l, date: l.doc.date })), today), names = useNames();
  const row = (l: { f: FileRec; doc: ShotListDoc }) => (
    <ListRow key={l.f.id} icon="calendar-event" selected={l.f.id === cur} title={`${fmtDate(l.doc.date, today)} · ${l.f.name}${l.f.id === next?.f.id ? " · next" : ""}`}
      meta={`${fmtAhead(l.doc.date, today)} · ${live(files, l.doc.location) ? names.label(live(files, l.doc.location)!) : "No location"} · ${countLabel(l.doc)}`} trailing={null} onPress={() => onPick(l.f.id)} />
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

/** Name, date, crew call and location of a list, or a new one. The date from the calendar, with a day back and forth. */
function EditSheet({ title, name: name0, doc, files, defs, done, onDone, onClose }: { title: string; name: string; doc: ShotListDoc; files: ReadonlyMap<string, FileRec>; defs: Defs; done: string; onDone: (name: string, date: string, location: string | null, call: string | null) => void; onClose: () => void }) {
  const s = useStyles(), names = useNames();
  const today = localDate();
  const [name, setName] = useState(name0);
  const [date, setDate] = useState(doc.date);
  const [loc, setLoc] = useState<string | null>(doc.location);
  const [call, setCall] = useState<string | null>(doc.call);
  const where = loc ? live(files, loc) : undefined, pos = where ? positionOf(where, defs) : null;
  const sun = useMemo(() => (pos ? dayMinutes(date, pos.lat, pos.lng) : null), [date, pos?.lat, pos?.lng]);
  const locations = [...files.values()].filter((f) => f.type === "location" && !f.deleted_at && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <Sheet visible title={title} onClose={onClose} height={0.86} keep="shotlist.edit" leadLabel="Cancel" doneLabel={done} onDone={() => onDone(name.trim().slice(0, 120), date, loc, call)}>
      <Text style={s.label}>Name</Text>
      <Input value={name} onChangeText={setName} placeholder={name0 ? undefined : "Named by the project's pattern"} maxLength={120} />
      <Text style={[s.label, { marginTop: 12 }]}>Date</Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <IconButton icon="arrow-left" label="A day earlier" onPress={() => setDate(addDays(date, -1))} />
        <DateField title="Date" value={date} onPick={(d) => { if (d) setDate(d); }} />
        <IconButton icon="arrow-right" label="A day later" onPress={() => setDate(addDays(date, 1))} />
        <Button kind="secondary" label="Today" onPress={() => setDate(today)} />
      </View>
      <Text style={s.hint}>{`${fmtDate(date, today, true)} (${fmtAhead(date, today)})`}</Text>
      <CrewCall value={call} onChange={setCall} sun={sun} />
      <Text style={[s.label, { marginTop: 12 }]}>Location</Text>
      <SheetList flushTop={false}>
        <ListRow icon="close" title="No location" selected={loc === null} trailing={null} onPress={() => setLoc(null)} />
        {locations.map((l) => <ListRow key={l.id} icon="location" title={names.label(l)} meta={positionOf(l, defs) ? names.own(l) : "No Position: no sun times and no forecast until it has one"} selected={loc === l.id} trailing={null} onPress={() => setLoc(l.id)} />)}
      </SheetList>
    </Sheet>
  );
}

/** Adding shots: the project's shots; those already in the list are shown and not offered. */
function AddSheet({ doc, files, read, onAdd, onClose }: { doc: ShotListDoc; files: ReadonlyMap<string, FileRec>; read: PropertyReader; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const have = new Set(shotRows(doc.rows).map((e) => e.shot));
  const all = [...files.values()].filter((f) => f.type === "shot" && !f.deleted_at && !f.internal_of).map((f) => ({ f, facts: shotFacts(f, read), id: shotId(f, read) }))
    .filter((x) => matchesSearch(q, [read.label(x.f), x.f.name, x.facts.set ?? "", x.id?.text ?? ""]))
    .sort((a, b) => a.f.name.localeCompare(b.f.name, undefined, { numeric: true }));
  const shots = [...all.filter((x) => !have.has(x.f.id)), ...all.filter((x) => have.has(x.f.id))];
  const n = picked.length;
  const chipText = (c: ShotChip) => ("yes" in c ? `${c.yes ? "" : "no "}${c.name}` : `${c.name} ${c.value}`);
  return (
    <Sheet visible title="Add shots" sub={n ? `${n} selected` : "Pick several"} onClose={onClose} height={0.86} keep="shotlist.add" leadLabel="Cancel" doneLabel={n === 0 ? "Add" : `Add ${n}`} onDone={() => (n ? onAdd(picked) : onClose())}>
      <SheetSearch value={q} onChangeText={setQ} placeholder="Search shots, sets and IDs" />
      <SheetList flushTop={false}>
        {!shots.length && <Block><Hint>{q ? "No shot matches." : "No shots in this project yet."}</Hint></Block>}
        {shots.map(({ f, facts, id }) => {
          const taken = have.has(f.id), own = read.ownName(f);
          return <ListRow key={f.id} icon="slate" title={read.label(f)} query={q} disabled={taken} selected={picked.includes(f.id)} trailing={null}
            meta={taken ? "In this list" : <>{own && <><Highlight text={own} query={q} /> · </>}{id && <><Highlight text={id.text} query={q} /> · </>}{facts.set ? <Highlight text={facts.set} query={q} /> : "No set"}{facts.chips.map((x) => ` · ${chipText(x)}`).join("")}</>}
            onPress={() => setPicked((p) => (p.includes(f.id) ? p.filter((x) => x !== f.id) : [...p, f.id]))} />;
        })}
      </SheetList>
    </Sheet>
  );
}

/**
 * A tap on a shot: the shot over the list, nearly the whole screen. Its pictures large, everything it holds, the
 * tick, what the plan says of it and how long it takes, and the shot before and after it in shooting order (blocks
 * passed over); "Edit in Shots" opens its form there (its light too). The tick and the duration are changed here.
 */
function ShotSheet({ listId, doc, index, files, read, portrait, names, online, planLine, onMinutes, onIndex, onClose }: {
  listId: string; doc: ShotListDoc; index: number; files: ReadonlyMap<string, FileRec>; read: PropertyReader; portrait: boolean;
  names: { no: number; id: ReturnType<typeof shotId> }[]; online: boolean; planLine: ReactNode; onMinutes: (m: number | null) => void; onIndex: (i: number) => void; onClose: () => void;
}) {
  const s = useStyles();
  const { c } = useTheme();
  const { width, height } = useWindowDimensions();
  // The sheet is drawn under the status and navigation bars (translucent): keep it clear of both.
  const ins = useSafeAreaInsets();
  const frameIds = useFrameIds(files);
  const [pic, setPic] = useState(0);
  // INTERIM (#617): the picture of a progression shown when it does not play (one of its steps).
  const [stepAt, setStepAt] = useState(0);
  const body = useRef<ScrollView>(null);
  const e = doc.rows[index] as Extract<ShotListRow, { kind: "shot" }>, shot = live(files, e.shot), facts = shotFacts(shot, read);
  /** The shot before or after this one; blocks are passed over. */
  const step = (by: 1 | -1) => { for (let k = index + by; k >= 0 && k < doc.rows.length; k += by) if (doc.rows[k].kind === "shot") return k; return null; };
  const prev = step(-1), next = step(1), count = shotRows(doc.rows).length;
  // INTERIM (#617): the shot's content in order; its photos, canvases and progressions are its pictures, the cover
  // first (the first of them). A progression is shown by its first step and plays as the big picture.
  const content = shot ? (shot.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to) : [];
  const entryPic = (id: string) => (shot ? coverRef({ ...shot, refs: [{ kind: "content", to: id, data: null }] }, files, frameIds) : null);
  const pics = content.flatMap((id) => { const x = live(files, id), c = x && PICTURES.includes(x.type) ? entryPic(id) : null; return c ? [{ id, r: c.ref, def: c.def, prog: x!.type === "progression" ? x : undefined }] : []; });
  const shown = pics[Math.min(pic, pics.length - 1)];
  const play = useProgression(shown?.prog, files, frameIds);
  const show = (k: number) => { setPic(k); setStepAt(0); };
  const go = (i: number) => { show(0); onIndex(i); };
  /** A content entry tapped: a progression plays here, another file opens in its own tab. */
  const openEntry = (x: FileRec) => {
    const k = pics.findIndex((q) => q.id === x.id);
    if (x.type === "progression") { if (k >= 0) { show(k); body.current?.scrollTo({ y: 0, animated: true }); } return; }
    const o = OPENS[x.type];
    if (!o) return;
    if (openApp(o.app, x.id)) onClose(); else toast(`${o.tab} is not a tab on this device (Settings › Tabs)`, "danger");
  };
  const own = shot && read.ownName(shot);
  const near = (i: number) => { const r = doc.rows[i]; return r?.kind === "shot" && live(files, r.shot) ? read.label(live(files, r.shot)!) : "A shot that is gone"; };
  const panelW = width - 32 - ins.left - ins.right, bodyW = portrait ? panelW - 48 : ((panelW - 72) * 3) / 5;
  const picH = Math.min(bodyW * 0.6, (height - ins.top - ins.bottom) * (portrait ? 0.38 : 0.5));
  const edit = () => { if (openApp("shots", e.shot)) onClose(); else toast("Shots is not a tab on this device (Settings › Tabs)", "danger"); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={[s.scrim, { paddingTop: 16 + ins.top, paddingBottom: 16 + ins.bottom, paddingLeft: 16 + ins.left, paddingRight: 16 + ins.right }]} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={s.panel} onPress={() => undefined}>
          <View style={s.panelHead}>
            <IdPill id={names[index].id} no={names[index].no} big />
            <View style={s.main}>
              <Text style={s.panelName} numberOfLines={1}>{shot ? read.label(shot) : "A shot that is gone"}</Text>
              <Text style={s.set} numberOfLines={1}>{own && `${own} · `}{names[index].no} of {count} · {facts.set ?? "No set"}</Text>
            </View>
            {shot && <Button kind="secondary" icon="slate" label="Edit in Shots" onPress={edit} />}
            <IconButton plain icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView ref={body} contentContainerStyle={[s.panelBody, !portrait && { flexDirection: "row" }]}>
            <View style={{ width: bodyW, gap: 8 }}>
              {shown?.prog ? <View style={[s.noPic, { width: bodyW, height: picH }]}><ProgressionPicture p={play} files={files} pick={stepAt} width={bodyW} height={picH} /></View>
                : shown ? <Thumb shot={shot} files={files} w={bodyW} h={picH} r={shown.r} def={shown.def} /> : <Thumb shot={shot} files={files} w={bodyW} h={picH / 2} />}
              {shown?.prog && <ProgressionControls p={play} title={shown.prog.name} files={files} on={stepAt} onPick={setStepAt} inset={0} />}
              {pics.length > 1 && (
                <ScrollView horizontal style={s.strip} contentContainerStyle={{ gap: 8 }}>
                  {pics.map((p, k) => (
                    <Pressable key={p.id} onPress={() => show(k)} accessibilityLabel={`Picture ${k + 1}${p.prog ? `, progression ${p.prog.name}` : ""}`} style={[s.stripItem, k === pic && { borderColor: c.accent }]}>
                      <Thumb shot={shot} files={files} w={104} h={58} r={p.r} def={p.def} />
                      {p.prog && <View style={s.stripPlay}><Icon name="play" size={16} color={FIXED.white} /></View>}
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </View>
            <View style={{ flex: 1, gap: 16, minWidth: 0 }}>
              {planLine}
              <View style={s.takes}><Text style={s.factName}>Takes</Text>{online ? <Stepper value={e.minutes} onSet={onMinutes} /> : <Text style={s.factValue}>{e.minutes == null ? "Not set" : `${e.minutes} min`}</Text>}</View>
              <View style={s.facts}>
                <View style={s.fact}><Text style={s.factName}>Set</Text><Text style={s.factValue}>{facts.set ?? "–"}</Text></View>
                {facts.all.map((x) => <View key={x.name} style={s.fact}><Text style={s.factName}>{x.name}</Text><Text style={s.factValue}>{x.text}</Text></View>)}
              </View>
              {facts.notes.map((x) => <View key={x.name} style={s.note}><Text style={s.factName}>{x.name}</Text><Text style={s.noteText}>{x.text}</Text></View>)}
              {content.length > 0 && (
                <View>
                  <Text style={s.factName}>Content · {content.length}</Text>
                  {content.map((id, k) => <ContentRow key={id + k} id={id} files={files} shot={shot} entryPic={entryPic} on={!!shown?.prog && shown.id === id} onPress={openEntry} />)}
                </View>
              )}
            </View>
          </ScrollView>
          <View style={s.panelFoot}>
            <Button kind="secondary" icon="arrow-left" label={prev == null ? "First shot" : near(prev)} disabled={prev == null} onPress={() => prev != null && go(prev)} style={{ flex: 1 }} />
            <Button kind={e.done ? "secondary" : "primary"} icon="check" label={e.done ? "Done: undo" : "Mark as done"} onPress={() => tick(listId, e.shot, !e.done)} style={{ flex: 1 }} />
            <Button kind="secondary" icon="arrow-right" label={next == null ? "Last shot" : near(next)} disabled={next == null} onPress={() => next != null && go(next)} style={{ flex: 1 }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/**
 * INTERIM (#617): one entry of the shot's content in its sheet: its picture or glyph, name and type. A tap opens it in
 * its own tab (a progression plays in the sheet); a type no tab here opens, or a file that is gone, is only listed.
 */
function ContentRow({ id, files, shot, entryPic, on, onPress }: { id: string; files: ReadonlyMap<string, FileRec>; shot: FileRec | undefined; entryPic: (id: string) => { ref: PicRef; def: FrameValues | null } | null; on: boolean; onPress: (x: FileRec) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  const x = live(files, id), names = useNames(), name = x ? names.label(x) : "A file that is gone";
  const pic = x && PICTURES.includes(x.type) ? entryPic(id) : null;
  const opens = !!x && (x.type === "progression" ? !!pic : !!OPENS[x.type]);
  const label = x ? fileType(x.type)?.label ?? x.type : null;
  const meta = !x ? "Gone: deleted, or not kept on this device" : x.type === "progression" ? (on ? "Progression · in the picture" : "Progression · plays in the picture") : OPENS[x.type] ? `${label} · opens in ${OPENS[x.type].tab}` : `${label} · opened in the Studio`;
  return (
    <Pressable onPress={() => x && onPress(x)} disabled={!opens} accessibilityRole="button" accessibilityLabel={`${name}, ${meta}`}
      style={({ pressed }) => [s.entry, on && s.entryOn, pressed && { backgroundColor: c.surfaceSunken }]}>
      {pic ? <Thumb shot={shot} files={files} w={64} h={48} r={pic.ref} def={pic.def} />
        : <View style={s.entryGlyph}><Icon name={x ? GLYPHS[x.type] ?? "file" : "alert"} color={x ? c.text : c.textDim} /></View>}
      <View style={s.main}>
        <Text style={[s.entryName, !x && { color: c.textDim }]} numberOfLines={1}>{name}</Text>
        <Text style={s.set} numberOfLines={1}>{x ? names.line(x, meta) : meta}</Text>
      </View>
      {opens && <Icon name={x!.type === "progression" ? "play" : "chevron-right"} color={c.textDim} />}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  noPic: { alignItems: "center", justifyContent: "center", backgroundColor: FIXED.photoBg, borderRadius: RADIUS.xs, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingRight: 14, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  lifted: { borderWidth: 2, borderColor: c.accent, borderRadius: RADIUS.sm },
  // No overflow: "hidden" here: with it, the tablet drew the cards empty (seen on Android; cause not pinned down).
  card: { borderRadius: RADIUS.md, backgroundColor: c.surface },
  cardEdge: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: RADIUS.md, borderWidth: 2, borderColor: c.border },
  // The picture takes the card's top corners (the card itself does not clip).
  cardPic: { overflow: "hidden", borderTopLeftRadius: RADIUS.md, borderTopRightRadius: RADIUS.md },
  cardLight: { position: "absolute", top: 10, left: 10, backgroundColor: c.surface, borderRadius: RADIUS.pill },
  rowOut: { backgroundColor: c.dangerTint },
  // A stripe of its own, so the row's columns do not shift.
  outBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4, backgroundColor: c.danger },
  // A block: no picture, no ID; a dashed tile where the picture would be.
  block: { height: 72, backgroundColor: c.surfaceSunken },
  blockCard: { borderRadius: RADIUS.md, borderBottomWidth: 0 },
  blockTile: { width: 104, height: 44, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.xs, borderWidth: 2, borderStyle: "dashed", borderColor: c.border },
  blockName: { ...type("title", "bold"), fontStyle: "italic", color: c.text },
  /** The ID's column: fixed, so the times line up. */
  noCol: { width: 84, alignItems: "center" },
  prob: { flexDirection: "row", alignItems: "center", gap: 4 },
  probText: { ...type("small", "bold"), color: c.text, flexShrink: 1 },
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
  tickOn: { borderColor: c.accent, backgroundColor: c.accent },
  sticky: { position: "absolute", top: 0, left: 0, right: 0, elevation: 4 },
  label: { ...type("small", "semibold"), color: c.textDim, marginBottom: 6 },
  hint: { ...type("small"), color: c.textDim, marginTop: 4 },
  scrim: { flex: 1, padding: 16, backgroundColor: c.scrim },
  panel: { flex: 1, overflow: "hidden", borderRadius: RADIUS.lg, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  panelHead: { flexDirection: "row", alignItems: "center", gap: 14, paddingLeft: 20, paddingRight: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  takes: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: c.borderSubtle },
  panelName: { ...type("heading", "bold"), color: c.text },
  panelBody: { gap: 24, padding: 24 },
  // A scroll view grows by default: next to a longer facts column (landscape) the strip grew tall.
  strip: { flexGrow: 0 },
  stripItem: { padding: 2, borderWidth: 3, borderColor: "transparent", borderRadius: RADIUS.sm },
  // INTERIM (#617): a progression in the strip, marked as one that plays.
  stripPlay: { position: "absolute", right: 6, bottom: 6, width: 26, height: 26, borderRadius: RADIUS.pill, alignItems: "center", justifyContent: "center", backgroundColor: FIXED.mask },
  // INTERIM (#617): an entry of the content list in the shot sheet.
  entry: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 6, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: c.borderSubtle },
  entryOn: { backgroundColor: c.accentTint },
  entryGlyph: { width: 64, height: 48, alignItems: "center", justifyContent: "center", borderRadius: RADIUS.xs, backgroundColor: c.surfaceSunken },
  entryName: { ...type("body", "semibold"), color: c.text },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  fact: { minWidth: 150, gap: 2 },
  factName: { ...type("small"), color: c.textDim },
  factValue: { ...type("title", "bold"), color: c.text },
  note: { gap: 4, paddingLeft: 14, borderLeftWidth: 3, borderLeftColor: c.border },
  noteText: { ...type("body"), color: c.text },
  panelFoot: { flexDirection: "row", gap: 8, padding: 12, borderTopWidth: 2, borderTopColor: c.border },
}));

registerApp({ id: "shotlist", label: "Shot list", icon: "list", needsProject: true, Screen: ShotListApp });
