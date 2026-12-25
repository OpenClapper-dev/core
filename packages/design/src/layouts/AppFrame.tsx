import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { AppIcon, type Slate } from "../os/AppIcon";
import type { IconName } from "../core/glyphs";
import { TextInput } from "../forms/TextInput";
import { Dock, type DockProps } from "../layout/Dock";
import { StatusBar } from "../layout/StatusBar";
import { Toolbar, ToolbarSpacer } from "../layout/Toolbar";
import { DropdownMenu } from "../overlays/DropdownMenu";
import type { MenuItemData } from "../overlays/Menu";
import { cx } from "../util";

/** An entry of the frame's ⋯ menu: it runs its own action. */
export type FrameMenuItem =
  | { separator: true }
  | { id: string; label: string; icon?: IconName; danger?: boolean; disabled?: boolean; run: () => void };

/**
 * The frame of every app window: toolbar, panels around the middle, status bar. The toolbar's places are fixed, so
 * each thing is found in the same spot whatever the app; an app fills the slots and never lays out a bar itself.
 */
export interface AppFrameProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "name" | "action"> {
  /** The open file's icon; the app's while the window has no file open. */
  slate: Slate;
  /** The file's name, or the app's. */
  name: string;
  /** Makes the name a field, committed on blur and Enter, restored by Esc. Once the promise settles the field shows `name` again, so a refused rename doesn't stay. */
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
  /** What ⋯ holds besides "Panels back to their places": Duplicate and Delete go here, never into the toolbar. */
  menu?: FrameMenuItem[];
  /** A second bar under the toolbar: a transport, filters. */
  second?: ComponentChildren;
  /** Panels around the middle (see Dock); `onReset` puts them back to the app's own arrangement. */
  dock?: Omit<DockProps, "children"> & { onReset: () => void };
  /** The status bar: counts and the selection. */
  status: ComponentChildren;
  /** The middle: what the panels are about. */
  children?: ComponentChildren;
}

const RESET = "frame.panels";

export function AppFrame({ slate, name, onRename, lock, saved, tools, views, action, menu = [], second, dock, status, children, className, ...rest }: AppFrameProps) {
  const { onReset, ...panels } = dock ?? {};
  const items: MenuItemData[] = [
    ...(onReset ? [{ id: RESET, label: "Panels back to their places", icon: "refresh" as const }] : []),
    ...(onReset && menu.length ? [{ separator: true as const }] : []),
    ...menu.map((m): MenuItemData => { if ("separator" in m) return m; const { run: _run, ...item } = m; return item; }),
  ];
  const pick = (id: string) => { if (id === RESET) onReset?.(); else for (const m of menu) if (!("separator" in m) && m.id === id) m.run(); };
  const middle = <div className="oc-app__main">{children}</div>;
  return (
    <div className={cx("oc-app", className)} {...rest}>
      <Toolbar>
        <AppIcon kind={slate.kind} glyph={slate.glyph} color={slate.color} stick={slate.stick} size={24} />
        {onRename ? <FrameName name={name} onRename={onRename} /> : <strong className="oc-app__name">{name}</strong>}
        {lock}
        {saved}
        {tools}
        <ToolbarSpacer />
        {views}
        {action}
        {items.length > 0 && <DropdownMenu size="sm" variant="quiet" icon="more" align="end" items={items} onSelect={pick} />}
      </Toolbar>
      {second && <Toolbar>{second}</Toolbar>}
      {dock ? <Dock {...(panels as Omit<DockProps, "children">)}>{middle}</Dock> : middle}
      <StatusBar>{status}</StatusBar>
    </div>
  );
}

function FrameName({ name, onRename }: { name: string; onRename: (to: string) => void | Promise<unknown> }) {
  const [draft, setDraft] = useState(name);
  const now = useRef(name);
  now.current = name;
  useEffect(() => setDraft(name), [name]);
  // Read from the field, not from the state: Esc puts the name back and leaves the field in one go.
  const commit = async (field: HTMLInputElement) => {
    const to = field.value.trim();
    if (to && to !== name) { try { await onRename(to); } catch { /* the app says why; the field shows the name it kept */ } }
    setDraft(now.current);
  };
  return (
    <TextInput size="sm" className="oc-app__rename" value={draft} aria-label="Name" maxLength={120} onInput={(e) => setDraft(e.currentTarget.value)} onBlur={(e) => void commit(e.currentTarget)}
      onKeyDown={(e) => { if (e.key === "Escape") e.currentTarget.value = name; if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }} />
  );
}
