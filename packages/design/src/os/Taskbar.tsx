import type { ComponentChildren, JSX, RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { useView } from "../core/view";
import type { IconName } from "../core/glyphs";
import { useDropTargets, type Dragged } from "../drag/things";
import { useSort } from "../drag/useSort";
import { cx } from "../util";
import { arrange, GAP, listed, movedTasks, TASKBAR_RULE, type TaskbarRule } from "./overflow.ts";
import { TaskList, type TaskRow } from "./TaskList";

export { TASKBAR_RULE, type TaskbarRule } from "./overflow.ts";

/** A window's button. */
export interface Task {
  id: string;
  title: string;
  icon: ComponentChildren;
  state?: "active" | "running" | "minimized";
  /** Its app, by id and name: windows of one app can share a button, and the list names it. */
  app?: string; appName?: string;
  /** When it was used and opened last; larger is later. They say which windows go into the list first. */
  used?: number; opened?: number;
  /** Where it stands, when that is not here ("Desktop 2"): in its tooltip and in the list. */
  note?: string;
  /** Its icon says something (a dot): a button for several windows shows this one's. */
  marked?: boolean;
}

/**
 * The taskbar: launcher button, pinned items, running windows, system area. Sits on any edge. With more windows than room
 * the names shrink, then the buttons are icons, then "»" holds the rest in a list (`rule`, overflow.ts), so every window
 * and every pin can be reached at any width.
 */
export interface TaskbarProps extends JSX.HTMLAttributes<HTMLDivElement> {
  edge?: "bottom" | "top" | "left" | "right";
  launcherOpen?: boolean;
  onLauncher?: () => void;
  /** Pinned apps. A pin whose app has windows shows it: running, active, and how many. */
  pinned?: { id: string; title: string; icon: ComponentChildren; state?: "active" | "running"; count?: number }[];
  /** Pinned files and folders: a group of their own after the apps, each with the arrow the desktop's shortcuts have, since a pin is a link to the file (#709). */
  files?: { id: string; title: string; icon: ComponentChildren }[];
  tasks?: Task[];
  /** What the bar does with more windows than room; what is left out is as in `TASKBAR_RULE`. */
  rule?: Partial<TaskbarRule>;
  onTask?: (id: string, e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  /** Picked from a list, or a drag rested on it: the window comes to the front, and stays there when it was. */
  onForward?: (id: string) => void;
  /** The middle button on a window's button or row, the ✕ of a row, Del. */
  onTaskClose?: (id: string) => void;
  /** Right-click on a pin, a window's button or a row. */
  onTaskMenu?: (id: string, e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  /** Right-click on the button of several windows. */
  onGroupMenu?: (ids: string[], e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  /** Whether a drag resting on a window's button or row brings that window forward, and on a list's button opens the list. Nothing is ever dropped on them. */
  holds?: (d: Dragged) => boolean;
  /** Between the launcher and the pins: the task view button. */
  leading?: ComponentChildren;
  /** Where the launcher, pins and windows sit along the bar. */
  align?: "start" | "center";
  /** Spread on the group of pins and window buttons: a shell's drop target for files to pin. */
  groupProps?: JSX.HTMLAttributes<HTMLDivElement>;
  /** Pinned apps are put in another order by dragging them, or with Alt and the arrows along the bar. */
  onPinMove?: (from: number, to: number) => void;
  /** Pinned files likewise. */
  onFileMove?: (from: number, to: number) => void;
  /** Window buttons likewise, among those in the bar: every window's id in the new order. */
  onTaskOrder?: (ids: string[]) => void;
  /** Where a file dragged onto the bar would be pinned: a line before that pinned file (its index; the length for the end). */
  pinAt?: number | null;
  /** System area: project, search, theme, clock, environment. */
  children?: ComponentChildren;
}

/** The sizes the rule goes by: what is left along the bar beside the head, the system area, and that area as wide as its words want it. */
function useRoom(upright: boolean, align: string, tight: RefObject<boolean>) {
  const root = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null), system = useRef<HTMLDivElement>(null), view = useView();
  const [room, setRoom] = useState<{ all: number; system: number; words: number } | null>(null);
  useLayoutEffect(() => {
    const long = (el: HTMLElement) => (upright ? el.offsetHeight : el.offsetWidth);
    const read = () => {
      // Beside them: the bar's padding, and the gaps between its parts.
      const all = long(root.current!) - 8 - (align === "center" ? 4 : 3) * GAP - long(head.current!), sys = long(system.current!) + 1;
      // While that area goes without its words, how wide it is with them is known from before.
      setRoom((was) => { const words = tight.current && was ? was.words : sys; return was && was.all === all && was.system === sys && was.words === words ? was : { all, system: sys, words }; });
    };
    read();
    const seen = new view.ResizeObserver(read);
    for (const el of [root.current!, head.current!, system.current!]) seen.observe(el);
    return () => seen.disconnect();
  }, [view, upright, align]);
  return { root, head, system, room };
}

const MORE = "more";
const windowsOf = (n: number) => `${n} more ${n === 1 ? "window" : "windows"}`;
/** A pinned file's icon, with the arrow of a link. */
const linked = (icon: ComponentChildren) => <span className="oc-task__link">{icon}<span className="oc-task__cue"><Icon name="shortcut" size={8} stroke={3} /></span></span>;

export function Taskbar({ edge = "bottom", launcherOpen, onLauncher, pinned = [], files = [], tasks = [], rule: given, onTask, onForward = () => {}, onTaskClose, onTaskMenu, onGroupMenu, holds, leading, align = "start", groupProps, onPinMove, onFileMove, onTaskOrder, pinAt, children, className, ...rest }: TaskbarProps) {
  const upright = edge === "left" || edge === "right", axis = upright ? "y" : "x", rule = { ...TASKBAR_RULE, ...given };
  const tight = useRef(false), { root, head, system, room } = useRoom(upright, align, tight);
  const own = tasks.map((t) => ({ ...t, active: t.state === "active" }));
  const sized = (px: number) => arrange(px, own, { apps: pinned.length, files: files.length }, rule, upright);
  const wide = room && sized(room.all - room.words), at = wide?.tight ? { ...sized(room!.all - room!.system), tight: true } : wide;
  tight.current = !!at?.tight;
  const bar = at?.bar ?? [], gone = at?.rest ?? [], apps = pinned.slice(0, at?.apps), links = files.slice(0, at?.files), more = !!at && gone.length + pinned.length + files.length > apps.length + links.length;
  const pins = useSort(axis, (from, to) => onPinMove?.(from, to)), filed = useSort(axis, (from, to) => onFileMove?.(from, to)), wins = useSort(axis, (from, to) => onTaskOrder?.(movedTasks(own, bar, from, to)));
  const sorts = (sort: ReturnType<typeof useSort>, name: string, i: number, on: unknown) => (on ? { "data-sort": name, style: sort.style(i), onPointerDown: sort.start(i), onKeyDown: sort.keys(i) } : {});

  // ---------- The list that is open: "»"'s, or that of an app's button ----------
  const [open, setOpen] = useState<{ id: string; dragged?: boolean } | null>(null), from = useRef<HTMLElement | null>(null);
  const idOf = (u: readonly Task[]) => (u.length > 1 ? `group:${u[0].app}` : u[0].id), many = bar.find((u) => u.length > 1 && idOf(u) === open?.id);
  const there = open?.id === MORE ? more : !!many;
  useEffect(() => { if (open && !there) setOpen(null); }, [open, there]);
  const show = (id: string, el: HTMLElement, dragged?: boolean) => { from.current = el; setOpen({ id, dragged }); };
  const turn = (id: string) => ({
    "aria-haspopup": "listbox" as const, "aria-expanded": open?.id === id,
    onClick: (e: JSX.TargetedMouseEvent<HTMLButtonElement>) => { if (open?.id === id) setOpen(null); else show(id, e.currentTarget); },
  });
  const rowOf = (t: Task): TaskRow => ({ id: t.id, title: t.title, icon: t.icon, app: t.appName, state: t.state, note: t.note });
  const pinRow = (t: { id: string; title: string; icon: ComponentChildren }, link: boolean, state?: TaskRow["state"]): TaskRow => ({ id: t.id, title: t.title, icon: link ? linked(t.icon) : t.icon, state, pin: true });
  const rows = many ? many.map((t) => ({ ...rowOf(t), app: undefined })) : [...listed(gone, rule.headings).map(rowOf), ...pinned.slice(apps.length).map((t) => pinRow(t, false, t.state)), ...files.slice(links.length).map((t) => pinRow(t, true))];

  // ---------- A drag that rests ----------
  const drops = useDropTargets();
  const holdOn = (id: string, says: string, run: (el: HTMLElement) => (() => void) | void) => drops.target(id, { hold: (d, el) => (holds?.(d) ? { says, run: () => run(el) } : null) });
  const forward = (id: string) => holdOn(id, "Hold to bring forward", () => { setOpen(null); onForward(id); });
  /** The list opens, and closes with the drag if that opened it. */
  const opens = (id: string) => holdOn(id, "Hold to open the list", (el) => { show(id, el, true); return () => setOpen((o) => (o?.dragged ? null : o)); });

  const pinBody = (t: (typeof pinned)[number]) => <>{t.icon}{t.count != null && t.count > 1 && <span className="oc-task__count">{t.count}</span>}</>;
  const click = (id: string) => ({ onClick: (e: JSX.TargetedMouseEvent<HTMLButtonElement>) => onTask?.(id, e), onContextMenu: onTaskMenu && ((e: JSX.TargetedMouseEvent<HTMLButtonElement>) => { e.preventDefault(); onTaskMenu(id, e); }) });
  /** The line where a file would be pinned: before a pinned file, after the last one, or after the apps while no file is pinned. */
  const mark = (list: { id: string }[], i: number, own: boolean) => (own && pinAt === i ? "is-drop-before" : pinAt != null && i === list.length - 1 && (own ? pinAt === list.length : !links.length) && "is-drop-after");

  const nameOf = (u: readonly Task[]) => (u.length > 1 ? u[0].appName ?? u[0].title : u[0].title), activeIn = (u: readonly Task[]) => u.some((t) => t.state === "active");
  const named = (u: readonly Task[]) => !!at && (at.named || (at.activeNamed && activeIn(u)));
  const taskBody = (u: readonly Task[]) => <>{(u.find((t) => t.marked) ?? u[0]).icon}{named(u) && <span className="oc-task__label">{nameOf(u)}</span>}{u.length > 1 && <span className="oc-task__count">{u.length}</span>}</>;
  const looks = (u: readonly Task[]) => cx("oc-task", named(u) ? (at!.named ? "oc-task--named" : "oc-task--one") : "oc-task--icon");
  const button = (u: Task[], i: number) => {
    const id = idOf(u), single = u.length === 1, title = single ? [u[0].title, u[0].note].filter(Boolean).join(" · ") : `${nameOf(u)} · ${u.length} windows`, { onKeyDown: sortKeys, ...sortable } = sorts(wins, "task", i, onTaskOrder);
    return (
      <button key={id} type="button" data-task-id={u.map((t) => t.id).join(" ")} {...sortable} {...(single ? forward(id) : opens(id))} title={title} aria-label={title} aria-pressed={activeIn(u)}
        className={cx(looks(u), activeIn(u) || open?.id === id ? "is-active" : u.every((t) => t.state === "minimized") ? "is-minimized" : "is-running")}
        {...(single ? click(id) : { ...turn(id), onContextMenu: onGroupMenu && ((e) => { e.preventDefault(); onGroupMenu(u.map((t) => t.id), e); }) })}
        onKeyDown={(e) => { sortKeys?.(e); if (!single) arrowOpens(id)(e); }}
        onAuxClick={(e) => { if (e.button === 1 && single && onTaskClose) { e.preventDefault(); onTaskClose(id); } }}>
        {taskBody(u)}
      </button>
    );
  };
  const arrowOpens = (id: string) => (e: JSX.TargetedKeyboardEvent<HTMLButtonElement>) => { if (!e.altKey && !e.ctrlKey && !e.metaKey && (upright ? /^Arrow(Left|Right)$/ : /^Arrow(Up|Down)$/).test(e.key)) { e.preventDefault(); show(id, e.currentTarget); } };
  const hidden = gone.length + pinned.length - apps.length + files.length - links.length, says = gone.length ? windowsOf(gone.length) : "Pinned";
  const moreButton = more && (
    <button key={MORE} type="button" data-task-id={gone.map((t) => t.id).join(" ")} aria-label={says} title={says} {...opens(MORE)} {...turn(MORE)} onKeyDown={arrowOpens(MORE)}
      className={cx("oc-task", rule.count === "text" && !upright ? "oc-task--more" : "oc-task--icon", rule.count !== "none" && (upright || rule.count === "corner") && "oc-task--counted", (open?.id === MORE || gone.some((t) => t.active)) && "is-active")}>
      <Icon name={upright ? "more-down" : "more-along"} />
      {rule.count !== "none" && (rule.count === "text" && !upright ? <span className="oc-task__label">{hidden}</span> : <span className="oc-task__count">{hidden}</span>)}
    </button>
  );
  return (
    <div role="toolbar" aria-label="Taskbar" aria-orientation={upright ? "vertical" : "horizontal"} className={cx("oc-taskbar", `oc-taskbar--${edge}`, align === "center" && "oc-taskbar--center", at?.tight && "is-tight", className)} {...rest} ref={root}>
      {align === "center" && <span className="oc-taskbar__spacer" />}
      <div ref={head} className="oc-taskbar__group oc-taskbar__group--head">
        <button type="button" className={cx("oc-task", "oc-task--icon", launcherOpen && "is-active")} aria-label="Launcher" aria-expanded={!!launcherOpen} onClick={onLauncher}><Icon name="grid" /></button>
        {leading}
        <span className="oc-taskbar__sep" />
      </div>
      <div className="oc-taskbar__group" style={{ "--oc-task-min": `${rule.nameMin}px` }} {...groupProps}>
        {apps.map((t, i) => (
          <button key={t.id} type="button" data-pin-id={t.id} {...sorts(pins, "pin", i, onPinMove)} className={cx("oc-task", "oc-task--icon", t.state === "active" && "is-active", t.state === "running" && "is-running", mark(apps, i, false))} aria-label={t.title} title={t.title} {...click(t.id)}>
            {pinBody(t)}
          </button>
        ))}
        {apps.length > 0 && links.length > 0 && <span className="oc-taskbar__sep" />}
        {links.map((t, i) => (
          <button key={t.id} type="button" data-link-id={t.id} {...sorts(filed, "link", i, onFileMove)} className={cx("oc-task", "oc-task--icon", mark(links, i, true))} aria-label={t.title} title={t.title} {...click(t.id)}>{linked(t.icon)}</button>
        ))}
        {apps.length + links.length > 0 && (bar.length > 0 || more) && <span className="oc-taskbar__sep" />}
        {rule.more === "start" && moreButton}
        {bar.map(button)}
        {rule.more === "end" && moreButton}
        {pins.ghost((i) => <span className="oc-task oc-task--icon oc-task--lifted">{pinBody(apps[i])}</span>)}
        {filed.ghost((i) => <span className="oc-task oc-task--icon oc-task--lifted">{linked(links[i].icon)}</span>)}
        {wins.ghost((i) => <span className={cx(looks(bar[i]), "oc-task--lifted")}>{taskBody(bar[i])}</span>)}
      </div>
      <span className="oc-taskbar__spacer" />
      <div ref={system} className="oc-taskbar__group oc-taskbar__group--system">{children}</div>
      {open && there && (
        <TaskList key={open.id} anchor={from} align={open.id === MORE && rule.more === "end" ? "end" : "start"} beside={edge === "left" ? "right" : edge === "right" ? "left" : undefined} dragged={open.dragged}
          heading={many ? `${nameOf(many)} · ${many.length} windows` : says} rows={rows} headings={!many && rule.headings} hold={forward}
          onPick={(r) => { setOpen(null); if (r.pin) onTask?.(r.id, { currentTarget: from.current } as JSX.TargetedMouseEvent<HTMLElement>); else onForward(r.id); }}
          onClose={onTaskClose} onMenu={onTaskMenu} onDone={(back) => { setOpen(null); if (back) from.current?.focus(); }} />
      )}
    </div>
  );
}

/** A button in the taskbar's system area; icon-only without children. */
export interface TaskbarButtonProps extends Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>, "icon" | "label"> {
  icon?: IconName;
  label?: string;
  active?: boolean;
  /** A small number in the corner (the active desktop's). */
  count?: number;
  children?: ComponentChildren;
}

export function TaskbarButton({ icon, label, active, count, children, ...rest }: TaskbarButtonProps) {
  return <button type="button" className={cx("oc-task", !children && "oc-task--icon", active && "is-active")} aria-label={label} title={label} {...rest}>{icon && <Icon name={icon} />}{children && <span className="oc-task__label">{children}</span>}{count != null && <span className="oc-task__count">{count}</span>}</button>;
}

/** The clock in the taskbar's system area. */
export function TaskbarClock({ children }: { children?: ComponentChildren }) { return <span className="oc-taskbar__clock">{children}</span>; }
