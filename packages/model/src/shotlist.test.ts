import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFile, type Checked } from "./files.ts";
import { SHOTLIST } from "./types.ts";
import { propertyReader } from "./values.ts";
import type { Named } from "./properties.ts";
import {
  bandCuts, comingAndPast, crossed, fmtAhead, fmtDate, fmtLeft, hoursShown, lastLocation, listOfDay, nowLine, openingFilter, phaseAt, planDay, readShotList, rowKey, rowsShown, shotFacts, shotId, shotLight, shotListBody, shotListRefs, slotProblem,
  sortedRows, stateCounts, windowsOf, withValues, type DayMinutes, type ShotListRow,
} from "./shotlist.ts";
import { clockOf, fmtMin, isDate } from "./dates.ts";

const err = (c: Checked) => (c.ok ? null : c.error);
const A = "8f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", B = "9f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", L = "af9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";

test("a shot list's body: a real day and an optional note", () => {
  assert.equal(err(checkFile(SHOTLIST, SHOTLIST.empty(), 1, [])), null);
  assert.equal(err(checkFile(SHOTLIST, { date: "2026-12-22", notes: "Bring the crane" }, 1, null)), null);
  assert.match(err(checkFile(SHOTLIST, {}, 1, null))!, /date/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-02-30" }, 1, null))!, /date/);
  assert.match(err(checkFile(SHOTLIST, { date: "22.12.2026" }, 1, null))!, /date/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22", notes: 3 }, 1, null))!, /notes/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22", position: { lat: 1, lng: 2 } }, 1, null))!, /no "position"/);
});

test("a shot list's references: shots once each with their values, one location, nothing else", () => {
  const ok = [{ kind: "item", to: A, data: { state: "done" } }, { kind: "item", to: B }, { kind: "target", to: L }];
  assert.equal(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, ok)), null);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A }, { kind: "item", to: A }]))!, /once/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A, data: { done: "yes" } }]))!, /done/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A, data: { time: 3 } }]))!, /no "time"/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "target", to: L }, { kind: "target", to: A }]))!, /one location/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "content", to: A }]))!, /keeps no "content"/);
  assert.deepEqual(SHOTLIST.refTargets, { item: ["shot"], target: ["location"] });
});

test("a list reads from body and references and saves back the same", () => {
  const doc = readShotList({ date: "2026-12-22" }, [{ kind: "item", to: A, data: { state: "skipped" } }, { kind: "item", to: B, data: null }, { kind: "target", to: L }]);
  assert.deepEqual(doc, { date: "2026-12-22", notes: "", call: null, location: L, rows: [{ kind: "shot", shot: A, state: "skipped", minutes: null }, { kind: "shot", shot: B, state: "left", minutes: null }] });
  assert.deepEqual(shotListRefs(doc), [{ kind: "item", to: A, data: { state: "skipped" } }, { kind: "item", to: B, data: null }, { kind: "target", to: L, data: null }]);
  assert.equal(readShotList({ date: "nope" }, undefined).rows.length, 0);
  assert.ok(isDate(readShotList({}, []).date));
});

// Hamburg on 22 December, roughly: dawn 07:55, sunrise 08:35, golden hour ends 09:50, starts 14:55, sunset 16:05, dusk 16:45.
const SUN: DayMinutes = { dawn: 475, blueEnd: 497, sunrise: 515, goldenEnd: 590, goldenStart: 895, sunset: 965, blueStart: 983, dusk: 1005 };

test("the light now and what comes next", () => {
  assert.equal(phaseAt(SUN, 400), "Night");
  assert.equal(phaseAt(SUN, 480), "Blue hour");
  assert.equal(phaseAt(SUN, 600), "Day");
  assert.equal(phaseAt(SUN, 900), "Golden hour");
  assert.equal(phaseAt(SUN, 990), "Blue hour");
  assert.equal(phaseAt(SUN, 1100), "Night");
  assert.deepEqual(nowLine(SUN, 815), { phase: "Day", next: { label: "Golden hour starts", in: "1 h 20 min" }, sunset: "2 h 30 min" });
  assert.deepEqual(nowLine(SUN, 950), { phase: "Golden hour", next: { label: "Sunset", in: "15 min" }, sunset: null });
  assert.deepEqual(nowLine(SUN, 1100), { phase: "Night", next: null, sunset: null });
});

