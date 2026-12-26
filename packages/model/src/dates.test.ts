import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, addMinutes, addMonths, calendarWeeks, inRange, isClock, isDate, localDate, localTime, parseClock, readDate, readTime, showDate, showMoment, timeColumns, weekdayOf, withHour } from "./dates.ts";

const XMAS = "2026-12-25";

test("a day is a real one", () => {
  assert.ok(isDate("2028-02-29"));
  for (const v of ["2026-02-29", "2026-02-31", "2026-13-01", "26-1-1", "2026-1-1", 20261222, null]) assert.ok(!isDate(v), String(v));
  assert.equal(localDate(new Date(2026, 0, 2, 0, 5)), "2026-01-02");
});

test("days and months are counted over month and year ends", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-01-01", -1), "2026-12-31");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(addMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonths("2028-01-31", 1), "2028-02-29");
  assert.equal(addMonths("2026-12-31", 1), "2027-01-31");
  assert.equal(addMonths("2026-01-15", -1), "2025-12-15");
  assert.equal(addMonths("2028-02-29", 12), "2029-02-28");
});

test("the calendar: six weeks, Monday first", () => {
  assert.equal(weekdayOf("2026-12-21"), 0);
  assert.equal(weekdayOf("2026-12-27"), 6);
  const dec = calendarWeeks(XMAS);
  assert.deepEqual([dec.length, dec[0][0], dec[0][1], dec[5][6]], [6, "2026-11-30", "2026-12-01", "2027-01-10"]);
  // A month that fills four weeks exactly, beginning on a Monday.
  const feb = calendarWeeks("2027-02-10");
  assert.deepEqual([feb.length, feb[0][0], feb[5][6]], [6, "2027-02-01", "2027-03-14"]);
});

test("a day is shown with its weekday and year, and reads back", () => {
  assert.equal(showDate("2026-12-22"), "Tue 22 Dec 2026");
  assert.equal(showDate("2026-12-22", true), "Tuesday 22 December 2026");
  for (let d = "2027-12-20"; d < "2028-03-05"; d = addDays(d, 1)) { assert.equal(readDate(showDate(d), XMAS), d); assert.equal(readDate(showDate(d, true), XMAS), d); }
});

test("a typed day", () => {
  const read = (t: string) => readDate(t, XMAS);
  for (const t of ["2026-12-28", "28.12.2026", "28.12.26", "28.12.", "28.12", "28/12", "28/12/2026", "28 dec", "28 December", "28dec", " Mon 28 Dec ", "28 dec 2026", "+3"]) assert.equal(read(t), "2026-12-28", t);
  assert.equal(read("today"), XMAS);
  assert.equal(read("Tomorrow"), "2026-12-26");
  assert.equal(read("yesterday"), "2026-12-24");
  assert.equal(read("-3"), "2026-12-22");
  assert.equal(read("+7"), "2027-01-01");
  assert.equal(read("5 sept"), "2027-09-05");
  // The day changed in the shown text, its weekday left as it was.
  assert.equal(read("Tue 23 Dec 2026"), "2026-12-23");
  for (const t of ["", "22", "31.2.", "31.2.2026", "29.2.2026", "2026-02-31", "32 dec", "22 de", "22 foo", "foo 22 dec", "22.13.", "1.1.202", "22 decorum", "next week"]) assert.equal(read(t), null, t);
});

test("a day without a year is the next such day from today on", () => {
  assert.equal(readDate("5 jan", XMAS), "2027-01-05");
  assert.equal(readDate("24.12.", XMAS), "2027-12-24");
  assert.equal(readDate("25.12.", XMAS), "2026-12-25");
  assert.equal(readDate("31/12", XMAS), "2026-12-31");
  assert.equal(readDate("1 jan", "2026-01-01"), "2026-01-01");
  assert.equal(readDate("31 dec", "2026-01-01"), "2026-12-31");
  assert.equal(readDate("22 dec 2025", XMAS), "2025-12-22");
  assert.equal(readDate("29.2.", XMAS), "2028-02-29");
  assert.equal(readDate("29.2.", "2096-03-01"), "2104-02-29");
});

test("a typed time", () => {
  const want: [string, string][] = [["10", "10:00"], ["7", "07:00"], ["1000", "10:00"], ["10:30", "10:30"], ["7.15", "07:15"], ["730", "07:30"], ["0905", "09:05"], ["10h", "10:00"], ["0", "00:00"], ["2359", "23:59"]];
  for (const [t, v] of want) assert.equal(readTime(t), v, t);
  for (const t of ["", "24", "24:00", "2530", "1060", "10:3", "10:60", "12345", "ten", "-5"]) assert.equal(readTime(t), null, t);
  assert.equal(parseClock("9:05"), 545);
  assert.equal(parseClock("0905"), 545);
  assert.equal(parseClock("25:00"), null);
  assert.ok(isClock("23:59") && !isClock("9:05") && !isClock("24:00"));
  assert.equal(localTime(new Date(2026, 0, 2, 7, 5)), "07:05");
});

test("a moment is shown as its day and time here", () => {
  assert.equal(showMoment(new Date(2026, 11, 22, 13, 40, 27).toISOString()), "Tue 22 Dec 2026, 13:40");
  assert.equal(showMoment("unknown"), "unknown");
});

test("times are counted over midnight", () => {
  assert.equal(addMinutes("23:58", 5), "00:03");
  assert.equal(addMinutes("00:30", -60), "23:30");
});

test("limits", () => {
  assert.ok(inRange(XMAS, XMAS, XMAS) && inRange(XMAS) && !inRange(XMAS, "2026-12-26") && !inRange(XMAS, undefined, "2026-12-24"));
  const c = timeColumns(8, 15, "08:30", "10:00");
  assert.deepEqual(c.minutes, [{ n: 0, can: false }, { n: 15, can: false }, { n: 30, can: true }, { n: 45, can: true }]);
  assert.deepEqual(c.hours.filter((h) => h.can).map((h) => h.n), [8, 9, 10]);
  assert.equal(withHour("09:15", 8, 15, "08:30", "10:00"), "08:30");
  assert.equal(withHour("09:15", 10, 15, "08:30", "10:00"), "10:00");
  assert.equal(withHour("09:17", 14, 5), "14:17");
});
