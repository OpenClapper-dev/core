// Date and time pickers (#620): a prototype of the design system's own DateInput and TimeInput, to replace the
// browser's native inputs and typed YYYY-MM-DD. Fixed conventions (owner): weeks start on Monday, 24 hours, dates
// read "Tue 22 Dec 2026". Type or pick; Enter, blur or a pick commits, Esc restores. Removed once built for real.
import "./dates.css";
import type { ComponentChildren, JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { Button, Floating, Icon, cx } from "@openclapper/design";
import { defineBoard } from "../board";

// ---------- Dates as YYYY-MM-DD, no time zones ----------
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
const parts = (s: string) => s.split("-").map(Number) as [number, number, number];
const add = (s: string, days: number) => { const [y, m, d] = parts(s); return iso(y, m, d + days); };
const TODAY = "2026-12-25";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Monday = 0. */
const weekday = (s: string) => { const [y, m, d] = parts(s); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; };
const show = (s: string) => { const [y, m, d] = parts(s); return `${DAYS[weekday(s)]} ${d} ${MONTHS[m - 1]} ${y}`; };
const real = (y: number, m: number, d: number) => { const s = iso(y, m, d); const [, mm, dd] = parts(s); return mm === m && dd === d ? s : null; };
/** What was typed as a date: ISO, 22.12.2026, 22.12., 22/12, 22 dec, today, tomorrow, +3. */
function readDate(text: string, today = TODAY): string | null {
  const t = text.trim().toLowerCase(), [ty] = parts(today);
  if (t === "today") return today;
  if (t === "tomorrow") return add(today, 1);
  if (t === "yesterday") return add(today, -1);
  let m = t.match(/^([+-]\d{1,3})$/); if (m) return add(today, Number(m[1]));
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/); if (m) return real(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[./](\d{1,2})[./]?(\d{2,4})?$/); if (m) return real(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : ty, +m[2], +m[1]);
  m = t.match(/^(?:[a-z]{3}\s+)?(\d{1,2})\s+([a-z]{3})[a-z]*\s*(\d{4})?$/); if (m) { const i = MONTHS.findIndex((x) => x.toLowerCase() === m![2]); return i < 0 ? null : real(m[3] ? +m[3] : ty, i + 1, +m[1]); }
  return null;
}
/** What was typed as a time: 10, 1000, 10:30, 7.15, 730. */
function readTime(text: string): string | null {
  const t = text.trim(); let h: number, min: number;
  let m = t.match(/^(\d{1,2})[:.h](\d{1,2})?$/); if (m) { h = +m[1]; min = +(m[2] ?? 0); }
  else if ((m = t.match(/^(\d{1,2})$/))) { h = +m[1]; min = 0; }
  else if ((m = t.match(/^(\d{1,2})(\d{2})$/))) { h = +m[1]; min = +m[2]; }
  else return null;
  return h < 24 && min < 60 ? `${pad(h)}:${pad(min)}` : null;
}