test("the band runs from an hour before dawn to an hour after dusk", () => {
  assert.deepEqual(hoursShown(SUN), { from: 6, to: 18 });
  assert.deepEqual(bandCuts(SUN, 6).map((c) => c.band), ["night", "blue", "golden", "day", "golden", "blue", "night"]);
  assert.deepEqual(bandCuts({ ...SUN, dawn: null, dusk: null }, 6).map((c) => c.band), ["night", "golden", "day", "golden", "blue"]);
});

test("times, spans and dates as they are read", () => {
  assert.equal(fmtMin(13 * 60 + 35.9), "13:35");
  assert.equal(fmtLeft(45), "45 min");
  assert.equal(fmtLeft(120), "2 h");
  assert.equal(fmtAhead("2026-12-23", "2026-12-22"), "tomorrow");
  assert.equal(fmtAhead("2026-12-12", "2026-12-22"), "10 days ago");
  assert.equal(fmtDate("2026-12-22", "2026-12-20"), "Tue 22 Dec");
  assert.equal(fmtDate("2027-01-21", "2026-12-20", true), "Thursday 21 January 2027");
  const lists = [{ date: "2026-12-12" }, { date: "2026-12-29" }, { date: "2026-12-22" }];
  const days = (l: { date: string }[]) => l.map((x) => x.date.slice(8));
  const cp = comingAndPast([...lists, { date: "2026-12-14" }], "2026-12-22");
  assert.deepEqual([days(cp.coming), days(cp.past)], [["22", "29"], ["14", "12"]]);
});

test("a shot's facts: its Set, short properties as chips, long texts as notes", () => {
  const def = (field: string, extra: Record<string, unknown> = {}) => ({ field, attached: [{ type: "shot" }], order: 0, ...extra }) as unknown as import("./properties.ts").PropertyDef;
  const defs = [
    { id: "set", name: "Set", def: def("reference", { targets: ["set"], many: false }) },
    { id: "light", name: "Light", def: def("choice", { options: [{ id: "day", label: "Day", color: 1 }] }) },
    { id: "ext", name: "EXT", def: def("yesno") },
    { id: "actors", name: "Actors", def: def("number") },
    { id: "lens", name: "Lens", def: def("text") },
    { id: "note", name: "Note", def: def("long") },
    { id: "hidden", name: "Hidden", def: { ...def("number"), attached: [{ type: "shot", hidden: true }] } },
    { id: "scene", name: "Scene", def: def("reference", { targets: ["scene"], system: "shot.scene" }) },
    { id: "plays", name: "Plays in", def: { ...def("reference", { targets: ["set"], system: "scene.set" }), attached: [{ type: "scene" }] } },
  ];
  const s = { id: "s", name: "Shot 1", type: "shot", created_at: "2026-12-22T10:00:00Z", values: { set: [A], light: "day", ext: false, actors: 2, lens: "35 mm", note: "Low and wide", hidden: 4 } };
  const read = propertyReader(defs, [s, { ...s, id: A, name: "Pier", type: "set", values: {} }]);
  const none = () => undefined, f = shotFacts(s, read, none);
  assert.equal(f.set, "Pier");
  assert.deepEqual(f.chips, [{ name: "Light", value: "Day" }, { name: "EXT", yes: false }, { name: "Actors", value: "2" }]);
  assert.deepEqual(f.all.map((x) => x.name), ["Light", "EXT", "Actors", "Lens"]);
  assert.deepEqual(f.notes, [{ name: "Note", text: "Low and wide" }]);
  assert.deepEqual(shotFacts(undefined, read, none), { set: null, chips: [], all: [], notes: [] });
  // Without a Set of its own: the one its scene plays in.
  const pier = { ...s, id: A, name: "Pier", type: "set", values: {} }, scene = { ...s, id: B, name: "Dawn", type: "scene", values: { plays: [A] } };
  const byScene = { ...s, values: { scene: [B] } }, files = [byScene, pier, scene];
  assert.equal(shotFacts(byScene, propertyReader(defs, files), (id) => files.find((x) => x.id === id)).set, "Pier");
});

