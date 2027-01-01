// The field type "periods" (#743, option A): a list of from/to days with optional times and a note. The property says
// whether its periods mean "not available" or "available". Entered with DateInput and TimeInput, read as lines and on a
// small calendar; a shot list checks its day against the periods of the cast its shots need.
import { useState } from "preact/hooks";
import { Button, DateInput, FormField, Icon, PropertyList, PropertyRow, PropertySection, Segmented, Select, SettingsGroup, Switch, TextInput, TimeInput, cx } from "@openclapper/design";
import { addDays, showDate, weekdayOf } from "@openclapper/model";
import { DAY, SHOOT, covers, person, type Period } from "./data";
import { Page, Setting, TEAM, Veto } from "./kit";

/** A period as a line: "Wed 17 Mar 2027 – Fri 19 Mar 2027", "Sat 27 Mar 2027, from 14:00". Days are shown by the model's `showDate`. */
export function showPeriod(x: Period): string {
  const clock = x.start && x.end ? `, ${x.start}–${x.end}` : x.start ? `, from ${x.start}` : x.end ? `, until ${x.end}` : "";
  return (x.from === x.to ? showDate(x.from) : `${showDate(x.from)} – ${showDate(x.to)}`) + clock;
}
/** The part of a day a period takes, for a cell's tooltip. */
const partOf = (x: Period) => (x.start || x.end ? `${x.start ?? "00:00"}–${x.end ?? "24:00"}` : "all day");

/**
 * The calendar strip: whole weeks from the Monday before `from`, Monday first. A day inside a period is filled, one
 * with times half; a shooting day has a dot, and one that is both is the conflict.
 */
export function Strip({ value, from, weeks = 4, needed = [] }: { value: Period[]; from: string; weeks?: number; needed?: readonly string[] }) {
  const start = addDays(from, -weekdayOf(from)), days = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  return (
    <div className="tm-strip" role="img" aria-label={`${value.length} periods, ${showDate(days[0])} to ${showDate(days[days.length - 1])}`}>
      <span className="tm-strip__span">{showDate(days[0])} – {showDate(days[days.length - 1])}</span>
      {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="tm-strip__wd">{d}</span>)}
      {days.map((d) => {
        const hit = value.find((x) => covers(x, d)), shoot = SHOOT.includes(d), clash = !!hit && needed.includes(d);
        return (
          <span key={d} title={`${showDate(d)}${hit ? ` · not available, ${partOf(hit)}${hit.note ? ` · ${hit.note}` : ""}` : ""}${shoot ? " · shooting day" : ""}`}
            className={cx("tm-strip__day", hit && "is-out", hit && (hit.start || hit.end) && "is-part", shoot && "is-shoot", clash && "is-clash", weekdayOf(d) > 4 && "is-weekend")}>
            {Number(d.slice(8))}
          </span>
        );
      })}
    </div>
  );
}
/** What the strip's marks mean. */
export const StripKey = () => <p className="tm-strip__key"><span><i className="tm-strip__day is-out" />Not available</span><span><i className="tm-strip__day is-out is-part" />Part of the day</span><span><i className="tm-strip__day is-shoot" />Shooting day</span><span><i className="tm-strip__day is-out is-clash" />Needed and not available</span></p>;

/** A periods value as it reads: one line per period, its note under it. */
export function PeriodsRead({ value }: { value: Period[] }) {
  if (!value.length) return <span className="tm-quiet">None</span>;
  return <ul className="tm-periods">{value.map((x, i) => <li key={i}><Icon name="calendar" /><span><strong>{showPeriod(x)}</strong>{x.note && <><br /><span className="tm-quiet">{x.note}</span></>}</span></li>)}</ul>;
}

