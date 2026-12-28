// The Studio half of the shot-list board (#633, #622, #632): a shot list as a window of its own on the real `AppFrame`
// (the list as a table with its entry values as columns, the day, the Properties panel with bulk edit, the docked
// Files panel to drag shots from) and the app's start screen on the real `FileBrowser`. Everything runs on a copy of
// the board's fake day: a state, a duration, a drag, the filter and a sort change the plan, which is the model's own.
// The table is built by hand on the `oc-table` classes: the design system's `Table` has no row across all columns
// (the marks between rows), which the build has to add.
import "@studio/shotlist/shotlist.css";
import "./studio.css";
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import {
  AppFrame, AppIcon, Badge, Banner, Button, Checkbox, Chip, DateInput, EmptyState, FileBrowser, Highlight, Icon, NumberInput, PropertyList, PropertyRow, PropertySection,
  SearchInput, Segmented, Select, TimeInput, Toast,
  clickSelect, cx, dockShow, dockShown, dragKind, dragThing, insertAt, moved, useDropTargets, useSort, type DockLayout, type DockPanel, type Dragged,
} from "@openclapper/design";
import {
  bandCuts, clockOf, DAY_TIMES, fmtLeft, fmtMin, hoursShown, LIGHT_LABELS, LIGHTS, matchesSearch, nextTime, nowLine, slotProblem, type Light, type Slot,
} from "@openclapper/model";
import { Budgets, IdPill, LightTag, PlanStrip, span, Summary, type StripItem } from "@studio/shotlist/plan";
import {
  count, counts, DAY, FILTER_LABEL, FILTERS, LISTS, marksOf, planRows, pic, POOL, ROWS, shotsOf, shows, STATE_ICON, STATE_LABEL, STATES, SUN,
  type Filter, type PoolShot, type Row, type ShotRow, type State,
} from "./data";

export interface ListOpts {
  /** Where the day's head is: a panel at the bottom ("panel", variant A) or above the rows in the middle ("head", variant B). Default "panel". */
  day?: "panel" | "head";
  filter?: Filter;
  /** The rows selected at the start. */
  sel?: string[];
  /** A sorted view at the start. */
  sort?: Sort;
  /** The Files panel open at the left; else it is folded to its rail. */
  files?: boolean;
  /** The Files panel with the filter "State in a shot list: Skipped" in force. */
  filesFilter?: boolean;
  /** A new list without shots. */
  empty?: boolean;
  /** Every shot done or skipped, the filter on Left. */
  allDone?: boolean;
}

type Sort = { key: string; dir: "asc" | "desc" };
const SHOTS_DRAG = dragKind<string[]>("shots");
const SLATE = { glyph: "list", color: 11 } as const;
const MIXED = { value: "", label: "Mixed", disabled: true };

/** The columns after the grip. `words`: how a sorted view names its two directions. */
/** A column in a sentence, where its header is an abbreviation. */
const SAYS: Record<string, string> = { min: "minutes", no: "the shooting order", intext: "INT / EXT" };
const COLUMNS: { key: string; label: string; sorts?: [string, string]; num?: boolean }[] = [
  { key: "no", label: "#", sorts: ["first to last", "last to first"], num: true },
  { key: "id", label: "ID" },
  { key: "time", label: "Time", sorts: ["earliest first", "latest first"] },
  { key: "name", label: "Name" },
  { key: "light", label: "Light", sorts: ["dawn to night", "night to dawn"] },
  { key: "min", label: "Min", sorts: ["shortest first", "longest first"] },
  { key: "state", label: "State", sorts: ["left first", "skipped first"] },
  { key: "intext", label: "INT / EXT", sorts: ["A to Z", "Z to A"] },
  { key: "lens", label: "Lens", sorts: ["shortest first", "longest first"] },
];
const SPAN = COLUMNS.length + 1;

const start = (o: ListOpts): Row[] => (o.empty ? [] : o.allDone ? ROWS.map((r) => (r.state === "left" ? { ...r, state: "done" as const } : r)) : ROWS);

