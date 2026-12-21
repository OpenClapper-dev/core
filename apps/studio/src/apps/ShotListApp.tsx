// INTERIM (#617): the Shot list app (docs/features/shot-list.md): the project's shot lists by date at the left, the
// open one beside it: name, date and location in the bar, the day's light and forecast, the shots in shooting order
// (added, dragged, removed, ticked). A stopgap until the timeline rethink (#611); its layout is redone with the
// harmonised file browsing (#597).
import "../shots/shots.css";
import "../shotlist/shotlist.css";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Badge, Button, Checkbox, Dialog, DropdownMenu, EmptyState, Icon, NumberInput, SearchInput, Select, SidebarNav, StatusBar, TextInput, BrowserLayout, Toolbar, ToolbarSpacer, cx, moved, useSort, type IconName,
} from "@openclapper/design";
import {
  addDays, clockOf, crossed, dayMinutes, fmtAhead, fmtDate, fmtLeft, isDate, LIGHT_LABELS, LIGHT_SPANS, LIGHTS, lightProperty, localDate, MAX_BLOCK_NAME, MAX_MINUTES, minutesNow, newBlockId,
  parseClock, planDay, planEntries, readShotList, rowKey, shotFacts, shotId, shotLight, shotListBody, shotListRefs, shotRows, slotProblem,
  type DayMinutes, type Light, type Plan, type PresetBody, type ShotChip, type ShotListDoc, type ShotListRow,
} from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { bin, byId, create, loadFiles, rename, useRoot } from "../files";
import { confirm, toast, toastError } from "../hosts";
import { presetsIn } from "../optics";
import { positionOf } from "../places/map";
import { definitionsIn, setValues, type Definition } from "../props";
import { CoverArt, coverOf } from "../shots/Cover";
import { registerFileLook } from "../fileKinds";
import { Day, useNow } from "../shotlist/day";
import { BLOCK_NAMES, Budgets, IdPill, LIGHT_ICON, LightTag, lightLabel, PlanStrip, span, Summary, type StripItem } from "../shotlist/plan";
import type { AppProps } from "./registry";

registerFileLook("shotlist", { glyph: "list", color: 11 });

interface Ctx { files: Map<string, FileRec>; presets: Map<string, PresetBody>; defs: Definition[] }
const live = (ctx: Ctx, id: string | null) => { const f = id ? ctx.files.get(id) : undefined; return f && !f.deleted_at ? f : undefined; };

