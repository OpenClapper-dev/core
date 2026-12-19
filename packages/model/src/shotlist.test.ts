import { test } from "node:test";
import assert from "node:assert/strict";
import { checkFile, type Checked } from "./files.ts";
import { SHOTLIST } from "./types.ts";
import { shotFacts, bandCuts, fmtAhead, fmtDate, fmtLeft, fmtMin, hoursShown, isDate, nextListDate, nowLine, phaseAt, readShotList, shotListRefs, type DayMinutes } from "./shotlist.ts";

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

test("a shot list's references: shots once each with done, one location, nothing else", () => {
  const ok = [{ kind: "item", to: A, data: { done: true } }, { kind: "item", to: B }, { kind: "target", to: L }];
  assert.equal(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, ok)), null);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A }, { kind: "item", to: A }]))!, /once/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A, data: { done: "yes" } }]))!, /done/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "item", to: A, data: { time: 3 } }]))!, /no "time"/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "target", to: L }, { kind: "target", to: A }]))!, /one location/);
  assert.match(err(checkFile(SHOTLIST, { date: "2026-12-22" }, 1, [{ kind: "content", to: A }]))!, /keeps no "content"/);
  assert.deepEqual(SHOTLIST.refTargets, { item: ["shot"], target: ["location"] });
});

test("a list reads from body and references and saves back the same", () => {
  const doc = readShotList({ date: "2026-12-22" }, [{ kind: "item", to: A, data: { done: true } }, { kind: "item", to: B, data: null }, { kind: "target", to: L }]);
  assert.deepEqual(doc, { date: "2026-12-22", notes: "", location: L, entries: [{ shot: A, done: true }, { shot: B, done: false }] });
  assert.deepEqual(shotListRefs(doc), [{ kind: "item", to: A, data: { done: true } }, { kind: "item", to: B, data: null }, { kind: "target", to: L, data: null }]);
  assert.equal(readShotList({ date: "nope" }, undefined).entries.length, 0);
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
  assert.equal(nextListDate(lists, "2026-12-22")?.date, "2026-12-22");
  assert.equal(nextListDate(lists, "2027-01-01"), null);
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
  ];
  const f = shotFacts({ set: [A], light: "day", ext: false, actors: 2, lens: "35 mm", note: "Low and wide", hidden: 4 }, defs, (id) => (id === A ? "Pier" : undefined));
  assert.equal(f.set, "Pier");
  assert.deepEqual(f.chips, [{ name: "Light", value: "Day" }, { name: "EXT", yes: false }, { name: "Actors", value: "2" }]);
  assert.deepEqual(f.all.map((x) => x.name), ["Light", "EXT", "Actors", "Lens"]);
  assert.deepEqual(f.notes, [{ name: "Note", text: "Low and wide" }]);
  assert.deepEqual(shotFacts(undefined, defs, () => undefined), { set: null, chips: [], all: [], notes: [] });
});