/** One list in its window. */
function ListWindow(o: ListOpts) {
  const [rows, setRows] = useState<Row[]>(() => start(o));
  const [pool, setPool] = useState<PoolShot[]>(POOL);
  const [filter, setFilter] = useState<Filter>(o.filter ?? (o.allDone ? "left" : "all"));
  const [sel, setSel] = useState<string[]>(o.sel ?? []);
  const [anchor, setAnchor] = useState<string | null>(o.sel?.[0] ?? null);
  const [sorted, setSorted] = useState<Sort | null>(o.sort ?? null);
  const [said, setSaid] = useState("");
  const [undo, setUndo] = useState<Row[] | null>(null);
  const [gap, setGap] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [folded, setFolded] = useState(false);
  const inPanel = (o.day ?? "panel") === "panel";
  const first: DockLayout = { left: { tabs: ["files"], collapsed: !(o.files || o.filesFilter || o.empty) }, right: { tabs: ["props"], collapsed: !!(o.files || o.filesFilter || o.empty) }, ...(inPanel ? { bottom: { tabs: ["day"] } } : {}) };
  const [layout, setLayout] = useState(first);
  const drops = useDropTargets();

  const { plan, slots } = planRows(rows);
  const n = counts(rows);
  const marks = marksOf(rows, slots, plan.from);
  const places = new Map(shotsOf(rows).map((r, i) => [r.id, i + 1]));
  const slotOf = (id: string) => slots[rows.findIndex((r) => r.id === id)] ?? null;
  const firstLeft = rows.findIndex((r, i) => r.state === "left" && slots[i]);

  // What is listed: the shooting order, or the shots alone in a sorted view (a block has no place in one).
  const value = (r: ShotRow, key: string): number | string => {
    const s = slotOf(r.id);
    switch (key) {
      case "time": return s ? s.start : Infinity;
      case "light": return r.light ? LIGHTS.indexOf(r.light) : Infinity;
      case "min": return r.minutes ?? Infinity;
      case "state": return STATES.indexOf(r.state);
      case "intext": return r.intext;
      case "lens": return parseFloat(r.lens);
      default: return places.get(r.id)!;
    }
  };
  const inOrder = (list: ShotRow[], s: Sort) => [...list].sort((a, b) => {
    const x = value(a, s.key), y = value(b, s.key), by = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
    // A shot without the value stands last whichever way the view runs.
    return x === Infinity || y === Infinity ? (x === y ? 0 : x === Infinity ? 1 : -1) : s.dir === "asc" ? by : -by;
  });
  const shown: Row[] = sorted ? inOrder(shotsOf(rows).filter((r) => shows(filter, r)), sorted) : rows.filter((r) => shows(filter, r));
  const order = shown.map((r) => r.id);
  const chosen = rows.filter((r) => sel.includes(r.id));

  const patch = (ids: string[], change: Partial<ShotRow>) => setRows((all) => all.map((r) => {
    if (!ids.includes(r.id)) return r;
    // A block cannot be skipped and has no properties of a shot.
    if (r.kind === "block") return { ...r, ...("minutes" in change ? { minutes: change.minutes! } : {}), ...(change.state && change.state !== "skipped" ? { state: change.state } : {}) };
    return { ...r, ...change };
  }));
  const pickFilter = (f: Filter) => { setFilter(f); setSel((s) => s.filter((id) => rows.some((r) => r.id === id && shows(f, r)))); };
  const sortBy = (key: string) => { setSorted(sorted?.key === key ? (sorted.dir === "asc" ? { key, dir: "desc" } : null) : { key, dir: "asc" }); setSel((s) => s.filter((id) => rows.some((r) => r.id === id && r.kind === "shot"))); };

  // A drag among the rows a filter leaves: the row lands right before the listed row it was dropped onto.
  const move = (from: number, to: number) => {
    if (from === to) return;
    const after = moved(shown, from, to), me = after[to], next = after[to + 1];
    setRows((all) => { const rest = all.filter((r) => r.id !== me.id), at = next ? rest.findIndex((r) => r.id === next.id) : rest.findIndex((r) => r.id === after[to - 1].id) + 1; return [...rest.slice(0, at), me, ...rest.slice(at)]; });
  };
  const sort = useSort("y", move);
  /** The sorted view becomes the order: the shots as listed (those a filter hides keep their order behind them), each block after as many shots as before. */
  const makeOrder = () => {
    if (!sorted) return;
    const all = shotsOf(rows), listed = inOrder(all, sorted);
    let before = 0;
    const blocks = rows.flatMap((r) => { if (r.kind === "shot") { before++; return []; } return [{ r, at: before }]; });
    const next: Row[] = [];
    listed.forEach((s, i) => { next.push(...blocks.filter((b) => b.at === i).map((b) => b.r), s); });
    next.push(...blocks.filter((b) => b.at >= listed.length).map((b) => b.r));
    setUndo(rows); setRows(next); setSorted(null); setSaid("");
  };

  const addAt = (ids: string[], at: number) => {
    const fresh = pool.filter((p) => ids.includes(p.id)).map((p): ShotRow => { const { in: _in, ...s } = p; return { ...s, minutes: null, state: "left" }; });
    if (!fresh.length) return;
    const before = shown[at];
    setRows((all) => { const i = before ? all.findIndex((r) => r.id === before.id) : all.length; return [...all.slice(0, i), ...fresh, ...all.slice(i)]; });
    setPool((p) => p.filter((x) => !ids.includes(x.id)));
    setSel(fresh.map((f) => f.id)); setSaid(`${count(fresh.length, "shot")} added`);
  };
  const addBlock = () => setRows((all) => [...all, { kind: "block", id: `b-${all.length}`, name: "Block", minutes: null, state: "left" }]);
  const remove = () => { setRows((all) => all.filter((r) => !sel.includes(r.id))); setSaid(`${count(sel.length, "row")} removed from the list`); setSel([]); };
  const openFiles = () => setLayout(dockShow(layout, "files"));
  const click = (id: string, e: MouseEvent) => {
    if ((e.target as Element).closest("button, input, label, .slb-s-grip")) return;
    setSel(clickSelect(order, sel, anchor, id, e)); if (!e.shiftKey) setAnchor(id);
  };

  // ── The table ──────────────────────────────────────────────────────────────────────────────────────────────────
  const stateCell = (r: Row) => (r.kind === "block"
    ? <Checkbox checked={r.state === "done"} aria-label="Done" onChange={(v) => patch([r.id], { state: v ? "done" : "left" })} />
    : <Segmented className={cx("slb-s-state", `slb-s-state--${r.state}`)} label="State" value={r.state} onChange={(v) => patch([r.id], { state: v as State })}
        options={STATES.map((s) => ({ value: s, icon: STATE_ICON[s], title: STATE_LABEL[s] }))} />);
  const minCell = (r: Row) => (
    <NumberInput className="slb-s-min" size="sm" unit="min" step={5} min={0} max={720} commitOnBlur aria-label="Minutes" placeholder="–" value={r.minutes}
      onChange={(v) => patch([r.id], { minutes: Math.round(v) })} onClear={() => patch([r.id], { minutes: null })} />
  );
  const when = (r: Row, s: Slot | null) => (s && r.state === "left" ? <><b>{clockOf(s.start)}</b><small>–{clockOf(s.end)}</small></> : <small>–</small>);
  const cells = (r: Row, i: number, ghost = false) => {
    const s = slotOf(r.id);
    const grip = sorted
      ? <span className="slb-s-grip is-off" title="Sorted: the order cannot be dragged"><Icon name="grip" /></span>
      : <span className="slb-s-grip" aria-label="Drag to reorder" tabIndex={ghost ? undefined : 0} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i)}><Icon name="grip" /></span>;
    if (r.kind === "block") {
      return <>
        <td className="slb-s-c-grip">{grip}</td><td className="is-num" /><td />
        <td className="slb-s-when">{when(r, s)}</td>
        <td><span className="slb-s-name"><span className="slp-pause__tile slb-s-tile"><Icon name="hourglass" size={12} /></span><strong>{r.name}</strong><Badge icon="hourglass">Block</Badge></span></td>
        <td /><td>{minCell(r)}</td><td>{stateCell(r)}</td><td /><td />
      </>;
    }
    const prob = s && r.state === "left" ? slotProblem(r.light, s) : null;
    return <>
      <td className="slb-s-c-grip">{grip}</td>
      <td className="is-num">{places.get(r.id)}</td>
      <td><IdPill id={{ text: r.code, repeated: false }} no={0} /></td>
      <td className="slb-s-when">{when(r, s)}</td>
      <td><span className="slb-s-name">
        <img className="slb-s-thumb" src={pic(r.scene)} alt="" draggable={false} />
        <strong>{r.name}</strong>
        {prob ? <span className="slp-prob" title={prob}><Icon name="warning" size={12} />{prob}</span> : <span className="slb-s-set">{r.set}</span>}
      </span></td>
      <td><LightTag light={r.light} bare /></td>
      <td>{minCell(r)}</td>
      <td>{stateCell(r)}</td>
      <td>{r.intext}</td>
      <td className="is-num">{r.lens}</td>
    </>;
  };
  const rowClass = (r: Row) => {
    const s = slotOf(r.id);
    return cx("slb-s-row", `is-${r.state}`, r.kind === "block" && "is-block", r.kind === "shot" && r.state === "left" && s && s.state !== "ok" && "is-out");
  };
  const mark = (key: string, kind: string, body: ComponentChildren) => <tr key={key} className="slb-s-markrow"><td colSpan={SPAN}><div className={cx("slp-mark", kind === "wait" && "slp-mark--wait", kind === "now" && "slp-mark--call")}>{body}</div></td></tr>;
  const table = (
    <table className={cx("oc-table slb-s-table", dockShown(layout, "files") && "slb-s-table--own")} role="grid">
      <thead><tr>
        <th className="slb-s-c-grip" aria-label="Order" />
        {COLUMNS.map((c) => {
          const dir = sorted?.key === c.key ? sorted.dir : null;
          return (
            <th key={c.key} className={cx(c.num && "is-num", `slb-s-c-${c.key}`)} aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}>
              {c.sorts ? <button type="button" className="oc-table__sort" onClick={() => sortBy(c.key)}>{c.label}<Icon name={dir === "desc" ? "arrow-down" : dir === "asc" ? "arrow-up" : "sort"} size={12} /></button> : c.label}
            </th>
          );
        })}
      </tr></thead>
      {shown.map((r, i) => {
        const real = rows.indexOf(r);
        return (
          <tbody key={r.id} data-sort data-row style={sort.style(i)}>
            {!sorted && real === firstLeft && mark("now", "now", <><Icon name="clock" size={14} /><b>Now {fmtMin(DAY.now)}</b></>)}
            {!sorted && marks[real].map((m, k) => mark(`${m.kind}${k}`, m.kind, m.kind === "wait" ? <><Icon name="hourglass" size={14} />{m.text}</> : <b>{m.text}</b>))}
            <tr className={rowClass(r)} aria-selected={sel.includes(r.id)} onClick={(e) => click(r.id, e)}>{cells(r, i)}</tr>
          </tbody>
        );
      })}
    </table>
  );
  const sortedCol = sorted && COLUMNS.find((c) => c.key === sorted.key);
  const none = !rows.length
    ? <EmptyState icon="list" title="No shots in this list" action={<Button size="sm" icon="plus" onClick={openFiles}>Add shots</Button>}>Drag shots here from Files.</EmptyState>
    : filter === "left" && n.left === 0
      ? <EmptyState icon="check" title="Nothing left" action={<Button size="sm" onClick={() => pickFilter("all")}>Show all</Button>}>{n.done} done · {n.skipped} skipped</EmptyState>
      : <EmptyState icon="filter" title={`No shot is ${FILTER_LABEL[filter].toLowerCase()}`} action={<Button size="sm" onClick={() => pickFilter("all")}>Show all</Button>} />;

  // ── The day ────────────────────────────────────────────────────────────────────────────────────────────────────
  const hours = hoursShown(SUN), from = Math.min(hours.from, Math.floor(plan.from / 60)), to = Math.max(hours.to, Math.ceil(plan.wrap / 60));
  const pct = (min: number) => `${((min - from * 60) / ((to - from) * 60)) * 100}%`;
  const cuts = bandCuts(SUN, from), line = nowLine(SUN, DAY.now), next = nextTime(SUN, DAY.now);
  const strip: StripItem[] = rows.flatMap((r, i) => {
    const s = slots[i];
    if (!s) return [];
    return [{ key: r.id, start: s.start, end: s.end, label: r.kind === "shot" ? r.code : "", block: r.kind === "block", light: r.kind === "shot" ? r.light : null, out: s.state !== "ok", title: `${r.kind === "shot" ? `${r.code} · ${r.name}` : r.name} · ${clockOf(s.start)}–${clockOf(s.end)}` }];
  });
  const nowBar = (
    <div className="sl-nowline">
      <span className="sl-nowline__at"><Icon name="clock" />Now {fmtMin(DAY.now)}</span>
      <Badge tone="accent" icon={line.phase === "Night" ? "moon" : line.phase === "Day" ? "sun" : "sun-low"}>{line.phase}</Badge>
      {line.next ? <span>{line.next.label} in <strong>{line.next.in}</strong>{line.sunset && <>, sunset in <strong>{line.sunset}</strong></>}</span> : <span>The day's light is over.</span>}
    </div>
  );
  const band = (
    <>
      <div className="sl-band sl-band--now">
        <div className="sl-strip" role="img" aria-label="The day's light: night, blue hour, golden hour, day">
          {cuts.map((c, i) => <span key={i} className={`sl-strip__band sl-strip__band--${c.band}`} style={{ left: pct(c.at), right: `calc(100% - ${pct(cuts[i + 1]?.at ?? to * 60)})` }} />)}
          {[SUN.sunrise, SUN.sunset].map((x, i) => x != null && <span key={i} className="sl-strip__sun" style={{ left: pct(x) }} />)}
        </div>
        <PlanStrip items={strip} pct={pct} call={null} />
        <span className="sl-now" style={{ left: pct(DAY.now) }}><b>Now {fmtMin(DAY.now)}</b></span>
      </div>
      <div className="slp-axis">{Array.from({ length: to - from }, (_, i) => from + i).filter((h) => (h - from) % 2 === 0).map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h % 24).padStart(2, "0")}</span>)}</div>
    </>
  );
  const dayBody = (
    <>
      <dl className="sl-times">
        {DAY_TIMES.map((t) => {
          const at = SUN[t.key]!;
          return <div key={t.key} className={cx(at <= DAY.now && "is-past", next?.key === t.key && "is-next")}><dt>{t.label}</dt><dd>{fmtMin(at)}{next?.key === t.key && <small>in {fmtLeft(at - DAY.now)}</small>}</dd></div>;
        })}
      </dl>
      {band}
      <div className="sl-wx"><Icon name="cloud-rain" /><span className="sl-wx__text is-on">{DAY.forecast}</span><span className="sl-wx__src">Fetched 10:40</span><Button size="sm" icon="cloud">Weather</Button></div>
      <Budgets p={plan} sun={SUN} />
      <Summary p={plan} call={DAY.call} live />
    </>
  );
  const day = inPanel
    ? <div className="sl-day slb-s-day slb-s-day--panel">{nowBar}{dayBody}</div>
    : <div className="sl-day slb-s-day">
        <div className="slb-s-day__head"><Button size="sm" variant="quiet" icon={folded ? "chevron-right" : "chevron-down"} label={folded ? "Show the day" : "Hide the day"} aria-expanded={!folded} onClick={() => setFolded(!folded)} />{nowBar}</div>
        {folded ? band : dayBody}
      </div>;

  // ── Properties ─────────────────────────────────────────────────────────────────────────────────────────────────
  const picked = shotsOf(chosen), blocks = chosen.length - picked.length;
  const same = <T,>(of: (r: Row) => T): T | undefined => (chosen.every((r) => of(r) === of(chosen[0])) ? of(chosen[0]) : undefined);
  const sameShot = <K extends keyof ShotRow>(key: K): ShotRow[K] | undefined => (picked.length && picked.every((r) => r[key] === picked[0][key]) ? picked[0][key] : undefined);
  const choice = (key: "intext" | "lens" | "light", options: { value: string; label: string }[]) => {
    const v = sameShot(key);
    return <Select size="sm" aria-label={key} value={v === undefined ? "" : v ?? "any"} onChange={(x) => patch(picked.map((r) => r.id), { [key]: key === "light" ? (x === "any" ? null : x as Light) : x })} options={[...(v === undefined ? [MIXED] : []), ...options]} />;
  };
  const lightOptions = [...LIGHTS.map((l) => ({ value: l as string, label: LIGHT_LABELS[l] })), { value: "any", label: "Any time" }];
  const lenses = [...new Set([...ROWS, ...POOL].flatMap((r) => (r.kind === "shot" ? [r.lens] : [])))].sort((a, b) => parseFloat(a) - parseFloat(b)).map((l) => ({ value: l, label: l }));
  const states = blocks ? STATES.filter((s) => s !== "skipped") : STATES;
  let inspector: ComponentChildren;
  if (!chosen.length) {
    inspector = (
      <PropertyList>
        <PropertySection title="Shot list">
          <PropertyRow label="Date" value={DAY.dateText} />
          <PropertyRow label="Crew call" value={fmtMin(DAY.call)} />
          <PropertyRow label="Location" value={DAY.place} />
          <PropertyRow label="Shots" value={`${n.all} · ${n.done} done · ${n.skipped} skipped`} />
          <PropertyRow label="Planned" value={span(plan.total)} />
          <PropertyRow label="Wrap" value={clockOf(plan.wrap)} />
        </PropertySection>
      </PropertyList>
    );
  } else {
    const one = chosen.length === 1 ? chosen[0] : null, minutes = same((r) => r.minutes), state = same((r) => r.state);
    const ids = chosen.map((r) => r.id);
    const head = blocks && picked.length ? `${count(picked.length, "shot")} and ${count(blocks, "block")} selected` : `${count(chosen.length, blocks ? "block" : "shot")} selected`;
    inspector = (
      <div className="slb-s-insp">
        {one
          ? one.kind === "shot" ? <><div className="slb-s-insp__art"><img src={pic(one.scene)} alt="" /></div><strong className="slb-s-insp__name">{one.code} · {one.name}</strong></> : <strong className="slb-s-insp__name">{one.name}</strong>
          : <div className="slb-s-insp__many">{picked.length > 0 && <span className="slb-s-pile">{picked.slice(0, 3).map((s) => <img key={s.id} src={pic(s.scene)} alt="" />)}</span>}<strong>{head}</strong><span>A change here goes to all of them.</span></div>}
        <PropertyList>
          <PropertySection title="In this list">
            <PropertyRow label="Minutes">
              <NumberInput key={ids.join()} size="sm" unit="min" step={5} min={0} max={720} commitOnBlur aria-label="Minutes" placeholder={minutes === undefined ? "Mixed" : "–"} value={minutes ?? null}
                onChange={(v) => patch(ids, { minutes: Math.round(v) })} onClear={() => patch(ids, { minutes: null })} />
            </PropertyRow>
            <PropertyRow label="State">
              {one
                ? <Segmented label="State" value={one.state} onChange={(v) => patch(ids, { state: v as State })} options={states.map((s) => ({ value: s, label: STATE_LABEL[s] }))} />
                : <Select size="sm" aria-label="State" value={state ?? ""} onChange={(v) => patch(ids, { state: v as State })} options={[...(state === undefined ? [MIXED] : []), ...states.map((s) => ({ value: s as string, label: STATE_LABEL[s] }))]} />}
            </PropertyRow>
          </PropertySection>
          {picked.length > 0 && <PropertySection title={picked.length === 1 ? "Shot" : "Shots"}>
            {one?.kind === "shot" && <PropertyRow label="Shown as" value={one.code} />}
            <PropertyRow label="Set" value={sameShot("set") ?? "Mixed"} />
            <PropertyRow label="Light">{choice("light", lightOptions)}</PropertyRow>
            <PropertyRow label="INT / EXT">{choice("intext", [{ value: "INT", label: "INT" }, { value: "EXT", label: "EXT" }])}</PropertyRow>
            <PropertyRow label="Lens">{choice("lens", lenses)}</PropertyRow>
          </PropertySection>}
        </PropertyList>
        <div className="slb-s-insp__acts">
          {one?.kind === "shot" && <Button size="sm" icon="external" onClick={() => setSaid(`“${one.code}” opens in its own window`)}>Open</Button>}
          <Button size="sm" variant="quiet" icon="close" onClick={remove}>{one?.kind === "block" ? "Delete the block" : "Remove from the list"}</Button>
        </div>
      </div>
    );
  }

  const files = useFilesPanel(pool, !!o.filesFilter);
  const panels: DockPanel[] = [
    { id: "files", title: "Files", icon: "folder", body: files },
    { id: "props", title: "Properties", icon: "info", body: inspector },
    ...(inPanel ? [{ id: "day", title: "Day", icon: "sun" as const, body: day }] : []),
  ];
  const mine = (d: Dragged) => !!SHOTS_DRAG.in(d) && !sorted;
  const targets = (el: Element) => [...el.querySelectorAll("tbody[data-row]")];

  return (
    <div className="slb-s-win">
      <AppFrame slate={{ kind: "file", ...SLATE }} name={DAY.name} onRename={() => {}}
        tools={<>
          <DateInput size="sm" aria-label="Date" value={DAY.date} required onCommit={() => {}} />
          <span className="slp-crew">Crew call<TimeInput size="sm" aria-label="Crew call" value={fmtMin(DAY.call)} onCommit={() => {}} /></span>
          <Select size="sm" aria-label="Location" style={{ width: 190 }} value="pier" options={[{ value: "", label: "No location" }, { value: "pier", label: DAY.place }, { value: "office", label: "Harbour office" }]} />
        </>}
        action={<Button size="sm" variant="primary" icon="plus" onClick={openFiles}>Add shots</Button>}
        menu={[{ id: "block", label: "Add a block", icon: "hourglass", run: addBlock }, { separator: true }, { id: "dup", label: "Duplicate for the day after", icon: "copy", run: () => {} }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => {} }]}
        second={<>
          <Segmented label="Shots shown" value={filter} onChange={(v) => pickFilter(v as Filter)} options={FILTERS.map((f) => ({ value: f, label: `${FILTER_LABEL[f]} ${n[f]}` }))} />
          <span className="slb-s-grow" />
          <span className="slb-s-sum">{span(plan.total)} planned · wrap {clockOf(plan.wrap)}{plan.out > 0 && <strong> · {plan.out} out of the light</strong>}</span>
        </>}
        dock={{ panels, layout, onLayoutChange: setLayout, oneSide: true, zoneSizes: { left: 400, right: 300, bottom: 250 }, onReset: () => setLayout(first) }}
        status={<>{DAY.dateText} (today) · {count(n.all, "shot")} · {n.done} done · {n.skipped} skipped · crew call {fmtMin(DAY.call)}{sel.length > 0 && <> · {sel.length} selected</>}{said && <> · {said}</>}</>}>
        <div className="slb-s-mid">
          {!inPanel && day}
          {sortedCol && sorted && (
            <Banner tone="info" icon="sort" className="slb-s-sorted" title={`Sorted by ${SAYS[sortedCol.key] ?? sortedCol.label.toLowerCase()}, ${sortedCol.sorts![sorted.dir === "asc" ? 0 : 1]}`}
              action={<><Button size="sm" variant="primary" onClick={makeOrder}>Make this the order</Button><Button size="sm" variant="quiet" onClick={() => setSorted(null)}>Back to the shooting order</Button></>}>
              The times are those of the shooting order. Blocks keep their places.
            </Banner>
          )}
          <div className={cx("slb-s-scroll", drops.over === "list" && "is-drop")}
            {...drops.target("list", {
              accepts: mine,
              onOver: (_d, e, el) => setGap(e ? insertAt(el, targets(el), e, "y").line : null),
              onDrop: (d, e, el) => { addAt(SHOTS_DRAG.in(d)!, insertAt(el, targets(el), e, "y").index); setGap(null); },
            })}>
            {shown.length ? table : none}
            {sort.ghost((i) => <table className="oc-table slb-s-table slb-s-ghost"><tbody><tr className={rowClass(shown[i])}>{cells(shown[i], i, true)}</tr></tbody></table>)}
          </div>
          {undo && <div className="slb-s-toast"><Toast tone="success" action={{ label: "Undo", onClick: () => { setRows(undo); setUndo(null); } }} onDismiss={() => setUndo(null)}>The order was changed</Toast></div>}
        </div>
      </AppFrame>
      {gap && <div className="oc-drop-line" style={gap} />}
    </div>
  );
}

