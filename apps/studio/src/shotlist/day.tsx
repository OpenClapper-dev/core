// INTERIM (#617): the head of a shot list in the Studio (docs/features/shot-list.md): the six sun times, the day's
// light as a band, the forecast by the hour on the same time axis, and on the list's own day where the day is now.
// The rules (times, band, the now line) are @openclapper/model's, shared with the tablet.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Badge, Banner, Button, Icon, cx, type IconName } from "@openclapper/design";
import {
  bandCuts, dayMinutes, DAY_TIMES, fetchForecast, fmtDate, fmtMin, forecastFrom, forecastReach, hoursShown, localDate, minutesNow, nextTime, nowLine, fmtLeft,
  type DayMinutes, type Forecast, type ForecastHour,
} from "@openclapper/model";

/** The clock, read again every 30 s while a list is open: the now marker and the countdowns follow it. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t); }, []);
  return now;
}

/** Forecasts asked for in this tab, by place and day; read again when older than an hour. */
const asked = new Map<string, { at: number; p: Promise<Forecast | null> }>();
type Fc = { state: "past" | "ahead" | "loading" | "error"; f: null } | { state: "ok"; f: Forecast };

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
const hourIcon = (h: ForecastHour, sun: DayMinutes): IconName =>
  h.rain >= 0.1 ? "cloud-rain" : h.cloud >= 60 ? "cloud" : h.hour * 60 < (sun.sunrise ?? 0) || h.hour * 60 > (sun.sunset ?? 1440) ? "moon" : h.cloud >= 30 ? "haze" : "sun";
const clock = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

interface DayProps {
  date: string;
  /** The list's location: its name and Position; null when none is chosen. */
  place: { name: string; position: { lat: number; lng: number } | null } | null;
  now: Date;
  /** Opens the location, where its Position is set. */
  onOpenPlace?: () => void;
  /**
   * The list's plan (plan.tsx): the axis widened to its start and wrap, drawn on the band (`band`, with `mark`: a
   * label above it), its budgets and sum under the forecast (`after`).
   */
  plan?: { from: number; wrap: number; mark: boolean; band: (pct: (min: number) => string) => ComponentChildren; after: ComponentChildren };
}

/**
 * What a list shows above its shots: the light and the forecast at its location on its date, or what is missing for
 * them. The band and the forecast share one time axis; on the day itself a marker on the band says where the day is.
 */
export function Day({ date, place, now, onOpenPlace, plan }: DayProps) {
  const today = localDate(now);
  const pos = place?.position ?? null;
  const sun = useMemo(() => (pos ? dayMinutes(date, pos.lat, pos.lng) : null), [date, pos?.lat, pos?.lng]);
  const fc = useForecast(pos, date, today);
  if (!place) return <div className="sl-day"><Banner icon="pin" title="No location yet">The sun times and the forecast are for the list's location: choose it in the bar above.</Banner></div>;
  if (!pos || !sun) {
    return (
      <div className="sl-day">
        <Banner tone="warning" icon="pin" title={`${place.name} has no Position`} action={onOpenPlace && <Button icon="pin" onClick={onOpenPlace}>Set its Position</Button>}>
          The sun times and the forecast need to know where the location is. Set its Position (in the location, or on the map in Locations), or choose another location in the bar above.
        </Banner>
      </div>
    );
  }
  const at = date === today ? minutesNow(now) : null;
  const shown = hoursShown(sun);
  const from = plan ? Math.max(0, Math.min(shown.from, Math.floor(plan.from / 60))) : shown.from, to = plan ? Math.max(shown.to, Math.ceil(plan.wrap / 60)) : shown.to;
  const pct = (min: number) => `${((min - from * 60) / ((to - from) * 60)) * 100}%`;
  const cuts = bandCuts(sun, from);
  const hours = fc?.state === "ok" ? fc.f.hours.filter((h) => h.hour >= from && h.hour < to) : null;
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
      {plan && !(hours && hours.length) && <div className="slp-axis">{Array.from({ length: to - from }, (_, i) => from + i).filter((h) => (h - from) % 2 === 0).map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h % 24).padStart(2, "0")}</span>)}</div>}
      {hours && hours.length > 0 && (
        <div className="sl-hours" style={{ gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))` }}>
          {hours.map((h) => (
            <div key={h.hour} className={cx("sl-hour", at != null && Math.floor(at / 60) === h.hour && "is-now", at != null && h.hour < Math.floor(at / 60) && "is-past")}>
              <span className="sl-hour__at">{String(h.hour).padStart(2, "0")}</span>
              <Icon name={hourIcon(h, sun)} size={18} />
              <span className="sl-hour__temp">{h.temp}°</span>
              <span className="sl-hour__sub" title="Cloud cover">{h.cloud} %</span>
              <span className={cx("sl-hour__sub", h.rain >= 0.1 && "sl-hour__rain")} title="Rain">{h.rain >= 0.1 ? `${h.rain.toFixed(1)} mm` : "–"}</span>
            </div>
          ))}
        </div>
      )}
      {fc?.state === "past" && <div className="sl-nofc"><Icon name="history" />This day has passed: no forecast.</div>}
      {fc?.state === "ahead" && <div className="sl-nofc"><Icon name="hourglass" /><span><strong>No forecast yet.</strong> It reaches about 16 days ahead: this day's forecast starts on {fmtDate(forecastFrom(date), today, true)}.</span></div>}
      {fc?.state === "loading" && <div className="sl-nofc"><Icon name="hourglass" />Fetching the forecast…</div>}
      {fc?.state === "error" && <div className="sl-nofc"><Icon name="cloud-off" />The forecast could not be fetched (Open-Meteo did not answer).</div>}
      {plan?.after}
      <div className="sl-foot">
        <span className="sl-legend"><span className="sl-key sl-key--blue" />Blue hour<span className="sl-key sl-key--golden" />Golden hour<span className="sl-key sl-key--day" />Day<span className="sl-key sl-key--sun" />Sunrise, sunset</span>
        {fc?.state === "ok" && <span className="sl-foot__src">Forecast by Open-Meteo, fetched at {clock(fc.f.fetchedAt)}: temperature, cloud cover, rain.</span>}
      </div>
    </div>
  );
}
