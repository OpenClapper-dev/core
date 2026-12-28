// The shot list on the phone and the tablet (#633, #632): web stand-ins, not the phone app (React Native does not run
// here). Drawn 1 px to 1 dp with the sizes of `apps/mobile/src/ui/theme.tsx`, on the design tokens, so the
// proportions at 407 dp are true. Everything runs: the mark sets done (a tap) or opens the three states (press and
// hold), the toast undoes, the filter counts, the head folds, a row opens the shot. The day's plan is the model's.
import "@studio/shotlist/shotlist.css";
import "./phone.css";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { BottomSheet, BottomTabs, Icon, cx, type IconName } from "@openclapper/design";
import { bandCuts, clockOf, DAY_TIMES, fmtLeft, fmtMin, hoursShown, nextTime, nowLine, slotProblem, type Plan, type Slot } from "@openclapper/model";
import { Budgets, LightTag, PlanStrip, Summary, type StripItem } from "@studio/shotlist/plan";
import { useParam } from "../../board";
import { PROJECT } from "../fixtures/project";
import {
  DAY, FILTER_LABEL, FILTERS, LISTS, ROWS, STATE_ICON, STATE_LABEL, STATES, SUN, counts, marksOf, mins, pic, planRows, shotsOf, shows,
  type BlockRow, type Filter, type Row, type ShotRow, type State,
} from "./data";

/** The three rows to choose from: A two lines without a picture, B a small picture, C the time first. */
export type Variant = "a" | "b" | "c";
const TABS = [
  { id: "camera", label: "Camera", icon: "camera" as const }, { id: "media", label: "Media", icon: "image" as const }, { id: "shots", label: "Shots", icon: "slate" as const },
  { id: "shotlist", label: "Shot list", icon: "list" as const }, { id: "settings", label: "Settings", icon: "settings" as const },
];
const HOLD_MS = 450;