// ---------- Timing: durations, crew call, blocks, the plan ----------

test("a shot list's crew call, durations and blocks are checked", () => {
  const refs = [{ kind: "item", to: A, data: { state: "done", minutes: 30 } }, { kind: "item", to: B }];
  const ok = (body: Record<string, unknown>) => err(checkFile(SHOTLIST, { date: "2026-12-22", ...body }, 1, refs));
  assert.equal(ok({ call: "07:30", blocks: [{ id: "b1", name: "Meal", minutes: 30, at: 1, state: "done" }, { id: "b2", name: "", at: 2 }] }), null);
  assert.match(ok({ blocks: [{ id: "b1", name: "Meal", at: 0, state: "skipped" }] })!, /state of a block/);
  assert.match(ok({ call: "7:30" })!, /call/);
  assert.match(ok({ call: "24:00" })!, /call/);
  assert.match(ok({ blocks: [{ id: "b1", name: "Meal", minutes: 30, at: 3 }] })!, /0 to 2/);
  assert.match(ok({ blocks: [{ id: "b1", name: "Meal", minutes: 30, at: 2 }, { id: "b2", name: "Pause", minutes: 5, at: 1 }] })!, /order/);
  assert.match(ok({ blocks: [{ id: "b1", name: "Meal", minutes: 721, at: 0 }] })!, /minutes/);
  assert.match(ok({ blocks: [{ id: "b1", name: "x".repeat(81), minutes: 5, at: 0 }] })!, /80/);
  assert.match(ok({ blocks: [{ id: "b1", name: "A", minutes: 5, at: 0 }, { id: "b1", name: "B", minutes: 5, at: 0 }] })!, /own id/);
  assert.match(ok({ blocks: [{ id: "b1", name: "A", minutes: 5, at: 0, colour: 1 }] })!, /no "colour"/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A, data: { minutes: 2.5 } }]))!, /minutes/);
});

test("blocks merge into the rows by their place and save back the same", () => {
  const body = { date: "2026-12-22", call: "09:00", blocks: [{ id: "first", name: "Setup", minutes: 20, at: 0 }, { id: "meal", name: "Meal", at: 1, minutes: 30, state: "done" }, { id: "pause", name: "Pause", at: 1 }, { id: "end", name: "Wrap", minutes: 15, at: 2 }] };
  const refs = [{ kind: "item", to: A, data: { minutes: 45 } }, { kind: "item", to: B, data: { state: "done" } }];
  const doc = readShotList(body, refs);
  assert.equal(doc.call, "09:00");
  assert.deepEqual(doc.rows.map(rowKey), ["block:first", A, "block:meal", "block:pause", B, "block:end"]);
  assert.deepEqual(doc.rows[2], { kind: "block", id: "meal", name: "Meal", state: "done", minutes: 30 });
  assert.equal(doc.rows[3].minutes, null);
  assert.deepEqual(shotListBody(doc), body);
  assert.deepEqual(shotListRefs(doc), [{ kind: "item", to: A, data: { minutes: 45 } }, { kind: "item", to: B, data: { state: "done" } }]);
  // A block dragged up: its place is counted from the rows.
  const moved = [doc.rows[5], ...doc.rows.slice(0, 5)];
  assert.deepEqual(shotListBody({ ...doc, rows: moved }).blocks!.map((b) => [b.id, b.at]), [["end", 0], ["first", 0], ["meal", 1], ["pause", 1]]);
  // A place past the last shot (a stored list whose shots were removed elsewhere) reads as the end.
  assert.deepEqual(readShotList({ date: "2026-12-22", blocks: [{ id: "x", name: "X", minutes: 5, at: 9 }] }, refs).rows.map(rowKey), [A, B, "block:x"]);
});

test("a light's windows on a day", () => {
  assert.deepEqual(windowsOf(SUN, "dawn"), [[475, 515]]);
  assert.deepEqual(windowsOf(SUN, "day"), [[515, 965]]);
  assert.deepEqual(windowsOf(SUN, "golden"), [[515, 590], [895, 965]]);
  assert.deepEqual(windowsOf(SUN, "dusk"), [[965, 1005]]);
  assert.deepEqual(windowsOf(SUN, "night"), [[0, 475], [1005, 1915]]);
  assert.deepEqual(windowsOf({ ...SUN, sunrise: null, sunset: null }, "day"), []);
});