/** The docked Files panel: the project's shots that are not in the list, each with its state in another one, to drag from. */
function useFilesPanel(pool: PoolShot[], filtered: boolean) {
  const [q, setQ] = useState("");
  const [skipped, setSkipped] = useState(filtered);
  const [sel, setSel] = useState<string[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [preview, setPreview] = useState(200);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const list = pool.filter((p) => (!skipped || p.in?.state === "skipped") && matchesSearch(q, [p.code, p.name, p.set]));
  const drag = (id: string) => (e: PointerEvent) => dragThing(e, () => {
    const ids = sel.includes(id) ? sel.filter((x) => byId.has(x)) : [id], f = byId.get(ids[0])!;
    return SHOTS_DRAG.of(ids, { icon: <AppIcon kind="file" glyph="slate" color={1} size={20} />, name: f.code, count: ids.length });
  });
  return (
    <FileBrowser frame={{ kind: "panel", places: false, onPlaces: () => {}, previewSize: preview, onPreviewSize: setPreview }}
      tools={<>
        <SearchInput size="sm" className="slb-s-search" placeholder="Search shots" value={q} onChange={setQ} />
        <Button size="sm" icon="filter" selected={skipped}>Filter</Button>
        {skipped && <Chip onRemove={() => setSkipped(false)}>State in a shot list: Skipped</Chip>}
      </>}
      path={{ items: [{ id: "project", label: "Harbour film" }, { id: "shots", label: "Shots" }] }}
      inspector={null}
      status={<>{list.length === pool.length ? count(pool.length, "shot") : `${list.length} of ${count(pool.length, "shot")}`} · shots only{sel.length > 0 && <> · {sel.length} selected</>}</>}
      view="list" sections={[{ id: "all", ids: list.map((p) => p.id) }]}
      list={{ columns: [{ key: "name", label: "Name" }, { key: "in", label: "In a shot list", width: 200 }] }}
      row={(id) => {
        const p = byId.get(id)!;
        return {
          name: <span className="slb-s-name"><img className="slb-s-thumb" src={pic(p.scene)} alt="" draggable={false} /><strong><Highlight text={p.code} query={q} /></strong><span className="slb-s-set"><Highlight text={p.name} query={q} /></span></span>,
          in: p.in ? <span className="slb-s-in" title={`${STATE_LABEL[p.in.state]} in “${p.in.list}”`}><Badge icon={STATE_ICON[p.in.state]} tone={p.in.state === "done" ? "success" : "neutral"}>{STATE_LABEL[p.in.state]}</Badge><span>{p.in.list}</span></span> : null,
        };
      }}
      card={(id) => ({ name: byId.get(id)!.code, art: <img src={pic(byId.get(id)!.scene)} alt="" /> })}
      empty={<EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => { setQ(""); setSkipped(false); }}>Show all shots</Button>} />}
      selected={sel} onSelect={setSel} cursor={cursor} onCursor={setCursor} onOpen={() => {}}
      item={(id) => ({ onPointerDown: drag(id) }) as JSX.HTMLAttributes<HTMLElement>} />
  );
}