/** The mark of a row's state. A tap is `onTap`; pressed and held (or a right click here) `onHold`. */
function Tick({ state, small, name, onTap, onHold }: { state: State; small?: boolean; name: string; onTap?: () => void; onHold?: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const held = useRef(false);
  const up = () => clearTimeout(timer.current);
  useEffect(() => up, []);
  return (
    <button type="button" role="checkbox" aria-checked={state === "done" ? "true" : state === "skipped" ? "mixed" : "false"} aria-label={`${name}: ${STATE_LABEL[state]}`}
      className={cx("slb-tick", small && "slb-tick--sm", `is-${state}`)}
      onPointerDown={() => { held.current = false; if (onHold) timer.current = setTimeout(() => { held.current = true; onHold(); }, HOLD_MS); }}
      onPointerUp={up} onPointerLeave={up} onContextMenu={(e) => { e.preventDefault(); onHold?.(); }}
      onClick={(e) => { e.stopPropagation(); if (!held.current) onTap?.(); }}>
      <Icon name={state === "skipped" ? "skip-forward" : "check"} size={small ? 22 : 30} stroke={3} />
    </button>
  );
}

/** What a row is drawn with: which variant, on which device, and what its controls do. */
interface RowLook {
  variant: Variant; tablet?: boolean; offline?: boolean; arrange?: boolean;
  /** The tick is kept on the phone and not sent yet. */
  pending?: boolean;
  onTap?: () => void; onHold?: () => void; onOpen?: () => void;
}
const StateWord = ({ state, pending }: { state: State; pending?: boolean }) => (
  <span className="slb-state"><Icon name={STATE_ICON[state]} size={16} stroke={2.5} />{STATE_LABEL[state]}{pending && <><Icon name="cloud-off" size={16} />Not sent yet</>}</span>
);
const Id = ({ r }: { r: ShotRow }) => <span className="slb-id">{r.code}</span>;
const Thumb = ({ scene }: { scene: number }) => <span className="slb-thumb"><img src={pic(scene)} alt="" draggable={false} /></span>;
const Problem = ({ text }: { text: string }) => <span className="slb-prob"><Icon name="warning" size={18} />{text}</span>;
const Grip = () => <span className="slb-grip" role="img" aria-label="Drag to reorder"><Icon name="grip" size={24} /></span>;
const More = () => <button type="button" className="slb-ib" aria-label="More"><Icon name="more-vertical" size={24} /></button>;
const range = (s: Slot) => `${clockOf(s.start)}–${clockOf(s.end)}`;

/** A shot's row in one of the variants. */
function ShotItem({ r, slot, x }: { r: ShotRow; slot: Slot | null; x: RowLook }) {
  const left = r.state === "left";
  const prob = slot && left ? slotProblem(r.light, slot) : null;
  const tick = <Tick state={r.state} name={r.code} onTap={x.onTap} onHold={x.onHold} />;
  const l1 = <div className="slb-l1"><Id r={r} /><span className="slb-name">{r.name}</span></div>;
  const light = <LightTag light={r.light} bare />;
  const cls = (v: string) => cx("slb-row", `slb-row--${v}`, `is-${r.state}`, prob && "is-out");
  const open = (e: MouseEvent) => { if (!(e.target as Element).closest("button")) x.onOpen?.(); };

  if (x.tablet) {
    return (
      <div className={cls("t")} onClick={open}>
        {!x.offline && <Grip />}
        <button type="button" className="slb-when" disabled={x.offline || !left}>
          {slot ? <><b>{clockOf(slot.start)}</b><small>{mins(r.minutes)}</small></> : left ? <small>{mins(r.minutes)}</small> : <small className="slb-state">{STATE_LABEL[r.state]}</small>}
        </button>
        <Thumb scene={r.scene} />
        <div className="slb-main">
          {l1}
          {prob ? <Problem text={prob} /> : <div className="slb-l2">{x.pending && <><Icon name="cloud-off" size={20} /><b>Not sent yet</b></>}{light}<span className="slb-cut">{r.set}</span><span className="slb-chip">{r.intext}</span><span className="slb-chip">{r.lens}</span></div>}
        </div>
        {!x.offline && <More />}
        {tick}
      </div>
    );
  }
  if (x.arrange) {
    return (
      <div className={cls("a")}>
        <Grip />
        <div className="slb-main">{l1}<div className="slb-l2">{!left && <StateWord state={r.state} />}<span className="slb-cut">{slot ? `${r.minutes == null ? clockOf(slot.start) : range(slot)} · ` : ""}{mins(r.minutes)}</span></div></div>
        <More />
      </div>
    );
  }
  if (x.variant === "c") {
    return (
      <div className={cls("c")} onClick={open}>
        <button type="button" className="slb-when" disabled={x.offline || !left}>
          {slot ? <><b>{clockOf(slot.start)}</b><small>{mins(r.minutes)}</small></> : left ? <small>{mins(r.minutes)}</small> : <small className="slb-state">{STATE_LABEL[r.state]}</small>}
        </button>
        <div className="slb-main">
          {l1}
          {prob ? <Problem text={prob} /> : <div className="slb-l2">{x.pending && <><Icon name="cloud-off" size={16} /><b>Not sent yet</b></>}{light}<span className="slb-cut">{r.set}</span></div>}
        </div>
        {tick}
      </div>
    );
  }
  const line = prob ? <Problem text={prob} />
    : !left ? <div className="slb-l2"><StateWord state={r.state} pending={x.pending} />{x.variant === "a" && <span className="slb-cut">{r.set}</span>}</div>
    : <div className="slb-l2">{slot ? <b>{x.variant === "a" && r.minutes != null ? range(slot) : clockOf(slot.start)}</b> : null}<span>{mins(r.minutes)}</span>{light}{x.variant === "a" && <span className="slb-cut">{r.set}</span>}</div>;
  return (
    <div className={cls(x.variant)} onClick={open}>
      {x.variant === "b" && <Thumb scene={r.scene} />}
      <div className="slb-main">{l1}{line}</div>
      {tick}
    </div>
  );
}

/** A block's row: one with a time stands in the day like a shot, one without is a heading between the shots. */
function BlockItem({ r, slot, x }: { r: BlockRow; slot: Slot | null; x: RowLook }) {
  const tick = x.arrange ? <More /> : <Tick small state={r.state} name={r.name} onTap={x.onTap} />;
  const v = x.tablet ? "t" : x.variant;
  if (r.minutes == null) {
    return (
      <div className={cx("slb-row slb-row--block slb-row--head", `slb-row--${v}`, `is-${r.state}`)}>
        {(x.arrange || (x.tablet && !x.offline)) && <Grip />}
        <span className="slb-headname"><span>{r.name}</span></span>
        {x.tablet && !x.offline && <More />}
        {tick}
      </div>
    );
  }
  const tile = <span className="slb-tile slp-pause__tile"><Icon name="hourglass" size={18} /></span>;
  const when = slot ? `${range(slot)} · ` : "";
  return (
    <div className={cx("slb-row slb-row--block", `slb-row--${v}`, `is-${r.state}`)}>
      {(x.arrange || (x.tablet && !x.offline)) && <Grip />}
      {(v === "c" || v === "t") && !x.arrange && <button type="button" className="slb-when" disabled={x.offline}>{slot ? <><b>{clockOf(slot.start)}</b><small>{mins(r.minutes)}</small></> : <small className="slb-state">{r.state === "done" ? "Done" : mins(r.minutes)}</small>}</button>}
      {v === "b" || v === "t" ? <span className="slb-tilebox">{tile}</span> : tile}
      <div className="slb-main">
        <div className="slb-l1"><span className="slb-name">{r.name}</span></div>
        {(v !== "c" || x.arrange) && !x.tablet && <div className="slb-l2">{r.state === "done" ? <StateWord state="done" /> : <span className="slb-cut">{when}{mins(r.minutes)}</span>}</div>}
      </div>
      {x.tablet && !x.offline && <More />}
      {tick}
    </div>
  );
}

const RowItem = ({ r, slot, x }: { r: Row; slot: Slot | null; x: RowLook }) => (r.kind === "shot" ? <ShotItem r={r} slot={slot} x={x} /> : <BlockItem r={r} slot={slot} x={x} />);
const MarkLine = ({ kind, text }: { kind: string; text: string }) => <div className={cx("slb-mark", `slb-mark--${kind}`)}>{kind === "wait" && <Icon name="hourglass" size={16} />}<span>{text}</span></div>;

/** A shot as a card: the picture across the width, its state as a large mark on it, the row's bar under it. */
function ShotCard({ r, slot, x }: { r: ShotRow; slot: Slot | null; x: RowLook }) {
  const left = r.state === "left";
  const prob = slot && left ? slotProblem(r.light, slot) : null;
  return (
    <div className={cx("slb-card", `is-${r.state}`, prob && "is-out")} onClick={(e) => { if (!(e.target as Element).closest("button")) x.onOpen?.(); }}>
      <div className="slb-card__pic">
        <img src={pic(r.scene)} alt="" draggable={false} />
        <span className="slb-card__light"><LightTag light={r.light} bare /></span>
        {!left && <span className="slb-card__over"><span className={cx("slb-bigmark", `is-${r.state}`)}><Icon name={STATE_ICON[r.state]} size={48} stroke={3} /></span><span className="slb-bigword">{STATE_LABEL[r.state]}{x.pending && " · not sent yet"}</span></span>}
      </div>
      <div className="slb-card__bar">
        <div className="slb-main">
          <div className="slb-l1"><Id r={r} /><span className="slb-name">{r.name}</span></div>
          {prob ? <Problem text={prob} /> : <div className="slb-l2"><span className="slb-cut">{r.set}</span><span className="slb-chip">{r.intext}</span><span className="slb-chip">{r.lens}</span></div>}
        </div>
        <button type="button" className="slb-when slb-when--end" disabled={x.offline || !left}>{slot ? <><b>{clockOf(slot.start)}</b><small>{mins(r.minutes)}</small></> : left ? <small>{mins(r.minutes)}</small> : null}</button>
        <Tick state={r.state} name={r.code} onTap={x.onTap} onHold={x.onHold} />
      </div>
    </div>
  );
}

/** The plan's rows on the band's axis, as the Studio draws them. */
function stripItems(rows: readonly Row[], slots: readonly (Slot | null)[]): StripItem[] {
  return rows.flatMap((r, i): StripItem[] => {
    const s = slots[i];
    if (!s) return [];
    return [{ key: r.id, start: s.start, end: s.end, label: r.kind === "shot" ? r.code : "", title: r.kind === "shot" ? `${r.code} · ${r.name}` : r.name, light: r.kind === "shot" ? r.light : null, block: r.kind === "block", out: s.state !== "ok" }];
  });
}

/** The day above the rows: slim (where the day is now, the band with the plan) or whole (times, forecast, budgets). */
function DayHead({ open, onToggle, rows, plan, slots }: { open: boolean; onToggle: () => void; rows: readonly Row[]; plan: Plan; slots: readonly (Slot | null)[] }) {
  const at = DAY.now, line = nowLine(SUN, at), next = nextTime(SUN, at);
  const shown = hoursShown(SUN);
  const from = Math.max(0, Math.min(shown.from, Math.floor(plan.from / 60))), to = Math.max(shown.to, Math.ceil(plan.wrap / 60));
  const pct = (min: number) => `${((min - from * 60) / ((to - from) * 60)) * 100}%`;
  const cuts = bandCuts(SUN, from);
  const band = (
    <div className="sl-band">
      <div className="sl-strip" role="img" aria-label="The day's light: night, blue hour, golden hour, day">
        {cuts.map((c, i) => <span key={i} className={`sl-strip__band sl-strip__band--${c.band}`} style={{ left: pct(c.at), right: `calc(100% - ${pct(cuts[i + 1]?.at ?? to * 60)})` }} />)}
        {[SUN.sunrise, SUN.sunset].map((m, i) => m != null && <span key={i} className="sl-strip__sun" style={{ left: pct(m) }} />)}
      </div>
      <PlanStrip items={stripItems(rows, slots)} pct={pct} call={null} />
      <span className="sl-now" style={{ left: pct(at) }} />
    </div>
  );
  const now = (
    <div className="slb-day__now">
      <Icon name="clock" size={20} />
      <span><b className="slb-num">Now {fmtMin(at)}</b> · {line.phase}{line.next ? <> · {open ? `${line.next.label} in ${line.next.in}, ` : ""}sunset in <b>{line.sunset ?? line.next.in}</b></> : " · The day's light is over."}{open && <> · crew call {clockOf(DAY.call)}</>}</span>
      <Icon name={open ? "chevron-up" : "chevron-down"} size={24} />
    </div>
  );
  if (!open) return <button type="button" className="slb-day slb-day--slim" aria-expanded="false" aria-label="The day" onClick={onToggle}>{now}{band}</button>;
  return (
    <div className="slb-day">
      <button type="button" className="slb-day__toggle" aria-expanded="true" aria-label="The day" onClick={onToggle}>{now}</button>
      <dl className="slb-times">
        {DAY_TIMES.map((t) => {
          const m = SUN[t.key]!;
          return <div key={t.key} className={cx(m <= at && "is-past", next?.key === t.key && "is-next")}><dt>{t.label}</dt><dd>{fmtMin(m)}{next?.key === t.key && <small>in {fmtLeft(m - at)}</small>}</dd></div>;
        })}
      </dl>
      {band}
      <div className="slp-axis">{Array.from({ length: to - from }, (_, i) => from + i).filter((h) => (h - from) % 2 === 0).map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h % 24).padStart(2, "0")}</span>)}</div>
      <div className="slb-wx"><Icon name="cloud-rain" size={22} /><span>{DAY.forecast}</span><button type="button" className="slb-btn slb-btn--sm">Weather</button></div>
      <Budgets p={plan} sun={SUN} />
      <Summary p={plan} call={DAY.call} live problems />
    </div>
  );
}

