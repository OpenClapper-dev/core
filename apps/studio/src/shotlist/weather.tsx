// INTERIM (#617): the shot list's weather in the Studio (docs/features/shot-list.md, "The weather"): the day's
// forecast at the list's location, all 24 hours, with what matters for the gear, and which place it is for. The
// reading of Open-Meteo's answer is @openclapper/model's (weather.ts), shared with the tablet.
import { Banner, Button, Dialog, Icon, cx, type IconName } from "@openclapper/design";
import {
  compass, fmtDate, fmtLatLng, fmtMin, forecastFrom, forecastPlace, forecastSummary, hourFlags, hourSpans, phaseAt, weatherOf, DEW_SPREAD, GUSTY_KMH, WET_POP, WET_MM,
  type DayMinutes, type Forecast, type ForecastHour, type WeatherKind,
} from "@openclapper/model";
import { PlaceMap } from "../places/map";
import type { Fc } from "./day";

const KIND_ICON: Record<WeatherKind, IconName> = { clear: "sun", partly: "haze", cloud: "cloud", fog: "haze", drizzle: "cloud-rain", rain: "cloud-rain", freezing: "snowflake", snow: "cloud-snow", storm: "cloud-storm" };
/** The icon of an hour or a day: its weather code's, the moon for a clear night. */
export const weatherIcon = (code: number | null, night = false): IconName => {
  const k = weatherOf(code)?.kind;
  return !k ? "cloud" : k === "clear" && night ? "moon" : KIND_ICON[k];
};
const PHASE_KEY = { Night: "night", "Blue hour": "blue", "Golden hour": "golden", Day: "day" } as const;
const clock = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const n0 = (v: number | null, unit = "") => (v == null ? "–" : `${Math.round(v)}${unit}`);
const mm = (v: number | null) => (v == null ? "–" : v < 0.05 ? "0" : v.toFixed(1));
const km = (m: number | null) => (m == null ? "–" : m >= 10_000 ? `${Math.round(m / 1000)}` : (m / 1000).toFixed(1));

/** The head's weather line: the day in one line and the button that opens the dialog. */
export function WeatherLine({ fc, date, today, hasPos, onOpen }: { fc: Fc | null; date: string; today: string; hasPos: boolean; onOpen: () => void }) {
  const f = fc?.state === "ok" ? fc.f : null;
  const text = !hasPos ? "No forecast: the location has no Position."
    : f ? forecastSummary(f)
    : fc?.state === "past" ? "This day has passed: no forecast."
    : fc?.state === "ahead" ? `No forecast yet: it starts on ${fmtDate(forecastFrom(date), today, true)}.`
    : fc?.state === "error" ? "The forecast could not be fetched (Open-Meteo did not answer)."
    : "Fetching the forecast…";
  return (
    <div className="sl-wx">
      <Icon name={f ? weatherIcon(f.daily.code) : fc?.state === "error" ? "cloud-off" : fc?.state === "past" ? "history" : "hourglass"} size={18} />
      <span className={cx("sl-wx__text", f && "is-on")}>{text}</span>
      {f && <span className="sl-wx__src">Open-Meteo, fetched at {clock(f.fetchedAt)}</span>}
      <Button size="sm" icon="umbrella" onClick={onOpen}>Weather</Button>
    </div>
  );
}

