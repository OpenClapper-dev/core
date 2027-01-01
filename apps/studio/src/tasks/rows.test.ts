import assert from "node:assert/strict";
import { test } from "node:test";
import { MAIN, type Desk, type Surface, type Win } from "../wm/wm.ts";
import { canMove, deskKey, inFront, osKey, parentOf, TASK_VIEW, taskRows, type Row } from "./rows.ts";

const desks: Desk[] = [{ id: "d1", name: "Scouting" }, { id: "d2", name: "Edit" }, { id: "d3", name: "Empty" }];
const surfaces: Surface[] = [{ id: "s3", desk: "d1", n: 3, size: { w: 1, h: 1 } }, { id: "s2", desk: "d1", n: 2, size: { w: 1, h: 1 } }];
let z = 0;
const w = (id: string, app: string, desk: string, surface = MAIN, more: Partial<Win> = {}): Win => ({ id, app, desk, surface, title: id, resource: null, bounds: { x: 0, y: 0, w: 1, h: 1 }, min: { w: 1, h: 1 }, z: ++z, mode: "normal", ...more });
const windows = [
  w("files", "files", "d1"), w("sketch", "sketch", "d1"), w("layers", "sketch", "d1", "s2", { panel: { of: "sketch", id: "layers" } }), w("board", "board", "d1", "s2"),
  w("cut", "timeline", "d2"), w("teaser", "timeline", "d2", MAIN, { mode: "min" }), w("gone", "timeline", "d2", MAIN, { panel: { of: "cut", id: "x" }, off: true }),
];
const all = { desks, surfaces, windows };
/** The rows, in short: two spaces for each step in. */
const said = (rows: Row[]) => rows.map((r) => (r.kind === "win" ? `${"  ".repeat(r.depth)}${r.key}` : r.kind === "os" ? `  [${r.surface}] ${r.n}` : `${r.kind === "desk" ? r.desk.name : r.app} ${r.n}`));
const none = new Set<string>();

test("desktops, their OS windows where there are several, windows, and a detached panel under its window wherever it stands", () => {
  assert.deepEqual(said(taskRows(all, TASK_VIEW, null, none)), [
    "Scouting 3", "  [main] 2", "    files", "    sketch", "      layers", "  [s2] 1", "    board", "  [s3] 0",
    "Edit 2", "  cut", "  teaser", "Empty 0",
  ]);
});

test("the choices: OS windows always or never, without panels, without minimised windows, by app, in one list", () => {
  const rows = (v: Partial<typeof TASK_VIEW>) => said(taskRows(all, { ...TASK_VIEW, ...v }, null, none));
  assert.ok(rows({ os: "always" }).includes("  [main] 0"));
  assert.ok(!rows({ os: "never" }).some((r) => r.includes("[")));
  assert.ok(!rows({ panels: false }).some((r) => r.includes("layers")));
  assert.ok(!rows({ minimised: false }).some((r) => r.includes("teaser")));
  assert.deepEqual(rows({ group: "app" }).slice(0, 5), ["files 1", "  files", "sketch 1", "  sketch", "    layers"]);
  assert.deepEqual(rows({ group: "none" }), ["files", "sketch", "  layers", "board", "cut", "teaser"]);
});

test("narrowed, only what matches is left with what it stands in; a panel whose window does not match stands alone", () => {
  const only = (...ids: string[]) => said(taskRows(all, TASK_VIEW, (x) => ids.includes(x.id), none));
  assert.deepEqual(only("cut"), ["Edit 1", "  cut"]);
  assert.deepEqual(only("layers"), ["Scouting 0", "  [s2] 0", "    layers"]);
  assert.deepEqual(only(), []);
});

test("a folded group keeps its row, and ← goes to what a row stands in", () => {
  assert.deepEqual(said(taskRows(all, TASK_VIEW, null, new Set([deskKey("d1"), osKey("d1", "s2")]))).slice(0, 2), ["Scouting 3", "Edit 2"]);
  const rows = taskRows(all, TASK_VIEW, null, none);
  assert.deepEqual(["layers", "sketch", osKey("d1", "s2"), deskKey("d1"), "cut"].map((k) => parentOf(rows, k)), ["sketch", osKey("d1", MAIN), deskKey("d1"), null, deskKey("d2")]);
});

test("a detached panel stays on its window's desktop; a window that stands there stays", () => {
  const [files, , layers] = windows;
  assert.deepEqual([canMove(files, "d1", MAIN), canMove(files, "d1", "s2"), canMove(files, "d2", MAIN)], [false, true, true]);
  assert.deepEqual([canMove(layers, "d1", MAIN), canMove(layers, "d2", MAIN)], [true, false]);
});

test("in front is the topmost window of each OS window in sight, looking through the task manager", () => {
  const tm = w("tm", "tasks", "d1");
  assert.deepEqual([...inFront([...windows, tm], "d1", new Set(["s2"]), "tm")].sort(), ["board", "sketch"]);
  assert.deepEqual([...inFront([...windows, tm], "d1", none, "tm")], ["sketch"]);
  assert.deepEqual([...inFront(windows, "d2", none, "tm")], ["cut"]);
});