/** A shot opened from the list: the picture, when it happens, how long it takes, its facts, and the two marks. */
function ShotSheet({ r, slot, rows, onState, onClose, onGo }: { r: ShotRow; slot: Slot | null; rows: readonly Row[]; onState: (to: State) => void; onClose: () => void; onGo: (id: string) => void }) {
  const shots = shotsOf(rows), i = shots.findIndex((s) => s.id === r.id), prev = shots[i - 1], next = shots[i + 1];
  const prob = slot && r.state === "left" ? slotProblem(r.light, slot) : null;
  return (
    <div className="slb-sheet" role="dialog" aria-label={r.code}>
      <div className="slb-sheet__head"><Id r={r} /><span className="slb-name">{r.name}</span><button type="button" className="slb-ib" aria-label="Close" onClick={onClose}><Icon name="close" size={24} /></button></div>
      {r.state !== "left" && <div className={cx("slb-sheet__state", `is-${r.state}`)}><Icon name={STATE_ICON[r.state]} size={22} stroke={3} />{STATE_LABEL[r.state]}</div>}
      <div className="slb-sheet__body">
        <div className="slb-sheet__pic"><img src={pic(r.scene)} alt="" /></div>
        <div className="slb-strip">
          <span className="is-on"><img src={pic(r.scene)} alt="" /></span>
          <span><img src={pic(r.scene + 3)} alt="" /></span>
          <span><img src={pic(r.scene + 5)} alt="" /><i className="slb-strip__play"><Icon name="play" size={12} /></i></span>
        </div>
        <div className="slb-sec">
          {prob ? <Problem text={prob} /> : <div className="slb-l2"><LightTag light={r.light} bare />{slot ? <><b>{range(slot)}</b><span>in its light</span></> : <span>{r.state === "skipped" ? "Takes no time in the day" : r.state === "done" ? "" : "No duration yet"}</span>}</div>}
        </div>
        <div className="slb-sec">
          <h5>How long it takes</h5>
          <div className="slb-step"><button type="button" className="slb-btn" aria-label="5 minutes less"><Icon name="minus" size={22} />5</button><b>{mins(r.minutes)}</b><button type="button" className="slb-btn" aria-label="5 minutes more"><Icon name="plus" size={22} />5</button></div>
        </div>
        <div className="slb-sec">
          <div className="slb-facts">
            <div><span>Set</span><b>{r.set}</b></div><div><span>Location</span><b>{DAY.place}</b></div>
            <div><span>INT / EXT</span><b>{r.intext}</b></div><div><span>Lens</span><b>{r.lens}</b></div>
          </div>
        </div>
        <div className="slb-sec"><h5>Notes</h5><p className="slb-note">Start on the forklift, let the gate fill the frame before the move. Haze from the left.</p></div>
        <div className="slb-sec">
          <h5>Content</h5>
          <div className="slb-entry"><Thumb scene={r.scene + 3} /><span>Storyboard<small>Sketch</small></span><Icon name="chevron-right" size={24} /></div>
          <div className="slb-entry"><Thumb scene={r.scene + 5} /><span>Progression<small>Plays in the picture</small></span><Icon name="play" size={24} /></div>
          <button type="button" className="slb-btn slb-btn--sm" style={{ alignSelf: "flex-start" }}><Icon name="external" size={20} />Edit in Shots</button>
        </div>
      </div>
      <div className="slb-sheet__foot">
        <button type="button" className="slb-ib" aria-label={prev ? `Previous: ${prev.code}` : "Previous"} disabled={!prev} onClick={() => prev && onGo(prev.id)}><Icon name="chevron-left" size={28} /></button>
        <button type="button" aria-pressed={r.state === "skipped"} className={cx("slb-btn", r.state === "skipped" && "slb-btn--inv")} onClick={() => onState(r.state === "skipped" ? "left" : "skipped")}><Icon name="skip-forward" size={24} />Skipped</button>
        <button type="button" aria-pressed={r.state === "done"} className={cx("slb-btn slb-btn--wide", r.state === "done" && "slb-btn--ok")} onClick={() => onState(r.state === "done" ? "left" : "done")}><Icon name={r.state === "done" ? "check" : "circle"} size={26} stroke={r.state === "done" ? 3 : 2} />Done</button>
        <button type="button" className="slb-ib" aria-label={next ? `Next: ${next.code}` : "Next"} disabled={!next} onClick={() => next && onGo(next.id)}><Icon name="chevron-right" size={28} /></button>
      </div>
    </div>
  );
}

