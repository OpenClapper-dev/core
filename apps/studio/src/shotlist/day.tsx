// INTERIM (#617): the head of a shot list in the Studio (docs/features/shot-list.md): the six sun times, the day's
// light as a band, the forecast in one line with the Weather button (weather.tsx), and on the list's own day where the day is now.
// The rules (times, band, the now line) are @openclapper/model's, shared with the tablet.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Badge, Banner, Button, Icon, cx, type IconName } from "@openclapper/design";
import { WeatherDialog, WeatherLine } from "./weather";
import {
  bandCuts, dayMinutes, DAY_TIMES, fetchForecast, fmtMin, forecastReach, hoursShown, localDate, minutesNow, nextTime, nowLine, fmtLeft,
  type Forecast,
} from "@openclapper/model";

/** The clock, read again every 30 s while a list is open: the now marker and the countdowns follow it. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  return now;
}

/** Forecasts asked for in this tab, by place and day; read again when older than an hour. */
const asked = new Map<string, { at: number; p: Promise<Forecast | null> }>();
export type Fc = { state: "past" | "ahead" | "loading" | "error"; f: null } | { state: "ok"; f: Forecast };

/** The forecast of a day at a place, fetched from Open-Meteo by the browser. */
export function useForecast(pos: { lat: number; lng: number } | null, date: string, today: string): Fc | null {
  const reach = forecastReach(date, today);
  const [got, setGot] = useState<Fc | null>(null);
  const key = pos ? `${pos.lat.toFixed(4)},${pos.lng.toFixed(4)},${date}` : null;
  useEffect(() => {
    if (!key || !pos || reach !== "in") { setGot(null); return; }
    let live = true;
    let hit = asked.get(key);
    if (!hit || Date.now() - hit.at > 3_600_000) { hit = { at: Date.now(), p: fetchForecast(pos.lat, pos.lng, date, today) }; asked.set(key, hit); }
    setGot({ state: "loading", f: null });
    hit.p.then((f) => { if (live) setGot(f ? { state: "ok", f } : { state: "error", f: null }); }, () => { asked.delete(key); if (live) setGot({ state: "error", f: null }); });
    return () => { live = false; };
  }, [key, reach, today]);
  if (!pos) return null;
  if (reach !== "in") return { state: reach, f: null };
  return got;
}

const TIME_ICON: Record<string, IconName> = { dawn: "moon-stars", sunrise: "sunrise", goldenEnd: "sun-low", goldenStart: "sun-low", sunset: "sunset", dusk: "moon-stars" };

interface DayProps {
  date: string;
  /** The list's location: its name and Position; null when none is chosen. */
  place: { name: string; position: { lat: number; lng: number } | null } | null;
  now: Date;
  /** Opens the location, where its Position is set. */
  onOpenPlace?: () => void;
  /**
   * The list's plan (plan.tsx): the axis widened to its start and wrap, drawn on the band (`band`, with `mark`: a
   * label above it), its budgets and sum under the band (`after`).
   */
  plan?: { from: number; wrap: number; mark: boolean; band: (pct: (min: number) => string) => ComponentChildren; after: ComponentChildren };
}

/**
 * What a list shows above its shots: the light at its location on its date and the forecast in one line, or what is
 * missing for them; on the day itself a marker on the band says where the day is. The hours are in the weather dialog.
 */
