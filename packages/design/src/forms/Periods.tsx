import { addDays, localDate, MAX_PERIOD_NOTE, MAX_PERIODS, nextPeriod, inOrder, PERIODS_MEAN, periodOn, periodsFrom, showDate, showPeriod, weekdayOf, withPart, type Period, type PeriodsMean } from "@openclapper/model";
import { useState } from "preact/hooks";
import { Button } from "../actions/Button";
import { Icon } from "../core/Icon";
import { cx } from "../util";
import { DateInput } from "./DateInput";
import { TextInput } from "./TextInput";
import { TimeInput } from "./TimeInput";

export interface PeriodsInputProps {
  value: readonly Period[];
  /** Every change saves, as any field's commit does: all the periods, in the order they were entered. */
  onChange: (value: Period[]) => void;
  /** Whether a period can have times; else it is whole days. */
  times?: boolean;
  /** What they are called for a screen reader. */
  label: string;
}

/** Stretches of days, a row each: the first and the last day, times if they can have some, a note (docs/design.md, "Dates and times"). */
export function PeriodsInput({ value, onChange, times = true, label }: PeriodsInputProps) {
  // Which rows show their times without having any yet.
  const [timed, setTimed] = useState<number[]>([]);
  const change = (i: number, part: Partial<Period>) => onChange(value.map((p, k) => (k === i ? withPart(p, part) : p)));
  const remove = (i: number) => { setTimed(timed.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k))); onChange(value.filter((_, k) => k !== i)); };
  return (
    <div className="oc-periods" role="group" aria-label={label}>
      {value.map((p, i) => {
        const open = times && (timed.includes(i) || !!p.start || !!p.end), day = p.from === p.to;
        return (
          <div key={i} className="oc-periods__row">
            <div className="oc-periods__days">
              <DateInput size="sm" short required aria-label={`Period ${i + 1}: first day`} value={p.from} onCommit={(from) => change(i, { from })} />
              <span>–</span>
              <DateInput size="sm" short required aria-label={`Period ${i + 1}: last day`} value={p.to} min={p.from} onCommit={(to) => change(i, { to })} />
            </div>
            {open && <div className="oc-periods__days">
              <TimeInput size="sm" aria-label={`Period ${i + 1}: from this time on the first day`} placeholder="From the start" value={p.start ?? null} onCommit={(t) => change(i, { start: t ?? undefined })} />
              <span>–</span>
              <TimeInput size="sm" aria-label={`Period ${i + 1}: until this time on the last day`} placeholder="To the end" min={day ? p.start : undefined} value={p.end ?? null} onCommit={(t) => change(i, { end: t ?? undefined })} />
            </div>}
            <div className="oc-periods__note"><TextInput size="sm" aria-label={`Period ${i + 1}: note`} placeholder="Note" maxLength={MAX_PERIOD_NOTE} value={p.note ?? ""} onCommit={(note) => change(i, { note })} /><span className="oc-periods__acts">
                {times && <Button size="sm" variant="quiet" icon="clock" label={open ? "Remove the times" : "Add times"} selected={open} onClick={() => { setTimed(open ? timed.filter((k) => k !== i) : [...timed, i]); if (open && (p.start || p.end)) change(i, { start: undefined, end: undefined }); }} />}
                <Button size="sm" variant="quiet" icon="trash" label="Remove the period" onClick={() => remove(i)} />
              </span></div>
          </div>
        );
      })}
      <Button size="sm" icon="plus" disabled={value.length >= MAX_PERIODS} onClick={() => onChange([...value, nextPeriod(value, localDate())])}>Add a period</Button>
    </div>
  );
}

/** Periods as they read: a line each, the earliest first, the note under it. */
export function PeriodsList({ value }: { value: readonly Period[] }) {
  return <ul className="oc-periodlist">{inOrder(value).map((p, i) => <li key={i}><Icon name="calendar" /><span><strong>{showPeriod(p)}</strong>{p.note && <small>{p.note}</small>}</span></li>)}</ul>;
}

/**
 * A small calendar over periods: whole weeks, Monday first, from the one the next period starts in; the buttons go on
 * and back. A day in a period is filled, one of which only a part is taken by half. The list beside it says the same in words.
 */
export function PeriodsStrip({ value, means = "out", weeks = 4 }: { value: readonly Period[]; means?: PeriodsMean; weeks?: number }) {
  const [by, setBy] = useState(0), today = localDate();
  const start = addDays(periodsFrom(value, today), by * weeks * 7), days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  /** The part of a day a period takes. */
  const clock = (p: Period, d: string): string | null => { const from = d === p.from ? p.start : undefined, to = d === p.to ? p.end : undefined; return from && to ? `${from}–${to}` : from ? `from ${from}` : to ? `until ${to}` : null; };
  return (
    <div className={cx("oc-strip", `oc-strip--${means}`)}>
      <div className="oc-strip__head"><span>{showDate(days[0])} – {showDate(days[days.length - 1])}</span><span><Button size="sm" variant="quiet" icon="chevron-left" label="Earlier" onClick={() => setBy(by - 1)} /><Button size="sm" variant="quiet" icon="chevron-right" label="Later" onClick={() => setBy(by + 1)} /></span></div>
      {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="oc-strip__wd" aria-hidden="true">{d}</span>)}
      {days.map((d) => {
        const hit = periodOn(value, d), part = hit && clock(hit, d);
        return <span key={d} title={hit ? [`${showDate(d)}: ${PERIODS_MEAN[means].toLowerCase()}${part ? `, ${part}` : ""}`, hit.note].filter(Boolean).join(" · ") : showDate(d)} className={cx("oc-strip__day", hit && "is-hit", part && "is-part", d === today && "is-today", weekdayOf(d) > 4 && "is-weekend")}>{Number(d.slice(8))}</span>;
      })}
    </div>
  );
}