// ---------- The field both share: shows the value, takes typing, opens a popover ----------
interface FieldProps { value: string | null; onChange: (v: string | null) => void; read: (t: string) => string | null; show: (v: string) => string; icon: "calendar" | "clock"; placeholder: string; disabled?: boolean; clearable?: boolean; ok?: (v: string) => boolean; step?: (v: string, by: number, big: boolean) => string; popover: (close: () => void, pick: (v: string | null) => void) => ComponentChildren; width?: number }
function Field({ value, onChange, read, show: fmt, icon, placeholder, disabled, clearable, ok = () => true, step, popover, width = 170 }: FieldProps) {
  const host = useRef<HTMLSpanElement>(null), input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const got = typed === null ? null : typed.trim() === "" ? (clearable ? "" : null) : read(typed);
  const bad = typed !== null && typed.trim() !== "" && (got === null || (got !== "" && !ok(got!)));
  const commit = () => { if (typed === null) return; if (got === "") onChange(null); else if (got && ok(got)) onChange(got); setTyped(null); };
  const pick = (v: string | null) => { onChange(v); setTyped(null); setOpen(false); input.current?.focus(); };
  const key = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") { commit(); setOpen(false); }
    else if (e.key === "Escape") { if (open || typed !== null) e.stopPropagation(); setTyped(null); setOpen(false); }
    else if (e.key === "ArrowDown" && e.altKey) { e.preventDefault(); setOpen(true); }
    else if (step && value && typed === null && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); const v = step(value, e.key === "ArrowUp" ? 1 : -1, e.shiftKey); if (ok(v)) onChange(v); }
  };
  return (
    <span ref={host} className={cx("oc-input", "oc-input--sm", "dt-field", bad && "is-invalid", disabled && "is-disabled")} style={{ width }}>
      <button type="button" className="dt-open" tabIndex={-1} disabled={disabled} aria-label="Open the picker" onClick={() => setOpen((o) => !o)}><Icon name={icon} size={14} /></button>
      <input ref={input} className="oc-input__el" disabled={disabled} placeholder={placeholder} value={typed ?? (value ? fmt(value) : "")}
        onFocus={(e) => e.currentTarget.select()} onInput={(e) => setTyped(e.currentTarget.value)} onBlur={() => { if (!open) commit(); }} onKeyDown={key} />
      {clearable && value && !disabled && <button type="button" className="dt-open" aria-label="Clear" onClick={() => pick(null)}><Icon name="close" size={12} /></button>}
      {open && <Floating anchor={host} onDismiss={() => { commit(); setOpen(false); }}><div className="oc-popover dt-pop">{popover(() => setOpen(false), pick)}</div></Floating>}
    </span>
  );
}

// ---------- The calendar ----------
function Calendar({ value, pick, min, max, marks = [], clearable }: { value: string | null; pick: (v: string | null) => void; min?: string; max?: string; marks?: string[]; clearable?: boolean }) {
  const [cur, setCur] = useState(value ?? TODAY);
  const [months, setMonths] = useState(false);
  const [y, m] = parts(cur);
  const first = iso(y, m, 1), start = add(first, -weekday(first));
  const off = (d: string) => (!!min && d < min) || (!!max && d > max);
  const move = (days: number) => setCur((c) => add(c, days));
  const month = (by: number) => setCur((c) => { const [cy, cm, cd] = parts(c); return real(cy, cm + by, cd) ?? iso(cy, cm + by + 1, 0); });
  const key = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    const k: Record<string, () => void> = { ArrowLeft: () => move(-1), ArrowRight: () => move(1), ArrowUp: () => move(-7), ArrowDown: () => move(7), PageUp: () => month(-1), PageDown: () => month(1), Home: () => move(-weekday(cur)), End: () => move(6 - weekday(cur)), Enter: () => { if (!off(cur)) pick(cur); } };
    if (k[e.key]) { e.preventDefault(); k[e.key](); }
  };
  return (
    <div className="dt-cal" tabIndex={0} onKeyDown={key} ref={(el) => el?.focus()}>
      <div className="dt-cal__head">
        <Button size="sm" variant="quiet" icon="chevron-left" label={months ? "A year back" : "A month back"} onClick={() => (months ? month(-12) : month(-1))} />
        <button type="button" className="dt-cal__title" onClick={() => setMonths((x) => !x)}>{months ? y : `${MONTHS[m - 1]} ${y}`}</button>
        <Button size="sm" variant="quiet" icon="chevron-right" label={months ? "A year on" : "A month on"} onClick={() => (months ? month(12) : month(1))} />
      </div>
      {months ? <div className="dt-months">{MONTHS.map((n, i) => <button type="button" key={n} className={cx(i + 1 === m && "is-on")} onClick={() => { setCur(iso(y, i + 1, 1)); setMonths(false); }}>{n}</button>)}</div> : (
        <div className="dt-grid">
          {DAYS.map((d) => <span key={d} className="dt-dow">{d.slice(0, 2)}</span>)}
          {Array.from({ length: 42 }, (_, i) => add(start, i)).map((d) => (
            <button type="button" key={d} disabled={off(d)} className={cx("dt-day", parts(d)[1] !== m && "is-out", d === TODAY && "is-today", d === value && "is-on", d === cur && "is-cursor")} onClick={() => pick(d)}>
              {parts(d)[2]}{marks.includes(d) && <i />}
            </button>))}
        </div>)}
      <div className="dt-cal__foot"><Button size="sm" variant="quiet" onClick={() => pick(TODAY)} disabled={off(TODAY)}>Today</Button>{clearable && <Button size="sm" variant="quiet" onClick={() => pick(null)}>Clear</Button>}</div>
    </div>
  );
}
function DateInput(p: { value: string | null; onChange: (v: string | null) => void; min?: string; max?: string; marks?: string[]; clearable?: boolean; disabled?: boolean }) {
  const ok = (v: string) => !(p.min && v < p.min) && !(p.max && v > p.max);
  return <Field value={p.value} onChange={p.onChange} read={readDate} show={show} icon="calendar" placeholder="No date" disabled={p.disabled} clearable={p.clearable} ok={ok} step={(v, by, big) => add(v, by * (big ? 7 : 1))}
    popover={(_c, pick) => <Calendar value={p.value} pick={pick} min={p.min} max={p.max} marks={p.marks} clearable={p.clearable} />} />;
}