test("the plan: in order from the crew call, waiting for the light, flagged past it", () => {
  const day = (minutes: number) => ({ light: "day" as const, minutes, state: "left" as const });
  // Crew call 09:00 (540): two day shots, a block, a night shot that waits for dusk, a shot without a light.
  const p = planDay([day(60), day(30), { block: true, light: null, minutes: 30, state: "left" }, { light: "night", minutes: 20, state: "left" }, { light: null, minutes: null, state: "left" }], SUN, 540, null);
  assert.equal(p.from, 540);
  assert.deepEqual(p.slots.map((s) => [s!.start, s!.end, s!.wait, s!.state]), [[540, 600, 0, "ok"], [600, 630, 0, "ok"], [630, 660, 0, "ok"], [1005, 1025, 345, "ok"], [1025, 1025, 0, "ok"]]);
  assert.equal(p.wrap, 1025);
  assert.equal(p.total, 140);
  assert.equal(p.blocks, 30);
  assert.equal(p.unset, 1);
  // Day from the crew call: 09:00 to sunset is 425 min; the block stands after the last day shot, so not between.
  assert.deepEqual(p.budgets.find((b) => b.light === "day"), { light: "day", shots: 2, planned: 90, between: 0, capacity: 425, over: 0, out: 0, unset: 0 });
  assert.equal(p.budgets.find((b) => b.light === null)!.capacity, null);
  // Runs past sunset; starts after sunset.
  const late = planDay([day(400), day(60), day(30)], SUN, 540, null);
  assert.deepEqual(late.slots.map((s) => s!.state), ["ok", "late", "missed"]);
  assert.equal(late.slots[1]!.by, 35);
  assert.equal(slotProblem("day", late.slots[1]!), "Runs 35 min past sunset (16:05)");
  assert.equal(slotProblem("day", late.slots[2]!), "Starts after sunset (16:05): no day light left");
  assert.equal(slotProblem(null, late.slots[2]!), null);
  assert.equal(late.budgets[0].over, 490 - 425);
  assert.equal(late.out, 2);
});

test("the plan: blocks between a light's shots count against it; no crew call starts with the light", () => {
  const p = planDay([{ light: "day", minutes: 60, state: "left" }, { block: true, light: null, minutes: 45, state: "left" }, { light: "day", minutes: 60, state: "left" }], SUN, null, null);
  assert.equal(p.from, 515);
  assert.deepEqual(p.budgets, [{ light: "day", shots: 2, planned: 120, between: 45, capacity: 450, over: 0, out: 0, unset: 0 }]);
  // A dawn shot first without a crew call: the day starts at dawn.
  assert.equal(planDay([{ light: "dawn", minutes: 10, state: "left" }], SUN, null, null).from, 475);
});

test("the plan on the list's own day: only what is not ticked, from now", () => {
  const p = planDay([{ light: "day", minutes: 60, state: "done" }, { block: true, light: null, minutes: 30, state: "done" }, { light: "day", minutes: 60, state: "left" }], SUN, 540, 815);
  assert.deepEqual(p.slots.map((s) => s && [s.start, s.end]), [null, null, [815, 875]]);
  assert.equal(p.from, 815);
  assert.equal(p.budgets[0].capacity, 965 - 815);
  assert.equal(p.total, 60);
  // Without a crew call too: an evening shot first is waited for from now, a dawn shot first starts the day at dawn.
  const dusk = planDay([{ light: "night", minutes: 10, state: "left" }], { ...SUN, dawn: null }, null, 815);
  assert.deepEqual([dusk.from, dusk.slots[0]!.start, dusk.slots[0]!.wait], [815, 1005, 190]);
  assert.equal(planDay([{ light: "dawn", minutes: 10, state: "left" }], SUN, null, 300).from, 475);
});