const Empty = ({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: ComponentChildren }) => (
  <div className="slb-empty"><span className="slb-empty__icon"><Icon name={icon} size={30} /></span><strong>{title}</strong>{text && <span>{text}</span>}{action}</div>
);

export interface ScreenOpts {
  /** The row's variant; without it the board's `?row=` decides (C by default). */
  variant?: Variant;
  tablet?: boolean;
  view?: "list" | "cards";
  filter?: Filter;
  head?: "slim" | "open";
  offline?: boolean;
  /** The list is being put in order: grips and the rows' menus in place of the marks. */
  arrange?: boolean;
  /** States other than the day's own, by row id. */
  set?: Record<string, State>;
  /** A change just made: its toast is up and the row still stands where it was. */
  toast?: { id: string; to: State };
  /** The row whose three states are open. */
  hold?: string;
  /** The shot whose sheet is open. */
  open?: string;
  /** Ticks kept on the phone, not sent yet. */
  pending?: string[];
  /** The header's menu is open. */
  menu?: boolean;
  /** A new list: no rows. */
  none?: boolean;
}

/** The shot list's screen: header, the day, the filter, the rows or cards, with what lies over them. */
export function PhoneScreen(o: ScreenOpts) {
  const [param] = useParam("row", "c");
  const variant: Variant = o.variant ?? (param === "a" || param === "b" ? param : "c");
  const [rows, setRows] = useState<Row[]>(() => (o.none ? [] : ROWS.map((r) => (o.set?.[r.id] ? ({ ...r, state: o.set[r.id] } as Row) : r))));
  const [filter, setFilter] = useState<Filter>(o.filter ?? "left");
  const [view, setView] = useState(o.view ?? "list");
  const [head, setHead] = useState(o.head ?? "slim");
  const [toast, setToast] = useState<{ id: string; to: State; was: State } | null>(o.toast ? { ...o.toast, was: "left" } : null);
  const [hold, setHold] = useState<string | null>(o.hold ?? null);
  const [open, setOpen] = useState<string | null>(o.open ?? null);
  const [menu, setMenu] = useState(!!o.menu);
  const [arrange, setArrange] = useState(!!o.arrange);
  const [pending, setPending] = useState<string[]>(o.pending ?? []);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  const write = (id: string, to: State) => setRows((rs) => rs.map((r) => (r.id === id ? ({ ...r, state: to } as Row) : r)));
  // A change stands where it was until its toast goes, so a wrong tap is seen and undone in place.
  const put = (id: string, to: State) => {
    const was = rows.find((r) => r.id === id)?.state;
    if (!was || was === to) { setHold(null); return; }
    write(id, to); setToast({ id, to, was }); setHold(null);
    if (o.offline) setPending((p) => [...p.filter((x) => x !== id), id]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), 4000);
  };
  const undo = () => { if (toast) write(toast.id, toast.was); clearTimeout(timer.current); setToast(null); };

  const { plan, slots } = planRows(rows);
  const marks = marksOf(rows, slots, plan.from);
  const c = counts(rows);
  const listed = rows.map((r, i) => ({ r, i })).filter(({ r }) => arrange || shows(filter, r) || toast?.id === r.id);
  const anyShot = listed.some(({ r }) => r.kind === "shot");
  const look = (r: Row): RowLook => ({
    variant, tablet: o.tablet, offline: o.offline, arrange, pending: pending.includes(r.id),
    onTap: () => put(r.id, r.state === "left" ? "done" : "left"),
    onHold: r.kind === "shot" ? () => setHold(r.id) : undefined,
    onOpen: r.kind === "shot" ? () => setOpen(r.id) : undefined,
  });
  const name = (id: string) => { const r = rows.find((x) => x.id === id); return r ? (r.kind === "shot" ? r.code : r.name) : ""; };
  const held = rows.find((r): r is ShotRow => r.id === hold && r.kind === "shot");
  const opened = rows.find((r): r is ShotRow => r.id === open && r.kind === "shot");

  const header = arrange
    ? <header className="slb-hd"><div className="slb-hd__t"><strong>Arrange</strong><span>{DAY.name}</span></div><button type="button" className="slb-btn slb-btn--sm slb-btn--primary" onClick={() => setArrange(false)}>Done</button></header>
    : (
      <header className="slb-hd">
        <button type="button" className="slb-ib" aria-label="Back"><Icon name="arrow-left" size={24} /></button>
        <div className="slb-hd__t"><strong>{DAY.name}</strong><span>{DAY.short} · {DAY.place}</span></div>
        <button type="button" className="slb-ib" aria-label={view === "list" ? "Cards" : "List"} onClick={() => setView(view === "list" ? "cards" : "list")}><Icon name={view === "list" ? "grid" : "list"} size={24} /></button>
        <button type="button" className="slb-ib" aria-label="More" onClick={() => setMenu(true)}><Icon name="more-vertical" size={24} /></button>
      </header>
    );
  const empty = !rows.length
    ? <Empty icon="list" title="No shots in this list" text="Add the shots of this day, then put them in the order they are shot." action={<button type="button" className="slb-btn slb-btn--primary"><Icon name="plus" size={22} />Add shots</button>} />
    : filter === "left" ? <Empty icon="check" title="Nothing left" text={`${c.done} done · ${c.skipped} skipped`} action={<button type="button" className="slb-btn" onClick={() => setFilter("all")}>Show all</button>} />
    : <Empty icon={filter === "done" ? "check" : "skip-forward"} title={filter === "done" ? "Nothing done yet" : "Nothing skipped"} action={<button type="button" className="slb-btn" onClick={() => setFilter("all")}>Show all</button>} />;

  // Slim, the head and the filter stand above the rows; whole, the head scrolls away with them and the filter stays.
  const top = !arrange && rows.length > 0;
  const day = <DayHead open={head === "open"} onToggle={() => setHead(head === "open" ? "slim" : "open")} rows={rows} plan={plan} slots={slots} />;
  const bar = (
    <div className="slb-filter" role="radiogroup" aria-label="Show">
      {FILTERS.map((f) => <button key={f} type="button" role="radio" aria-checked={f === filter} className="slb-filter__opt" onClick={() => setFilter(f)}>{FILTER_LABEL[f]}<b>{c[f]}</b></button>)}
    </div>
  );

  return (
    <div className={cx("slb-ph", o.tablet && "slb-ph--tablet")}>
      {header}
      {o.offline && <div className="slb-offline" role="status"><Icon name="cloud-off" size={20} />Offline{pending.length > 0 && ` · ${pending.length} ${pending.length === 1 ? "tick" : "ticks"} not sent yet`}</div>}
      {top && head === "slim" && <>{day}{bar}</>}
      {!anyShot && !arrange ? <>{top && head === "open" && <div className="slb-list" style={{ flex: "none", maxHeight: "60%" }}>{day}{bar}</div>}{empty}</> : (
        <div className="slb-list">
          {top && head === "open" && <>{day}{bar}</>}
          {view === "cards" && !arrange
            ? <div className="slb-cards">{listed.map(({ r, i }) => (r.kind === "shot" ? <ShotCard key={r.id} r={r} slot={slots[i]} x={look(r)} /> : <div key={r.id} className="slb-card slb-card--block"><BlockItem r={r} slot={slots[i]} x={{ ...look(r), variant: "a", tablet: false }} /></div>))}</div>
            : listed.map(({ r, i }) => <div key={r.id}>{!arrange && marks[i].map((mk) => <MarkLine key={mk.text} {...mk} />)}<RowItem r={r} slot={slots[i]} x={look(r)} /></div>)}
        </div>
      )}
      <BottomTabs tabs={TABS} value="shotlist" />
      {toast && <div className="slb-toast" role="status"><Icon name={STATE_ICON[toast.to]} size={22} stroke={2.5} /><span>{name(toast.id)} {toast.to === "left" ? "is left again" : toast.to}</span><button type="button" onClick={undo}>Undo</button></div>}
      {held && (
        <BottomSheet title={`${held.code} · ${held.name}`} onClose={() => setHold(null)}>
          <div role="radiogroup" aria-label="State">
            {STATES.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={held.state === s} className="slb-opt" onClick={() => put(held.id, s)}>
                <span className={cx("slb-tick", `is-${s}`)} aria-hidden="true"><Icon name={s === "skipped" ? "skip-forward" : "check"} size={30} stroke={3} /></span>
                <span>{STATE_LABEL[s]}{s === "skipped" && <small>Takes no time in the day</small>}</span>
                {held.state === s && <Icon name="check" size={24} />}
              </button>
            ))}
          </div>
        </BottomSheet>
      )}
      {menu && (
        <BottomSheet title={DAY.name} onClose={() => setMenu(false)}>
          {([["edit", "Name, date, crew call, location"], ["plus", "Add shots"], ["hourglass", "Add a block"], ["grip", "Arrange"], ["copy", "Duplicate for the day after"]] as [IconName, string][]).map(([icon, label]) => (
            <button key={label} type="button" className="slb-opt slb-opt--plain" disabled={o.offline} onClick={() => { setMenu(false); if (label === "Arrange") setArrange(true); }}><Icon name={icon} size={24} /><span>{label}</span></button>
          ))}
        </BottomSheet>
      )}
      {opened && <ShotSheet r={opened} slot={slots[rows.indexOf(opened)]} rows={rows} onState={(to) => write(opened.id, to)} onClose={() => setOpen(null)} onGo={setOpen} />}
    </div>
  );
}

