/**
 * The weather forecast of one day at one place, from Open-Meteo (free, no key, CORS open, hourly, about 16 days
 * ahead). Made for the shot list (#617) and kept whatever happens to it: the Studio and the phone call it
 * directly, so the place asked for goes to Open-Meteo (docs/self-hosting.md). Fetching and parsing are apart, so
 * the parser is tested with a stored answer and a client can keep the last forecast for offline.
 */

/** How far the forecast reaches: today and the 15 days after it. */
export const FORECAST_DAYS = 16;

/**
 * One hour of the day as Open-Meteo gives it (its units: °C, %, mm, cm of snow, m, km/h, degrees the wind comes
 * from). Every value may be missing (null): a model that does not give it, or an hour past its reach.
 */
export interface ForecastHour {
  hour: number;
  /** The WMO weather code (`weatherOf`). */
  code: number | null;
  temp: number | null; feels: number | null; dew: number | null; humidity: number | null;
  /** Precipitation probability (%) and amount (mm), the amount split into rain, showers (mm) and snow (cm). */
  pop: number | null; precip: number | null; rain: number | null; showers: number | null; snow: number | null;
  cloud: number | null; visibility: number | null;
  wind: number | null; gusts: number | null; dir: number | null;
  isDay: boolean | null;
}

/** The day as a whole: from Open-Meteo's daily values, else from the hours. */
export interface ForecastDaily { code: number | null; tMin: number | null; tMax: number | null; precip: number | null; popMax: number | null; gustsMax: number | null }

/**
 * Where the forecast is for, as Open-Meteo answered: the centre of the grid cell it used (it can be a few km from
 * the place asked for), that cell's elevation (m), and the place's time zone, in which the hours are.
 */
export interface ForecastGrid { lat: number; lng: number; elevation: number | null; timezone: string | null; tzAbbr: string | null }

/** A day's forecast as parsed. */
export interface ForecastDay { hours: ForecastHour[]; daily: ForecastDaily; grid: ForecastGrid }

