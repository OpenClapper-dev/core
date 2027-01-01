import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, fit, GAP, ICON, listed, movedTasks, pick, TASKBAR_RULE, typedTo, unitsOf, type TaskbarRule, type TaskLike } from "./overflow.ts";

const rule = (r: Partial<TaskbarRule> = {}): TaskbarRule => ({ ...TASKBAR_RULE, ...r });
/** Windows a, b, c …: opened in that order, used as the numbers say. */
const win = (n: number, active = -1, used: number[] = []): TaskLike[] => Array.from({ length: n }, (_, i) => ({ id: String.fromCharCode(97 + i), app: i % 2 ? "shot" : "files", active: i === active, opened: i, used: used[i] ?? i }));
const ids = (l: TaskLike[][]) => l.map((u) => u.map((t) => t.id).join("")).join(" ");
const NO = { apps: 0, files: 0 };

test("names shrink down to the narrowest, then all are icons, then a list", () => {
  assert.deepEqual(fit(4 * 88 + 3 * GAP, 4, rule(), false), { named: true, shown: 4, activeNamed: false });
  assert.deepEqual(fit(4 * 88 + 3 * GAP - 1, 4, rule(), false), { named: false, shown: 4, activeNamed: false });
  assert.deepEqual(fit(4 * ICON + 3 * GAP - 1, 4, rule(), false), { named: false, shown: 2, activeNamed: false });
  assert.equal(fit(4 * 88 + 3 * GAP, 4, rule({ nameMin: 120 }), false).named, false);
});

test("names always: the list comes before the icons; icons only when not one name has room", () => {
  assert.deepEqual(fit(300, 8, rule({ names: "always" }), false), { named: true, shown: 2, activeNamed: false });
  assert.deepEqual(fit(100, 8, rule({ names: "always" }), false), { named: false, shown: 2, activeNamed: false });
});

test("names never, and a bar at the side: icons at once", () => {
  assert.equal(fit(2000, 3, rule({ names: "never" }), false).named, false);
  assert.equal(fit(2000, 3, rule(), true).named, false);
});

test("the active window's name among icons costs its room, and goes when there is none", () => {
  const r = rule({ names: "never", activeName: true });
  assert.deepEqual(fit(row(5) + 108, 5, r, false), { named: false, shown: 5, activeNamed: true });
  assert.deepEqual(fit(row(5) + 107, 5, r, false), { named: false, shown: 3, activeNamed: true });
  assert.deepEqual(fit(row(3), 5, r, false), { named: false, shown: 2, activeNamed: false });
  function row(k: number) { return k * ICON + (k - 1) * GAP; }
});

test("which windows stay: used last, opened last, the bar's first; the active one always", () => {
  const u = (active: number, used?: number[]) => unitsOf(win(5, active, used), false);
  assert.equal(ids(pick(u(0, [9, 1, 8, 2, 7]), 3, rule())), "a c e");
  assert.equal(ids(pick(u(0, [9, 1, 8, 2, 7]), 3, rule({ first: "opened" }))), "a d e", "the active one takes the last place");
  assert.equal(ids(pick(u(4), 3, rule({ first: "end" }))), "a b e");
  assert.equal(ids(pick(u(4), 3, rule({ first: "end", keepActive: false }))), "a b c");
});

test("windows of one app share a button always, or once the bar is full", () => {
  const t = win(6, 0);
  assert.equal(ids(arrange(2000, t, NO, rule({ combine: "always" }), false).bar), "ace bdf");
  assert.equal(ids(arrange(2000, t, NO, rule({ combine: "full" }), false).bar), "a b c d e f");
  const full = arrange(300, t, NO, rule({ combine: "full" }), false);
  assert.equal(ids(full.bar), "ace bdf");
  assert.equal(full.named, true, "two buttons have room for their names again");
  const behind = arrange(ICON * 2 + GAP, [...t, { id: "x", app: "map", used: 99 }], NO, rule({ combine: "always" }), false);
  assert.equal(ids(behind.bar), "ace");
  assert.deepEqual(behind.rest.map((x) => x.id).join(""), "bdfx", "the list has a row per window");
});

test("pins give way last: the files from the end, then the apps", () => {
  const t = win(12, 3), pins = { apps: 3, files: 5 }, at = (room: number, r = rule()) => { const a = arrange(room, t, pins, r, false); return [a.apps, a.files, a.bar.length]; };
  assert.deepEqual(at(360), [3, 5, 1]);
  assert.deepEqual(at(359), [3, 4, 1]);
  assert.deepEqual(at(180), [3, 0, 1]);
  assert.deepEqual(at(150), [2, 0, 1]);
  assert.deepEqual(at(359, rule({ pins: "never" })), [3, 5, 0], "never for a window");
  assert.deepEqual(at(300, rule({ pins: "never" })), [3, 4, 0], "but for the list, or nothing would reach it");
});

test("nothing is ever unreachable: at any width every window and pin is in the bar or behind »", () => {
  for (const names of ["room", "always", "never"] as const) for (const pins of ["last", "never"] as const) for (const combine of ["never", "full", "always"] as const) for (const count of ["corner", "text"] as const) for (const upright of [false, true]) for (const n of [0, 1, 2, 7, 30])
    for (let room = 0; room < 1600; room += 7) {
      const t = win(n, n - 1), r = rule({ names, pins, combine, count, activeName: room % 2 === 0 }), a = arrange(room, t, { apps: 2, files: 3 }, r, upright);
      assert.equal(a.bar.flat().length + a.rest.length, n);
      const more = a.rest.length > 0 || a.apps + a.files < 5, moreW = count === "text" && !upright ? 56 : ICON;
      const need = (a.apps + a.files) * (ICON + GAP) + (a.apps && a.files ? 11 : 0) + (a.apps + a.files && (n || more) ? 11 : 0)
        + a.bar.length * ((a.named ? 88 : ICON) + GAP) + (a.activeNamed ? 108 : 0) + (more ? moreW + GAP : 0) - GAP;
      assert.ok(a.tight || need <= room, `${n} windows need ${need} of ${room}`);
      // Once the bar cannot hold the least of it, that is said.
      if (a.tight) assert.ok(room < 2 * (ICON + GAP) + 24);
    }
});

test("a button put elsewhere: its windows go along, those in the list keep their place", () => {
  const t = win(6), b = [[t[0]], [t[2]], [t[5]]];
  assert.equal(movedTasks(t, b, 0, 2).join(""), "bcdefa");
  assert.equal(movedTasks(t, b, 2, 0).join(""), "fabcde");
  assert.equal(movedTasks(t, b, 0, 1).join(""), "bcadef");
  assert.equal(movedTasks(t, unitsOf(t, true), 1, 0).join(""), "bdface", "six windows of two apps");
});

test("the list: in the bar's order or by app; typing finds a name", () => {
  const t = win(4);
  assert.equal(listed(t, false).map((x) => x.id).join(""), "abcd");
  assert.equal(listed(t, true).map((x) => x.id).join(""), "acbd");
  const names = ["Gate", "Mara", "Mood", "gate two"];
  assert.equal(typedTo("g", 0, names), 3);
  assert.equal(typedTo("g", 3, names), 0);
  assert.equal(typedTo("mo", 1, names), 2);
  assert.equal(typedTo("x", 1, names), -1);
});
