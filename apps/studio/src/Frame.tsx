// A Studio window's frame (docs/design.md, "Windows"): the design system's `AppFrame`, with the buttons of its bar as the
// account has them, and what every file's File menu holds.
import { toChildArray, type ComponentChildren, type VNode } from "preact";
import { useContext, useEffect, useLayoutEffect, useState } from "preact/hooks";
import { AppFrame, AppIcon, Badge, LockControl, RENAME, SavedMark, WindowBarContext, type AppFrameProps, type BarChoice, menuEntries, rowCommands, type Command, type CommandEntry, type CommandMenu } from "@openclapper/design";
import type { FileRec } from "./api";
import { fromHome } from "./apps/registry";
import { copyOutEntry } from "./CopyToProject";
import { fileSlate } from "./fileKinds";
import { moveFilesTo, nameCheck, showInFiles } from "./fileOps";
import * as store from "./files";
import { confirm, contextMenu, menuAt } from "./hosts";
import { getPrefs, setPrefs, usePrefs } from "./prefs";
import { placeOf } from "./place";
import { usePlaceName } from "./projects";
import { labelOf } from "./props";
import { setCloseGuard } from "./wm/closeGuards";
import { WindowIdContext } from "./wm/keyboard";
import { setNotes } from "./wm/windowNotes";

export interface FrameProps extends Omit<AppFrameProps, "toolbar"> {
  /** The app's id: its bar is kept under it. An editor in the phone app has a bar of its own, kept apart. */
  app: string;
  /** The buttons the bar starts with: ids of commands, in their order, `BAR_GAP` before those at the right. */
  bar?: readonly string[];
  /** The project's file the window shows: its status bar says where it lies, and its File menu moves it (#746). */
  file?: FileRec;
  /** The context menu of the rows of the window's list (`useRowMenu`); `rename` edits the name in the row. */
  rows?: RowMenu & { rename?: () => void };
}
const keep = (app: string, c: BarChoice) => { const { [app]: _was, ...others } = getPrefs().toolbars; setPrefs({ toolbars: Object.keys(c).length ? { ...others, [app]: c } : others }); };

/** An app's bar as the account has it, for what draws a frame itself (`FileBrowser`). */
export function useBar(app: string, first: readonly string[]): NonNullable<AppFrameProps["toolbar"]> {
  const key = useContext(WindowBarContext) ? app : `${app}-phone`, { toolbars } = usePrefs();
  return { first, choice: toolbars[key] ?? {}, onChange: (c) => keep(key, c) };
}
interface RowMenu {
  /** On a row's right-click: `select` makes it the current one, then the menu opens. */
  open: (e: MouseEvent, select: () => void) => void;
  asked: { at: ReturnType<typeof menuAt>; done: boolean } | null;
}
/**
 * The context menu of a list whose window acts on the row that is selected (docs/design.md, "Menus"): the right-clicked
 * row becomes that one first, then the `Frame` opens what its own menus offer for it, the commands with `row`. Kept
 * where the list is, since the window of another file may be built anew.
 */
