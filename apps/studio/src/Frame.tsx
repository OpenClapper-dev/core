// A Studio window's frame (docs/design.md, "Windows"): the design system's `AppFrame`, with the buttons of its bar as the
// account has them, and what every file's File menu holds.
import { useContext } from "preact/hooks";
import { AppFrame, RENAME, WindowBarContext, type AppFrameProps, type BarChoice, type Command, type CommandEntry } from "@openclapper/design";
import { nameCheck } from "./fileOps";
import { getPrefs, setPrefs, usePrefs } from "./prefs";

export interface FrameProps extends Omit<AppFrameProps, "toolbar"> {
  /** The app's id: its bar is kept under it. An editor in the phone app has a bar of its own, kept apart. */
  app: string;
  /** The buttons the bar starts with: ids of commands, in their order, `BAR_GAP` before those at the right. */
  bar?: readonly string[];
}
const keep = (app: string, c: BarChoice) => { const { [app]: _was, ...others } = getPrefs().toolbars; setPrefs({ toolbars: Object.keys(c).length ? { ...others, [app]: c } : others }); };

/** An app's bar as the account has it, for what draws a frame itself (`FileBrowser`). */
export function useBar(app: string, first: readonly string[]): NonNullable<AppFrameProps["toolbar"]> {
  const key = useContext(WindowBarContext) ? app : `${app}-phone`, { toolbars } = usePrefs();
  return { first, choice: toolbars[key] ?? {}, onChange: (c) => keep(key, c) };
}
export function Frame({ app, bar = [], ...frame }: FrameProps) { return <AppFrame checkName={nameCheck} {...frame} toolbar={useBar(app, bar)} />; }

/** The end of every file's File menu, always in this order: Rename, Duplicate, `more`, Move to the recycle bin. */
export const fileCommands = ({ duplicate, bin, more = [] }: { duplicate?: () => void; bin?: () => void; more?: CommandEntry[] }): CommandEntry[] => [
  "-", { id: RENAME, label: "Rename", icon: "edit" },
  duplicate && { id: "duplicate", label: "Duplicate", icon: "copy", run: duplicate }, ...more,
  "-", bin && { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: bin },
];

/** Undo and Redo, the first of every Edit menu. */
export const historyCommands = (undo: { can: boolean; run: () => void } | undefined, redo: { can: boolean; run: () => void } | undefined, keys: { undo: string; redo: string }, off = false): Command[] => [
  { id: "undo", label: "Undo", icon: "undo", kbd: keys.undo, disabled: off || !undo?.can, run: () => undo?.run() },
  { id: "redo", label: "Redo", icon: "redo", kbd: keys.redo, disabled: off || !redo?.can, run: () => redo?.run() },
];
