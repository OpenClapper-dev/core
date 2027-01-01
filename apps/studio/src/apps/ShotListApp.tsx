// The Shot list app (docs/features/shot-list.md): a window per shooting day, and without one the start screen of the
// project's lists, coming and past. A list's window has its rows in shooting order in the middle (shots, blocks, the
// times the day passes), Files to drag shots from, Properties for what is selected, and the day as a panel.
import "../shots/shots.css";
import "../shotlist/shotlist.css";
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  BAR_GAP, Banner, Button, Checkbox, cx, DateInput, dockShow, dockShown, DropdownMenu, EmptyState, Icon, insertAt, layerOf, moved, NameEdit, NumberInput, Segmented, Select, Spinner, Table, TimeInput, useDropTargets,
  type Command, type CommandMenu, type DockPanel, type HeaderMenuAt, type IconName, type TableColumn,
} from "@openclapper/design";
import {
  addDays, clockOf, comingAndPast, crossed, dayMinutes, FILTER_LABELS, fmtAhead, fmtDate, fmtLeft, fmtMin, idProperty, isHeadingRow, LIGHT_LABELS, LIGHT_SPANS, LIGHTS, lightProperty, LIST_FILTERS, localDate, MAX_BLOCK_NAME, MAX_MINUTES,
  minutesNow, newBlockRow, newShotRow, openingFilter, parseClock, planDay, planEntries, rowKey, rowsShown, shotFacts, shotId, shotLight, shotListBody, shotListRefs, shotRows, shownOn, slotProblem, sortedRows, SHOT_STATES, stateCounts, STATE_LABELS,
  type KeptFilter, type Light, type ListFilter, type ShotListRow, type ShotState,
} from "@openclapper/model";
import type { FileRec } from "../api";
import { useRemembered, type BrowserSession } from "../browser";
import { count } from "../count";
import { fileSlate } from "../fileKinds";
import { FILES, openFile } from "../fileOps";
import { bin, byId, copyNameOf, create, rename, rootOf, useRoot } from "../files";
import { FilesPanel, type FilesTarget } from "../FilesPanel";
import { confirm, contextMenu, toast, toastError, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { fileCommands, Frame } from "../Frame";
import { usePanels } from "../panels";
import { positionOf } from "../places/map";
import { setPrefs, usePrefs } from "../prefs";
import { labelOf, ownNameOf, readerOf, setValues, type Definition, teamIn } from "../props";
import { keyFor } from "../shortcuts";
import { CoverArt } from "../shots/Cover";
import { coverOf } from "../shots/progression";
import { DayPanel, useNow } from "../shotlist/day";
import { listLine, listOf } from "../shotlist/facts";
import { RowProperties } from "../shotlist/properties";
import { CastCell, PeoplePanel } from "../team/Needs";
import { IdPill, LIGHT_ICON, LightTag, lightLabel, span, type StripItem } from "../shotlist/plan";
import { useList } from "../shotlist/useList";
import { StartScreen } from "./StartScreen";
import type { AppProps } from "./registry";
import { placeRoot } from "../place";

/** Copies a list for the day after: its rows with their durations, everything left again. */
async function duplicateForNext(f: FileRec): Promise<void> {
  const id = crypto.randomUUID(), { doc } = listOf(f);
  const fresh = { ...doc, date: addDays(doc.date, 1), rows: doc.rows.map((r) => ({ ...r, state: "left" as const })) };
  try {
    await create(rootOf(f), "shotlist", { id, name: copyNameOf(f), container: f.container, body: shotListBody(fresh) as unknown as Record<string, unknown>, refs: shotListRefs(fresh) });
    toast("Duplicated for the day after");
  } catch (e) { toastError(e); }
}

export function ShotListApp(p: AppProps) {
  const id = p.win.resource?.type === "shotlist" ? p.win.resource.id : null;
  if (id) return <ListFile key={id} {...p} id={id} />;
  return (
    <StartScreen winId={p.win.id} projectId={p.projectId} type="shotlist" setTitle={p.setTitle} setRoute={p.setRoute}
      listed={{
        meta: listLine,
        parts: (files) => {
          const { coming, past } = comingAndPast(files.map((f) => ({ f, date: listOf(f).doc.date })), localDate()), of = (l: typeof coming) => l.map((x) => x.f);
          return [{ id: "coming", label: "Coming", icon: "calendar-event", files: of(coming) }, { id: "past", label: "Past", icon: "history", files: of(past) }];
        },
      }}
      more={(f) => [{ id: "next", label: "Duplicate for the day after", icon: "copy", run: () => void duplicateForNext(f) }]} />
  );
}

function ListFile({ id, ...p }: AppProps & { id: string }) {
  const { files } = useRoot(placeRoot(p.projectId));
  const f = files?.find((x) => x.id === id);
  useEffect(() => { p.setTitle(f ? f.name : "Shot list"); p.setRoute(id); }, [f?.name, id]);
  if (!files) return <div className="st-center"><Spinner /></div>;
  if (!f || f.deleted_at) return <EmptyState icon="list" title="This shot list is gone">It was deleted or moved to the recycle bin.</EmptyState>;
  return <ListWindow {...p} f={f} files={files} />;
}

type SortBy = { key: string; dir: "asc" | "desc" };
/** How a sorted view says its two directions; a property's are from A to Z. */
const SAYS: Record<string, [string, string, string]> = {
  place: ["the shooting order", "first to last", "last to first"], time: ["time", "earliest first", "latest first"], name: ["name", "A to Z", "Z to A"], code: ["ID", "A to Z", "Z to A"],
  light: ["light", "dawn to night", "night to dawn"], minutes: ["minutes", "shortest first", "longest first"], state: ["state", "left first", "skipped first"],
};
const STATE_ICON: Record<ShotState, IconName> = { left: "circle", done: "check", skipped: "skip-forward" };
/** At most so many property columns until the person picks others (with two, names were cut after a dozen letters in a new window), and what the columns are kept under. */
const FIRST_PROPS = 1, COLUMNS = "shotlist";
/** A click on a control in a row is the control's, not the row's. */
const own = (e: Event) => e.stopPropagation();

function ListWindow({ f, files, projectId, open, close }: AppProps & { f: FileRec; files: FileRec[] }) {
  const map = useMemo(() => byId(files), [files]), read = readerOf(files), defs = read.defs;
  const { doc, save, set } = useList(f);
  const now = useNow(), today = localDate(now), rows = doc.rows;
  const live = (id: string | null) => { const x = id ? map.get(id) : undefined; return x && !x.deleted_at ? x : undefined; };
  const shotOf = (r: ShotListRow) => (r.kind === "shot" ? live(r.shot) : undefined);

  // ---- The day: the rows in their light, from the crew call, or on the list's own day what is left from now.
  const location = live(doc.location), pos = location ? positionOf(location, defs) : null;
  const sun = useMemo(() => (pos ? dayMinutes(doc.date, pos.lat, pos.lng) : null), [doc.date, pos?.lat, pos?.lng]);
  const lightDef = lightProperty(defs), idDef = idProperty(defs);
  const lightOf = (r: ShotListRow): Light | null => (r.kind === "shot" ? shotLight(live(r.shot), read) : null);
  const callMin = doc.call ? parseClock(doc.call) : null, nowMin = doc.date === today ? minutesNow(now) : null;
  const plan = sun ? planDay(planEntries(rows, (shot) => shotLight(live(shot), read)), sun, callMin, nowMin) : null;
  const at = new Map(rows.map((r, i) => [rowKey(r), i])), rowOf = (key: string) => rows[at.get(key)!];
  const slotOf = (key: string) => plan?.slots[at.get(key)!] ?? null;
  /** What is wrong with the place of a row that is still to do. */
  const problemOf = (r: ShotListRow) => { const s = r.state === "left" ? slotOf(rowKey(r)) : null; return s && slotProblem(lightOf(r), s); };
  const places = new Map(shotRows(rows).map((r, i) => [r.shot, i + 1]));
  /** What a shot is called where there is little room: its ID, else its number. */
  const short = (r: ShotListRow) => (r.kind === "shot" ? shotId(live(r.shot), read)?.text ?? `#${places.get(r.shot)}` : r.name);

  // ---- What is listed: the filter, a sorted view.
  const n = stateCounts(rows);
  const [kept, setKept] = useRemembered<KeptFilter | null>(`shotlist.filter.${f.id}`, null), filter = openingFilter(doc.date, today, kept ?? undefined);
  const [sorted, setSorted] = useState<SortBy | null>(null);
  const valueOf = (r: ShotListRow, key: string): number | string | null => {
    const x = shotOf(r);
    switch (key) {
      case "place": return at.get(rowKey(r))!;
      case "time": return slotOf(rowKey(r))?.start ?? null;
      case "minutes": return r.minutes;
      case "state": return SHOT_STATES.indexOf(r.state);
      case "name": return r.kind === "block" ? r.name : x ? labelOf(x) : null;
      case "code": return shotId(x, read)?.text ?? null;
      case "light": { const l = lightOf(r); return l && LIGHTS.indexOf(l); }
    }
    const d = defs.find((y) => `p:${y.id}` === key);
    return d && x ? read.sort(x, d) : null;
  };
  const passing = rowsShown(rows, filter), shown = sorted ? sortedRows(passing, (r) => valueOf(r, sorted.key), sorted.dir) : passing;
  const order = shown.map(rowKey), whole = filter === "all";

  // ---- The selection.
  const [sel, setSel] = useState<string[]>([]), [cur, setCur] = useState<string | null>(null);
  useEffect(() => { const there = new Set(order); if (sel.some((k) => !there.has(k))) setSel(sel.filter((k) => there.has(k))); if (cur && !there.has(cur)) setCur(null); }, [order.join()]);
  const chosen = rows.filter((r) => sel.includes(rowKey(r)));
  const only = (key: string) => { setSel([key]); setCur(key); };
  /** Shows rows just added, whatever was filtered or sorted. */
  const show = (keys: string[], fits: boolean) => { setSorted(null); if (!fits) pickFilter("all"); setSel(keys); setCur(keys[0] ?? null); };
  const pickFilter = (to: ListFilter) => setKept({ filter: to, on: today });

  // ---- Changes.
  /** Back to the rows as they were, with what they carry now; rows added since stay, at the end. */
  const restore = (was: ShotListRow[]) => void save((d) => { const cur = new Map(d.rows.map((r) => [rowKey(r), r])), had = new Set(was.map(rowKey)); return { rows: [...was.map((r) => cur.get(rowKey(r)) ?? r), ...d.rows.filter((r) => !had.has(rowKey(r)))] }; });
  const undoable = (next: ShotListRow[], said: string) => { const was = rows; void save({ rows: next }); toast(said, { tone: "success", action: { label: "Undo", onClick: () => restore(was) } }); };
  const setState = (keys: string[], state: ShotState) => {
    const was = rows.filter((r) => keys.includes(rowKey(r)));
    void set(keys, { state });
    // Under a filter the rows are gone from sight at once: the way back is in the toast.
    if (!whole) toast(`${was.length === 1 ? short(was[0]) : count(was.length, "row")}: ${STATE_LABELS[state].toLowerCase()}`, { tone: "success", action: { label: "Undo", onClick: () => { for (const s of SHOT_STATES) { const k = was.filter((r) => r.state === s).map(rowKey); if (k.length) void set(k, { state: s }); } } } });
  };
  const setMinutes = (keys: string[], minutes: number | null) => void set(keys, { minutes });
  const setLight = (keys: string[], l: Light | null) => { const ids = keys.filter((k) => live(k)); if (lightDef && ids.length) void setValues(projectId, ids, { [lightDef.id]: l }).catch(toastError); };
  const [naming, setNaming] = useState<string | null>(null);
  const nameBlock = (key: string, name: string) => save((d) => ({ rows: d.rows.map((r) => (rowKey(r) === key && r.kind === "block" ? { ...r, name } : r)) }));
  /** A block after a row, or at the end; its name opens for editing. */
  const addBlock = (after?: string) => {
    const b = newBlockRow(), i = after === undefined ? rows.length : at.get(after)! + 1;
    void save({ rows: [...rows.slice(0, i), b, ...rows.slice(i)] });
    show([rowKey(b)], filter === "left" || whole);
    setNaming(rowKey(b));
  };
  const has = (id: string) => rows.some((r) => r.kind === "shot" && r.shot === id);
  const addShots = (ids: string[], i = rows.length) => {
    const fresh = ids.filter((id) => !has(id) && live(id)?.type === "shot").map(newShotRow);
    if (!fresh.length) return;
    void save({ rows: [...rows.slice(0, i), ...fresh, ...rows.slice(i)] });
    show(fresh.map(rowKey), filter === "left" || whole);
  };
  const removeRows = (keys: string[]) => undoable(rows.filter((r) => !keys.includes(rowKey(r))), `${count(keys.length, "row")} removed from the list`);
  const makeOrder = () => { undoable(shown, "The order was changed"); setSorted(null); };
  const openShot = (id: string) => { const x = live(id); if (x) openFile(x, map); };
  const enter = (key: string) => { const r = rowOf(key); if (r.kind === "shot") openShot(r.shot); else setNaming(key); };
  const remove = async () => {
    if (!(await confirm({ title: `Move “${f.name}” to the recycle bin?`, message: "Its shots stay in the project; the list can be restored from the recycle bin for 30 days.", confirmLabel: "Move to the recycle bin", danger: true }))) return;
    try { await bin(placeRoot(projectId), [f.id]); close(); } catch (e) { toastError(e); }
  };

  // ---- Columns: what an entry carries stands in its place, the shots' own properties are picked in the header row's menu.
  const prefs = usePrefs(), setup = prefs.columns[COLUMNS] ?? {};
  const offered = defs.filter((d) => shownOn(d.def, "shot") && d !== lightDef && d !== idDef && d.def.field !== "long");
  // Only where a shot of the list has a value: an empty column would take its room from the names.
  const filled = (d: Definition) => rows.some((r) => { const x = shotOf(r); return x && read.value(x, d) !== undefined; });
  const usual = offered.filter((d) => ["choice", "yesno", "number"].includes(d.def.field) && filled(d)).slice(0, FIRST_PROPS).map((d) => `p:${d.id}`);
  // Who is needed, read from the scenes of the shots and the people's Plays. Its column stands in place of a property once somebody is cast: names need the room.
  const needs = teamIn(files).needs(f), CAST = "cast", someone = needs.cast.some((c) => c.people.length);
  const picked = setup.visible ?? (someone ? [CAST] : usual), propCols = offered.filter((d) => picked.includes(`p:${d.id}`));
  const setVisible = (visible: string[] | undefined) => setPrefs({ columns: { ...prefs.columns, [COLUMNS]: { ...setup, visible } } });
  const [panels, setPanels, resetPanels] = usePanels("shotlist", { left: { tabs: ["files"], collapsed: true }, right: { tabs: ["props", "people"] }, bottom: { tabs: ["day"] } });
  // Open in the layout is not enough: in a window too narrow for both sides the other one may have folded it.
  const [squeezed, setSqueezed] = useState<string[]>([]), filesOpen = dockShown(panels, "files") && !squeezed.includes("files");
  const columns: TableColumn[] = [
    { key: "place", label: "#", numeric: true, sortable: true, width: 48 },
    ...(idDef ? [{ key: "code", label: "ID", sortable: true, width: 92 }] : []),
    { key: "time", label: "Time", sortable: true, width: 108 },
    { key: "name", label: "Name", sortable: true },
    ...(lightDef ? [{ key: "light", label: "Light", sortable: true, width: 138 }] : []),
    { key: "minutes", label: "Min", sortable: true, width: 108 },
    { key: "state", label: "State", sortable: true, width: 106 },
    // Beside the open Files panel the list keeps its own columns only.
    ...(filesOpen ? [] : propCols.map((d) => ({ key: `p:${d.id}`, label: d.name, sortable: true, width: 104, numeric: d.def.field === "number" }))),
  ];
  if (!filesOpen && picked.includes(CAST)) columns.push({ key: CAST, label: "Cast", width: 120 });
  /** What the columns need: the grip, theirs, and some for the name. */
  const tableWidth = 28 + 190 + columns.reduce((w, c) => w + ((c.width as number | undefined) ?? 0), 0);
  const sortBy = (to: SortBy) => setSorted(sorted?.key === to.key && sorted.dir === "desc" ? null : to);
  const toggleColumn = (key: string) => setVisible([...offered.map((x) => `p:${x.id}`), CAST].filter((k) => (k === key ? !picked.includes(k) : picked.includes(k))));
  const toggleProp = (d: Definition) => toggleColumn(`p:${d.id}`);
  const headerMenu = (p: HeaderMenuAt, key: string | null) => contextMenu(p, [
    !!key && key !== CAST && { id: "asc", label: "Sort ascending", icon: "arrow-up", checked: sorted?.key === key && sorted.dir === "asc" ? true : undefined, run: () => setSorted({ key, dir: "asc" }) },
    !!key && key !== CAST && { id: "desc", label: "Sort descending", icon: "arrow-down", checked: sorted?.key === key && sorted.dir === "desc" ? true : undefined, run: () => setSorted({ key, dir: "desc" }) },
    !!sorted && { id: "none", label: "Back to the shooting order", icon: "list", run: () => setSorted(null) },
    { heading: "Who is needed" }, { id: CAST, label: "Cast", checked: picked.includes(CAST), run: () => toggleColumn(CAST) },
    { heading: "Properties of the shots" },
    ...offered.map((d): MenuEntry => ({ id: d.id, label: d.name, checked: picked.includes(`p:${d.id}`), run: () => toggleProp(d) })),
    { separator: true },
    { id: "reset", label: "Reset columns", icon: "refresh", run: () => setVisible(undefined) },
  ]);

  // ---- The rows.
  const nameOf = (r: Extract<ShotListRow, { kind: "block" }>) => (naming === rowKey(r)
    ? <NameEdit name={r.name} aria-label="Name of the block" check={(v) => (v.length > MAX_BLOCK_NAME ? `At most ${MAX_BLOCK_NAME} characters` : null)} onSave={(to) => nameBlock(rowKey(r), to)} onDone={() => setNaming((k) => (k === rowKey(r) ? null : k))} />
    : <strong title={r.name}>{r.name || "Block"}</strong>);
  const nameCell = (r: ShotListRow): ComponentChildren => {
    if (r.kind === "block") return <span className="sl-name"><span className="sl-tile"><Icon name="hourglass" size={12} /></span>{nameOf(r)}</span>;
    const x = shotOf(r), prob = problemOf(r), set = shotFacts(x, read, (id) => map.get(id)).set, second = [x && ownNameOf(x), set].filter(Boolean).join(" · ");
    return (
      <span className="sl-name">
        <span className="sl-thumb">{x && coverOf(x, map) ? <CoverArt f={x} files={map} fill /> : <Icon name={x ? "film-frame" : "warning"} size={12} />}</span>
        <strong title={x ? labelOf(x) : undefined}>{x ? labelOf(x) : "A shot that is gone"}</strong>
        {prob ? <span className="slp-prob" title={prob}><Icon name="warning" size={12} /><span>{prob}</span></span> : second && <span className="sl-second">{second}</span>}
      </span>
    );
  };
  const lightItems = (cur: Light | null | undefined) => [...LIGHTS.map((l) => ({ id: l as string, label: `${LIGHT_LABELS[l]}: ${LIGHT_SPANS[l]}`, icon: LIGHT_ICON[l], checked: cur === l })), { id: "", label: "No value: any time", icon: LIGHT_ICON.any, checked: cur === null }];
  const propCell = (d: Definition, x: FileRec | undefined) => {
    const v = x && read.value(x, d);
    if (!x || v === undefined) return <span className="st-note">–</span>;
    return d.def.field === "yesno" ? <Icon name={v ? "check" : "close"} label={v ? "Yes" : "No"} size={14} /> : read.text(x, d);
  };
  const cells = (r: ShotListRow): Record<string, ComponentChildren> => {
    const key = rowKey(r), s = slotOf(key), x = shotOf(r), light = lightOf(r);
    return {
      place: r.kind === "shot" ? places.get(r.shot) : null,
      code: r.kind === "shot" ? <IdPill id={shotId(x, read)} no={places.get(r.shot)!} /> : null,
      time: s ? <span className="slp-when"><b>{clockOf(s.start)}</b>{s.end > s.start && <small>–{clockOf(s.end)}</small>}</span> : <span className="st-note">–</span>,
      name: nameCell(r),
      light: x && <span onClick={own} onDblClick={own}><DropdownMenu className="slp-pick" variant="quiet" size="sm" label={<LightTag light={light} bare />} items={lightItems(light)} onSelect={(l) => setLight([key], (l || null) as Light | null)} /></span>,
      minutes: <span onClick={own} onDblClick={own}><NumberInput className="sl-min" size="sm" unit="min" step={5} min={0} max={MAX_MINUTES} commitOnBlur aria-label="Minutes" placeholder="–" value={r.minutes} onChange={(m) => setMinutes([key], Math.round(m))} onClear={() => setMinutes([key], null)} /></span>,
      state: <span onClick={own} onDblClick={own}>{r.kind === "block" ? <Checkbox checked={r.state === "done"} aria-label="Done" onChange={(v) => setState([key], v ? "done" : "left")} />
        : <Segmented className={cx("sl-state", `sl-state--${r.state}`)} label="State" value={r.state} onChange={(v) => setState([key], v as ShotState)} options={SHOT_STATES.map((v) => ({ value: v, icon: STATE_ICON[v], title: STATE_LABELS[v] }))} />}</span>,
      [CAST]: r.kind === "shot" ? <CastCell shot={x} files={files} map={map} /> : null,
      ...Object.fromEntries(propCols.map((d) => [`p:${d.id}`, r.kind === "shot" ? propCell(d, x) : null])),
    };
  };
  const firstLeft = nowMin == null || !plan ? null : rows.find((r, i) => plan.slots[i] && !isHeadingRow(r)) ?? null, firstPlanned = plan ? rows.find((_, i) => plan.slots[i]) : undefined;
  /** The lines above a row: now, the crew call, the times the day passes since the row before, and its wait. */
  const above = (key: string): ComponentChildren => {
    const s = slotOf(key), r = rowOf(key);
    if (sorted || !s || !sun || !plan) return null;
    let before = plan.from - 1;
    for (let k = at.get(key)! - 1; k >= 0; k--) if (plan.slots[k]) { before = plan.slots[k]!.start; break; }
    const lines = [
      r === firstLeft && <div key="now" className="slp-mark slp-mark--call"><Icon name="clock" size={14} /><b>Now {fmtMin(nowMin!)}</b></div>,
      nowMin == null && r === firstPlanned && callMin != null && <div key="call" className="slp-mark slp-mark--call"><Icon name="clock" size={14} /><b>Crew call {clockOf(callMin)}</b></div>,
      ...crossed(sun, before, s.start).map((c) => <div key={c.key} className="slp-mark"><b>{c.label} {clockOf(c.at)}</b></div>),
      r.kind === "shot" && s.wait > 0 && s.window && <div key="wait" className="slp-mark slp-mark--wait"><Icon name="hourglass" size={14} />Waits {fmtLeft(s.wait)} for {lightLabel(lightOf(r)).toLowerCase()} ({clockOf(s.window[0])})</div>,
    ].filter(Boolean);
    return lines.length ? lines : null;
  };
  const rowClass = (r: ShotListRow) => cx("sl-row", `is-${r.state}`, r.kind === "block" && "is-block", isHeadingRow(r) && "is-heading", r.kind === "shot" && !shotOf(r) && "is-missing", problemOf(r) && "is-out");
  const menu = (key: string, e: MouseEvent) => {
    const keys = sel.includes(key) ? sel : [key];
    if (!sel.includes(key)) only(key);
    const list = rows.filter((r) => keys.includes(rowKey(r))), one = list.length === 1 ? list[0] : null, shots = shotRows(list).map((r) => r.shot).filter((id) => live(id)), blocks = list.some((r) => r.kind === "block");
    const state = list.every((r) => r.state === list[0].state) ? list[0].state : null, light = shots.length && list.every((r) => lightOf(r) === lightOf(list[0])) ? lightOf(list[0]) : undefined;
    contextMenu(e, [
      one?.kind === "shot" && shots.length > 0 && { id: "open", label: "Open the shot", icon: "external", kbd: keyFor("shotlist", "open"), run: () => openShot(one.shot) },
      one?.kind === "block" && { id: "name", label: "Rename", icon: "edit", kbd: keyFor("shotlist", "rename"), run: () => setNaming(key) },
      { heading: "State" },
      ...SHOT_STATES.filter((s) => s !== "skipped" || !blocks).map((s): MenuEntry => ({ id: s, label: STATE_LABELS[s], icon: STATE_ICON[s], checked: state === s ? true : undefined, run: () => setState(keys, s) })),
      ...(lightDef && shots.length && !blocks ? [{ heading: "Light" }, ...lightItems(light).map((l): MenuEntry => ({ ...l, id: `light-${l.id}`, run: () => setLight(shots, (l.id || null) as Light | null) }))] : []),
      { separator: true },
      one && { id: "after", label: "Add a block after this", icon: "hourglass", run: () => addBlock(key) },
      list.some((r) => r.minutes != null) && { id: "clear", label: "Clear the duration", icon: "close", run: () => setMinutes(keys, null) },
      { id: "remove", label: one?.kind === "block" ? "Delete the block" : "Remove from the list", icon: "close", kbd: keyFor("shotlist", "remove"), run: () => removeRows(keys) },
    ]);
  };

  // ---- Shots come from the docked Files panel.
  const session = useRef<BrowserSession | null>(null), drops = useDropTargets();
  const [gap, setGap] = useState<{ line: { left: number; top: number; width: number; height: number }; layer: Element } | null>(null);
  const target: FilesTarget = { id: "list", where: "this list", takes: ["shot"], used: (id) => (has(id) ? 1 : 0), add: (ids) => addShots(ids) };
  /** A shot's ID where shots are added; not where it is what the shot is called anyway. */
  const idOf = (x: FileRec) => { const id = x.type === "shot" ? shotId(x, read) : null; return id && (id.repeated || id.text !== labelOf(x)) ? { text: id.text, body: (query: string) => <IdPill id={id} query={query} /> } : null; };
  const showFiles = () => setPanels(dockShow(panels, "files"));
  const rowEls = (el: Element) => [...el.querySelectorAll("tbody[data-sort]")];
  const free = whole && !sorted;

  // ---- The day's panel.
  const strip: StripItem[] = !plan ? [] : rows.flatMap((r, i): StripItem[] => {
    const s = plan.slots[i];
    return s ? [{ key: rowKey(r), start: s.start, end: s.end, label: r.kind === "shot" ? short(r) : "", block: r.kind === "block", light: lightOf(r), out: s.state !== "ok", title: `${short(r)}${shotOf(r) ? ` · ${labelOf(shotOf(r)!)}` : ""} · ${clockOf(s.start)}–${clockOf(s.end)}` }] : [];
  });
  const day = <DayPanel date={doc.date} now={now} place={location ? { name: labelOf(location), position: pos } : null} onOpenPlace={location && (() => open({ app: "location", resource: { type: "location", id: location.id } }))}
    plan={plan} strip={strip} call={callMin} noLight={!lightDef} />;

  const dockPanels: DockPanel[] = [
    { id: "files", title: "Files", icon: "folder", body: <FilesPanel about={f} files={files} projectId={projectId} targets={[target]} takes="shots only" columns={["lists"]} tag={idOf} session={session} /> },
    { id: "props", title: "Properties", icon: "info", body: <RowProperties list={f} chosen={chosen} n={n} doc={doc} plan={plan} place={location ? labelOf(location) : null} files={files} map={map} projectId={projectId} short={short} problem={problemOf}
      onMinutes={setMinutes} onState={setState} onName={nameBlock} onOpen={openShot} onRemove={removeRows} onBlockAfter={addBlock} /> },
    { id: "people", title: "People", icon: "crew-pass", body: <PeoplePanel list={f} files={files} map={map} projectId={projectId} short={(id) => { const r = rows.find((y) => y.kind === "shot" && y.shot === id); return r ? short(r) : ""; }} /> },
    { id: "day", title: "Day", icon: "sun", body: day },
  ];
  const step = (d: 1 | -1) => () => { const i = cur ? order.indexOf(cur) : d > 0 ? -1 : order.length; if (order.length) only(order[Math.min(order.length - 1, Math.max(0, i + d))]); };
  useKeys(bind("shotlist", {
    down: step(1), up: step(-1),
    open: () => { if (sel.length === 1) enter(sel[0]); else return false; },
    rename: () => { if (chosen.length === 1 && chosen[0].kind === "block") setNaming(sel[0]); else return false; },
    remove: () => { if (sel.length) removeRows(sel); else return false; },
    all: () => setSel(order),
    clear: () => { if (sel.length || cur) { setSel([]); setCur(null); } else return false; },
  }));

  const locations = files.filter((x) => x.type === "location" && !x.deleted_at && !x.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const says = sorted && (SAYS[sorted.key] ?? [columns.find((c) => c.key === sorted.key)?.label ?? "a property", "A to Z", "Z to A"]);
  const empty = !rows.length
    ? <EmptyState icon="film-frame" title="No shots in this list" action={<Button size="sm" icon="plus" onClick={showFiles}>Add shots</Button>}>Drag shots here from Files.</EmptyState>
    : filter === "left" ? <EmptyState icon="check" title="Nothing left" action={<Button size="sm" onClick={() => pickFilter("all")}>Show all</Button>}>{n.done} done · {n.skipped} skipped</EmptyState>
    : <EmptyState icon="filter" title={`No shot is ${FILTER_LABELS[filter].toLowerCase()}`} action={<Button size="sm" onClick={() => pickFilter("all")}>Show all</Button>} />;
  const alone = chosen.length === 1 ? chosen[0] : null, none = !chosen.length, keysOf = () => chosen.map(rowKey), hold = chosen.some((r) => r.kind === "block"), lit = shotRows(chosen).map((r) => r.shot).filter((id) => live(id));
  const sameState = !none && chosen.every((r) => r.state === chosen[0].state) ? chosen[0].state : null, sameLight = !none && !hold && chosen.every((r) => lightOf(r) === lightOf(chosen[0])) ? lightOf(chosen[0]) ?? "" : null;
  const key = (a: Parameters<typeof keyFor<"shotlist">>[1]) => keyFor("shotlist", a), counts = LIST_FILTERS.map((x) => ({ value: x, label: `${FILTER_LABELS[x]} ${n[x]}` }));
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      { id: "add-shots", label: "Add shots", icon: "plus", button: { text: true, primary: true }, run: showFiles },
      ...fileCommands({ more: [{ id: "next-day", label: "Duplicate for the day after", icon: "copy", run: () => void duplicateForNext(f) }], bin: () => void remove() }),
    ] },
    { id: "edit", label: "Edit", entries: [
      { id: "all", label: "Select every row shown", kbd: key("all"), disabled: !order.length, run: () => setSel(order) },
      { id: "enter", label: alone?.kind === "block" ? "Rename the block" : "Open the shot", icon: alone?.kind === "block" ? "edit" : "external", kbd: key("open"), disabled: !alone, run: () => { if (alone) enter(rowKey(alone)); } }, "-",
      { id: "block", label: "Add a block", icon: "hourglass", run: () => addBlock(alone ? rowKey(alone) : undefined) },
      { id: "state", label: "State", button: false, disabled: none, value: sameState, pick: (s) => setState(keysOf(), s as ShotState), options: SHOT_STATES.map((s) => ({ value: s, label: STATE_LABELS[s], disabled: s === "skipped" && hold })) },
      lightDef && { id: "light", label: "Light", button: false, disabled: hold || !lit.length, value: sameLight, pick: (x) => setLight(lit, (x || null) as Light | null), options: lightItems(null).map((x) => ({ value: x.id, label: x.label })) },
      { id: "no-minutes", label: "Clear the duration", disabled: !chosen.some((r) => r.minutes != null), run: () => setMinutes(keysOf(), null) }, "-",
      { id: "remove", label: "Remove from the list", icon: "close", kbd: key("remove"), disabled: none, run: () => removeRows(keysOf()) },
    ] },
    { id: "view", label: "View", entries: [
      { id: "shown", label: "Shots shown", inline: true, value: filter, pick: (x) => pickFilter(x as ListFilter), options: counts, button: { draw: () => <Segmented label="Shots shown" value={filter} onChange={(x) => pickFilter(x as ListFilter)} options={counts} /> } }, "-",
      { id: "sort", label: "Sort by", items: [
        { id: "sort-by", label: "Sort by", inline: true, button: false, value: sorted?.key ?? "", pick: (x) => setSorted(x ? { key: x, dir: sorted?.dir ?? "asc" } : null), options: [{ value: "", label: "The shooting order" }, ...columns.filter((c) => c.sortable && c.key !== "place").map((c) => ({ value: c.key, label: String(c.label) }))] }, "-",
        { id: "sort-dir", label: "Direction", inline: true, button: false, disabled: !sorted, value: sorted?.dir ?? null, pick: (dir) => { if (sorted) setSorted({ key: sorted.key, dir: dir as SortBy["dir"] }); }, options: [{ value: "asc", label: "Ascending" }, { value: "desc", label: "Descending" }] },
      ] },
      { id: "columns", label: "Columns", items: [{ id: "column-cast", label: "Cast", checked: picked.includes(CAST), button: false, run: () => toggleColumn(CAST) }, "-", ...offered.map((d): Command => ({ id: `column-${d.id}`, label: d.name, checked: picked.includes(`p:${d.id}`), button: false, run: () => toggleProp(d) })), "-", { id: "columns-reset", label: "Reset columns", icon: "refresh", button: false, run: () => setVisible(undefined) }] },
    ] },
  ];
  return (
    <Frame app="shotlist" file={f} slate={fileSlate(f)} name={f.name} onRename={(to) => rename(f, to)} menus={menus} bar={["shown", BAR_GAP, "add-shots"]} optionsLabel="The day: date, crew call, location"
      options={<>
        <DateInput size="sm" aria-label="Date" value={doc.date} required onCommit={(date) => save({ date: date! })} />
        <span className="slp-crew">Crew call<TimeInput size="sm" aria-label="Crew call" value={doc.call} onCommit={(call) => save({ call })} /></span>
        <Select size="sm" aria-label="Location" style={{ width: 200 }} value={doc.location ?? ""} onChange={(v) => void save({ location: v || null })}
          options={[{ value: "", label: "No location" }, ...locations.map((l) => ({ value: l.id, label: positionOf(l, defs) ? labelOf(l) : `${labelOf(l)} (no Position)` })), ...(doc.location && !location ? [{ value: doc.location, label: "A location that is gone" }] : [])]} />
      </>}
      dock={{ panels: dockPanels, layout: panels, onLayoutChange: setPanels, onReset: resetPanels, oneSide: tableWidth, onSqueezed: setSqueezed, zoneSizes: { left: 480, right: 300, bottom: 300 } }}
      status={<span>{fmtDate(doc.date, today, true)} ({fmtAhead(doc.date, today)}) · {count(n.all, "shot")}{n.all > 0 && <> · {n.done} done · {n.skipped} skipped</>}{needs.cast.length > 0 && <> · {needs.cast.length} cast</>}{needs.extras.length > 0 && <>, {count(teamIn(files).heads(needs.extras), "extra")}</>} · crew call {doc.call ?? "not set"}{plan && <> · {span(plan.total)} planned, wrap {clockOf(plan.wrap)}{plan.out > 0 && <>, <strong>{plan.out} out of the light</strong></>}</>}{sel.length > 0 && <> · <strong>{sel.length} selected</strong></>}</span>}>
      <div className="sl-mid">
        {sorted && says && (
          <Banner tone="info" icon="sort" className="sl-sorted" title={`Sorted by ${says[0]}, ${says[sorted.dir === "asc" ? 1 : 2]}`}
            action={<>{whole ? <Button size="sm" variant="primary" onClick={makeOrder}>Make this the order</Button> : <Button size="sm" onClick={() => pickFilter("all")}>Show all</Button>}<Button size="sm" variant="quiet" onClick={() => setSorted(null)}>Back to the shooting order</Button></>}>
            The times are those of the shooting order.{!whole && " It can become the order while all rows are shown."}
          </Banner>
        )}
        <div className={cx("sl-pane", drops.over === "list" && "is-drop")} {...drops.target("list", {
          takes: (d) => (FILES.in(d)?.some((id) => map.get(id)?.type === "shot" && !has(id)) ? "Add to the shot list" : null),
          // Where rows are hidden or sorted there is no gap to point at: the shots go to the end.
          onOver: (_d, e, el) => setGap(e && free && rows.length ? { line: insertAt(el, rowEls(el), e, "y").line, layer: layerOf(el) } : null),
          onDrop: (d, e, el) => { setGap(null); addShots(FILES.in(d)!, free && rows.length ? insertAt(el, rowEls(el), e, "y").index : rows.length); },
        })}>
          {shown.length ? (
            <Table className="sl-table" style={{ minWidth: tableWidth }} selectable columns={columns} rows={shown.map((r) => ({ ...cells(r), id: rowKey(r) }))}
              sort={sorted ?? undefined} onSort={sortBy} onHeaderMenu={headerMenu} selected={sel} onSelect={setSel} cursor={cur ?? undefined} onCursor={setCur} onOpen={enter}
              order={{ onMove: (from, to) => void save({ rows: moved(rows, from, to) }), off: sorted ? "Sorted: the rows move in the shooting order only" : whole ? undefined : "Show all to move rows" }}
              above={above} across={(key) => { const r = rowOf(key); return isHeadingRow(r) && r.kind === "block" ? { from: "place", to: lightDef ? "light" : "name", body: <span className="sl-heading">{nameOf(r)}</span> } : null; }}
              rowProps={(key) => ({ className: rowClass(rowOf(key)), onContextMenu: (e: MouseEvent) => menu(key, e) })} />
          ) : empty}
        </div>
      </div>
      {gap && createPortal(<i className="oc-drop-line" style={gap.line} />, gap.layer)}
    </Frame>
  );
}
