import type { ComponentChildren, JSX } from "preact";
import { useContext, useMemo } from "preact/hooks";
import { AppIcon, type Slate } from "../os/AppIcon";
import { WindowBarContext } from "../os/windowBar";

import { TextInput } from "../forms/TextInput";
import { Dock, PanelsOutContext, type DockProps } from "../layout/Dock";
import { StatusBar } from "../layout/StatusBar";
import { Toolbar, ToolbarSpacer } from "../layout/Toolbar";
import { DropdownMenu } from "../overlays/DropdownMenu";
import { runEntry, type MenuEntry, type MenuItemData } from "../overlays/Menu";
import { cx } from "../util";

/** An entry of the frame's ⋯ menu: any menu entry, it runs its own action. */
export type FrameMenuItem = MenuEntry;

/**
 * To go once every window is on `AppFrame` (#709). The frame of an app window until then: toolbar, panels around the middle, status bar. The toolbar's places are fixed, so
 * each thing is found in the same spot whatever the app; an app fills the slots and never lays out a bar itself.
 */
export interface OldFrameProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "name" | "action"> {
  /** The open file's icon; the app's while the window has no file open. */
  slate: Slate;
  /** The file's name, or the app's. */
  name: string;
  /** The open file's id, in a window that goes from one file to another: the name field starts afresh with each. */
  file?: string;
  /** Makes the name a field that saves (TextInput's `onCommit`). Once the promise settles the field shows `name` again, so a refused rename doesn't stay. */
  onRename?: (to: string) => void | Promise<unknown>;
  /** A LockControl, or a badge that says why the file is read-only. */
  lock?: ComponentChildren;
  /** A SavedMark. */
  saved?: ComponentChildren;
  tools?: ComponentChildren;
  /** Switches of how the content is shown. */
  views?: ComponentChildren;
  /** The window's one main action. */
  action?: ComponentChildren;
  /** What ⋯ holds besides "Reset panels": Duplicate and Delete go here, never into the toolbar. */
  menu?: FrameMenuItem[];
  /** A second bar under the toolbar: a transport, filters. */
  second?: ComponentChildren;
  /** Panels around the middle (see Dock); `onReset` puts them back to the app's own arrangement. */
  dock?: Omit<DockProps, "children"> & { onReset: () => void };
  /** The frame is the whole page inside another app, whose header names the file: its icon and name are left out. */
  hosted?: boolean;
  /** The status bar: counts and the selection. */
  status: ComponentChildren;
  /** The middle: what the panels are about. */
  children?: ComponentChildren;
}

const RESET = "frame.panels";

export function OldFrame({ slate, name, file, onRename, lock, saved, tools, views, action, menu = [], second, dock, hosted, status, children, className, ...rest }: OldFrameProps) {
  const { onReset, ...panels } = dock ?? {};
  // Sheets are not arranged: there is nothing to put back.
  const arranged = !!onReset && !dock?.sheets;
  const items: MenuItemData[] = [
    ...(arranged ? [{ id: RESET, label: "Reset panels", icon: "refresh" as const }] : []),
    ...(arranged && menu.length ? [{ separator: true as const }] : []),
    ...menu,
  ];
  // Those that are detached are the app's own again too.
  const outside = useContext(PanelsOutContext), reset = () => { onReset?.(); for (const id of outside?.out.keys() ?? []) outside!.dock(id); };
  const pick = (id: string) => { if (id === RESET) reset(); else runEntry(menu, id); };
  // On a screen held sideways height is what is short: the second bar goes into the first.
  const flat = dock?.sheets === "side";
  const bar = useContext(WindowBarContext), inside = useMemo(() => bar && { ...bar, inner: true }, [bar]);
  const middle = <div className="oc-app__main"><WindowBarContext.Provider value={inside}>{children}</WindowBarContext.Provider></div>;
  return (
    <div className={cx("oc-app", className)} {...rest}>
      <Toolbar>
        {!hosted && <AppIcon kind={slate.kind} glyph={slate.glyph} color={slate.color} stick={slate.stick} size={24} />}
        {hosted ? null : onRename ? <TextInput key={file} size="sm" className="oc-app__rename" value={name} required aria-label="Name" maxLength={120} onCommit={onRename} /> : <strong className="oc-app__name">{name}</strong>}
        {lock}
        {saved}
        {tools}
        {flat && second}
        <ToolbarSpacer />
        {views}
        {action}
        {items.length > 0 && <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={items} onSelect={pick} />}
      </Toolbar>
      {second && !flat && <Toolbar>{second}</Toolbar>}
      {dock ? <Dock {...(panels as Omit<DockProps, "children">)}>{middle}</Dock> : middle}
      <StatusBar>{status}</StatusBar>
    </div>
  );
}
