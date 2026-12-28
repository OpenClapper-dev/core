// One shot list on the phone and the tablet (docs/features/shot-list.md, "Phone and tablet"): the day's head, the filter,
// the rows or cards in shooting order, and what is done with them. Reads offline from the cached library, and marking works
// offline (store.ts); every other change needs a connection. A phone's rows are put in order in a mode of its own
// (Arrange), a tablet's have the grip and the menu in the row.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { randomUUID } from "expo-crypto";
import {
  addDays, crossed, dayMinutes, FILTER_LABELS, fmtDate, LIST_FILTERS, lightProperty, localDate, minutesNow, newBlockRow, newShotRow, openingFilter, parseClock, planDay, planEntries, clockOf, isHeadingRow,
  rowKey, rowsShown, shotFacts, shotId, shotLight, shotListBody, shotListRefs, shotRows, slotProblem, stateCounts, type ListFilter, type ShotListDoc, type ShotListRow, type ShotState,
} from "@openclapper/model";
import { putFile, type FileRec } from "../api";
import { takeFile, useLibraryMap } from "../media/library";
import { usePropertyReader } from "../media/values";
import { isOfflineMode, useOnline } from "../net";
import { positionOf } from "../places/position";
import { useBack } from "../shell/back";
import { Button, Empty, Header, Icon, ListRow, makeStyles, num, RADIUS, ReorderList, Screen, Sheet, SheetList, toast, type, useDragScroll, useTheme } from "../ui";
import { AddShots } from "./AddShots";
import { Day, useNow } from "./day";
import { EditSheet } from "./EditSheet";
import { BlockItem, live, ShotCard, ShotItem, type RowLook, type ShotLook } from "./rows";
import { ShotSheet } from "./ShotSheet";
import { dayOpen, docOf, keepFilter, mark, refreshForecast, saveList, setMinutes, shotListView, useKeptFilters, useKeptForecasts, usePendingMarks, useWaitingMarks } from "./store";
import { Budgets, DurSheet, Marks, PlanLine, PlanStrip, span, Summary, type StripItem } from "./timing";

/** `list` with the item at `from` moved to `to`. */
const moved = <T,>(list: readonly T[], from: number, to: number): T[] => { const out = [...list], [x] = out.splice(from, 1); out.splice(to, 0, x); return out; };