export function Day({ date, place, now, onOpenPlace, plan }: DayProps) {
  const today = localDate(now);
  const pos = place?.position ?? null;
  const sun = useMemo(() => (pos ? dayMinutes(date, pos.lat, pos.lng) : null), [date, pos?.lat, pos?.lng]);
  const fc = useForecast(pos, date, today);
  const [wx, setWx] = useState(false);
  const dialog = wx && place && <WeatherDialog fc={fc} date={date} today={today} place={place} sun={sun} now={now} onClose={() => setWx(false)} />;
  if (!place) return <div className="sl-day"><Banner icon="pin" title="No location yet">The sun times and the forecast are for the list's location: choose it in the bar above.</Banner></div>;
  if (!pos || !sun) {
    return (
      <div className="sl-day">
        <Banner tone="warning" icon="pin" title={`${place.name} has no Position`} action={onOpenPlace && <Button icon="pin" onClick={onOpenPlace}>Set its Position</Button>}>
          The sun times and the forecast need to know where the location is. Set its Position (in the location, or on the map in Locations), or choose another location in the bar above.
        </Banner>
        <WeatherLine fc={fc} date={date} today={today} hasPos={false} onOpen={() => setWx(true)} />
        {dialog}
      </div>
    );
  }
  const at = date === today ? minutesNow(now) : null;
  const shown = hoursShown(sun);
  const from = plan ? Math.max(0, Math.min(shown.from, Math.floor(plan.from / 60))) : shown.from, to = plan ? Math.max(shown.to, Math.ceil(plan.wrap / 60)) : shown.to;
  const pct = (min: number) => `${((min - from * 60) / ((to - from) * 60)) * 100}%`;
  const cuts = bandCuts(sun, from);
  const marked = at != null && at >= from * 60 && at <= to * 60;
  const next = at == null ? null : nextTime(sun, at);
  const line = at == null ? null : nowLine(sun, at);
  return (
    <div className="sl-day">
      {line && at != null && (
        <div className="sl-nowline">
          <span className="sl-nowline__at"><Icon name="clock" />Now {fmtMin(at)}</span>
          <Badge tone="accent" icon={line.phase === "Night" ? "moon" : line.phase === "Day" ? "sun" : "sun-low"}>{line.phase}</Badge>
          {line.next ? <span>{line.next.label} in <strong>{line.next.in}</strong>{line.sunset && <>, sunset in <strong>{line.sunset}</strong></>}</span> : <span>The day's light is over.</span>}
        </div>
      )}
      <dl className="sl-times">
        {DAY_TIMES.map((t) => {
          const m = sun[t.key];
          return (
            <div key={t.key} className={cx(at != null && m != null && m <= at && "is-past", next?.key === t.key && "is-next")}>
              <dt><Icon name={TIME_ICON[t.key]} size={14} />{t.label}</dt>
              <dd>{m == null ? "–" : fmtMin(m)}{next?.key === t.key && at != null && <small>in {fmtLeft(m! - at)}</small>}</dd>
            </div>
          );
        })}
      </dl>
      <div className={cx("sl-band", (marked || plan?.mark) && "sl-band--now")}>
        <div className="sl-strip" role="img" aria-label="The day's light: night, blue hour, golden hour, day">
          {cuts.map((c, i) => <span key={i} className={`sl-strip__band sl-strip__band--${c.band}`} style={{ left: pct(c.at), right: `calc(100% - ${pct(cuts[i + 1]?.at ?? to * 60)})` }} />)}
          {[sun.sunrise, sun.sunset].map((m, i) => m != null && <span key={i} className="sl-strip__sun" style={{ left: pct(m) }} />)}
        </div>
        {plan?.band(pct)}
        {marked && <span className="sl-now" style={{ left: pct(at) }}><b>Now {fmtMin(at)}</b></span>}
      </div>
      <div className="slp-axis">{Array.from({ length: to - from }, (_, i) => from + i).filter((h) => (h - from) % 2 === 0).map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h % 24).padStart(2, "0")}</span>)}</div>
      <WeatherLine fc={fc} date={date} today={today} hasPos onOpen={() => setWx(true)} />
      {plan?.after}
      <div className="sl-foot">
        <span className="sl-legend"><span className="sl-key sl-key--blue" />Blue hour<span className="sl-key sl-key--golden" />Golden hour<span className="sl-key sl-key--day" />Day<span className="sl-key sl-key--sun" />Sunrise, sunset</span>
      </div>
      {dialog}
    </div>
  );
}