// ---------- The time ----------
function TimeInput(p: { value: string | null; onChange: (v: string | null) => void; step?: number; clearable?: boolean; disabled?: boolean }) {
  const st = p.step ?? 5;
  const shift = (v: string, by: number, big: boolean) => { const [h, m] = v.split(":").map(Number), t = (((h * 60 + m + by * (big ? 60 : st)) % 1440) + 1440) % 1440; return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`; };
  return <Field value={p.value} onChange={p.onChange} read={readTime} show={(v) => v} icon="clock" placeholder="No time" width={104} disabled={p.disabled} clearable={p.clearable} step={shift}
    popover={(_c, pick) => {
      const [h, m] = (p.value ?? "09:00").split(":").map(Number);
      const col = (n: number, on: number, to: (x: number) => string, by = 1) => <div className="dt-col">{Array.from({ length: n / by }, (_, i) => i * by).map((x) => <button type="button" key={x} className={cx(x === on && "is-on")} ref={(el) => { if (x === on) el?.scrollIntoView({ block: "center" }); }} onClick={() => p.onChange(to(x))}>{pad(x)}</button>)}</div>;
      return <div className="dt-time"><div className="dt-cols">{col(24, h, (x) => `${pad(x)}:${pad(m)}`)}<b>:</b>{col(60, m - (m % st), (x) => `${pad(h)}:${pad(x)}`, st)}</div><div className="dt-cal__foot"><Button size="sm" variant="quiet" onClick={() => pick("10:35")}>Now</Button>{p.clearable && <Button size="sm" variant="quiet" onClick={() => pick(null)}>Clear</Button>}</div></div>;
    }} />;
}

// ---------- Frames ----------
const Row = ({ label, children, note }: { label: string; children: ComponentChildren; note?: string }) => <div className="dt-row"><span className="dt-label">{label}</span>{children}{note && <small>{note}</small>}</div>;
function Dates() {
  const [a, setA] = useState<string | null>("2026-12-22"), [b, setB] = useState<string | null>(null), [c, setC] = useState<string | null>("2026-12-28"), [d, setD] = useState<string | null>("2027-01-04");
  return (
    <div className="dt-pad">
      <p className="dt-hint">Click the calendar icon or press Alt ↓ to open; type to enter. Typing accepts <code>2026-12-22</code>, <code>22.12.2026</code>, <code>22.12.</code>, <code>22/12</code>, <code>22 dec</code>, <code>today</code>, <code>tomorrow</code>, <code>+3</code>. ↑ ↓ in the field move a day (Shift: a week). In the calendar: arrows, PgUp/PgDn a month, Home/End the week, Enter picks; the title switches to months and years. Today here is Fri 25 Dec 2026.</p>
      <Row label="A date"><DateInput value={a} onChange={setA} /></Row>
      <Row label="May be empty"><DateInput value={b} onChange={setB} clearable /></Row>
      <Row label="Only the next 14 days" note="min and max: other days are off, a typed one outside is marked"><DateInput value={c} onChange={setC} min="2026-12-25" max="2027-01-08" /></Row>
      <Row label="With marks" note="a dot on days that have a shot list"><DateInput value={d} onChange={setD} marks={["2026-12-22", "2026-12-29", "2027-01-04", "2027-01-05"]} /></Row>
      <Row label="Disabled"><DateInput value="2026-12-22" onChange={() => {}} disabled /></Row>
    </div>
  );
}
function Times() {
  const [a, setA] = useState<string | null>("10:00"), [b, setB] = useState<string | null>(null), [c, setC] = useState<string | null>("07:15");
  return (
    <div className="dt-pad">
      <p className="dt-hint">24 hours. Typing accepts <code>10</code>, <code>1000</code>, <code>10:30</code>, <code>7.15</code>, <code>730</code>. ↑ ↓ in the field move by the step (Shift: an hour). The popover has an hour and a minute column.</p>
      <Row label="A time"><TimeInput value={a} onChange={setA} /></Row>
      <Row label="May be empty"><TimeInput value={b} onChange={setB} clearable /></Row>
      <Row label="Steps of 15 min"><TimeInput value={c} onChange={setC} step={15} /></Row>
      <Row label="Disabled"><TimeInput value="10:00" onChange={() => {}} disabled /></Row>
    </div>
  );
}
function InPlace() {
  const [date, setDate] = useState<string | null>("2026-12-22"), [call, setCall] = useState<string | null>("10:00"), [prop, setProp] = useState<string | null>(null);
  return (
    <div className="dt-pad">
      <h5>The shot list's toolbar (today: the browser's own date and time inputs)</h5>
      <div className="dt-bar"><strong>Day 1</strong><DateInput value={date} onChange={setDate} /><span className="dt-crew"><Icon name="clock" size={14} />Crew call</span><TimeInput value={call} onChange={setCall} clearable /></div>
      <h5>A date property in the Properties panel (today: a text field asking for YYYY-MM-DD)</h5>
      <div className="dt-prop"><span>Shoot date</span><DateInput value={prop} onChange={setProp} clearable /></div>
      <h5>A filter on a date</h5>
      <div className="dt-prop"><span>Taken · is after</span><DateInput value="2026-12-01" onChange={() => {}} /></div>
    </div>
  );
}

export default defineBoard({
  name: "Date and time pickers",
  issue: 620,
  rows: [
    {
      heading: "Our own date and time pickers",
      note: <>
        <p>A working prototype: click a frame, then type in a field or open its popover. Fixed conventions, no setting: weeks start on Monday, times are 24-hour, dates read "Tue 22 Dec 2026". A field commits on Enter, on leaving it and on a pick; Esc restores; what cannot be read is marked and not saved.</p>
        <p>Light and Dark: the switch in the board's bar or in a frame's title.</p>
      </>,
      frames: [
        { id: "dates", title: "Date", size: { w: 720, h: 620 }, Component: Dates },
        { id: "times", title: "Time", size: { w: 560, h: 520 }, Component: Times },
      ],
    },
    {
      heading: "In place",
      frames: [{ id: "in-place", title: "Shot list, a date property, a filter", size: { w: 720, h: 560 }, Component: InPlace }],
    },
    {
      heading: "To settle",
      note: <ol>
        <li><strong>The field:</strong> the icon opens the popover, the text is typed; or should a click anywhere in the field open it?</li>
        <li><strong>The calendar:</strong> six weeks always (the popover never changes height), today outlined, the chosen day filled, days of other months muted; the title switches to months with year arrows.</li>
        <li><strong>The time popover:</strong> two columns (hours, minutes in steps), or quick presets, or no popover at all (typing and ↑ ↓ only)?</li>
        <li><strong>"Now"</strong> in the time popover and <strong>"Today"</strong> in the calendar: keep both?</li>
        <li><strong>Later, not in this issue:</strong> a duration field ("1 h 30") for the shot list's minutes, and date ranges.</li>
        <li><strong>Phone:</strong> the same calendar and two wheels in a bottom sheet, built on the app's own UI library (decided); drawn when the Studio side is settled.</li>
      </ol>,
    },
  ],
});