export function ListScreen({ f, active, back, onOpened }: { f: FileRec; active: boolean; back?: () => void; /** Another list to show: the copy for the day after. */ onOpened: (id: string) => void }) {
  const s = useStyles();
  const files = useLibraryMap(), read = usePropertyReader(), defs = read.defs;
  const online = useOnline() && !isOfflineMode();
  const pending = usePendingMarks(), waiting = useWaitingMarks(f.id, online), unsent = Object.keys(waiting).length;
  const doc = docOf(f, pending), rows = doc.rows;
  const { width, height } = useWindowDimensions(), portrait = height > width, wide = Math.min(width, height) >= 600;
  const now = useNow(active), today = localDate(now);
  const view = shotListView.use(), kept = useKeptForecasts(), filters = useKeptFilters();
  const filter = openingFilter(doc.date, today, filters[f.id]), n = stateCounts(rows);
  const open = dayOpen.use() ?? wide;
  const [arranging, setArranging] = useState(false), arrange = arranging && online && !wide;
  const drag = useDragScroll();
  const [sheet, setSheet] = useState<"menu" | "edit" | "add" | null>(null);
  /** The row whose menu, whose duration (or block), and the shot whose sheet is open, by key. */
  const [menu, setMenu] = useState<string | null>(null), [dur, setDur] = useState<string | null>(null), [shotOpen, setShotOpen] = useState<string | null>(null);
  useBack(arrange ? () => setArranging(false) : back, active);

  // ---- The day: the rows in their light, from the crew call, or on the list's own day what is left from now.
  const location = live(files, doc.location), pos = location ? positionOf(location, defs) : null;
  const place = location ? { name: read.label(location), position: pos } : null;
  useEffect(() => { if (active && pos) void refreshForecast(f.id, pos, doc.date); }, [active, f.id, doc.date, pos?.lat, pos?.lng, online]);
  const sun = useMemo(() => (pos ? dayMinutes(doc.date, pos.lat, pos.lng) : null), [doc.date, pos?.lat, pos?.lng]);
  const lightOf = (shot: string) => shotLight(live(files, shot), read), lit = !!lightProperty(defs);
  const callMin = doc.call ? parseClock(doc.call) : null, nowMin = doc.date === today ? minutesNow(now) : null;
  const p = sun ? planDay(planEntries(rows, lightOf), sun, callMin, nowMin) : null;
  const at = new Map(rows.map((r, i) => [rowKey(r), i]));
  const slotOf = (key: string) => p?.slots[at.get(key)!] ?? null;
  const numbers = new Map(shotRows(rows).map((r, i) => [r.shot, i + 1]));
  const nameOf = (shot: string) => ({ no: numbers.get(shot) ?? 0, id: shotId(live(files, shot), read) });
  /** What a row is called in one word: a shot's ID or number, a block's name. */
  const short = (r: ShotListRow) => (r.kind === "block" ? r.name || "Block" : nameOf(r.shot).id?.text ?? `#${nameOf(r.shot).no}`);
  const called = (r: ShotListRow) => { if (r.kind === "block") return r.name || "Block"; const x = live(files, r.shot); return x ? read.label(x) : "A shot that is gone"; };

  // ---- Changes: a mark is kept on the device and sent from there, anything else needs a connection.
  const failed = (e: unknown) => toast(`Not saved: ${(e as Error).message}`, "danger");
  const change = (next: Partial<ShotListDoc>, name?: string) => saveList(f, { ...doc, ...next }, name).catch(failed);
  const setState = (r: ShotListRow, to: ShotState, say: boolean) => {
    const key = rowKey(r), was = r.state;
    mark(f.id, key, to);
    // Under a filter the row is gone from sight at once: the toast is the way back.
    if (say) toast(to === "left" ? `${short(r)} is left again` : `${short(r)} ${to}`, "ok", { label: "Undo", run: () => mark(f.id, key, was) });
  };
  const addBlock = (after?: string) => {
    const b = newBlockRow(), i = after === undefined ? rows.length : at.get(after)! + 1;
    void change({ rows: [...rows.slice(0, i), b, ...rows.slice(i)] }).then(() => setDur(rowKey(b)));
  };
  const addShots = (ids: string[]) => {
    setSheet(null);
    void change({ rows: [...rows, ...ids.map(newShotRow)] });
    if (filter !== "all" && filter !== "left") keepFilter(f.id, "all");
  };
  const duplicate = async () => {
    const id = randomUUID(), fresh = { ...doc, date: addDays(doc.date, 1), rows: rows.map((r) => ({ ...r, state: "left" as const })) };
    try {
      takeFile(await putFile(id, { type: "shotlist", project_id: f.project_id!, name: `${f.name} copy`.slice(0, 120), container: f.container, body: shotListBody(fresh) as unknown as Record<string, unknown>, refs: shotListRefs(fresh) }));
      toast("Duplicated for the day after"); onOpened(id);
    } catch (e) { toast(`Not duplicated: ${(e as Error).message}`, "danger"); }
  };

  // ---- The rows and cards.
  const shown = arrange ? rows : rowsShown(rows, filter), first = p ? rows.find((r, i) => p.slots[i] && !isHeadingRow(r)) : undefined;
  const lines = (r: ShotListRow) => {
    const key = rowKey(r), slot = slotOf(key);
    if (!slot || !sun || !p || arrange) return null;
    let after = p.from - 1;
    for (let k = at.get(key)! - 1; k >= 0; k--) if (p.slots[k]) { after = p.slots[k]!.start; break; }
    const any = r === first || crossed(sun, after, slot.start).length > 0 || slot.wait > 0;
    return any && <Marks now={r === first ? nowMin : null} call={r === first && nowMin == null ? callMin : null} sun={sun} after={after} slot={slot} light={r.kind === "shot" ? lightOf(r.shot) : undefined} />;
  };
  const look = (r: ShotListRow, grip: ReactNode, lifted: boolean): RowLook => {
    const key = rowKey(r);
    return {
      wide, slot: slotOf(key), pending: key in waiting, arrange, grip, lifted,
      onMark: () => setState(r, r.state === "left" ? "done" : "left", true),
      onOpen: () => { if (r.kind === "shot") setShotOpen(r.shot); else setDur(key); },
      onMenu: online ? () => setMenu(key) : undefined, onMinutes: online ? () => setDur(key) : undefined,
    };
  };
  const shotLook = (r: Extract<ShotListRow, { kind: "shot" }>): ShotLook => {
    const shot = live(files, r.shot), slot = slotOf(r.shot), light = lightOf(r.shot);
    return { r, shot, files, name: called(r), own: shot ? read.ownName(shot) : null, ...nameOf(r.shot), facts: shotFacts(shot, read, (id) => files.get(id)), light, lit, problem: r.state === "left" && slot ? slotProblem(light, slot) : null };
  };
  const item = (r: ShotListRow, grip: ReactNode, lifted: boolean) => <View>{lines(r)}{r.kind === "shot" ? <ShotItem {...shotLook(r)} {...look(r, grip, lifted)} /> : <BlockItem r={r} {...look(r, grip, lifted)} />}</View>;
  // The room beside the tab bar, which stands at the side when the device is held in landscape.
  const [room, setRoom] = useState(width), cols = wide ? 2 : room > 700 ? 2 : 1, cardW = Math.floor((room - 24 - (cols - 1) * 12) / cols);
  const cards = () => (
    <View style={s.cards}>
      {shown.map((r) => (r.kind === "shot" ? <ShotCard key={r.shot} {...shotLook(r)} {...look(r, null, false)} width={cardW} />
        : <View key={rowKey(r)} style={[s.blockCard, { width: isHeadingRow(r) ? "100%" : cardW }, isHeadingRow(r) && { borderColor: "transparent" }]}><BlockItem r={r} {...look(r, null, false)} wide={false} /></View>))}
    </View>
  );
  const list = view === "cards" && !arrange ? cards()
    : <ReorderList items={shown} keyOf={rowKey} enabled={online && (arrange || (wide && filter === "all"))} scroll={drag} onMove={(from, to) => void change({ rows: moved(rows, from, to) })} render={(r, _i, grip, lifted) => item(r, grip, lifted)} />;
  const empty = !rows.length
    ? <Empty icon="slate" title="No shots in this list" body={online ? "Add the shots of this day, then put them in the order they are shot." : "Adding shots needs a connection."}>{online && <Button icon="plus" label="Add shots" onPress={() => setSheet("add")} />}</Empty>
    : <Empty icon={filter === "skipped" ? "skip-forward" : "check"} title={filter === "left" ? "Nothing left" : filter === "done" ? "Nothing done yet" : "Nothing skipped"} body={filter === "left" ? `${n.done} done · ${n.skipped} skipped` : undefined}><Button kind="secondary" label="Show all" onPress={() => keepFilter(f.id, "all")} /></Empty>;

  // ---- The head and the filter: folded, the head stands above the rows with the filter; whole, it scrolls away and the filter stays.
  const day = (
    <Day date={doc.date} place={place} now={now} forecast={kept[f.id] ?? null} offline={!online} portrait={portrait} open={open} onToggle={() => dayOpen.set(!open)} cols={!wide && portrait ? 2 : portrait ? 3 : 6} onChoosePlace={online ? () => setSheet("edit") : undefined}
      plan={p && sun ? {
        from: p.from, wrap: p.wrap, mark: nowMin == null && callMin != null, line: `${span(p.total)}, wrap ${clockOf(p.wrap)}`,
        band: (to, slim) => <PlanStrip at={to} slim={slim} labels={wide} call={nowMin == null ? callMin : null} items={rows.flatMap((r, i): StripItem[] => { const x = p.slots[i]; return x ? [{ key: rowKey(r), start: x.start, end: x.end, label: r.kind === "shot" ? short(r) : "", block: r.kind === "block", light: r.kind === "shot" ? lightOf(r.shot) : null, out: x.state !== "ok" }] : []; })} />,
        after: <><Budgets p={p} sun={sun} cols={!wide && portrait ? 1 : portrait ? 2 : 3} /><Summary p={p} call={callMin} live={nowMin != null} noLight={!lit} /></>,
      } : undefined} />
  );
  const bar = <FilterBar value={filter} n={n} wide={wide} onChange={(to) => keepFilter(f.id, to)} />;
  // Held in landscape a phone has no height to spare: the head scrolls away folded, too.
  const folded = !open && !!sun && height >= 500, head = !arrange && rows.length > 0;
  const body = <View key="rows">{shown.length ? list : empty}</View>;
  const menuRow = menu === null ? undefined : rows[at.get(menu) ?? -1], durRow = dur === null ? undefined : rows[at.get(dur) ?? -1];
  const need = online ? undefined : "Needs a connection";
  return (
    <Screen scroll={false} header={<>
      {arrange ? <Header offline={false} title="Arrange" sub={f.name} onBack={() => setArranging(false)} actions={[{ icon: "check", label: "Done", onPress: () => setArranging(false) }]} />
        : <Header offline={false} title={f.name} sub={`${fmtDate(doc.date, today)} · ${place?.name ?? "No location"}`} onBack={back}
            actions={[{ icon: view === "list" ? "grid" : "list", label: view === "list" ? "Show as cards" : "Show as a list", onPress: () => shotListView.set(view === "list" ? "cards" : "list") }, { icon: "more-vertical", label: "More", onPress: () => setSheet("menu") }]} />}
      {(!online || unsent > 0) && <View style={s.offline} accessibilityLiveRegion="polite"><Icon name="cloud-off" size={20} /><Text style={s.offlineText}>{[!online && (isOfflineMode() ? "Offline mode" : "Offline"), unsent > 0 && `${unsent} ${unsent === 1 ? "mark" : "marks"} not sent yet`].filter(Boolean).join(" · ")}</Text></View>}
    </>}>
      {head && folded && <>{day}{bar}</>}
      <ScrollView {...drag.props} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }} stickyHeaderIndices={head && !folded ? [1] : undefined} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
        {head && !folded ? [<View key="day">{day}</View>, <View key="filter">{bar}</View>, body] : [...(!arrange && !rows.length ? [<View key="day">{day}</View>] : []), body]}
      </ScrollView>

      {sheet === "menu" && (
        <Sheet visible title={f.name} onClose={() => setSheet(null)} doneLabel={null}>
          <SheetList>
            <ListRow icon="edit" title="Name, date, crew call and location" meta={need} disabled={!online} onPress={() => setSheet("edit")} />
            <ListRow icon="plus" title="Add shots" meta={need} disabled={!online} onPress={() => setSheet("add")} />
            <ListRow icon="hourglass" title="Add a block" meta={need} disabled={!online} trailing={null} onPress={() => { setSheet(null); addBlock(); }} />
            {!wide && rows.length > 1 && <ListRow icon="grip" title="Arrange" meta={need} disabled={!online} trailing={null} onPress={() => { setSheet(null); setArranging(true); }} />}
            <ListRow icon="copy" title="Duplicate for the day after" meta={need} disabled={!online} trailing={null} onPress={() => { setSheet(null); void duplicate(); }} />
          </SheetList>
        </Sheet>
      )}
      {sheet === "edit" && <EditSheet title="Shot list" start={{ name: f.name, date: doc.date, location: doc.location, call: doc.call }} files={files} defs={defs} done="Done" onClose={() => setSheet(null)}
        onDone={({ name, ...h }) => { setSheet(null); void change(h, name && name !== f.name ? name : undefined); }} />}
      {sheet === "add" && <AddShots have={new Set(shotRows(rows).map((r) => r.shot))} onAdd={addShots} onClose={() => setSheet(null)} />}
      {menu !== null && menuRow && (
        <Sheet visible title={menuRow.kind === "block" ? called(menuRow) : `${short(menuRow)} · ${called(menuRow)}`} onClose={() => setMenu(null)} doneLabel={null}>
          <SheetList>
            {menuRow.kind === "shot" && <ListRow icon="slate" title="Open the shot" onPress={() => { setMenu(null); setShotOpen(menuRow.shot); }} />}
            <ListRow icon="hourglass" title={menuRow.kind === "shot" ? "How long it takes" : "Name and duration"} onPress={() => { setMenu(null); setDur(menu); }} />
            <ListRow icon="plus" title="Add a block after this" trailing={null} onPress={() => { setMenu(null); addBlock(menu); }} />
            {at.get(menu)! > 0 && (arrange || filter === "all") && <ListRow icon="arrow-up" title="Move to the top" trailing={null} onPress={() => { setMenu(null); void change({ rows: moved(rows, at.get(menu)!, 0) }); }} />}
            <ListRow icon="close" title={menuRow.kind === "block" ? "Delete the block" : "Remove from the list"} trailing={null} onPress={() => { setMenu(null); void change({ rows: rows.filter((r) => rowKey(r) !== menu) }); }} />
          </SheetList>
        </Sheet>
      )}
      {dur !== null && durRow && (
        <DurSheet row={durRow} online={online} onClose={() => setDur(null)} title={durRow.kind === "block" ? "Block" : `How long does ${short(durRow)} take?`}
          planLine={<PlanLine row={durRow} slot={slotOf(dur)} light={durRow.kind === "shot" ? lightOf(durRow.shot) : null} sun={sun} />}
          onPatch={(ch) => { if (ch.minutes !== undefined) void setMinutes(f, doc, [dur], ch.minutes).catch(failed); if (ch.name !== undefined) { const name = ch.name; void change({ rows: rows.map((r) => (rowKey(r) === dur && r.kind === "block" ? { ...r, name } : r)) }); } }}
          onTick={() => setState(durRow, durRow.state === "done" ? "left" : "done", false)} onRemove={() => void change({ rows: rows.filter((r) => rowKey(r) !== dur) })} />
      )}
      {shotOpen !== null && numbers.has(shotOpen) && (
        <ShotSheet doc={doc} shotId={shotOpen} files={files} read={read} wide={wide} name={nameOf} online={online} pending={shotOpen in waiting}
          planLine={<PlanLine row={rows[at.get(shotOpen)!]} slot={slotOf(shotOpen)} light={lightOf(shotOpen)} sun={sun} />}
          onMinutes={(m) => void setMinutes(f, doc, [shotOpen], m).catch(failed)} onState={(to) => setState(rows[at.get(shotOpen)!], to, false)} onGo={setShotOpen} onClose={() => setShotOpen(null)} />
      )}
    </Screen>
  );
}

