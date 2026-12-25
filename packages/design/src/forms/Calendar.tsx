import { addDays, addMonths, calendarWeeks, inRange, localDate, MONTHS, showDate, WEEKDAYS, weekdayOf } from "@openclapper/model";
import type { JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button } from "../actions/Button";
import { cx } from "../util";
import type { Picking } from "./PickerField";

export interface CalendarProps extends Picking {
  min?: string;
  max?: string;
  /** Days with a dot. */
  marks?: readonly string[];
  /** What the dot says, e.g. "has a shot list". */
  markLabel?: string;
  /** Offers Clear. */
  clearable?: boolean;
}

/** The popover of `DateInput`: a month of six weeks, or the months of a year behind its title. */
export function Calendar({ value, pick, min, max, marks = [], markLabel, clearable }: CalendarProps) {
  const today = localDate();
  const within = (d: string) => (min && d < min ? min : max && d > max ? max : d);
  // The day the keys are on; the month shown is the one it is in.
  const [cur, setCur] = useState(() => within(value ?? today));
  const [months, setMonths] = useState(false);
  const root = useRef<HTMLDivElement>(null), grid = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    const at = root.current?.ownerDocument.activeElement;
    // Also when the button just pressed is gone or off now: without the focus the popover would not hear Esc.
    if (follow.current || !root.current?.contains(at ?? null) || at?.matches(":disabled")) grid.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
    follow.current = false;
  }, [cur, months]);

  const [y, m] = cur.split("-").map(Number);
  /** Goes to a day by a key: the focus goes along. */
  const go = (to: string) => { const d = within(to); if (d !== cur) { follow.current = true; setCur(d); } };
  const chooseMonth = (i: number) => { follow.current = true; setCur(within(addMonths(cur, i + 1 - m))); setMonths(false); };
  const page = months ? 12 : 1, unit = months ? "year" : "month";
  /** The day a page back or on, null when that page has none that can be picked. */
  const turned = (by: number) => { const d = within(addMonths(cur, by * page)), n = months ? 4 : 7; return d.slice(0, n) === cur.slice(0, n) ? null : d; };
  const back = turned(-1), on = turned(1);

  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    let to: string | undefined;
    if (e.key === "PageUp") to = addMonths(cur, -page);
    else if (e.key === "PageDown") to = addMonths(cur, page);
    else if (grid.current?.contains(e.target as Node)) {
      const keys: Record<string, string> = months
        ? { ArrowLeft: addMonths(cur, -1), ArrowRight: addMonths(cur, 1), ArrowUp: addMonths(cur, -3), ArrowDown: addMonths(cur, 3) }
        : { ArrowLeft: addDays(cur, -1), ArrowRight: addDays(cur, 1), ArrowUp: addDays(cur, -7), ArrowDown: addDays(cur, 7), Home: addDays(cur, -weekdayOf(cur)), End: addDays(cur, 6 - weekdayOf(cur)) };
      to = keys[e.key];
    }
    if (to) { e.preventDefault(); e.stopPropagation(); go(to); }
  };

  return (
    <div ref={root} className="oc-cal" onKeyDown={onKey}>
      <div className="oc-cal__head">
        <Button size="sm" variant="quiet" icon="chevron-left" label={`Previous ${unit}`} disabled={!back} onClick={() => setCur(back!)} />
        <button type="button" className="oc-cal__title" aria-expanded={months} title={months ? "Back to the days" : "Choose a month"} onClick={() => setMonths(!months)}><span aria-live="polite">{months ? y : `${MONTHS[m - 1]} ${y}`}</span></button>
        <Button size="sm" variant="quiet" icon="chevron-right" label={`Next ${unit}`} disabled={!on} onClick={() => setCur(on!)} />
      </div>
      {months ? (
        <div ref={grid} className="oc-cal__months" role="group" aria-label={`Months of ${y}`}>
          {MONTHS.map((name, i) => {
            const ym = `${cur.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`;
            return <button type="button" key={name} aria-label={`${name} ${y}`} aria-pressed={i + 1 === m} tabIndex={i + 1 === m ? 0 : -1} disabled={(!!min && ym < min.slice(0, 7)) || (!!max && ym > max.slice(0, 7))}
              className={cx("oc-cal__pick", ym === today.slice(0, 7) && "is-today", i + 1 === m && "is-on")} onClick={() => chooseMonth(i)}>{name.slice(0, 3)}</button>;
          })}
        </div>
      ) : (
        <div ref={grid} className="oc-cal__grid" role="grid" aria-label={`${MONTHS[m - 1]} ${y}`}>
          <div role="row">{WEEKDAYS.map((d) => <span key={d} role="columnheader" aria-label={d}>{d.slice(0, 2)}</span>)}</div>
          {calendarWeeks(cur).map((week) => (
            <div role="row" key={week[0]}>
              {week.map((d) => {
                const marked = marks.includes(d);
                return (
                  <span role="gridcell" key={d} aria-selected={d === value}>
                    <button type="button" tabIndex={d === cur ? 0 : -1} disabled={!inRange(d, min, max)} aria-current={d === today ? "date" : undefined} title={marked ? markLabel : undefined}
                      aria-label={`${showDate(d, true)}${marked && markLabel ? `, ${markLabel}` : ""}`}
                      className={cx("oc-cal__pick", d.slice(0, 7) !== cur.slice(0, 7) && "is-out", d === today && "is-today", d === value && "is-on")} onClick={() => pick(d)}>
                      {Number(d.slice(8))}{marked && <i />}
                    </button>
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <div className="oc-picker__foot">
        <Button size="sm" variant="quiet" disabled={!inRange(today, min, max)} onClick={() => pick(today)}>Today</Button>
        {clearable && <Button size="sm" variant="quiet" disabled={!value} onClick={() => pick(null)}>Clear</Button>}
      </div>
    </div>
  );
}
