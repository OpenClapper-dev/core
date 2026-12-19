// INTERIM (#617): the Shot list app (docs/features/shot-list.md): the project's shot lists by date at the left, the
// open one beside it: name, date and location in the bar, the day's light and forecast, the shots in shooting order
// (added, dragged, removed, ticked). A stopgap until the timeline rethink (#611); its layout is redone with the
// harmonised file browsing (#597).
import "../shots/shots.css";
import "../shotlist/shotlist.css";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Badge, Button, Checkbox, Dialog, DropdownMenu, EmptyState, Icon, SearchInput, Select, SidebarNav, StatusBar, TextInput, BrowserLayout, Toolbar, ToolbarSpacer, cx, moved, useSort, type IconName,
} from "@openclapper/design";
import { addDays, fmtAhead, fmtDate, isDate, localDate, readShotList, shotFacts, shotListRefs, type PresetBody, type ShotChip, type ShotListDoc } from "@openclapper/model";
import * as api from "../api";
import type { FileRec } from "../api";
import { bin, byId, create, loadFiles, rename, useRoot } from "../files";
import { confirm, toast, toastError } from "../hosts";
import { presetsIn } from "../optics";
import { positionOf } from "../places/map";
import { definitionsIn, type Definition } from "../props";
import { CoverArt, coverOf } from "../shots/Cover";
import { registerFileLook } from "../fileKinds";
import { Day, useNow } from "../shotlist/day";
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
 * a tick shows at once. A save sends the whole list: the last one wins (docs/features/shot-list.md).
 */
function ListView({ f, ctx, now, open, onGone, sidebar }: { f: FileRec; ctx: Ctx; now: Date; open: AppProps["open"]; onGone: () => void; sidebar: ComponentChildren }) {
  const today = localDate(now);
  const stored = readShotList(f.body, f.refs);
  const [pending, setPending] = useState<ShotListDoc | null>(null);
  const saving = useRef(0);
  const doc = pending ?? stored;
  const [name, setName] = useState(f.name);
  useEffect(() => setName(f.name), [f.name]);
  const [adding, setAdding] = useState(false);
  const missing = new Set((f.refs ?? []).filter((r) => r.missing).map((r) => r.to));

  const save = async (next: ShotListDoc, part: { body?: boolean; refs?: boolean }) => {
    setPending(next);
    saving.current++;
    try {
      await api.putFile(f.id, {
        ...(part.body ? { body: { date: next.date, ...(next.notes ? { notes: next.notes } : {}) } } : {}),
        ...(part.refs ? { refs: shotListRefs(next) } : {}),
      });
    } catch (e) { toastError(e); }
    finally { await loadFiles({ project: f.project_id! }, [f.id]); if (--saving.current === 0) setPending(null); }
  };
  const setEntries = (entries: ShotListDoc["entries"]) => void save({ ...doc, entries }, { refs: true });
  const commitName = () => { const n = name.trim(); if (!n || n === f.name) { setName(f.name); return; } void rename(f, n).catch((e) => { toastError(e); setName(f.name); }); };
  const location = live(ctx, doc.location);
  const locations = [...ctx.files.values()].filter((x) => x.type === "location" && !x.deleted_at && !x.internal_of).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const place = location ? { name: location.name, position: positionOf(location, ctx.defs) } : null;
  const done = doc.entries.filter((e) => e.done).length;
  const duplicate = async () => {
    const id = crypto.randomUUID();
    try {
      await create({ project: f.project_id! }, "shotlist", { id, name: `${f.name} copy`.slice(0, 120), body: { date: addDays(doc.date, 1), ...(doc.notes ? { notes: doc.notes } : {}) } });
      await api.putFile(id, { refs: shotListRefs({ location: doc.location, entries: doc.entries.map((e) => ({ ...e, done: false })) }) });
      await loadFiles({ project: f.project_id! }, [id]);
      toast("Duplicated for the day after");
    } catch (e) { toastError(e); }
  };
  const remove = async () => {
    if (!(await confirm({ title: `Move “${f.name}” to the bin?`, message: "Its shots stay in the project; the list can be restored from the recycle bin for 30 days.", confirmLabel: "Move to bin", danger: true }))) return;
    try { await bin({ project: f.project_id! }, [f.id]); onGone(); } catch (e) { toastError(e); }
  };
  const openShot = (id: string) => open({ app: "shot", resource: { type: "shot", id } });

  return (
    <>
      <BrowserLayout sidebarWidth={248} sidebarMax={360} style={{ height: "100%" }}
        toolbar={<Toolbar>
          <TextInput className="sl-name" aria-label="Name" maxLength={120} value={name} onInput={(e) => setName(e.currentTarget.value)} onBlur={commitName} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setName(f.name); e.currentTarget.blur(); } }} />
          <TextInput className="sl-date" aria-label="Date" type="date" icon="calendar" value={doc.date} onChange={(e) => { const v = e.currentTarget.value; if (isDate(v) && v !== doc.date) void save({ ...doc, date: v }, { body: true }); }} />
          <Icon name="pin" />
          <Select aria-label="Location" style={{ width: 240 }} value={doc.location ?? ""} onChange={(v) => void save({ ...doc, location: v || null }, { refs: true })}
            options={[{ value: "", label: "No location" }, ...locations.map((l) => ({ value: l.id, label: positionOf(l, ctx.defs) ? l.name : `${l.name} (no Position)` })),
              ...(doc.location && !location ? [{ value: doc.location, label: "A location that is gone" }] : [])]} />
          <ToolbarSpacer />
          <Button variant="primary" icon="plus" onClick={() => setAdding(true)}>Add shots</Button>
          <DropdownMenu icon="more" variant="quiet" align="end" onSelect={(id) => void (id === "dup" ? duplicate() : id === "bin" ? remove() : undefined)}
            items={[{ id: "dup", label: "Duplicate for the day after", icon: "copy" }, { separator: true }, { id: "bin", label: "Move to bin", icon: "trash" }]} />
        </Toolbar>}
        sidebar={sidebar}
        statusBar={<StatusBar>{fmtDate(doc.date, today, true)} ({fmtAhead(doc.date, today)}) · {doc.entries.length ? `${doc.entries.length} shots · ${done} of ${doc.entries.length} done` : "No shots"}</StatusBar>}>
        <div className="st-scroll">
          <Day date={doc.date} place={place} now={now} onOpenPlace={location ? () => open({ app: "location", resource: { type: "location", id: location.id } }) : undefined} />
          {doc.entries.length
            ? <Rows doc={doc} ctx={ctx} missing={missing} onEntries={setEntries} onOpenShot={openShot} />
            : <EmptyState icon="film" title="No shots in this list" action={<Button icon="plus" onClick={() => setAdding(true)}>Add shots</Button>}>Add the shots of this day, then drag them into the order they are shot.</EmptyState>}
        </div>
      </BrowserLayout>
      {adding && <Picker title={`Add shots to ${fmtDate(doc.date, today)} · ${f.name}`} ctx={ctx} have={doc.entries.map((e) => e.shot)} onClose={() => setAdding(false)}
        onAdd={(ids) => { setAdding(false); setEntries([...doc.entries, ...ids.map((shot) => ({ shot, done: false }))]); }} />}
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

