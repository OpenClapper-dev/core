import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  compass, daysBetween, distanceKm, fetchForecast, fmtAge, fmtLatLng, forecastFrom, forecastPlace, forecastReach, forecastSummary, forecastUrl, hourFlags, hourSpans,
  parseForecast, weatherOf,
} from "./weather.ts";

// A real answer for Hamburg on 2026-12-22 (fetched 2026-12-21), edited for the tests: rain 14–17 (probability 70–80 %,
// codes 61/63), a 48 km/h gust at 15, no temperature at 23, no visibility at 05, and the daily values to match.
const answer = JSON.parse(readFileSync(new URL("./fixtures/open-meteo-hamburg.json", import.meta.url), "utf8")) as unknown;

test("an Open-Meteo answer reads as all 24 hours, the day and the grid point; a missing value stays null", () => {
  const f = parseForecast(answer, "2026-12-22")!;
  assert.equal(f.hours.length, 24);
  assert.deepEqual(f.hours[15], {
    hour: 15, code: 63, temp: 5, feels: 2.2, dew: 3.8, humidity: 93, pop: 80, precip: 1.4, rain: 1.4, showers: 0, snow: 0,
    cloud: 99, visibility: 30580, wind: 9, gusts: 48, dir: 123, isDay: true,
  });
  assert.equal(f.hours[23].temp, null);
  assert.equal(f.hours[5].visibility, null);
  assert.equal(f.hours[0].isDay, false);
  assert.deepEqual(f.daily, { code: 61, tMin: 2.8, tMax: 5.8, precip: 2.4, popMax: 80, gustsMax: 48 });
  assert.deepEqual(f.grid, { lat: 53.550285, lng: 9.9685135, elevation: 9, timezone: "Europe/Berlin", tzAbbr: "GMT+1" });
});

test("without daily values the day is read from the hours", () => {
  const { daily: _, ...rest } = answer as Record<string, unknown>;
  const f = parseForecast(rest, "2026-12-22")!;
  assert.equal(f.daily.tMax, 5.8);
  assert.equal(f.daily.tMin, 2.9);
  assert.equal(f.daily.popMax, 80);
  assert.equal(f.daily.precip, 2.4);
});

test("an answer for another day, an error or another shape reads as nothing", () => {
  assert.equal(parseForecast(answer, "2026-12-23"), null);
  assert.equal(parseForecast({ error: true, reason: "out of range" }, "2026-12-22"), null);
  assert.equal(parseForecast(null, "2026-12-22"), null);
  assert.equal(parseForecast({ hourly: { time: "x" } }, "2026-12-22"), null);
});

test("the forecast reaches today and 15 days ahead", () => {
  assert.equal(daysBetween("2026-12-22", "2027-01-07"), 16);
  assert.equal(forecastReach("2026-12-21", "2026-12-22"), "past");
  assert.equal(forecastReach("2026-12-22", "2026-12-22"), "in");
  assert.equal(forecastReach("2027-01-06", "2026-12-22"), "in");
  assert.equal(forecastReach("2027-01-07", "2026-12-22"), "ahead");
  assert.equal(forecastFrom("2027-01-21"), "2027-01-06");
});

test("the request asks for one day in the place's own hours, with what matters for the gear", () => {
  const u = new URL(forecastUrl(53.5445, 9.952, "2026-12-22"));
  assert.equal(u.origin, "https://api.open-meteo.com");
  assert.equal(u.searchParams.get("timezone"), "auto");
  assert.equal(u.searchParams.get("start_date"), "2026-12-22");
  assert.equal(u.searchParams.get("end_date"), "2026-12-22");
  for (const v of ["precipitation_probability", "dew_point_2m", "wind_gusts_10m", "visibility", "weather_code", "is_day"]) assert.ok(u.searchParams.get("hourly")!.split(",").includes(v), v);
  assert.equal(u.searchParams.get("daily"), "weather_code,temperature_2m_min,temperature_2m_max,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max");
});

test("reading it: codes, flags, spans, the summary, the place", () => {
  const f = parseForecast(answer, "2026-12-22")!;
  assert.deepEqual(weatherOf(63), { label: "Rain", kind: "rain" });
  assert.equal(weatherOf(4), null);
  assert.equal(weatherOf(null), null);
  assert.deepEqual(hourFlags(f.hours[15]), { wet: true, gusty: true, dew: true });
  assert.equal(hourFlags({ ...f.hours[15], dew: 1 }).dew, false);
  assert.deepEqual(hourFlags(f.hours[22]), { wet: false, gusty: false, dew: true });
  assert.equal(hourSpans([16, 14, 15, 20]), "14–17, 20–21");
  assert.equal(forecastSummary(f), "Rain likely 14–17 · 3–6 °C · gusts to 48 km/h");
  assert.equal(forecastSummary({ ...f, hours: f.hours.map((h) => ({ ...h, pop: 0, precip: 0 })), daily: { ...f.daily, popMax: 0, gustsMax: 20 } }), "Dry · 3–6 °C");
  assert.equal(compass(123), "SE");
  assert.equal(compass(350), "N");
  assert.equal(fmtLatLng(-33.8688, -151.2093), "33.8688° S, 151.2093° W");
  assert.ok(Math.abs(distanceKm({ lat: 53.5445, lng: 9.952 }, f.grid) - 1.25) < 0.1);
  assert.equal(forecastPlace({ ...f, date: "2026-12-22", lat: 53.5445, lng: 9.952, fetchedAt: "" }), "Forecast for the grid point 53.5503° N, 9.9685° E (1.3 km away), 9 m elevation, Europe/Berlin");
  assert.equal(fmtAge("2026-12-21T10:00:00Z", new Date("2026-12-21T12:30:00Z")), "3 h");
});

test("fetching: nothing asked out of reach, an error throws, an answer is kept with its time", async () => {
  let asked = 0;
  const ok = (async () => { asked++; return new Response(JSON.stringify(answer)); }) as typeof fetch;
  assert.equal(await fetchForecast(53.5, 9.9, "2027-02-01", "2026-12-22", ok), null);
  assert.equal(asked, 0);
  const f = (await fetchForecast(53.5, 9.9, "2026-12-22", "2026-12-20", ok))!;
  assert.equal(f.hours.length, 24);
  assert.equal(f.lat, 53.5);
  assert.equal(f.grid.lat, 53.550285);
  assert.ok(Date.parse(f.fetchedAt) > 0);
  const down = (async () => new Response("no", { status: 503 })) as typeof fetch;
  await assert.rejects(fetchForecast(53.5, 9.9, "2026-12-22", "2026-12-20", down), /503/);
});
