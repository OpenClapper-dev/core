import type { ComponentChildren, JSX } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { type Slate } from "../os/AppIcon";
import { WindowBarContext, type WindowBar } from "../os/windowBar";

import { Button } from "../actions/Button";
import { useView } from "../core/view";
import { NameEdit } from "../forms/NameEdit";
import { Segmented } from "../forms/Segmented";
import { Dock, dockHidden, dockHide, dockShow, PanelsOutContext, type DockProps } from "../layout/Dock";
import { StatusBar } from "../layout/StatusBar";
import { Toolbar, ToolbarSpacer } from "../layout/Toolbar";
import { DropdownMenu } from "../overlays/DropdownMenu";
import { keepCaret, runEntry } from "../overlays/Menu";
import { DrillMenu, MenuBar, type BarMenu } from "../overlays/MenuBar";
import { cx } from "../util";
import { barOf, menuEntries, menusFold, toolsOf, windowMenus, type BarChoice, type Command, type CommandMenu, type Tool } from "./commands.ts";

/**
 * The frame of every app window (docs/design.md, "Windows"). An app says once what its window can do (`menus`); the frame
 * draws from it the menus in the window's title bar, the bar with the buttons one chose, and View › Toolbar and Panels.
 */
export interface AppFrameProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "name"> {
  /** The open file's icon; the app's while the window has no file open. */
  slate: Slate;
  /** The file's name, or the app's. */
  name: string;
  /** Saves another name: File › Rename (`RENAME` in the app's File menu) turns the title into a field. Without it the entry is off. A refused promise is said under the field. */
  onRename?: (to: string) => unknown;
  /** What is wrong with a name, before it is sent. */
  checkName?: (name: string) => string | null;
  /** A LockControl, or a badge that says why the file is read-only. */
  lock?: ComponentChildren;
  /** A SavedMark. */
  saved?: ComponentChildren;
  /** Everything the window can do, by menu: File, Edit, View, then the app's own (at most two). Close window, Toolbar and Panels are the frame's. */
  menus: readonly CommandMenu[];
  /** The buttons of the bar: `first` are the app's own by the commands' ids, in their order, with `BAR_GAP` before those at the right; `choice` is what a person changed. */
  toolbar?: { first: readonly string[]; choice: BarChoice; onChange: (c: BarChoice) => void };
  /** The search, always in the bar. */
  search?: ComponentChildren;
  /** What the tool in hand draws with: always in the bar too, after the buttons at the left. */
  options?: ComponentChildren;
  /** What `options` are, for View › Toolbar. */
  optionsLabel?: string;
  /** A second bar under the first: a review, the tool's options on a small screen. */
  second?: ComponentChildren;
  /** Panels around the middle (see Dock); `onReset` puts them back to the app's own arrangement. */
  dock?: Omit<DockProps, "children"> & { onReset: () => void };
  /** The status bar: counts and the selection. A form of settings has none. */
  status?: ComponentChildren;
  /** The middle: what the panels are about. */
  children?: ComponentChildren;
}

const words = (c: Command) => c.label.replace(/…$/, "");
/** A command as a button of the bar. */
export function CommandControl({ command: c }: { command: Command }) {
  const look = typeof c.button === "object" ? c.button : {}, name = words(c), tip = c.kbd ? `${name} (${c.kbd})` : name;
  if (look.draw) return <>{look.draw()}</>;
  const text = look.text === true ? name : look.text || undefined;
  if (c.options) {
    const ways = c.options, now = ways.find((o) => o.value === c.value);
    // As segments while they are few, or small.
    return ways.length <= 3 || (ways.length <= 5 && ways.every((o) => o.icon))
      ? <Segmented label={name} disabled={c.disabled} value={c.value ?? ""} onChange={(v) => c.pick?.(v)} options={ways.map((o) => (o.icon ? { value: o.value, icon: o.icon, title: o.kbd ? `${o.label} (${o.kbd})` : o.label } : { value: o.value, label: o.label }))} />
      : <DropdownMenu size="sm" disabled={c.disabled} icon={c.icon} title={name} label={text ?? now?.label ?? name} items={ways.map((o) => ({ id: o.value, label: o.label, icon: o.icon, kbd: o.kbd, disabled: o.disabled, radio: true, checked: o.value === c.value }))} onSelect={(v) => c.pick?.(v)} />;
  }
  if (c.items) { const items = menuEntries(c.items); return <DropdownMenu size="sm" disabled={c.disabled} variant={look.primary ? "primary" : text ? "secondary" : "quiet"} icon={c.icon} title={name} label={text} items={items} onSelect={(id) => runEntry(items, id)} />; }
  return text
    ? <Button size="sm" variant={look.primary ? "primary" : c.checked == null ? "secondary" : "quiet"} icon={c.icon} loading={look.loading} disabled={c.disabled} selected={c.checked} title={tip === text ? undefined : tip} onClick={() => c.run?.()}>{text}</Button>
    : <Button size="sm" variant={look.primary ? "primary" : "quiet"} icon={c.icon} loading={look.loading} disabled={c.disabled} selected={c.checked} label={tip} onClick={() => c.run?.()}>{c.icon ? undefined : name}</Button>;
}
const Tools = ({ list }: { list: readonly Tool[] }) => <>{list.map(({ command }) => <CommandControl key={command.id} command={command} />)}</>;

