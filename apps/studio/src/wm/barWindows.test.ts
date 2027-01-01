import assert from "node:assert/strict";
import { test } from "node:test";
import { barWindows, type BarRule } from "./barWindows.ts";
import { MAIN, type Win } from "./wm.ts";

const win = (id: string, desk: string, surface = MAIN, more: Partial<Win> = {}) => ({ id, app: "x", desk, surface, resource: null, title: id, bounds: { x: 0, y: 0, w: 1, h: 1 }, min: { w: 1, h: 1 }, z: 1, mode: "normal", ...more }) as Win;
// Desktop 1 with an OS window that is open (s2) and one that waits (s3); desktop 2 with one of its own.
const ALL = [win("a", "1"), win("b", "1", "s2"), win("c", "1", "s3"), win("d", "2"), win("e", "2", "s4"), win("f", "1", MAIN, { off: true })];
const on = (surface: string, r: Partial<BarRule> = {}) => barWindows(ALL, { surface, desk: "1", shown: new Set(["s2"]) }, { extraBar: true, extraWindows: "own", desks: "this", ...r }).map((w) => w.id).join("");

test("as it was: every bar has the windows of its own OS window, on this desktop", () => {
  assert.equal(on(MAIN), "a");
  assert.equal(on("s2"), "b");
});

test("a window's button on the main bar too, or on every bar", () => {
  assert.equal(on(MAIN, { extraWindows: "main" }), "ab");
  assert.equal(on("s2", { extraWindows: "main" }), "b");
  assert.equal(on("s2", { extraWindows: "all" }), "ab");
});

test("an OS window without a taskbar has its windows on the main one", () => assert.equal(on(MAIN, { extraBar: false }), "ab"));

test("all desktops: the others' windows on the main bar, on every bar where every bar has all", () => {
  assert.equal(on(MAIN, { desks: "all" }), "ade");
  assert.equal(on("s2", { desks: "all" }), "b");
  assert.equal(on("s2", { desks: "all", extraWindows: "all" }), "abde");
});
