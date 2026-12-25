import { addMinutes, inRange, localTime, readTime, timeColumns, withHour } from "@openclapper/model";
import type { JSX } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { Button } from "../actions/Button";
import { cx } from "../util";
import { PickerField, type PickerProps, type PickerValue, type Picking } from "./PickerField";

/**
 * A time of day (HH:MM, 24 hours), typed ("10", "730", "7.15") or picked from an hour and a minute column. The one way
 * a time is entered in the web clients (docs/design.md, "Dates and times"), never the browser's own input.
 */
export type TimeInputProps = PickerProps & PickerValue & {
  /** Minutes between two entries of the minute column, and what an arrow key in the field moves (5). Any minute can be typed. */
  step?: number;
};

export function TimeInput({ step = 5, className = "", placeholder = "No time", onCommit, ...p }: TimeInputProps) {
  return (
    <PickerField {...p} className={`oc-time ${className}`} placeholder={placeholder} onCommit={onCommit as (v: string | null) => unknown}
      read={readTime} show={(v) => v} step={(v, by, big) => addMinutes(v, by * (big ? 60 : step))} icon="clock" picker="Clock">
      {(at) => <Columns {...at} step={step} min={p.min} max={p.max} clearable={!p.required} />}
    </PickerField>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Where the columns stand while there is no time yet. */
const START = "09:00";

/** The popover of `TimeInput`. A click hands a time on and leaves it open, for the other column; Enter goes from the hour to the minute and then closes. */
function Columns({ value, pick, step, min, max, clearable }: Picking & { step: number; min?: string; max?: string; clearable?: boolean }) {
  const at = value ?? (min && START < min ? min : max && START > max ? max : START), hour = Number(at.slice(0, 2)), minute = Number(at.slice(3));
  const { hours, minutes } = timeColumns(hour, step, min, max);
  const root = useRef<HTMLDivElement>(null);
  const focus = (col: number) => root.current?.querySelectorAll<HTMLElement>("[role='listbox']")[col]?.querySelector<HTMLElement>("[tabindex='0']")?.focus({ preventScroll: true });
  useEffect(() => focus(0), []);
  const now = localTime();

  const column = (col: number, label: string, items: { n: number; can: boolean }[], chosen: number, to: (n: number) => string) => {
    // A minute between two steps stands at the one before it, without being marked as chosen.
    const near = items.reduce((a, x) => (x.can && x.n <= chosen ? x.n : a), items.find((x) => x.can)?.n ?? 0);
    return (
      <Column label={label} near={near} onSide={(by) => focus(col + by)}>
        {items.map(({ n, can }) => (
          <button type="button" role="option" key={n} data-n={n} aria-selected={!!value && n === chosen} tabIndex={n === near ? 0 : -1} disabled={!can} className={cx("oc-cal__pick", !!value && n === chosen && "is-on")}
            onClick={(e) => { const keyed = e.detail === 0; pick(to(n), !keyed || col === 0); if (keyed && col === 0) focus(1); }}>{pad(n)}</button>
        ))}
      </Column>
    );
  };
  return (
    <div ref={root} className="oc-clock">
      <div className="oc-clock__cols">
        {column(0, "Hour", hours, hour, (n) => withHour(at, n, step, min, max))}
        <b aria-hidden="true">:</b>
        {column(1, "Minute", minutes, minute, (n) => `${pad(hour)}:${pad(n)}`)}
      </div>
      <div className="oc-picker__foot">
        <Button size="sm" variant="quiet" disabled={!inRange(now, min, max)} onClick={() => pick(now)}>Now</Button>
        {clearable && <Button size="sm" variant="quiet" disabled={!value} onClick={() => pick(null)}>Clear</Button>}
      </div>
    </div>
  );
}

/** One column, the entry at `near` in its middle; the arrows move within it and to the other one. */
function Column({ label, near, onSide, children }: { label: string; near: number; onSide: (by: 1 | -1) => void; children: JSX.Element[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current, el = box?.querySelector<HTMLElement>(`[data-n='${near}']`);
    if (box && el) box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
  }, [near]);
  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled)")], i = all.indexOf(e.target as HTMLElement);
    const to: Record<string, number> = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: all.length - 1 };
    if (e.key in to) all[to[e.key]]?.focus();
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight") onSide(e.key === "ArrowRight" ? 1 : -1);
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  return <div ref={ref} className="oc-clock__col" role="listbox" aria-label={label} onKeyDown={onKey}>{children}</div>;
}
