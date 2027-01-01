// What a window can do, said once by its app (docs/design.md, "Windows"): the menus in the title bar, the buttons of the
// bar and View › Toolbar are all made from the same list. Pure; `AppFrame` draws it.
import type { ComponentChildren } from "preact";
import type { IconName } from "../core/glyphs";
import type { MenuEntry } from "../overlays/Menu";

/** One of several ways: what `pick` is told. */
export interface CommandOption { value: string; label: string; icon?: IconName; kbd?: string; disabled?: boolean }
/** How a command shows as a button, where its icon (a switch with its label, one of several as segments) is not it. */
export interface CommandButton {
  /** Words on the button: the label (true), or shorter ones. */
  text?: boolean | string;
  /** The window's one main action. */
  primary?: boolean;
  loading?: boolean;
  /** A control of its own in place of a button. */
  draw?: () => ComponentChildren;
}
/**
 * Something a window can do. With `run` an action, or with `checked` a switch; with `items` a submenu; with `options` one
 * of several ways. Its id is its own in the window: the bar's choice is kept by it.
 */
export interface Command {
  id: string; label: string; icon?: IconName;
  /** From the shortcut table. */
  kbd?: string;
  /** It applies at other times. What can never apply in this window is left out. */
  disabled?: boolean;
  /** Why it is off, where the pointer rests on its entry. */
  title?: string;
  danger?: boolean;
  run?: () => void;
  /** Set or not. A check mark stands where the icon would, so the icon is its button's only. */
  checked?: boolean;
  items?: CommandEntry[];
  options?: readonly CommandOption[]; value?: string | null; pick?: (value: string) => void;
  /** Two or three ways stand in the list itself, without a submenu. */
  inline?: boolean;
  /** It is about the file or row that is selected: a right-click on the row offers it too (`rowCommands`). */
  row?: boolean;
  /** Whether it can be a button of the bar, and how it looks there. Left out: when it has an icon, or `options`. */
  button?: CommandButton | boolean;
}
/** `"-"` is a line between groups. What is false is left out. */
export type CommandEntry = Command | "-" | { heading: string } | false | null | undefined;
export interface CommandMenu { id: string; label: string; entries: CommandEntry[] }
/** File › Rename: the app says where it stands, the frame turns the title into a field. */
export const RENAME = "rename";

/** The buttons a person set or took away, by the command's id; what is not in it is as the app has it. */
export type BarChoice = Readonly<Record<string, boolean>>;
/** Between the buttons on the left and those on the right, in an app's list of buttons. */
export const BAR_GAP = "|";
/** A command that can be a button, with the menu it is found in. */
export interface Tool { command: Command; menu: string }

const isCommand = (e: CommandEntry): e is Command => !!e && typeof e === "object" && "id" in e;
type Line = Extract<MenuEntry, { separator: true }>;
const isLine = (e: MenuEntry | undefined): e is Line => !!e?.separator;
/** Without lines at the ends, or two in a row. */
const tidy = (list: MenuEntry[]): MenuEntry[] => { const out: MenuEntry[] = []; for (const e of list) if (!isLine(e) || (out.length && !isLine(out[out.length - 1]))) out.push(e); while (isLine(out[out.length - 1])) out.pop(); return out; };

const waysOf = (c: Command): MenuEntry[] => c.options!.map((o) => ({ id: `${c.id}.${o.value}`, label: o.label, kbd: o.kbd, radio: true, checked: o.value === c.value, disabled: c.disabled || o.disabled, run: () => c.pick?.(o.value) }));
/** The entries of a menu. */
export function menuEntries(entries: readonly CommandEntry[]): MenuEntry[] {
  return tidy(entries.flatMap((e): MenuEntry[] => {
    if (!e) return [];
    if (e === "-") return [{ separator: true }];
    if (!isCommand(e)) return [e];
    const { id, label, icon, kbd, disabled, danger, checked, title } = e;
    if (e.options) return e.inline ? waysOf(e) : [{ id, label, icon, disabled, items: waysOf(e) }];
    if (e.items) { const items = menuEntries(e.items); return [{ id, label, icon, disabled: disabled || !items.length, items }]; }
    return [{ id, label, icon: checked == null ? icon : undefined, kbd, disabled, danger, checked, ...(title ? { title } : {}), run: () => e.run?.() }];
  }));
}

/** Entries of a context menu as commands: a window's menu offers the same. */
export const commandsOf = (entries: readonly MenuEntry[]): CommandEntry[] => entries.map((e): CommandEntry => (e.separator ? "-" : e.heading != null ? { heading: e.heading } : e.items ? { ...e, items: commandsOf(e.items) } : e));

/** What a window's menus can do with the row that is selected (`row`), with the lines between them: that row's context menu. `rename` edits the name where the row stands. */
export const rowCommands = (menus: readonly CommandMenu[], rename?: () => void): CommandEntry[] => menus.flatMap((m): CommandEntry[] => ["-", ...m.entries.flatMap((e): CommandEntry[] => (e === "-" ? [e] : !isCommand(e) || !e.row ? [] : [e.id === RENAME ? { ...e, disabled: e.disabled || !rename, run: rename } : e]))]);