/** A frame's component for the screen with these options. */
export const phone = (o: ScreenOpts = {}) => () => <PhoneScreen {...o} />;

/** Every state of a row, one under the other with the board's caption above each, in one variant or as the tablet draws it. */
export function RowStates({ variant = "c", tablet }: { variant?: Variant; tablet?: boolean }) {
  const { plan, slots } = planRows(ROWS);
  const marks = marksOf(ROWS, slots, plan.from);
  const at = (id: string) => ROWS.findIndex((r) => r.id === id);
  const x: RowLook = { variant, tablet };
  const row = (id: string, more: Partial<RowLook> = {}, change: Partial<ShotRow> = {}) => { const i = at(id); return <RowItem r={{ ...ROWS[i], ...change } as Row} slot={slots[i]} x={{ ...x, ...more }} />; };
  const spec = (label: string, body: ComponentChildren) => <section><h4>{label}</h4><div className={cx("slb-ph", tablet && "slb-ph--tablet")}>{body}</div></section>;
  return (
    <div className="slb-spec">
      {spec("Left", row("s-wh-02"))}
      {spec("Left, a long name", row("s-wh-03", {}, { name: "Truck backs in past the crates, up to the gate" }))}
      {spec("Left, without a duration", row("s-of-02"))}
      {spec("Done", row("s-wh-01"))}
      {spec("Done while offline: not sent yet", row("s-qu-02", { pending: true, offline: true }))}
      {spec("Skipped", row("s-np-02"))}
      {spec("Late: it runs past its light", row("s-np-05"))}
      {spec("Missed: its light is over before it starts", row("s-qu-04"))}
      {spec("A wait before the row", <>{marks[at("s-np-03")].map((mk) => <MarkLine key={mk.text} {...mk} />)}{row("s-np-03")}</>)}
      {spec("A sun time the day passes", <>{marks[at("s-np-06")].filter((mk) => mk.kind === "sun").map((mk) => <MarkLine key={mk.text} {...mk} />)}{row("s-np-06")}</>)}
      {spec("Block with a time", row("b-meal"))}
      {spec("Block, done", row("b-move"))}
      {spec("Block without a time: a heading", row("b-lens"))}
      {spec("Offline: the same row, only the mark reacts", row("s-wh-02", { offline: true }))}
      {!tablet && spec("Arrange: a grip and the row's menu in place of the mark", <>{row("s-wh-02", { arrange: true })}{row("b-meal", { arrange: true })}</>)}
    </div>
  );
}

