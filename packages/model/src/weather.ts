/**
 * The weather forecast of one day at one place, from Open-Meteo (free, no key, CORS open, hourly, about 16 days
 * ahead). Made for the shot list (#617) and kept whatever happens to it: the Studio and the phone call it
 * directly, so the place asked for goes to Open-Meteo (docs/self-hosting.md). Fetching and parsing are apart, so
 * the parser is tested with a stored answer and a client can keep the last forecast for offline.
 */

/** How far the forecast reaches: today and the 15 days after it. */
export const FORECAST_DAYS = 16;

/** One hour of the day: temperature (°C), cloud cover (%), precipitation (mm in that hour). */
export interface ForecastHour { hour: number; temp: number; cloud: number; rain: number }

/** A day's forecast as fetched, with where and when, so a kept one can say its age. */
export interface Forecast { date: string; lat: number; lng: number; hours: ForecastHour[]; fetchedAt: string }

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

/**
 * The request for one day. `timezone=auto`: the hours are the place's own local hours, which is how the day's
 * light is read on set.
 */
export function forecastUrl(lat: number, lng: number, date: string): string {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}`
    + `&hourly=temperature_2m,cloud_cover,precipitation&timezone=auto&start_date=${date}&end_date=${date}`;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The hours of `date` in an Open-Meteo answer; null when it holds none (an error, another day, a changed shape). */
export function parseForecast(json: unknown, date: string): ForecastHour[] | null {
  const h = (json as { hourly?: Record<string, unknown> } | null)?.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const temp = Array.isArray(h.temperature_2m) ? h.temperature_2m : [], cloud = Array.isArray(h.cloud_cover) ? h.cloud_cover : [], rain = Array.isArray(h.precipitation) ? h.precipitation : [];
  const out: ForecastHour[] = [];
  h.time.forEach((t: unknown, i: number) => {
    if (typeof t !== "string" || t.slice(0, 10) !== date) return;
    const hour = Number(t.slice(11, 13)), tc = num(temp[i]);
    if (!Number.isInteger(hour) || tc === null) return;
    out.push({ hour, temp: Math.round(tc), cloud: Math.round(num(cloud[i]) ?? 0), rain: Math.round((num(rain[i]) ?? 0) * 10) / 10 });
  });
  return out.length ? out : null;
}

/**
 * Fetches a day's forecast. Null when the day is out of reach (passed, or further ahead than the forecast); throws
 * when Open-Meteo cannot be reached or answers with an error, so a client can keep what it had.
 */
export async function fetchForecast(lat: number, lng: number, date: string, today: string, get: typeof fetch = fetch): Promise<Forecast | null> {
  if (!DATE.test(date) || forecastReach(date, today) !== "in") return null;
  const res = await get(forecastUrl(lat, lng, date));
  if (!res.ok) throw new Error(`forecast: HTTP ${res.status}`);
  const hours = parseForecast(await res.json(), date);
  if (!hours) throw new Error("forecast: no hours for this day");
  return { date, lat, lng, hours, fetchedAt: new Date().toISOString() };
}