/** Every command that can be a button, those in submenus too, in the order of the menus. */
export function toolsOf(menus: readonly CommandMenu[]): Tool[] {
  const out: Tool[] = [], seen = new Set<string>();
  const walk = (entries: readonly CommandEntry[], menu: string, off: boolean) => {
    for (const e of entries) {
      if (!isCommand(e)) continue;
      const disabled = off || e.disabled;
      if (e.items && !e.button) { walk(e.items, menu, !!disabled); continue; }
      if (e.button === false || seen.has(e.id) || !(e.button || e.icon || e.options)) continue;
      seen.add(e.id); out.push({ command: disabled ? { ...e, disabled } : e, menu });
    }
  };
  for (const m of menus) walk(m.entries, m.label, false);
  return out;
}

/** Whether a command is a button now. */
export const inBar = (id: string, first: readonly string[], choice: BarChoice): boolean => choice[id] ?? (id !== BAR_GAP && first.includes(id));
/**
 * The buttons of the bar. `first` is the app's own choice and their order, with a gap in it; what a person added goes
 * after the app's on the left, in the order of the menus.
 */
export function barOf(tools: readonly Tool[], first: readonly string[], choice: BarChoice): { left: Tool[]; right: Tool[] } {
  const on = new Map(tools.filter((t) => inBar(t.command.id, first, choice)).map((t) => [t.command.id, t]));
  const cut = first.includes(BAR_GAP) ? first.indexOf(BAR_GAP) : first.length, own = (ids: readonly string[]) => [...new Set(ids)].flatMap((id) => on.get(id) ?? []);
  return { left: [...own(first.slice(0, cut)), ...tools.filter((t) => on.has(t.command.id) && !first.includes(t.command.id))], right: own(first.slice(cut + 1)) };
}
/** The choice with one button set or taken away; what is as the app has it is not kept. */
export function flip(id: string, first: readonly string[], choice: BarChoice): BarChoice {
  const { [id]: _was, ...rest } = choice, to = !inBar(id, first, choice);
  return to === inBar(id, first, {}) ? rest : { ...rest, [id]: to };
}

/** Up to this many, View › Toolbar is one list; more are one step further in, by menu. */
const FLAT = 10;
export interface ToolbarList { first: readonly string[]; choice: BarChoice; onChange: (c: BarChoice) => void; /** What the window always shows, whatever is chosen: named, not to be changed. */ always?: readonly string[] }
/** The entries of View › Toolbar. */
export function toolbarEntries(tools: readonly Tool[], { first, choice, onChange, always = [] }: ToolbarList): CommandEntry[] {
  const menus = [...new Set(tools.map((t) => t.menu))];
  const ticks = (m: string): CommandEntry[] => tools.filter((t) => t.menu === m).map(({ command: c }) => ({ id: `toolbar.${c.id}`, label: c.label.replace(/…$/, ""), checked: inBar(c.id, first, choice), button: false, run: () => onChange(flip(c.id, first, choice)) }));
  return [
    ...(tools.length > FLAT ? menus.map((m): CommandEntry => ({ id: `toolbar-in.${m}`, label: m, items: ticks(m) })) : menus.flatMap((m): CommandEntry[] => [{ heading: m }, ...ticks(m)])),
    ...(always.length ? ["-" as const, { heading: "Always there" }, ...always.map((label): CommandEntry => ({ id: `toolbar-always.${label}`, label, checked: true, disabled: true, button: false }))] : []),
    "-", { id: "toolbar-reset", label: "Reset the toolbar", disabled: !Object.keys(choice).length, button: false, run: () => onChange({}) },
  ];
}

/** What the frame adds to an app's menus. */
export interface FrameParts {
  rename?: { run: () => void; disabled: boolean } | null;
  close?: { run: () => void; kbd?: string } | null;
  toolbar?: ToolbarList;
  panels?: { list: readonly { id: string; title: string; shown: boolean }[]; toggle: (id: string) => void; reset: () => void };
}
const RANK: Record<string, number> = { file: 0, edit: 1, view: 2, panels: 9 };
/** A window's menus: the app's, always in the same order, with what every window has. A menu without entries is left out. */
export function windowMenus(menus: readonly CommandMenu[], { rename, close, toolbar, panels }: FrameParts): CommandMenu[] {
  const all = menus.map((m) => ({ ...m, entries: m.entries.flatMap((e): CommandEntry[] => (isCommand(e) && e.id === RENAME ? (rename ? [{ ...e, ...rename, button: false }] : []) : [e])) }));
  const of = (id: string, label: string) => { let m = all.find((x) => x.id === id); if (!m) all.push(m = { id, label, entries: [] }); return m; };
  const tools = toolsOf(all.sort((a, b) => (RANK[a.id] ?? 5) - (RANK[b.id] ?? 5)));
  if (close) of("file", "File").entries.push("-", { id: "close-window", label: "Close window", icon: "close", button: false, ...close });
  if (toolbar && tools.length) of("view", "View").entries.push("-", { id: "toolbar", label: "Toolbar", button: false, items: toolbarEntries(tools, toolbar) });
  if (panels?.list.length) of("panels", "Panels").entries.push(...panels.list.map((p): CommandEntry => ({ id: `panel.${p.id}`, label: p.title, checked: p.shown, button: false, run: () => panels.toggle(p.id) })), "-", { id: "panels-reset", label: "Reset panels", icon: "refresh", button: false, run: panels.reset });
  return all.filter((m) => menuEntries(m.entries).length).sort((a, b) => (RANK[a.id] ?? 5) - (RANK[b.id] ?? 5));
}

/** Whether a title bar's menus fold into one button: the row beside the slate, the name and what stands at the end no longer fits. px. */
export const menusFold = (room: number, name: number, row: number): boolean => row > 0 && name + row > room;