export function useRowMenu(): RowMenu {
  const [asked, setAsked] = useState<RowMenu["asked"]>(null);
  return { asked, open: (e, select) => { e.preventDefault(); select(); setAsked({ at: menuAt(e), done: false }); } };
}
/** One of the title bar's marks among what the app gives for it, to read what it says. */
function markOf<P>(of: ComponentChildren, type: (p: P) => unknown): P | null {
  for (const n of toChildArray(of)) {
    if (typeof n !== "object") continue;
    const v = n as VNode<P & { children?: ComponentChildren }>;
    if ((v.type as unknown) === type) return v.props;
    const in_ = v.props?.children && markOf(v.props.children, type);
    if (in_) return in_;
  }
  return null;
}
/** Where the open file lies, at the end of the status bar; a click shows it in Files. */
function Place({ f }: { f: FileRec }) {
  const files = store.useRoot(store.rootOf(f)).files ?? [], at = f.container ? files.find((x) => x.id === f.container) : undefined;
  return <button type="button" className="st-place" title="Show in Files" onClick={() => showInFiles(f, store.byId(files))}>{at ? <><AppIcon {...fileSlate(at)} size={16} />In {labelOf(at)}</> : f.home ? "At the top of your Home" : "At the top of the project"}</button>;
}
/** The File menu with "Move to…", after Rename and Duplicate; of a file of one's own also "Copy to a project…". */
const withMove = (menus: readonly CommandMenu[], f: FileRec, move: () => void): CommandMenu[] => menus.map((m) => {
  const isAt = (id: string) => m.entries.findIndex((e) => typeof e === "object" && !!e && "id" in e && e.id === id), after = Math.max(isAt(RENAME), isAt("duplicate"));
  return m.id !== "file" || after < 0 ? m : { ...m, entries: [...m.entries.slice(0, after + 1), copyOutEntry(f), { id: "move-to", label: "Move to…", icon: "folder", run: move }, ...m.entries.slice(after + 1)] };
});
export function Frame({ app, bar = [], rows, file, ...given }: FrameProps) {
  // What is internal to another file lies in no folder; a page in the phone app has no Files beside it.
  const desk = useContext(WindowBarContext), own = desk && file && !file.internal_of ? file : null, project = usePlaceName(own ? placeOf(own) : "");
  // What is the account's says so while one is in a project.
  const mark = desk && fromHome(app) && <Badge icon="home" title="These files are your own, not the project's">From your Home</Badge>;
  const frame = !own ? { ...given, ...(mark ? { lock: <>{mark}{given.lock}</> } : {}) } : { ...given, status: <>{given.status}<Place f={own} /></>, menus: withMove(given.menus, own, () => { const root = store.rootOf(own); moveFilesTo(root, store.getRoot(root).files ?? [], [own], project); }) };
  // What the title bar says of the file, for the task manager.
  const id = useContext(WindowIdContext), state = markOf(given.saved, SavedMark)?.state, lock = markOf(given.lock, LockControl), saved = state === "changed" || state === "unsaved" ? state : undefined, lockedBy = (!lock?.editing && lock?.by) || undefined;
  useEffect(() => { if (id) setNotes(id, { saved, lockedBy }); }, [id, saved, lockedBy]);
  useEffect(() => () => { if (id) setNotes(id, null); }, [id]);
  // What could not be saved is asked about before the window goes, by its ✕ and by the task manager alike.
  useEffect(() => {
    if (!id || saved !== "unsaved") return;
    setCloseGuard(id, () => confirm({ title: `Close “${given.name}”?`, message: "Its last changes are not saved and may be lost.", confirmLabel: "Close", danger: true }));
    return () => setCloseGuard(id, null);
  }, [id, saved, given.name]);
  const asked = rows?.asked;
  useLayoutEffect(() => { if (asked && !asked.done) { asked.done = true; contextMenu(asked.at, menuEntries(rowCommands(frame.menus, rows?.rename))); } }, [asked]);
  return <AppFrame checkName={nameCheck} {...frame} toolbar={useBar(app, bar)} />;
}

/** The end of every file's File menu, always in this order: Rename, Duplicate, `more`, Move to the recycle bin. */
export const fileCommands = ({ duplicate, bin, more = [] }: { duplicate?: () => void; bin?: () => void; more?: CommandEntry[] }): CommandEntry[] => [
  "-", { id: RENAME, label: "Rename", icon: "edit", row: true },
  duplicate && { id: "duplicate", label: "Duplicate", icon: "copy", row: true, run: duplicate }, ...more,
  "-", bin && { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, row: true, run: bin },
];

/** Undo and Redo, the first of every Edit menu. */
export const historyCommands = (undo: { can: boolean; run: () => void } | undefined, redo: { can: boolean; run: () => void } | undefined, keys: { undo: string; redo: string }, off = false): Command[] => [
  { id: "undo", label: "Undo", icon: "undo", kbd: keys.undo, disabled: off || !undo?.can, run: () => undo?.run() },
  { id: "redo", label: "Redo", icon: "redo", kbd: keys.redo, disabled: off || !redo?.can, run: () => redo?.run() },
];