test("the plan leaves a skipped shot out on any day: its time is free", () => {
  const p = planDay([{ light: "day", minutes: 60, state: "left" }, { light: "day", minutes: 60, state: "skipped" }, { light: "day", minutes: 30, state: "done" }], SUN, 540, null);
  assert.deepEqual(p.slots.map((s) => s && [s.start, s.end]), [[540, 600], null, [600, 630]]);
  assert.equal(p.total, 90);
  assert.equal(p.budgets[0].shots, 2);
  // A heading first does not start the day either.
  assert.equal(planDay([{ block: true, light: null, minutes: null, state: "left" }, { light: "dawn", minutes: 10, state: "left" }], SUN, null, null).from, 475);
  // First in the list and skipped: the day starts with the first one that is not.
  assert.equal(planDay([{ light: "night", minutes: 60, state: "skipped" }, { light: "day", minutes: 60, state: "left" }], SUN, null, null).from, 515);
});

const rows: ShotListRow[] = [
  { kind: "block", id: "am", name: "Morning", state: "left", minutes: null },
  { kind: "shot", shot: A, state: "done", minutes: 30 },
  { kind: "block", id: "meal", name: "Meal", state: "left", minutes: 45 },
  { kind: "shot", shot: B, state: "left", minutes: null },
  { kind: "shot", shot: L, state: "skipped", minutes: 10 },
];
const keys = (r: readonly ShotListRow[]) => r.map(rowKey);

test("the filter: rows by their state, shots counted, headings alone are nothing", () => {
  assert.deepEqual(stateCounts(rows), { left: 1, done: 1, skipped: 1, all: 3 });
  assert.deepEqual(keys(rowsShown(rows, "left")), ["block:am", "block:meal", B]);
  assert.deepEqual(keys(rowsShown(rows, "skipped")), [L]);
  assert.equal(rowsShown(rows, "all").length, 5);
  assert.deepEqual(rowsShown(rows.slice(0, 2), "left"), []);
  assert.deepEqual(keys(rowsShown(rows.slice(0, 1), "all")), ["block:am"]);
});

test("a list opens on Left on its day, on what was picked that day, else on what was picked last", () => {
  assert.equal(openingFilter("2026-12-22", "2026-12-22", undefined), "left");
  assert.equal(openingFilter("2026-12-22", "2026-12-22", { filter: "done", on: "2026-12-21" }), "left");
  assert.equal(openingFilter("2026-12-22", "2026-12-22", { filter: "all", on: "2026-12-22" }), "all");
  assert.equal(openingFilter("2026-12-22", "2026-12-23", { filter: "skipped", on: "2026-12-22" }), "skipped");
  assert.equal(openingFilter("2026-12-22", "2026-12-20", undefined), "all");
});

test("a sorted view takes blocks along; what has no value stands last either way", () => {
  assert.deepEqual(keys(sortedRows(rows, (r) => r.minutes, "asc")), [L, A, "block:meal", "block:am", B]);
  assert.deepEqual(keys(sortedRows(rows, (r) => r.minutes, "desc")), ["block:meal", A, L, "block:am", B]);
  assert.deepEqual(keys(sortedRows(rows, (r) => ["left", "done", "skipped"].indexOf(r.state), "asc")), ["block:am", "block:meal", B, A, L]);
  assert.deepEqual(keys(sortedRows(rows, (r) => (r.kind === "shot" ? r.shot : null), "asc")), [A, B, L, "block:am", "block:meal"]);
});

test("values set on several rows; a block is not skipped", () => {
  const next = withValues(rows, [B, "block:meal"], { state: "skipped", minutes: 20 });
  assert.deepEqual(next.map((r) => [r.state, r.minutes]), [["left", null], ["done", 30], ["left", 20], ["skipped", 20], ["skipped", 10]]);
  assert.deepEqual(withValues(rows, [A], { minutes: null })[1], { kind: "shot", shot: A, state: "done", minutes: null });
});