/** The field while it is edited: a row per period, each part saved as every field saves (`onCommit`). */
export function PeriodsEdit({ value, onChange }: { value: Period[]; onChange: (v: Period[]) => void }) {
  const [timed, setTimed] = useState<number[]>(() => value.flatMap((x, i) => (x.start || x.end ? [i] : [])));
  const set = (i: number, more: Partial<Period>) => onChange(value.map((x, k) => (k === i ? { ...x, ...more } : x)));
  const last = value[value.length - 1]?.to ?? DAY;
  return (
    <div className="tm-pedit">
      {value.map((x, i) => (
        <div key={i} className="tm-pedit__row">
          <div className="tm-pedit__days">
            <DateInput size="sm" required aria-label="From" value={x.from} max={x.to} marks={SHOOT} markLabel="shooting day" onCommit={(v) => set(i, { from: v })} />
            <span className="tm-quiet">to</span>
            <DateInput size="sm" required aria-label="To" value={x.to} min={x.from} marks={SHOOT} markLabel="shooting day" onCommit={(v) => set(i, { to: v })} />
            <Button size="sm" variant="quiet" icon="clock" label={timed.includes(i) ? "Remove the times" : "Add times"} title={timed.includes(i) ? "Remove the times" : "Add times"} selected={timed.includes(i)}
              onClick={() => { if (timed.includes(i)) { setTimed(timed.filter((k) => k !== i)); set(i, { start: undefined, end: undefined }); } else setTimed([...timed, i]); }} />
            <Button size="sm" variant="quiet" icon="trash" label="Remove the period" title="Remove the period" onClick={() => { onChange(value.filter((_, k) => k !== i)); setTimed(timed.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k))); }} />
          </div>
          {timed.includes(i) && <div className="tm-pedit__days">
            <TimeInput size="sm" aria-label="From this time on the first day" placeholder="From the start" value={x.start ?? null} onCommit={(v) => set(i, { start: v ?? undefined })} />
            <span className="tm-quiet">to</span>
            <TimeInput size="sm" aria-label="Until this time on the last day" placeholder="To the end" value={x.end ?? null} onCommit={(v) => set(i, { end: v ?? undefined })} />
          </div>}
          <TextInput size="sm" aria-label="Note" placeholder="Note" value={x.note ?? ""} onCommit={(t) => set(i, { note: t || undefined })} />
        </div>
      ))}
      <Button size="sm" icon="plus" onClick={() => onChange([...value, { from: addDays(last, 1), to: addDays(last, 1) }])}>Add a period</Button>
    </div>
  );
}

/** The Properties panel of a cast member with "Not available" open for editing: the rows, and the calendar that follows them. */
export function Editing() {
  const mara = person("mara"), [value, setValue] = useState(mara.blocked!);
  return (
    <div className="tm-panel">
      <PropertyList>
        <PropertySection title="Availability" icon="calendar">
          <div className="tm-block"><span className="tm-label">Not available</span><PeriodsEdit value={value} onChange={setValue} /></div>
          <div className="tm-block"><Strip value={value} from="2027-03-15" weeks={4} needed={SHOOT} /><StripKey /></div>
        </PropertySection>
      </PropertyList>
    </div>
  );
}
/** The same value when nobody edits it: in the panel, and as the list's column. */
export function Reading() {
  const mara = person("mara"), ruth = person("ruth");
  return (
    <div className="tm-panel">
      <PropertyList>
        <PropertySection title="Availability" icon="calendar">
          <div className="tm-block"><span className="tm-label">Not available</span><PeriodsRead value={mara.blocked!} /></div>
          <div className="tm-block"><Strip value={mara.blocked!} from="2027-03-15" weeks={4} needed={SHOOT} /></div>
        </PropertySection>
        <PropertySection title="In a list's column">
          <PropertyRow label={mara.name} value="3 periods" />
          <PropertyRow label={ruth.name} value="1 period" />
          <PropertyRow label="David Acheampong" value="" />
        </PropertySection>
      </PropertyList>
    </div>
  );
}

/** The property in Settings › Properties: what its periods mean, and whether times are asked for. */
export function PropertySettings() {
  const [means, setMeans] = useState("out"), [times, setTimes] = useState(true);
  return (
    <Page>
      <h3>Settings › Properties › Not available <Veto /></h3>
      <SettingsGroup title="The property">
        <FormField label="Name"><TextInput value="Not available" style={{ width: 260 }} /></FormField>
        <FormField label="Type"><Select value="periods" style={{ width: 260 }} options={[{ value: "periods", label: "Periods" }, { value: "date", label: "Date" }, { value: "text", label: "Text" }]} /></FormField>
        <FormField label="Its periods mean" hint={means === "out" ? "A shot list warns when its day lies inside a period." : "A shot list warns when its day lies outside every period."}>
          <span><Segmented label="Its periods mean" value={means} onChange={setMeans} options={[{ value: "out", label: "Not available" }, { value: "in", label: "Available" }]} /></span>
        </FormField>
        <Switch checked={times} onChange={setTimes}>Periods can have times</Switch>
        <FormField label="On"><span className="tm-refs"><span className="tm-ref"><Icon name={TEAM} />Person</span><span className="tm-ref"><Icon name="location" />Location</span></span></FormField>
      </SettingsGroup>
      <p>A field type like the others: any file type can carry it. A location's access times, a rental, the days a set is built are the same value.</p>
      <Setting>“Its periods mean” and “Periods can have times”, per property. The starter for people is “Not available”, since agencies name the blocked days.</Setting>
    </Page>
  );
}