/** A frame's component for a list window with these options. */
export const listWindow = (o: ListOpts = {}) => () => <ListWindow {...o} />;

interface StartOpts { empty?: boolean; sel?: string[]; view?: "cards" | "list" }

/** The Shot list app opened without a list: the coming and the past ones, New, "Browse in Files". */
function StartScreen(o: StartOpts) {
  const [q, setQ] = useState("");
  const [view, setView] = useState(o.view ?? "cards");
  const [sel, setSel] = useState<string[]>(o.sel ?? []);
  const [cursor, setCursor] = useState<string | null>(o.sel?.[0] ?? null);
  const [foldedIds, setFolded] = useState<string[]>([]);
  const [said, setSaid] = useState("");
  const first: DockLayout = { right: { tabs: ["props"] } };
  const [layout, setLayout] = useState(first);
  const all = o.empty ? [] : LISTS, byId = new Map(all.map((l) => [l.id, l]));
  const found = all.filter((l) => matchesSearch(q, [l.name, l.dateText, l.place]));
  const coming = found.filter((l) => !l.past).sort((a, b) => a.date.localeCompare(b.date)), past = found.filter((l) => l.past).sort((a, b) => b.date.localeCompare(a.date));
  const sections = [{ id: "coming", head: { label: "Coming", icon: "calendar-event" as const }, ids: coming.map((l) => l.id) }, { id: "past", head: { label: "Past", icon: "history" as const }, ids: past.map((l) => l.id) }]
    .filter((s) => s.ids.length).map((s) => ({ ...s, folded: foldedIds.includes(s.id) }));
  const one = sel.length === 1 ? byId.get(sel[0]) : null;
  const make = <Button size="sm" variant="primary" icon="plus" onClick={() => setSaid("A new shot list opens in its own window")}>New shot list</Button>;
  const open = (id: string) => setSaid(`“${byId.get(id)?.name}” opens in its own window`);
  const inspector = one ? (
    <div className="slb-s-insp">
      <div className="slb-s-insp__art"><img src={pic(one.scene)} alt="" /></div>
      <strong className="slb-s-insp__name">{one.name}</strong>
      <PropertyList>
        <PropertySection title="Shot list">
          <PropertyRow label="Date" value={`${one.dateText} (${one.ahead})`} />
          <PropertyRow label="Location" value={one.place} />
          <PropertyRow label="Shots" value={one.shots} />
          <PropertyRow label="Done" value={`${one.done} of ${one.shots}`} />
          <PropertyRow label="Skipped" value={one.skipped} />
        </PropertySection>
      </PropertyList>
      <div className="slb-s-insp__acts">
        <Button size="sm" icon="external" onClick={() => open(one.id)}>Open</Button>
        <Button size="sm" variant="quiet" icon="copy">Duplicate for the day after</Button>
        <Button size="sm" variant="quiet" icon="trash">Move to the recycle bin</Button>
      </div>
    </div>
  ) : sel.length ? <div className="slb-s-insp"><div className="slb-s-insp__many"><strong>{count(sel.length, "shot list")} selected</strong></div><div className="slb-s-insp__acts"><Button size="sm" variant="quiet" icon="trash">Move {count(sel.length, "shot list")} to the recycle bin</Button></div></div>
    : <EmptyState icon="info" title="Nothing selected">Select a shot list to see its day.</EmptyState>;
  return (
    <div className="slb-s-win">
      <FileBrowser frame={{ kind: "window", slate: { kind: "app", ...SLATE }, name: "Shot list", action: make, dock: { layout, onLayoutChange: setLayout, onReset: () => setLayout(first) }, panels: { inspector: { id: "props" } } }}
        tools={<><SearchInput size="sm" className="slb-s-search" placeholder="Search shot lists" value={q} onChange={setQ} /><Button size="sm" variant="quiet" icon="folder-open" onClick={() => setSaid("Files opens, narrowed to shot lists")}>Browse in Files</Button></>}
        views={<Segmented label="Shot lists as" value={view} onChange={(v) => setView(v as "cards" | "list")} options={[{ value: "cards", icon: "grid", title: "Cards" }, { value: "list", icon: "list", title: "List" }]} />}
        inspector={inspector}
        status={<>{all.length ? `${count(all.length, "shot list")} · ${all.filter((l) => !l.past).length} coming` : "No shot lists"}{sel.length > 0 && <> · {sel.length} selected</>}{said && <> · {said}</>}</>}
        view={view} sections={sections} onFold={(id) => setFolded((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))}
        list={{ columns: [{ key: "name", label: "Name" }, { key: "date", label: "Date", width: 150 }, { key: "place", label: "Location", width: 170 }, { key: "shots", label: "Shots", numeric: true, width: 64 }, { key: "done", label: "Done", numeric: true, width: 80 }, { key: "skipped", label: "Skipped", numeric: true, width: 76 }] }}
        row={(id) => {
          const l = byId.get(id)!;
          return { name: <span className="slb-s-name"><AppIcon kind="file" {...SLATE} size={24} /><strong><Highlight text={l.name} query={q} /></strong></span>, date: <Highlight text={l.dateText} query={q} />, place: <Highlight text={l.place} query={q} />, shots: l.shots, done: `${l.done} of ${l.shots}`, skipped: l.skipped };
        }}
        card={(id) => { const l = byId.get(id)!; return { name: l.name, query: q, meta: `${l.dateText.slice(0, -5)} · ${count(l.shots, "shot")}`, art: <img src={pic(l.scene)} alt="" draggable={false} />, picture: true, badge: <AppIcon kind="file" {...SLATE} size={28} /> }; }}
        empty={all.length
          ? <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => setQ("")}>Clear the search</Button>} />
          : <EmptyState icon="list" title="No shot list yet" action={make}>One shooting day: its shots in order, with the day's light and forecast.</EmptyState>}
        selected={sel} onSelect={setSel} cursor={cursor} onCursor={setCursor} onOpen={open} />
    </div>
  );
}

/** A frame's component for the start screen with these options. */
export const startScreen = (o: StartOpts = {}) => () => <StartScreen {...o} />;