/** What is shown: left, done, skipped or all, each with how many shots it has. */
function FilterBar({ value, n, wide, onChange }: { value: ListFilter; n: Record<ListFilter, number>; wide: boolean; onChange: (f: ListFilter) => void }) {
  const s = useStyles();
  const { c } = useTheme();
  return (
    <View style={s.filter} accessibilityRole="radiogroup" accessibilityLabel="Shots shown">
      {LIST_FILTERS.map((x) => {
        const on = x === value;
        return (
          <Pressable key={x} onPress={() => onChange(x)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${FILTER_LABELS[x]}, ${n[x]}`}
            style={({ pressed }) => [s.option, wide ? { paddingHorizontal: 20 } : { flexGrow: 1 }, on ? { borderColor: c.accent, backgroundColor: c.accentTint } : pressed && { backgroundColor: c.surfaceSunken }]}>
            <Text style={[s.optionText, on && s.optionOn]} numberOfLines={1}>{FILTER_LABELS[x]} <Text style={s.count}>{n[x]}</Text></Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  offline: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36, paddingHorizontal: 14, paddingVertical: 4, backgroundColor: c.warnTint, borderBottomWidth: 2, borderBottomColor: c.warn },
  offlineText: { ...type("small", "bold"), ...num, color: c.text, flexShrink: 1 },
  filter: { flexDirection: "row", gap: 4, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: c.surface, borderBottomWidth: 2, borderBottomColor: c.border },
  option: { minHeight: 48, flexShrink: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderRadius: RADIUS.pill, borderWidth: 2, borderColor: "transparent" },
  optionText: { ...type("small", "medium"), ...num, color: c.textDim },
  optionOn: { fontFamily: type("small", "bold").fontFamily, color: c.text },
  count: { fontFamily: type("small", "bold").fontFamily, color: c.text },
  cards: { flexDirection: "row", flexWrap: "wrap", gap: 12, padding: 12 },
  blockCard: { overflow: "hidden", borderRadius: RADIUS.md, borderWidth: 2, borderStyle: "dashed", borderColor: c.border },
}));