/** A day's forecast as fetched, with the place asked for and when, so a kept one can say its age. */
export interface Forecast extends ForecastDay { date: string; lat: number; lng: number; fetchedAt: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const utc = (date: string) => { const [y, m, d] = date.split("-").map(Number); return Date.UTC(y, m - 1, d); };

/** Whole days from `from` to `to` (YYYY-MM-DD); negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number => Math.round((utc(to) - utc(from)) / 86_400_000);

/** Whether a day's forecast can be had on `today`: it has passed, it is in reach, or it is too far ahead yet. */
export function forecastReach(date: string, today: string): "past" | "in" | "ahead" {
  const d = daysBetween(today, date);
  return d < 0 ? "past" : d < FORECAST_DAYS ? "in" : "ahead";
}

/** The first day on which a date's forecast can be had. */
export const forecastFrom = (date: string): string => new Date(utc(date) - (FORECAST_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);

/** The hourly variables asked for, by the name they get in `ForecastHour`. */
const HOURLY = {
  code: "weather_code", temp: "temperature_2m", feels: "apparent_temperature", dew: "dew_point_2m", humidity: "relative_humidity_2m",
  pop: "precipitation_probability", precip: "precipitation", rain: "rain", showers: "showers", snow: "snowfall",
  cloud: "cloud_cover", visibility: "visibility", wind: "wind_speed_10m", gusts: "wind_gusts_10m", dir: "wind_direction_10m", isDay: "is_day",
} as const;
const DAILY = {
  code: "weather_code", tMin: "temperature_2m_min", tMax: "temperature_2m_max", precip: "precipitation_sum",
  popMax: "precipitation_probability_max", gustsMax: "wind_gusts_10m_max",
} as const;

/**
 * The request for one day, all 24 hours. `timezone=auto`: the hours are the place's own local hours, which is how
 * the day's light is read on set. Units are Open-Meteo's defaults (°C, mm, km/h).
 */
export function forecastUrl(lat: number, lng: number, date: string): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}`
    + `&hourly=${Object.values(HOURLY).join(",")}&daily=${Object.values(DAILY).join(",")}&timezone=auto&start_date=${date}&end_date=${date}`;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const at = (arr: unknown, i: number) => (Array.isArray(arr) ? num(arr[i]) : null);
const max = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.max(...v) : null; };
const min = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.min(...v) : null; };
const sum = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) * 10) / 10 : null; };

/**
 * The hours of `date` in an Open-Meteo answer, the day's values and the grid point; null when it holds none (an
 * error, another day, a changed shape). A missing value stays null; an hour is kept while its time reads.
 */
export function parseForecast(json: unknown, date: string): ForecastDay | null {
  const j = json as { hourly?: Record<string, unknown>; daily?: Record<string, unknown>; latitude?: unknown; longitude?: unknown; elevation?: unknown; timezone?: unknown; timezone_abbreviation?: unknown } | null;
  const h = j?.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const hours: ForecastHour[] = [];
  h.time.forEach((t: unknown, i: number) => {
    if (typeof t !== "string" || t.slice(0, 10) !== date) return;
    const hour = Number(t.slice(11, 13));
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) return;
    const v = (k: keyof typeof HOURLY) => at(h[HOURLY[k]], i);
    const day = v("isDay");
    hours.push({
      hour, code: v("code"), temp: v("temp"), feels: v("feels"), dew: v("dew"), humidity: v("humidity"),
      pop: v("pop"), precip: v("precip"), rain: v("rain"), showers: v("showers"), snow: v("snow"),
      cloud: v("cloud"), visibility: v("visibility"), wind: v("wind"), gusts: v("gusts"), dir: v("dir"), isDay: day == null ? null : day > 0,
    });
  });
  if (!hours.length) return null;
  const d = j!.daily, di = d && Array.isArray(d.time) ? d.time.indexOf(date) : -1;
  const dv = (k: keyof typeof DAILY) => (di < 0 ? null : at(d![DAILY[k]], di));
  const daily: ForecastDaily = {
    code: dv("code") ?? max(hours.map((x) => x.code)),
    tMin: dv("tMin") ?? min(hours.map((x) => x.temp)), tMax: dv("tMax") ?? max(hours.map((x) => x.temp)),
    precip: dv("precip") ?? sum(hours.map((x) => x.precip)), popMax: dv("popMax") ?? max(hours.map((x) => x.pop)),
    gustsMax: dv("gustsMax") ?? max(hours.map((x) => x.gusts)),
  };
  const lat = num(j!.latitude), lng = num(j!.longitude);
  const grid: ForecastGrid = {
    lat: lat ?? NaN, lng: lng ?? NaN, elevation: num(j!.elevation),
    timezone: typeof j!.timezone === "string" ? j!.timezone : null, tzAbbr: typeof j!.timezone_abbreviation === "string" ? j!.timezone_abbreviation : null,
  };
  return { hours, daily, grid };
}

/**
 * Fetches a day's forecast. Null when the day is out of reach (passed, or further ahead than the forecast); throws
 * when Open-Meteo cannot be reached or answers with an error, so a client can keep what it had.
 */
export async function fetchForecast(lat: number, lng: number, date: string, today: string, get: typeof fetch = fetch): Promise<Forecast | null> {
  if (!DATE.test(date) || forecastReach(date, today) !== "in") return null;
  const res = await get(forecastUrl(lat, lng, date));
  if (!res.ok) throw new Error(`forecast: HTTP ${res.status}`);
  const day = parseForecast(await res.json(), date);
  if (!day) throw new Error("forecast: no hours for this day");
  if (!Number.isFinite(day.grid.lat) || !Number.isFinite(day.grid.lng)) day.grid = { ...day.grid, lat, lng };
  return { date, lat, lng, ...day, fetchedAt: new Date().toISOString() };
}

// ---------- Reading it ----------

/** What a weather code says, in words and as a kind a client gives an icon. */
export type WeatherKind = "clear" | "partly" | "cloud" | "fog" | "drizzle" | "rain" | "freezing" | "snow" | "storm";
const CODES: Record<number, [string, WeatherKind]> = {
  0: ["Clear", "clear"], 1: ["Mainly clear", "clear"], 2: ["Partly cloudy", "partly"], 3: ["Overcast", "cloud"],
  45: ["Fog", "fog"], 48: ["Rime fog", "fog"],
  51: ["Light drizzle", "drizzle"], 53: ["Drizzle", "drizzle"], 55: ["Dense drizzle", "drizzle"],
  56: ["Light freezing drizzle", "freezing"], 57: ["Freezing drizzle", "freezing"],
  61: ["Light rain", "rain"], 63: ["Rain", "rain"], 65: ["Heavy rain", "rain"],
  66: ["Light freezing rain", "freezing"], 67: ["Freezing rain", "freezing"],
  71: ["Light snow", "snow"], 73: ["Snow", "snow"], 75: ["Heavy snow", "snow"], 77: ["Snow grains", "snow"],
  80: ["Light showers", "rain"], 81: ["Showers", "rain"], 82: ["Violent showers", "rain"],
  85: ["Light snow showers", "snow"], 86: ["Snow showers", "snow"],
  95: ["Thunderstorm", "storm"], 96: ["Thunderstorm, hail", "storm"], 97: ["Heavy thunderstorm", "storm"], 99: ["Thunderstorm, heavy hail", "storm"],
};
/** The WMO code in words (Open-Meteo's table); an unknown or missing one reads as nothing. */
export const weatherOf = (code: number | null): { label: string; kind: WeatherKind } | null => {
  const c = code == null ? undefined : CODES[code];
  return c ? { label: c[0], kind: c[1] } : null;
};

/** From this probability (%) or this amount in the hour (mm) the hour counts as wet. */
export const WET_POP = 50, WET_MM = 0.5;
/** Gusts from this speed (km/h, Beaufort 6) count as strong: stands, flags, a boom. */
export const GUSTY_KMH = 40;
/** A dew point this close to the temperature (°C): glass taken from warm to cold mists up. */
export const DEW_SPREAD = 2;

/** What makes an hour matter for the gear: wet, strong gusts, condensation. */
export function hourFlags(h: ForecastHour): { wet: boolean; gusty: boolean; dew: boolean } {
  return {
    wet: (h.pop ?? 0) >= WET_POP || (h.precip ?? 0) >= WET_MM,
    gusty: (h.gusts ?? 0) >= GUSTY_KMH,
    dew: h.temp != null && h.dew != null && h.temp - h.dew <= DEW_SPREAD,
  };
}

/** Runs of consecutive hours as said: "14–17" (from 14:00 to 17:00), several joined. */
export function hourSpans(hours: readonly number[]): string {
  const out: string[] = [];
  const s = [...hours].sort((a, b) => a - b);
  for (let i = 0; i < s.length; i++) {
    const start = s[i];
    while (i + 1 < s.length && s[i + 1] === s[i] + 1) i++;
    out.push(`${String(start).padStart(2, "0")}–${String(s[i] + 1).padStart(2, "0")}`);
  }
  return out.join(", ");
}

/** The day in one line for the list's head: "Rain likely 14–17 · 3–6 °C · gusts to 48 km/h". */
export function forecastSummary(f: ForecastDay): string {
  const wet = f.hours.filter((h) => hourFlags(h).wet);
  const kinds = wet.map((h) => weatherOf(h.code)?.kind);
  const what = kinds.includes("storm") ? "Thunderstorms" : kinds.includes("snow") || wet.some((h) => (h.snow ?? 0) > 0) ? "Snow" : "Rain";
  const parts = [wet.length ? `${what} likely ${hourSpans(wet.map((h) => h.hour))}` : (f.daily.popMax ?? 0) >= 20 ? `Mostly dry, rain at most ${f.daily.popMax} %` : "Dry"];
  const { tMin, tMax, gustsMax } = f.daily;
  if (tMin != null && tMax != null) parts.push(`${Math.round(tMin)}–${Math.round(tMax)} °C`);
  if (gustsMax != null && gustsMax >= GUSTY_KMH) parts.push(`gusts to ${Math.round(gustsMax)} km/h`);
  return parts.join(" · ");
}

/** The wind's direction (where it comes from) as one of eight points. */
export const compass = (deg: number): string => ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(x)));
}

/** A position as read on a map: "53.5445° N, 9.9520° E". */
export const fmtLatLng = (lat: number, lng: number): string => `${Math.abs(lat).toFixed(4)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lng).toFixed(4)}° ${lng < 0 ? "W" : "E"}`;

/**
 * Where a forecast is for, in one line: "Forecast for the grid point 53.5503° N, 9.9685° E (1.2 km away), 9 m,
 * Europe/Berlin". The distance is left out under 50 m.
 */
export function forecastPlace(f: Forecast): string {
  const km = distanceKm(f, f.grid);
  const away = km < 0.05 ? "" : ` (${km < 10 ? km.toFixed(1) : Math.round(km)} km away)`;
  return `Forecast for the grid point ${fmtLatLng(f.grid.lat, f.grid.lng)}${away}`
    + `${f.grid.elevation != null ? `, ${Math.round(f.grid.elevation)} m elevation` : ""}${f.grid.timezone ? `, ${f.grid.timezone}` : ""}`;
}

/** How old a kept forecast is, as it is said: "18 min", "19 h", "2 days". */
export const fmtAge = (iso: string, now: Date): string => {
  const m = Math.max(0, (now.getTime() - Date.parse(iso)) / 60_000);
  return m < 60 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} days`;
};