test("a new list starts with the location of the one made last", () => {
  const list = (id: string, day: string, to?: string, more = {}) => ({ id, type: "shotlist", created_at: `2026-12-${day}T10:00:00Z`, refs: to ? [{ kind: "item", to: "s" }, { kind: "target", to }] : [], ...more });
  const place = (id: string, more = {}) => ({ id, type: "location", created_at: "2026-12-01T10:00:00Z", refs: [], ...more });
  assert.equal(lastLocation([place("p"), place("q"), list("a", "10", "p"), list("b", "12", "q"), list("c", "11", "p")]), "q");
  assert.equal(lastLocation([place("p"), list("a", "10", "p"), list("b", "12")]), "p", "the last one has none");
  assert.equal(lastLocation([place("p"), place("q", { deleted_at: "2026-12-13T10:00:00Z" }), list("a", "10", "p"), list("b", "12", "q")]), "p", "its location is in the recycle bin");
  assert.equal(lastLocation([place("p"), list("a", "10", "p", { deleted_at: "2026-12-13T10:00:00Z" })]), null, "a list in the recycle bin");
  assert.equal(lastLocation([]), null);
});

test("a day with two lists opens on the one opened last that day", () => {
  const lists = [{ id: "b", name: "Unit 10", date: "2026-12-28" }, { id: "a", name: "Unit 2", date: "2026-12-28" }, { id: "c", name: "Unit 1", date: "2026-12-29" }];
  const at = (opened?: { day: string; id: string }, today = "2026-12-28") => listOfDay(lists, today, opened)?.id;
  assert.equal(at(), "a", "the first by name");
  assert.equal(at({ day: "2026-12-28", id: "b" }), "b");
  assert.equal(at({ day: "2026-12-27", id: "b" }), "a", "opened on another day");
  assert.equal(at({ day: "2026-12-28", id: "c" }), "a", "a list of another day");
  assert.equal(at({ day: "2026-12-28", id: "gone" }), "a");
  assert.equal(at(undefined, "2026-12-30"), undefined);
});

test("the sun times crossed between two rows, and clock times past midnight", () => {
  assert.deepEqual(crossed(SUN, 500, 600).map((c) => c.label), ["Sunrise", "Golden hour ends"]);
  assert.deepEqual(crossed(SUN, 515, 520), []);
  assert.equal(clockOf(1500), "01:00");
});

test("a shot's light and ID by the first such properties shown on shots", () => {
  const LIGHT = "1f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", SCENE = "2f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", NO = "3f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f", ID = "4f9c2b1e-1a2b-4c3d-8e4f-5a6b7c8d9e0f";
  const defs = [
    { id: LIGHT, name: "Light", def: { field: "light", attached: [{ type: "shot" }], order: 0 } },
    { id: SCENE, name: "Scene", def: { field: "text", attached: [{ type: "shot" }], order: 1 } },
    { id: NO, name: "Shot no.", def: { field: "number", attached: [{ type: "shot" }], order: 2 } },
    { id: ID, name: "ID", def: { field: "composed", pattern: [{ property: SCENE }, ".", { property: NO }], attached: [{ type: "shot" }], order: 3 } },
  ] satisfies Named[] as Named[];
  const shot = (values: Record<string, unknown>) => ({ id: "s", name: "Shot 1", type: "shot", created_at: "2026-12-22T10:00:00Z", values });
  const id = (values: Record<string, unknown>, by = defs) => shotId(shot(values), propertyReader(by, [shot(values)]));
  const light = (values: Record<string, unknown>) => shotLight(shot(values), propertyReader(defs, []));
  assert.equal(light({ [LIGHT]: "night" }), "night");
  assert.equal(light({ [LIGHT]: "noon" }), null);
  assert.equal(light({}), null);
  assert.deepEqual(id({ [SCENE]: "4", [NO]: 2 }), { text: "4.2", repeated: false });
  assert.equal(id({ [SCENE]: "4" })?.text, "4");
  assert.equal(id({}), null);
  // The one that should be unique names the shots, whatever its place in the catalogue.
  const unique: Named = { id: LIGHT.replace("1", "9"), name: "Slate", def: { field: "composed", pattern: ["S", { property: NO }], unique: true, attached: [{ type: "shot" }], order: 9 } };
  assert.equal(id({ [SCENE]: "4", [NO]: 2 }, [...defs, unique])?.text, "S2");
  assert.equal(id({ [SCENE]: "4" }, defs.map((d) => (d.id === ID ? { ...d, def: { ...d.def, attached: [{ type: "shot", hidden: true }] } } : d))), null);
});
