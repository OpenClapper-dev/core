// The date and time pickers (#620; docs/design.md, "Dates and times").
import { DateInput, PeriodsInput, PeriodsList, PeriodsStrip, TimeInput } from "@openclapper/design";
import { addDays, localDate, type Period } from "@openclapper/model";
import { useState } from "preact/hooks";
import { L, Pair } from "../../kit";

function Demo() {
  const today = localDate();
  const [day, setDay] = useState(today);
  const [maybe, setMaybe] = useState<string | null>(null);
  const [near, setNear] = useState(addDays(today, 3));
  const [listed, setListed] = useState<string | null>(addDays(today, 2));
  const [call, setCall] = useState("10:00");
  const [free, setFree] = useState<string | null>(null);
  const [quarter, setQuarter] = useState<string | null>("07:15");
  const [office, setOffice] = useState<string | null>("09:30");
  const [periods, setPeriods] = useState<Period[]>([{ from: addDays(today, 2), to: addDays(today, 4), note: "Theatre in Köln" }, { from: addDays(today, 9), to: addDays(today, 9), start: "14:00" }]);
  const [sent, setSent] = useState(0);
  const save = <T,>(set: (v: T) => void) => (v: T) => { set(v); setSent((n) => n + 1); };
  return (
    <div>
      <L>date · always one · may be empty</L>
      <div className="r"><DateInput aria-label="Date" value={day} required onCommit={save(setDay)} /><DateInput aria-label="Date, may be empty" value={maybe} onCommit={save(setMaybe)} /></div>
      <L>only the next 14 days (min, max) · marks on days</L>
      <div className="r"><DateInput aria-label="In the next 14 days" value={near} required min={today} max={addDays(today, 14)} onCommit={save(setNear)} /><DateInput aria-label="With marks" value={listed} marks={[-3, 2, 4, 9].map((n) => addDays(today, n))} markLabel="has a shot list" onCommit={save(setListed)} /></div>
      <L>focus · invalid · disabled · small</L>
      <div className="r"><DateInput aria-label="Focused" className="is-focus" value={day} required onCommit={save(setDay)} /><DateInput aria-label="Invalid" invalid value={day} required onCommit={save(setDay)} /></div>
      <div className="r"><DateInput aria-label="Disabled" disabled value={day} onCommit={() => {}} /><DateInput aria-label="Small" size="sm" value={listed} onCommit={save(setListed)} /></div>
      <L>time · always one · may be empty · steps of 15 min</L>
      <div className="r"><TimeInput aria-label="Time" value={call} required onCommit={save(setCall)} /><TimeInput aria-label="Time, may be empty" value={free} onCommit={save(setFree)} /><TimeInput aria-label="Steps of 15 minutes" step={15} value={quarter} onCommit={save(setQuarter)} /></div>
      <L>08:30 to 17:00 (min, max) · invalid · disabled · small</L>
      <div className="r"><TimeInput aria-label="08:30 to 17:00" min="08:30" max="17:00" value={office} onCommit={save(setOffice)} /><TimeInput aria-label="Invalid" invalid value={call} required onCommit={save(setCall)} /><TimeInput aria-label="Disabled" disabled value={call} onCommit={() => {}} /><TimeInput aria-label="Small" size="sm" value={call} required onCommit={save(setCall)} /></div>
      <L>periods: entered, as they read, and on a small calendar (not available · available)</L>
      <div style={{ display: "grid", gap: 12, width: 320, marginBottom: 12 }}><PeriodsInput label="Not available" value={periods} onChange={save(setPeriods)} /><PeriodsList value={periods} /><PeriodsStrip value={periods} weeks={3} /><PeriodsStrip value={periods} weeks={3} means="in" /></div>
      <p>Type it (22.12., 5 jan, tomorrow, +3; 730, 7.15) or open it with the icon or Alt+↓. ↑ ↓ a day or a step, with Shift a week or an hour. Enter, leaving the field and a pick save, Esc restores. <span className="oc-tnum">{sent} saved</span></p>
    </div>
  );
}

export default function Card() { return <Pair Demo={Demo} />; }