/** The shots in shooting order: dragged by the handle (or Alt with the arrows on it), ticked, removed from the list. */
function Rows({ doc, ctx, missing, onEntries, onOpenShot }: { doc: ShotListDoc; ctx: Ctx; missing: ReadonlySet<string>; onEntries: (e: ShotListDoc["entries"]) => void; onOpenShot: (id: string) => void }) {
  const entries = doc.entries;
  const sort = useSort("y", (from, to) => onEntries(moved(entries, from, to)));
  const row = (i: number, ghost = false) => {
    const e = entries[i], shot = missing.has(e.shot) ? undefined : live(ctx, e.shot);
    const facts = shotFacts(shot?.values, ctx.defs, nameOf(ctx));
    return (
      <>
        <span className="sl-row__grip" aria-label="Drag to reorder" tabIndex={ghost ? undefined : 0} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i, entries.length)}><Icon name="grip" /></span>
        <span className="sl-row__no">{i + 1}</span>
        <Thumb f={shot} ctx={ctx} />
        <span className="sl-row__main">
          <span className="sl-row__name">{shot?.name ?? "A shot that is gone (in the bin or deleted)"}</span>
          <span className="sl-row__set">{facts.set ? <><Icon name="building" size={12} />{facts.set}</> : shot ? "No set" : ""}</span>
        </span>
        <Chips chips={facts.chips} />
        <span data-nodrag><Checkbox className="sl-done" checked={e.done} onChange={(v) => onEntries(entries.map((x, k) => (k === i ? { ...x, done: v } : x)))} aria-label="Done" /></span>
        <Button variant="quiet" size="sm" icon="close" label="Remove from the list" onClick={() => onEntries(entries.filter((_, k) => k !== i))} />
      </>
    );
  };
  return (
    <div className="sl-rows">
      {entries.map((e, i) => (
        <div key={e.shot} data-sort className={cx("sl-row", e.done && "is-done", missing.has(e.shot) && "is-missing")} style={sort.style(i)}
          title={live(ctx, e.shot) ? "Double-click to open the shot" : undefined} onDblClick={(ev) => { if (!(ev.target as HTMLElement).closest("[data-nodrag], button, .sl-row__grip") && live(ctx, e.shot)) onOpenShot(e.shot); }}>
          {row(i)}
        </div>
      ))}
      {sort.ghost((from) => <div className="sl-rows"><div className={cx("sl-row sl-row--ghost", entries[from].done && "is-done")}>{row(from, true)}</div></div>)}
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