/** What the menus leave the name, px; and what stands in the title bar beside them: the icon and the gaps. */
const NAME = 220, BESIDE = 56;
/** What the frame draws into its window's title bar. */
function TitleBar({ bar, slate, name, naming, onName, onRename, checkName, menus, saved, lock }: Pick<AppFrameProps, "slate" | "name" | "onRename" | "checkName" | "saved" | "lock"> & { bar: WindowBar; naming: boolean; onName: () => void; menus: BarMenu[] }) {
  const box = useRef<HTMLSpanElement>(null), title = useRef<HTMLElement>(null), marks = useRef<HTMLSpanElement>(null), ruler = useRef<HTMLSpanElement>(null), view = useView();
  const [folded, setFolded] = useState(false);
  const fit = () => { if (box.current?.clientWidth && ruler.current) setFolded(menusFold(box.current.clientWidth - BESIDE - (marks.current?.offsetWidth ?? 0), Math.min(NAME, title.current?.scrollWidth ?? NAME), ruler.current.scrollWidth)); };
  useLayoutEffect(fit);
  useLayoutEffect(() => { const watch = new view.ResizeObserver(fit); for (const el of [box.current, marks.current]) if (el) watch.observe(el); return () => watch.disconnect(); }, [view]);
  return (
    <span ref={box} className="oc-titlebar">
      {bar.icon(slate)}
      {naming && onRename ? <span className="oc-titlebar__edit"><NameEdit name={name} onSave={onRename} check={checkName} onDone={onName} /></span> : <strong ref={title} className="oc-titlebar__name" title={name}>{name}</strong>}
      <MenuBar menus={menus} folded={folded} active={bar.active} ruler={ruler} />
      <span className="oc-titlebar__grip" />
      <span ref={marks} className="oc-titlebar__marks">{saved}{lock}</span>
    </span>
  );
}

export function AppFrame({ slate, name, onRename, checkName, lock, saved, menus, toolbar, search, options, optionsLabel = "The tool's options", second, dock, status, children, className, ...rest }: AppFrameProps) {
  const around = useContext(WindowBarContext), bar = around?.inner ? null : around, outside = useContext(PanelsOutContext), [naming, setNaming] = useState(false);
  useLayoutEffect(() => bar?.take(), []);
  const inside = useMemo(() => around && { ...around, inner: true }, [around]);
  const { onReset, ...panels } = dock ?? {};
  // Those that are detached are the app's own again too.
  const reset = () => { onReset?.(); for (const id of outside?.out.keys() ?? []) outside!.dock(id); };
  const toggle = (id: string) => { const { layout, onLayoutChange } = dock!; onLayoutChange(dockHidden(layout, id) ? dockShow(layout, id) : dockHide(layout, id)); };
  const all = windowMenus(menus, {
    rename: bar && { run: () => setNaming(true), disabled: !onRename }, close: bar?.close,
    toolbar: toolbar && { ...toolbar, always: [search != null && "The search", options != null && optionsLabel, saved != null && "The saved state", lock != null && "The lock"].filter((x) => x !== false) },
    panels: dock?.panels.length ? { list: dock.panels.map((p) => ({ id: p.id, title: p.title.replace(/ · .*$/, ""), shown: !dockHidden(dock.layout, p.id) })), toggle, reset } : undefined,
  });
  const shown: BarMenu[] = all.map((m) => ({ id: m.id, label: m.label, items: menuEntries(m.entries) }));
  const { left, right } = toolbar ? barOf(toolsOf(all), toolbar.first, toolbar.choice) : { left: [], right: [] };
  // On a screen held sideways height is what is short: the second bar goes into the first.
  const flat = dock?.sheets === "side" ? second : null, filled = left.length + right.length > 0 || search != null || options != null || flat != null;
  const middle = <div className="oc-app__main"><WindowBarContext.Provider value={inside}>{children}</WindowBarContext.Provider></div>;
  return (
    <div className={cx("oc-app", className)} {...rest}>
      {bar?.el && createPortal(<TitleBar bar={bar} slate={slate} name={name} naming={naming} onName={() => setNaming(false)} onRename={onRename} checkName={checkName} menus={shown} saved={saved} lock={lock} />, bar.el)}
      {(filled || !bar) && <Toolbar className="oc-toolbar--wraps" onMouseDown={keepCaret}>
        {!bar && <>{around ? <MenuBar menus={shown} folded active={false} /> : <DrillMenu menus={shown} />}{lock}{saved}</>}
        <Tools list={left} />
        {search}
        {options}
        {flat}
        <ToolbarSpacer />
        <Tools list={right} />
      </Toolbar>}
      {second && !flat && <Toolbar className="oc-toolbar--wraps" onMouseDown={keepCaret}>{second}</Toolbar>}
      {dock ? <Dock {...(panels as Omit<DockProps, "children">)}>{middle}</Dock> : middle}
      {status != null && <StatusBar>{status}</StatusBar>}
    </div>
  );
}