/** The three states as cards, with a late one and a block. */
export function CardStates({ tablet }: { tablet?: boolean }) {
  const { slots } = planRows(ROWS);
  const x: RowLook = { variant: "c", tablet };
  const card = (id: string) => { const i = ROWS.findIndex((r) => r.id === id); return <ShotCard r={ROWS[i] as ShotRow} slot={slots[i]} x={x} />; };
  return <div className="slb-spec"><div className={cx("slb-ph", tablet && "slb-ph--tablet")}><div className="slb-cards">{card("s-wh-02")}{card("s-wh-01")}{card("s-np-02")}{card("s-np-05")}</div></div></div>;
}

/** The tab's first screen: the project's shot lists, coming then past, as every app's start screen on the phone. */
export function PhoneStart() {
  const row = (l: (typeof LISTS)[number]) => (
    <button key={l.id} type="button" className={cx("slb-lrow", l.ahead === "today" && "is-today")}>
      <Thumb scene={l.scene} />
      <span><strong>{l.name}</strong><small>{l.dateText.slice(0, -5)} · {l.past ? `${l.done} of ${l.shots} done${l.skipped ? ` · ${l.skipped} skipped` : ""}` : `${l.ahead} · ${l.done ? `${l.done} of ${l.shots} done` : `${l.shots} shots`}`}</small></span>
      <Icon name="chevron-right" size={24} />
    </button>
  );
  return (
    <div className="slb-ph">
      <header className="slb-hd">
        <div className="slb-hd__t" style={{ paddingLeft: 12 }}><strong>Shot list</strong><span>{PROJECT.name}</span></div>
        <button type="button" className="slb-ib" aria-label="Search"><Icon name="search" size={24} /></button>
        <button type="button" className="slb-ib" aria-label="New shot list"><Icon name="plus" size={24} /></button>
      </header>
      <div className="slb-list">
        <div className="slb-secthead">Coming</div>
        {LISTS.filter((l) => !l.past).map(row)}
        <div className="slb-secthead">Past</div>
        {LISTS.filter((l) => l.past).map(row)}
        <button type="button" className="slb-lrow"><span className="slb-tile" style={{ borderStyle: "solid" }}><Icon name="folder-open" size={22} /></span><span><strong>Browse in Files</strong><small>All shot lists, by folder</small></span><Icon name="chevron-right" size={24} /></button>
      </div>
      <BottomTabs tabs={TABS} value="shotlist" />
    </div>
  );
}
