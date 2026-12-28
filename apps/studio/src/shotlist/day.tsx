// The day of a shot list, a panel of its window (docs/features/shot-list.md, "The day"): where the day is now with the six
// sun times, the light as a band with the plan on it, the forecast in one line, and what each light has to carry. Each of
// these four folds to a line by itself. The rules (times, band, the now line, the plan) are @openclapper/model's.
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { Badge, Banner, Button, Icon, cx, type IconName } from "@openclapper/design";
import {
  bandCuts, clockOf, dayMinutes, DAY_TIMES, fetchForecast, fmtMin, forecastReach, hoursShown, localDate, minutesNow, nextTime, nowLine, fmtLeft,
  type Forecast, type Plan,
} from "@openclapper/model";
import { useRemembered } from "../browser";
import { Budgets, PlanStrip, span, Summary, type StripItem } from "./plan";
import { WeatherDialog, WeatherLine } from "./weather";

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
  /** The list's plan and its rows on the axis; null while there are no sun times. */
  plan: Plan | null;
  strip: StripItem[];
  /** The crew call in minutes of the day. */
  call: number | null;
  /** Shots have no Light property to plan by. */
  noLight: boolean;
}

/** One of the day's rows: open it is itself, folded a line that names it and says the most of it. */
function Row({ name, line, open, onToggle, children }: { name: string; line: ComponentChildren; open: boolean; onToggle: () => void; children: ComponentChildren }) {
  return (
    <section className={cx("sl-dayrow", !open && "is-folded")} aria-label={name}>
      <Button size="sm" variant="quiet" icon={open ? "chevron-down" : "chevron-right"} label={open ? `Fold ${name}` : `Unfold ${name}`} aria-expanded={open} onClick={onToggle} />
      {open ? <div className="sl-dayrow__body">{children}</div> : <button type="button" tabIndex={-1} className="sl-dayrow__line" onClick={onToggle}><strong>{name}</strong><span>{line}</span></button>}
    </section>
  );
}

export function DayPanel({ date, place, now, onOpenPlace, plan, strip, call, noLight }: DayProps) {
  const today = localDate(now), pos = place?.position ?? null;
  const sun = useMemo(() => (pos ? dayMinutes(date, pos.lat, pos.lng) : null), [date, pos?.lat, pos?.lng]);
  const fc = useForecast(pos, date, today);
  const [wx, setWx] = useState(false);
  // Which rows are folded, for every list in this browser.
  const [folds, setFolds] = useRemembered<string[]>("shotlist.day.folds", []);
  const row = (id: string, name: string, line: ComponentChildren, body: ComponentChildren) => <Row key={id} name={name} line={line} open={!folds.includes(id)} onToggle={() => setFolds(folds.includes(id) ? folds.filter((x) => x !== id) : [...folds, id])}>{body}</Row>;
  const dialog = wx && place && <WeatherDialog fc={fc} date={date} today={today} place={place} sun={sun} now={now} onClose={() => setWx(false)} />;
  if (!place) return <div className="sl-day"><Banner icon="pin" title="No location yet">Choose a location for sun times and the forecast.</Banner></div>;
  if (!pos || !sun) {
    return (
      <div className="sl-day">
        <Banner tone="warning" icon="pin" title={`${place.name} has no Position`} action={onOpenPlace && <Button icon="pin" onClick={onOpenPlace}>Set its Position</Button>}>
          Sun times and the forecast need the location's Position.
        </Banner>
      </div>
    );
  }
  const at = date === today ? minutesNow(now) : null;
  const shown = hoursShown(sun);
  const from = plan ? Math.max(0, Math.min(shown.from, Math.floor(plan.from / 60))) : shown.from, to = plan ? Math.max(shown.to, Math.ceil(plan.wrap / 60)) : shown.to;
  const pct = (min: number) => `${((min - from * 60) / ((to - from) * 60)) * 100}%`;
  const cuts = bandCuts(sun, from);
  const marked = at != null && at >= from * 60 && at <= to * 60, callMark = at == null ? call : null;
  const next = at == null ? null : nextTime(sun, at), line = at == null ? null : nowLine(sun, at);
  const time = (m: number | null) => (m == null ? "–" : fmtMin(m));
  const over = plan?.budgets.filter((b) => b.over > 0).length ?? 0;
  return (
    <div className="sl-day">
      {row("now", line ? "Now" : "Sun", line && at != null ? <>{fmtMin(at)} · {line.phase}{line.next ? ` · ${line.next.label} in ${line.next.in}` : ""}</> : <>Sunrise {time(sun.sunrise)} · Sunset {time(sun.sunset)}</>, <>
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
                <dd>{time(m)}{next?.key === t.key && at != null && <small>in {fmtLeft(m! - at)}</small>}</dd>
              </div>
            );
          })}
        </dl>
      </>)}
      {row("strip", "Plan", plan ? <>{clockOf(plan.from)}–{clockOf(plan.wrap)}</> : "", <>
        <div className={cx("sl-band", (marked || callMark != null) && "sl-band--now")}>
          <div className="sl-strip" role="img" aria-label="The day's light: night, blue hour, golden hour, day">
            {cuts.map((c, i) => <span key={i} className={`sl-strip__band sl-strip__band--${c.band}`} style={{ left: pct(c.at), right: `calc(100% - ${pct(cuts[i + 1]?.at ?? to * 60)})` }} />)}
            {[sun.sunrise, sun.sunset].map((m, i) => m != null && <span key={i} className="sl-strip__sun" style={{ left: pct(m) }} />)}
          </div>
          {plan && <PlanStrip items={strip} pct={pct} call={callMark} />}
          {marked && <span className="sl-now" style={{ left: pct(at) }}><b>Now {fmtMin(at)}</b></span>}
        </div>
        <div className="slp-axis">{Array.from({ length: to - from }, (_, i) => from + i).filter((h) => (h - from) % 2 === 0).map((h) => <span key={h} style={{ left: pct(h * 60) }}>{String(h % 24).padStart(2, "0")}</span>)}</div>
        <span className="sl-legend"><span className="sl-key sl-key--blue" />Blue hour<span className="sl-key sl-key--golden" />Golden hour<span className="sl-key sl-key--day" />Day<span className="sl-key sl-key--sun" />Sunrise, sunset</span>
      </>)}
      {row("weather", "Weather", <WeatherLine fc={fc} date={date} today={today} short />, <WeatherLine fc={fc} date={date} today={today} onOpen={() => setWx(true)} />)}
      {plan && row("light", "Daylight", <>{span(plan.total)} planned{over > 0 && ` · ${over} ${over === 1 ? "light" : "lights"} over`}{plan.out > 0 && ` · ${plan.out} out of the light`}</>, <><Budgets p={plan} sun={sun} /><Summary p={plan} call={call} live={at != null} noLight={noLight} /></>)}
      {dialog}
    </div>
  );
}
