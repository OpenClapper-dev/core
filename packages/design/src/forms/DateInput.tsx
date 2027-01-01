import { addDays, localDate, readDate, showDate } from "@openclapper/model";
import { Calendar } from "./Calendar";
import { PickerField, type PickerProps, type PickerValue } from "./PickerField";

/**
 * A day (YYYY-MM-DD), shown as "Tue 22 Dec 2026", typed ("22.12.", "5 jan", "+3") or picked from a calendar. The one
 * way a date is entered in the web clients (docs/design.md, "Dates and times"), never the browser's own input.
 */
export type DateInputProps = PickerProps & PickerValue & {
  /** Days with a dot in the calendar. */
  marks?: readonly string[];
  /** What the dot says, e.g. "has a shot list". */
  markLabel?: string;
  /** Without the weekday ("22 Dec 2026"), where two stand side by side in a panel; the tooltip has it. */
  short?: boolean;
};
const showShort = (v: string) => showDate(v).slice(4);

export function DateInput({ marks, markLabel, className = "", placeholder = "No date", onCommit, short, ...p }: DateInputProps) {
  return (
    <PickerField title={short && p.value ? showDate(p.value) : undefined} {...p} className={`oc-date ${className}`} placeholder={placeholder} onCommit={onCommit as (v: string | null) => unknown}
      read={(t) => readDate(t, localDate())} show={short ? showShort : showDate} step={(v, by, big) => addDays(v, by * (big ? 7 : 1))} icon="calendar" picker="Calendar">
      {(at) => <Calendar {...at} min={p.min} max={p.max} marks={marks} markLabel={markLabel} clearable={!p.required} />}
    </PickerField>
  );
}
