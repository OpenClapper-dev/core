import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { daysBetween, fetchForecast, forecastFrom, forecastReach, forecastUrl, parseForecast } from "./weather.ts";

const answer = JSON.parse(readFileSync(new URL("./fixtures/open-meteo-hamburg.json", import.meta.url), "utf8")) as unknown;

test("an Open-Meteo answer reads as the day's hours; an hour without a temperature is left out", () => {
  const h = parseForecast(answer, "2026-12-22")!;
  assert.equal(h.length, 23);
  assert.deepEqual(h[0], { hour: 0, temp: 2, cloud: 90, rain: 0 });
  assert.deepEqual(h[15], { hour: 15, temp: 5, cloud: 95, rain: 1.4 });
  assert.equal(h.at(-1)!.hour, 22);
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

test("the request asks for one day in the place's own hours", () => {
  const u = new URL(forecastUrl(53.5445, 9.952, "2026-12-22"));
  assert.equal(u.origin, "https://api.open-meteo.com");
  assert.equal(u.searchParams.get("timezone"), "auto");
  assert.equal(u.searchParams.get("start_date"), "2026-12-22");
  assert.equal(u.searchParams.get("end_date"), "2026-12-22");
  assert.equal(u.searchParams.get("hourly"), "temperature_2m,cloud_cover,precipitation");
});

test("fetching: nothing asked out of reach, an error throws, an answer is kept with its time", async () => {
  let asked = 0;
  const ok = (async () => { asked++; return new Response(JSON.stringify(answer)); }) as typeof fetch;
  assert.equal(await fetchForecast(53.5, 9.9, "2027-02-01", "2026-12-22", ok), null);
  assert.equal(asked, 0);
  const f = (await fetchForecast(53.5, 9.9, "2026-12-22", "2026-12-20", ok))!;
  assert.equal(f.hours.length, 23);
  assert.ok(Date.parse(f.fetchedAt) > 0);
  const down = (async () => new Response("no", { status: 503 })) as typeof fetch;
  await assert.rejects(fetchForecast(53.5, 9.9, "2026-12-22", "2026-12-20", down), /503/);
});
