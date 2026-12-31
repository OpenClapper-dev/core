import assert from "node:assert/strict";
import test from "node:test";
import { barOf, flip, BAR_GAP, menuEntries, menusFold, RENAME, rowCommands, toolsOf, windowMenus, type Command, type CommandMenu } from "./commands.ts";

const run = () => {};
const act = (id: string, more: Partial<Command> = {}): Command => ({ id, label: id, icon: "copy", run, ...more });
const MENUS: CommandMenu[] = [
  { id: "clip", label: "Clip", entries: [act("split"), { id: "order", label: "Order", disabled: true, items: [act("front")] }, act("plain", { icon: undefined })] },
  { id: "view", label: "View", entries: [{ id: "stage", label: "Stage", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], value: "b", pick: run }, act("snap", { checked: true })] },
  { id: "file", label: "File", entries: [{ id: RENAME, label: "Rename", icon: "edit" }, "-", act("copy")] },
  { id: "edit", label: "Edit", entries: [false] },
];
const ids = (list: { command: Command }[]) => list.map((t) => t.command.id);

test("a menu has no line at its ends or twice in a row, and leaves out what is false", () => {
  assert.deepEqual(menuEntries(["-", false, act("a"), "-", null, "-", act("b"), "-"]).map((e) => ("id" in e ? e.id : "-")), ["a", "-", "b"]);
});

test("a check mark stands in the icon's place; one of several is a radio, in a submenu or in the list", () => {
  const [snap] = menuEntries([act("snap", { checked: false })]);
  assert.ok("id" in snap && snap.icon === undefined && snap.checked === false);
  const ways = { id: "m", label: "Mode", options: [{ value: "x", label: "X" }, { value: "y", label: "Y" }], value: "y", pick: run };
  const [sub] = menuEntries([ways]), inline = menuEntries([{ ...ways, inline: true }]);
  assert.ok("items" in sub && sub.items?.length === 2);
  assert.deepEqual(inline.map((e) => ("id" in e ? [e.id, e.checked, e.radio] : null)), [["m.x", false, true], ["m.y", true, true]]);
});

test("the menus: File, Edit, View, the app's own, Panels; one that is empty is left out, Close window is the last of File", () => {
  const all = windowMenus(MENUS, { rename: { run, disabled: true }, close: { run }, toolbar: { first: [], choice: {}, onChange: run }, panels: { list: [{ id: "p", title: "P", shown: true }], toggle: run, reset: run } });
  assert.deepEqual(all.map((m) => m.id), ["file", "view", "clip", "panels"]);
  assert.deepEqual(menuEntries(all[0].entries).map((e) => ("id" in e ? e.id : "-")), ["rename", "-", "copy", "-", "close-window"]);
  assert.equal(menuEntries(all[1].entries).map((e) => ("id" in e ? e.id : "-")).at(-1), "toolbar");
  // A window that names nothing has no Rename, and one without a window manager nothing to close.
  assert.deepEqual(menuEntries(windowMenus(MENUS, {})[0].entries).map((e) => ("id" in e ? e.id : "-")), ["copy"]);
});

test("what can be a button: with an icon or of several ways, out of submenus too; off with its submenu", () => {
  const tools = toolsOf(windowMenus(MENUS, { rename: { run, disabled: false } }));
  assert.deepEqual(ids(tools), ["copy", "stage", "snap", "split", "front"]);
  assert.equal(tools.at(-1)!.command.disabled, true);
  assert.equal(tools.at(-1)!.menu, "Clip");
});

test("the bar has the app's order and gap; what is added goes to the left, and only what differs is kept", () => {
  const tools = toolsOf(windowMenus(MENUS, {})), first = ["snap", "gone", "split", BAR_GAP, "stage"];
  assert.deepEqual([ids(barOf(tools, first, {}).left), ids(barOf(tools, first, {}).right)], [["snap", "split"], ["stage"]]);
  const more = flip("copy", first, {}), less = flip("stage", first, more);
  assert.deepEqual(less, { copy: true, stage: false });
  assert.deepEqual([ids(barOf(tools, first, less).left), ids(barOf(tools, first, less).right)], [["snap", "split", "copy"], []]);
  assert.deepEqual(flip("stage", first, flip("copy", first, less)), {});
});

test("View › Toolbar is one list up to ten, by menu beyond", () => {
  const many: CommandMenu[] = [{ id: "file", label: "File", entries: Array.from({ length: 11 }, (_, i) => act(`t${i}`)) }];
  const list = (m: CommandMenu[]) => { const e = windowMenus(m, { toolbar: { first: [], choice: {}, onChange: run } }).find((x) => x.id === "view")!.entries.at(-1) as Command; return menuEntries(e.items!); };
  assert.ok("heading" in list(MENUS)[0]);
  assert.equal((list(many)[0] as { items?: unknown[] }).items?.length, 11);
});

test("the menus fold when the row beside the name no longer fits", () => {
  assert.equal(menusFold(500, 120, 380), false);
  assert.equal(menusFold(499, 120, 380), true);
  assert.equal(menusFold(100, 120, 0), false);
});

test("a row's menu: what the menus say of the selected row, with the lines between; Rename where the row stands", () => {
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [act("new"), "-", { id: RENAME, label: "Rename", row: true }, act("copy", { row: true }), "-", act("bin", { row: true, disabled: true })] },
    { id: "view", label: "View", entries: [act("grid"), "-"] },
  ];
  let named = 0;
  const list = menuEntries(rowCommands(menus, () => { named++; }));
  assert.deepEqual(list.map((e) => ("id" in e ? [e.id, !!e.disabled] : "-")), [["rename", false], ["copy", false], "-", ["bin", true]]);
  (list[0] as { run: () => void }).run();
  assert.equal(named, 1);
  // Nothing to name (a built-in one): off.
  assert.equal((menuEntries(rowCommands(menus))[0] as { disabled?: boolean }).disabled, true);
});