export function ShotListApp({ win, projectId, setTitle, setRoute, open }: AppProps) {
  const root = { project: projectId };
  const { files } = useRoot(root);
  const now = useNow();
  const today = localDate(now);
  const ctx = useMemo<Ctx>(() => ({ files: byId(files ?? []), presets: new Map(presetsIn(files).map((p) => [p.id, p.body])), defs: definitionsIn(files) }), [files]);
  const lists = (files ?? []).filter((f) => f.type === "shotlist" && !f.deleted_at).map((f) => ({ f, date: readShotList(f.body, f.refs).date })).sort((a, b) => a.date.localeCompare(b.date) || a.f.name.localeCompare(b.f.name));
  const asked = win.resource?.type === "shotlist" ? win.resource.id : null;
  const [cur, setCur] = useState<string | null>(asked);
  useEffect(() => { if (asked) setCur(asked); }, [asked, win.stateSeq]);
  // Opened without a list: the next dated one, else the last one.
  const shown = lists.find((l) => l.f.id === cur)?.f ?? lists.find((l) => l.date >= today)?.f ?? lists.at(-1)?.f ?? null;
  useEffect(() => { setTitle(shown ? `Shot list · ${shown.name}` : "Shot list"); setRoute(shown?.id ?? ""); }, [shown?.id, shown?.name]);

  const make = async () => {
    const id = crypto.randomUUID();
    try { await create(root, "shotlist", { id, body: { date: today } }); setCur(id); } catch (e) { toastError(e); }
  };
  const item = (l: (typeof lists)[number]) => ({ id: l.f.id, label: `${fmtDate(l.date, today)} · ${l.f.name}`, icon: "calendar-event" as IconName, count: (l.f.refs ?? []).filter((r) => r.kind === "item").length });

  if (files && !lists.length) {
    return (
      <div className="sl-win">
        <EmptyState icon="list" title="No shot list yet" action={<Button variant="primary" icon="plus" onClick={() => void make()}>New shot list</Button>}>
          A shot list is one shooting day: its shots in the order they are shot, with the day's light and the forecast at its location.
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="sl-win">
      {shown
        ? <ListView key={shown.id} f={shown} ctx={ctx} now={now} open={open} onGone={() => setCur(null)}
            sidebar={<div className="sl-side">
              <SidebarNav value={shown.id} onChange={setCur} sections={[
                { label: "Coming", items: lists.filter((l) => l.date >= today).map(item) },
                { label: "Past", items: lists.filter((l) => l.date < today).reverse().map(item) },
              ].filter((s) => s.items.length)} />
              <div className="sl-side__foot"><Button icon="plus" onClick={() => void make()}>New shot list</Button></div>
            </div>} />
        : <EmptyState icon="list" title="Loading the shot lists" />}
    </div>
  );
}

/**
 * One list. What it shows is the stored file, or the change being saved until the store has it again, so a drag or
 * a tick shows at once. A save sends the whole list, body and references: the last one wins (docs/features/shot-list.md).
 */
function ListView({ f, ctx, now, open, onGone, sidebar }: { f: FileRec; ctx: Ctx; now: Date; open: AppProps["open"]; onGone: () => void; sidebar: ComponentChildren }) {
  const today = localDate(now);
  const stored = readShotList(f.body, f.refs);
  const [pending, setPending] = useState<ShotListDoc | null>(null);
  const saving = useRef(0);
  const doc = pending ?? stored;
  const [name, setName] = useState(f.name);
  useEffect(() => setName(f.name), [f.name]);
  const [call, setCall] = useState(doc.call ?? "");
  useEffect(() => setCall(doc.call ?? ""), [doc.call]);
  const [adding, setAdding] = useState(false);
  const missing = new Set((f.refs ?? []).filter((r) => r.missing).map((r) => r.to));

  const save = async (next: ShotListDoc) => {
    setPending(next);
    saving.current++;
    try { await api.putFile(f.id, { body: shotListBody(next) as unknown as Record<string, unknown>, refs: shotListRefs(next) }); } catch (e) { toastError(e); }
    finally { await loadFiles({ project: f.project_id! }, [f.id]); if (--saving.current === 0) setPending(null); }
  };
  const setRows = (rows: ShotListRow[]) => void save({ ...doc, rows });
  const commitName = () => { const n = name.trim(); if (!n || n === f.name) { setName(f.name); return; } void rename(f, n).catch((e) => { toastError(e); setName(f.name); }); };
  const commitCall = (v: string) => { const m = v.trim() ? parseClock(v) : null; const c = m == null ? null : clockOf(m); if (v.trim() && m == null) { setCall(doc.call ?? ""); return; } if (c !== doc.call) void save({ ...doc, call: c }); };
  const location = live(ctx, doc.location);
  const locations = [...ctx.files.values()].filter((x) => x.type === "location" && !x.deleted_at && !x.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const pos = location ? positionOf(location, ctx.defs) : null;
  const place = location ? { name: location.name, position: pos } : null;
  const shots = shotRows(doc.rows);
  const done = shots.filter((e) => e.done).length;
  const duplicate = async () => {
    const id = crypto.randomUUID();
    const fresh = { ...doc, date: addDays(doc.date, 1), rows: doc.rows.map((r) => ({ ...r, done: false })) };
    try {
      await create({ project: f.project_id! }, "shotlist", { id, name: `${f.name} copy`.slice(0, 120), body: shotListBody(fresh) as unknown as Record<string, unknown> });
      await api.putFile(id, { refs: shotListRefs(fresh) });
      await loadFiles({ project: f.project_id! }, [id]);
      toast("Duplicated for the day after");
    } catch (e) { toastError(e); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Move “${f.name}” to the bin?`, message: "Its shots stay in the project; the list can be restored from the recycle bin for 30 days.", confirmLabel: "Move to bin", danger: true }))) return;
    try { await bin({ project: f.project_id! }, [f.id]); onGone(); } catch (e) { toastError(e); }
  };
  const openShot = (id: string) => open({ app: "shot", resource: { type: "shot", id } });
  const addBlock = (id: string) => { const b = BLOCK_NAMES.find((x) => x[0] === id); setRows([...doc.rows, { kind: "block", id: newBlockId(), name: b?.[0] ?? "Block", minutes: b?.[1] ?? 30, done: false }]); };

  // The plan: the rows from the crew call (or, on the list's own day, what is left from now) in their light.
  const sun = useMemo(() => (pos ? dayMinutes(doc.date, pos.lat, pos.lng) : null), [doc.date, pos?.lat, pos?.lng]);
  const lightDef = lightProperty(ctx.defs);
  const lightOf = (shot: string) => shotLight(live(ctx, shot)?.values, ctx.defs);
  const callMin = doc.call ? parseClock(doc.call) : null;
  const nowMin = doc.date === today ? minutesNow(now) : null;
  const p = sun ? planDay(planEntries(doc.rows, lightOf), sun, callMin, nowMin) : null;
  const labels = rowLabels(doc.rows, ctx);
  const planHead = p && sun ? {
    from: p.from, wrap: p.wrap, mark: nowMin == null && callMin != null,
    band: (pct: (m: number) => string) => <PlanStrip pct={pct} call={nowMin == null ? callMin : null} items={doc.rows.flatMap((r, i): StripItem[] => {
      const s = p.slots[i];
      if (!s) return [];
      return [{ key: rowKey(r), start: s.start, end: s.end, label: labels[i], block: r.kind === "block", light: r.kind === "shot" ? lightOf(r.shot) : null, out: s.state !== "ok",
        title: `${r.kind === "block" ? r.name : `${labels[i]} · ${live(ctx, r.shot)?.name ?? "A shot that is gone"}`} · ${clockOf(s.start)}–${clockOf(s.end)}` }];
    })} />,
    after: <><Budgets p={p} sun={sun} /><Summary p={p} call={callMin} live={nowMin != null} noLight={!lightDef} /></>,
  } : undefined;

  return (
    <>
      <BrowserLayout sidebarWidth={248} sidebarMax={360} style={{ height: "100%" }}
        toolbar={<Toolbar>
          <TextInput className="sl-name" aria-label="Name" maxLength={120} value={name} onInput={(e) => setName(e.currentTarget.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setName(f.name); e.currentTarget.blur(); } }} />
          <TextInput className="sl-date" aria-label="Date" type="date" icon="calendar" value={doc.date} onChange={(e) => { const v = e.currentTarget.value; if (isDate(v) && v !== doc.date) void save({ ...doc, date: v }); }} />
          <span className="slp-crew" title="Crew call: when the day starts for the crew; the plan starts there"><Icon name="clock" />Crew call
            <TextInput className="slp-crew__at" aria-label="Crew call" type="time" value={call} onInput={(e) => setCall(e.currentTarget.value)} onBlur={(e) => commitCall(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
          </span>
          <Icon name="pin" />
          <Select aria-label="Location" style={{ width: 220 }} value={doc.location ?? ""} onChange={(v) => void save({ ...doc, location: v || null })}
            options={[{ value: "", label: "No location" }, ...locations.map((l) => ({ value: l.id, label: positionOf(l, ctx.defs) ? l.name : `${l.name} (no Position)` })),
              ...(doc.location && !location ? [{ value: doc.location, label: "A location that is gone" }] : [])]} />
          <ToolbarSpacer />
          <DropdownMenu icon="hourglass" label="Add block" align="end" onSelect={addBlock}
            items={[...BLOCK_NAMES.map(([n, min]) => ({ id: n, label: `${n} · ${fmtLeft(min)}`, icon: "hourglass" as IconName })), { separator: true as const }, { id: "other", label: "Another block", icon: "plus" as IconName }]} />
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add shots</Button>
          <DropdownMenu icon="more" variant="quiet" align="end" onSelect={(id) => void (id === "dup" ? duplicate() : id === "bin" ? remove() : undefined)}
            items={[{ id: "dup", label: "Duplicate for the day after", icon: "copy" }, { separator: true }, { id: "bin", label: "Move to bin", icon: "trash" }]} />
        </Toolbar>}
        sidebar={sidebar}
        statusBar={<StatusBar>{fmtDate(doc.date, today, true)} ({fmtAhead(doc.date, today)}) · {shots.length ? `${shots.length} shots · ${done} of ${shots.length} done` : "No shots"} · crew call {doc.call ?? "not set"}{p && <> · {span(p.total)} planned, wrap {clockOf(p.wrap)}{p.out > 0 && <strong> · {p.out} out of the light</strong>}</>}</StatusBar>}>
        <div className="st-scroll">
          <Day date={doc.date} place={place} now={now} plan={planHead} onOpenPlace={location ? () => open({ app: "location", resource: { type: "location", id: location.id } }) : undefined} />
          {doc.rows.length
            ? <Rows doc={doc} ctx={ctx} missing={missing} labels={labels} p={p} sun={sun} callMin={callMin} live={nowMin != null} lightOf={lightOf} lightDef={lightDef?.id ?? null} onRows={setRows} onOpenShot={openShot} />
            : <EmptyState icon="film" title="No shots in this list" action={<Button icon="plus" onClick={() => setAdding(true)}>Add shots</Button>}>Add the shots of this day, then drag them into the order they are shot.</EmptyState>}
        </div>
      </BrowserLayout>
      {adding && <Picker title={`Add shots to ${fmtDate(doc.date, today)} · ${f.name}`} ctx={ctx} have={shots.map((e) => e.shot)} onClose={() => setAdding(false)}
        onAdd={(ids) => { setAdding(false); setRows([...doc.rows, ...ids.map((shot): ShotListRow => ({ kind: "shot", shot, done: false, minutes: null }))]); }} />}
    </>
  );
}

/** The shot's picture: its cover through its frame, or the shot's glyph. */
const Thumb = ({ f, ctx }: { f: FileRec | undefined; ctx: Ctx }) => (
  <span className="sl-thumb">{f && coverOf(f, ctx.files) ? <CoverArt f={f} files={ctx.files} presets={ctx.presets} /> : <Icon name={f ? "film" : "warning"} size={14} />}</span>
);
/** The shot's filled short properties: a choice or a number with its name, a yes/no as a tick or a cross. */
const Chips = ({ chips }: { chips: ShotChip[] }) => (
  <span className="sl-props">{chips.map((p) => ("yes" in p ? <Badge key={p.name} icon={p.yes ? "check" : "close"}>{p.name}</Badge> : <Badge key={p.name}><span className="sl-props__name">{p.name}</span> {p.value}</Badge>))}</span>
);
const nameOf = (ctx: Ctx) => (id: string) => ctx.files.get(id)?.name;
/** What names each row: a shot's ID, else its running number ("#9"); a block nothing. */
function rowLabels(rows: readonly ShotListRow[], ctx: Ctx): string[] {
  let n = 0;
  return rows.map((r) => (r.kind === "shot" ? (n++, shotId(live(ctx, r.shot)?.values, ctx.defs) ?? `#${n}`) : ""));
}

/** A duration typed in minutes, saved when it is left. */
const Minutes = ({ value, onSet }: { value: number | null; onSet: (m: number) => void }) => (
  <span data-nodrag><NumberInput className="slp-min" size="sm" unit="min" step={5} min={0} max={MAX_MINUTES} commitOnBlur aria-label="Duration" placeholder="–" value={value} onChange={(m) => { const r = Math.round(m); if (r !== value) onSet(r); }} /></span>
);
/** A block's name, saved when it is left. */
function BlockName({ value, onSet }: { value: string; onSet: (n: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <TextInput size="sm" className="slp-pause__name" aria-label="Name of the block" value={v} maxLength={MAX_BLOCK_NAME} onInput={(e) => setV(e.currentTarget.value)} onBlur={() => { if (v !== value) onSet(v); }} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setV(value); e.currentTarget.blur(); } }} />;
}

interface RowsProps {
  doc: ShotListDoc; ctx: Ctx; missing: ReadonlySet<string>; labels: string[]; p: Plan | null; sun: DayMinutes | null; callMin: number | null; live: boolean;
  lightOf: (shot: string) => Light | null; lightDef: string | null; onRows: (rows: ShotListRow[]) => void; onOpenShot: (id: string) => void;
}

/**
 * The list in shooting order as an agenda: shots and blocks, dragged by the handle (or Alt with the arrows on it),
 * ticked, removed; between them the crew call, the sun's times the day passes and the waits.
 */
function Rows({ doc, ctx, missing, labels, p, sun, callMin, live: isLive, lightOf, lightDef, onRows, onOpenShot }: RowsProps) {
  const rows = doc.rows;
  const sort = useSort("y", (from, to) => onRows(moved(rows, from, to)));
  const patch = (i: number, c: Partial<{ done: boolean; minutes: number | null; name: string }>) => onRows(rows.map((x, k) => (k === i ? ({ ...x, ...c } as ShotListRow) : x)));
  const setLight = (shot: string, l: Light | null) => { if (lightDef) void setValues(live(ctx, shot)!.project_id!, [shot], { [lightDef]: l }).catch(toastError); };
  /** The start of the row planned before this one. */
  const before = (i: number) => { for (let k = i - 1; k >= 0; k--) if (p?.slots[k]) return p.slots[k]!.start; return (p?.from ?? 0) - 1; };
  const firstPlanned = p ? p.slots.findIndex((s) => s) : -1;

  const row = (i: number, ghost = false) => {
    const r = rows[i], s = p?.slots[i] ?? null;
    const grip = <span className="sl-row__grip" aria-label="Drag to reorder" tabIndex={ghost ? undefined : 0} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i, rows.length)}><Icon name="grip" /></span>;
    const when = <span className="slp-when">{s ? <><b>{clockOf(s.start)}</b><small>–{clockOf(s.end)}</small></> : p ? <small>done</small> : null}</span>;
    const tick = <span data-nodrag><Checkbox checked={r.done} onChange={(v) => patch(i, { done: v })} aria-label="Done" /></span>;
    const shotAlive = r.kind === "shot" && !missing.has(r.shot) && !!live(ctx, r.shot);
    const light = r.kind === "shot" ? lightOf(r.shot) : null;
    const lightItems = lightDef && shotAlive ? [{ heading: "Light" }, ...LIGHTS.map((l) => ({ id: `light:${l}`, label: `${LIGHT_LABELS[l]}: ${LIGHT_SPANS[l]}`, icon: LIGHT_ICON[l], checked: light === l })), { id: "light:", label: "No value: any time", icon: LIGHT_ICON.any, checked: light == null }, { separator: true as const }] : [];
    const pick = (id: string) => {
      if (id.startsWith("light:") && r.kind === "shot") setLight(r.shot, (id.slice(6) || null) as Light | null);
      if (id === "after") onRows([...rows.slice(0, i + 1), { kind: "block", id: newBlockId(), name: "Pause", minutes: 15, done: false }, ...rows.slice(i + 1)]);
      if (id === "clear") patch(i, { minutes: null });
      if (id === "remove") onRows(rows.filter((_, k) => k !== i));
    };
    const menu = (
      <span data-nodrag><DropdownMenu icon="more" variant="quiet" size="sm" align="end" onSelect={pick}
        items={[...lightItems, { id: "after", label: "Add a block after this", icon: "hourglass" as IconName },
          ...(r.kind === "shot" && r.minutes != null ? [{ id: "clear", label: "Clear the duration", icon: "close" as IconName }] : []),
          { separator: true as const }, { id: "remove", label: "Remove from the list", icon: "close" as IconName }]} /></span>
    );
    if (r.kind === "block") {
      return (
        <>
          {grip}<span className="sl-row__no slp-no" />{when}
          <span className="slp-pause__tile"><Icon name="hourglass" size={14} /></span>
          <span className="sl-row__main" data-nodrag><BlockName value={r.name} onSet={(n) => patch(i, { name: n })} /></span>
          <Badge icon="hourglass">Block</Badge>
          <Minutes value={r.minutes} onSet={(m) => patch(i, { minutes: m })} />{tick}{menu}
        </>
      );
    }
    const shot = missing.has(r.shot) ? undefined : live(ctx, r.shot);
    const facts = shotFacts(shot?.values, ctx.defs, nameOf(ctx));
    const prob = s && slotProblem(light, s);
    const no = rows.slice(0, i + 1).filter((x) => x.kind === "shot").length;
    return (
      <>
        {grip}
        <span className="sl-row__no slp-no"><IdPill id={labels[i] === `#${no}` ? null : labels[i]} no={no} /></span>
        {when}
        <Thumb f={shot} ctx={ctx} />
        <span className="sl-row__main">
          <span className="sl-row__name">{shot?.name ?? "A shot that is gone (in the bin or deleted)"}</span>
          {prob ? <span className="slp-prob"><Icon name="warning" size={12} />{prob}</span> : <span className="sl-row__set">{facts.set ? <><Icon name="building" size={12} />{facts.set}</> : shot ? "No set" : ""}</span>}
        </span>
        {lightDef && shotAlive && <span data-nodrag><DropdownMenu className="slp-pick" variant="quiet" size="sm" label={<LightTag light={light} bare />} onSelect={pick} items={lightItems.slice(1, -1)} /></span>}
        <Chips chips={facts.chips} />
        <Minutes value={r.minutes} onSet={(m) => patch(i, { minutes: m })} />
        {tick}{menu}
      </>
    );
  };
  const marks = (i: number) => {
    const r = rows[i], s = p?.slots[i];
    if (!s || !sun) return null;
    return <>
      {i === firstPlanned && !isLive && callMin != null && <div className="slp-mark slp-mark--call"><Icon name="clock" size={14} /><b>Crew call {clockOf(callMin)}</b></div>}
      {crossed(sun, before(i), s.start).map((c) => <div key={c.key} className="slp-mark"><b>{c.label} {clockOf(c.at)}</b></div>)}
      {r.kind === "shot" && s.wait > 0 && s.window && <div className="slp-mark slp-mark--wait"><Icon name="hourglass" size={14} />Waits {fmtLeft(s.wait)} for {lightLabel(lightOf(r.shot)).toLowerCase()} ({clockOf(s.window[0])})</div>}
    </>;
  };
  const cls = (i: number) => { const r = rows[i], s = p?.slots[i]; return cx("sl-row", r.kind === "block" && "slp-pause", r.done && "is-done", r.kind === "shot" && missing.has(r.shot) && "is-missing", r.kind === "shot" && s && slotProblem(lightOf(r.shot), s) && "is-out"); };
  return (
    <div className="sl-rows">
      {rows.map((r, i) => (
        <div key={rowKey(r)} data-sort style={sort.style(i)}>
          {marks(i)}
          <div className={cls(i)} title={r.kind === "shot" && live(ctx, r.shot) ? "Double-click to open the shot" : undefined}
            onDblClick={(ev) => { if (r.kind === "shot" && !(ev.target as HTMLElement).closest("[data-nodrag], button, input, .sl-row__grip") && live(ctx, r.shot)) onOpenShot(r.shot); }}>
            {row(i)}
          </div>
        </div>
      ))}
      {sort.ghost((from) => <div className="sl-rows"><div className={cx(cls(from), "sl-row--ghost")}>{row(from, true)}</div></div>)}
    </div>
  );
}

/** Adding shots: the project's shots; those already in the list are shown and not offered. */
function Picker({ title, ctx, have, onAdd, onClose }: { title: string; ctx: Ctx; have: string[]; onAdd: (ids: string[]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const all = [...ctx.files.values()].filter((f) => f.type === "shot" && !f.deleted_at && !f.internal_of).map((f) => ({ f, facts: shotFacts(f.values, ctx.defs, nameOf(ctx)) }))
    .filter((x) => `${x.f.name} ${x.facts.set ?? ""}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.f.name.localeCompare(b.f.name, undefined, { numeric: true }));
  // Those that can be added first; the ones already in the list after them.
  const shots = [...all.filter((x) => !have.includes(x.f.id)), ...all.filter((x) => have.includes(x.f.id))];
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const n = picked.length;
  return (
    <Dialog className="sl-picker" title={title} onClose={onClose}
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!n} onClick={() => onAdd(picked)}>{n === 0 ? "Add shots" : n === 1 ? "Add 1 shot" : `Add ${n} shots`}</Button></>}>
      <SearchInput value={q} onChange={setQ} placeholder="Search shots and sets" />
      <div className="sl-picks">
        {!shots.length && <EmptyState icon="slate" title={q ? "No shot matches" : "No shots in this project yet"} />}
        {shots.map(({ f, facts }) => {
          const taken = have.includes(f.id);
          return (
            <label key={f.id} className={cx("sl-pick", taken && "is-taken")}>
              <Checkbox checked={taken || picked.includes(f.id)} disabled={taken} onChange={() => toggle(f.id)} />
              <Thumb f={f} ctx={ctx} />
              <span className="sl-row__main"><span className="sl-row__name">{f.name}</span><span className="sl-row__set">{facts.set ?? "No set"}</span></span>
              {taken ? <span className="sl-pick__taken">In this list</span> : <Chips chips={facts.chips} />}
            </label>
          );
        })}
      </div>
    </Dialog>
  );
}