/** The weather dialog: the place and the grid point, the day, and every hour with its light. */
export function WeatherDialog({ fc, date, today, place, sun, now, onClose }: {
  fc: Fc | null; date: string; today: string; place: { name: string; position: { lat: number; lng: number } | null }; sun: DayMinutes | null; now: Date; onClose: () => void;
}) {
  const pos = place.position, f = fc?.state === "ok" ? fc.f : null;
  return (
    <Dialog fixed className="sl-wxd" title={`Weather · ${fmtDate(date, today, true)} · ${place.name}`} onClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      {!pos ? (
        <Banner tone="warning" icon="pin" title={`${place.name} has no Position`}>The forecast is asked for the location's Position. Set it in the location, or on the map in Locations.</Banner>
      ) : (
        <>
          <div className="sl-wxd__place">
            <PlaceMap at={pos} grid={f?.grid} className="sl-wxd__map" />
            <div className="sl-wxd__where">
              <strong>{place.name}</strong>
              <span><Icon name="pin" size={14} />Position {fmtLatLng(pos.lat, pos.lng)}{fc?.state === "ok" || fc?.state === "error" || fc?.state === "loading" ? ": sent to Open-Meteo" : ""}</span>
              {f && <span><span className="pl-grid sl-wxd__ring" />{forecastPlace(f)}</span>}
              {f && <span><Icon name="clock" size={14} />Hours in the place's time{f.grid.tzAbbr ? ` (${f.grid.tzAbbr})` : ""}, fetched at {clock(f.fetchedAt)}</span>}
            </div>
          </div>
          {f ? <Day f={f} sun={sun} at={date === today ? now.getHours() : null} /> : <Missing fc={fc} date={date} today={today} />}
        </>
      )}
    </Dialog>
  );
}

function Missing({ fc, date, today }: { fc: Fc | null; date: string; today: string }) {
  if (fc?.state === "past") return <Banner icon="history" title="This day has passed">Open-Meteo forecasts today and the 15 days after it; a day gone by has no forecast here.</Banner>;
  if (fc?.state === "ahead") return <Banner icon="hourglass" title="No forecast yet">It reaches about 16 days ahead: this day's forecast can be had from {fmtDate(forecastFrom(date), today, true)}.</Banner>;
  if (fc?.state === "error") return <Banner tone="warning" icon="cloud-off" title="The forecast could not be fetched">Open-Meteo did not answer. It is asked again when the list is opened again.</Banner>;
  return <Banner icon="hourglass" title="Fetching the forecast…" />;
}

function Day({ f, sun, at }: { f: Forecast; sun: DayMinutes | null; at: number | null }) {
  const d = f.daily, w = weatherOf(d.code);
  const dew = f.hours.filter((h) => hourFlags(h).dew).map((h) => h.hour);
  return (
    <>
      <div className="sl-wxd__day">
        <div><span>Day</span><b><Icon name={weatherIcon(d.code)} size={18} />{w?.label ?? "–"}</b></div>
        <div><span>Temperature</span><b>{n0(d.tMin)}–{n0(d.tMax)} °C</b></div>
        <div><span>Precipitation</span><b>{mm(d.precip)} mm</b></div>
        <div><span>Rain chance, at most</span><b>{n0(d.popMax, " %")}</b></div>
        <div><span>Gusts, at most</span><b>{n0(d.gustsMax, " km/h")}</b></div>
      </div>
      <p className="sl-wxd__sum">{forecastSummary(f)}{dew.length > 0 && <> · dew point within {DEW_SPREAD} °C {dew.length === 24 ? "all day" : hourSpans(dew)}: lenses mist up</>}</p>
      <div className="sl-wxd__scroll">
        <table className="sl-wxt">
          <thead>
            <tr>
              <th>Hour</th><th>Light</th><th>Weather</th><th className="n">Temp<small>°C</small></th><th className="n">Feels<small>°C</small></th>
              <th className="n">Chance<small>% rain</small></th><th className="n">Precip.<small>mm</small></th><th className="n">Dew pt<small>°C</small></th><th className="n">Humid.<small>%</small></th>
              <th className="n">Gusts<small>km/h</small></th><th className="n">Wind<small>km/h</small></th><th>From</th><th className="n">Cloud<small>%</small></th><th className="n">Visib.<small>km</small></th>
            </tr>
          </thead>
          <tbody>{f.hours.map((h) => <Hour key={h.hour} h={h} sun={sun} at={at} />)}</tbody>
        </table>
      </div>
      <p className="sl-wxd__legend">
        Marked: <span className="sl-wxt__hot">rain</span> from {WET_POP} % or {WET_MM} mm, <span className="sl-wxt__hot">gusts</span> from {GUSTY_KMH} km/h,
        <span className="sl-wxt__hot">dew point</span> within {DEW_SPREAD} °C of the temperature. Light by the band's borders at the hour's middle.
        Wind from: where it blows from. Forecast by Open-Meteo.
      </p>
    </>
  );
}

function Hour({ h, sun, at }: { h: ForecastHour; sun: DayMinutes | null; at: number | null }) {
  const fl = hourFlags(h), w = weatherOf(h.code);
  const phase = sun ? phaseAt(sun, h.hour * 60 + 30) : null;
  const within = (m: number | null) => m != null && m >= h.hour * 60 && m < h.hour * 60 + 60;
  const mark = sun && within(sun.sunrise) ? `Sunrise ${fmtMin(sun.sunrise!)}` : sun && within(sun.sunset) ? `Sunset ${fmtMin(sun.sunset!)}` : null;
  const night = phase ? phase === "Night" : h.isDay === false;
  return (
    <tr className={cx(night && "is-night", at === h.hour && "is-now", at != null && h.hour < at && "is-past")}>
      <td className="sl-wxt__at">{String(h.hour).padStart(2, "0")}:00{at === h.hour && <small>now</small>}</td>
      <td className="sl-wxt__light">{phase && <><span className={`sl-key sl-key--${PHASE_KEY[phase]}`} />{phase}</>}{mark && <small>{mark}</small>}</td>
      <td className="sl-wxt__wx"><Icon name={weatherIcon(h.code, night)} size={16} />{w?.label ?? "–"}</td>
      <td className="n b">{n0(h.temp)}</td>
      <td className="n">{n0(h.feels)}</td>
      <td className={cx("n", fl.wet && "sl-wxt__hot")}>{n0(h.pop)}</td>
      <td className={cx("n", fl.wet && "sl-wxt__hot")}>{mm(h.precip)}{(h.snow ?? 0) > 0 && <small>{h.snow!.toFixed(1)} cm snow</small>}</td>
      <td className={cx("n", fl.dew && "sl-wxt__hot")}>{n0(h.dew)}</td>
      <td className="n">{n0(h.humidity)}</td>
      <td className={cx("n", fl.gusty && "sl-wxt__hot")}>{n0(h.gusts)}</td>
      <td className="n">{n0(h.wind)}</td>
      <td>{h.dir == null ? "–" : <span className="sl-wxt__dir"><span style={{ rotate: `${h.dir + 180}deg` }}><Icon name="arrow-up" size={12} /></span>{compass(h.dir)}</span>}</td>
      <td className="n">{n0(h.cloud)}</td>
      <td className="n">{km(h.visibility)}</td>
    </tr>
  );
}
