import { useEffect, useState } from "preact/hooks";
import { AppIcon, EnvMarker, Launcher, Taskbar as Bar, TaskbarButton, TaskbarClock, insertAt, moved, useDropTargets, useView, viewOf, type Dragged } from "@openclapper/design";
import { appDef, apps, appSlate, launch } from "../apps/registry";
import { count } from "../count";
import { lookOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { byKey, contextMenu, toast, type MenuEntry } from "../hosts";
import { envOf, useInstance } from "../instance";
import { samePin, setPrefs, taskbarOf, usePrefs, type Pin } from "../prefs";
import { switchProject } from "../project";
import { useProjects } from "../projects";
import { THEMES, THEME_LABEL, useTheme } from "../theme";
import { signOut, useUser } from "../user";
import { barWindows } from "./barWindows";
import { requestClose } from "./closeGuards";
import { askScreens, bringHere, canOpen, closeOsWindow, mayAskScreens, newOsWindow, reopen } from "./osWindows";
import { closeOverlay, openOverlay, useOverlay } from "./overlays";
import { windowMenu, WinIcon } from "./Window";
import { keyFor, tip } from "../shortcuts";
import * as wm from "./wm";
import type { Win } from "./wm";
import { labelOf } from "../props";

function useClock(): string {
  const fmt = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const [t, setT] = useState(fmt);
  useEffect(() => { const i = setInterval(() => setT(fmt()), 10_000); return () => clearInterval(i); }, []);
  return t;
}

/** What a project's taskbar starts with. */
export const DEFAULT_PINS: Pin[] = [{ app: "files" }, { app: "settings" }];
const pinId = (p: Pin) => ("app" in p ? `app:${p.app}` : `file:${p.file}`);

export const pinsOf = (projectId: string, pins: Record<string, Pin[]>) => pins[projectId] ?? DEFAULT_PINS;
function setPins(projectId: string, all: Record<string, Pin[]>, next: Pin[]) { setPrefs({ pins: { ...all, [projectId]: next } }); }
/** Pin an app to the taskbar, or take its pin away. */
export function togglePin(projectId: string, all: Record<string, Pin[]>, pin: Pin) {
  const cur = pinsOf(projectId, all);
  setPins(projectId, all, cur.some((p) => samePin(p, pin)) ? cur.filter((p) => !samePin(p, pin)) : [...cur, pin]);
}

/** A menu that opens from a taskbar button, on the side away from the bar. */
const below = (e: MouseEvent) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); return { x: r.left, right: r.right, y: r.top < viewOf(e.currentTarget as HTMLElement).innerHeight / 2 ? r.bottom + 4 : r.top - 4 }; };

/** The extra OS windows of the desktop, in a menu: a new one, the ones that are open, the ones that wait to be opened again. */
export function osWindowMenu(): MenuEntry[] {
  if (!canOpen) return [];
  const all = wm.getSurfaces(), waiting = all.filter((s) => !wm.isShown(s.id));
  return [
    { separator: true },
    { heading: "OS windows" },
    { id: "os-new", label: "New OS window", icon: "external", run: () => newOsWindow() },
    ...all.filter((s) => wm.isShown(s.id)).map((s): MenuEntry => ({ id: `os-${s.id}`, label: `Close ${wm.surfaceName(s.id)}`, icon: "close", run: () => closeOsWindow(s.id) })),
    ...(waiting.length ? [
      { id: "os-reopen", label: `Reopen ${count(waiting.length, "OS window")}`, icon: "restore", run: reopen } satisfies MenuEntry,
      { id: "os-here", label: "Bring their windows here", icon: "window", run: bringHere } satisfies MenuEntry,
    ] : []),
    ...(mayAskScreens() ? [{ id: "os-screens", label: "Place them on other monitors…", icon: "desktop", run: () => void askScreens() } satisfies MenuEntry] : []),
  ];
}

/**
 * The taskbar of a surface, on any edge: the launcher, the task view, the pins, the windows (`barWindows`:
 * as a rule those of this desktop that stand here),
 * then project, Search, theme, account and clock. A single-window app's pin and its window are one
 * button; every window of an app with one window per file or folder has a button of its own (#426),
 * and pins and buttons are reordered by dragging, each among themselves. An extra OS window's bar has the
 * launcher, the task view, the pins, its own windows and Search; project, theme, account and clock are the main one's.
 */
export function Taskbar({ projectId, surface }: { projectId: string; surface: string }) {
  const extra = surface !== wm.MAIN, every = wm.useAllWindows();
  const surfaces = wm.useSurfaces(), shown = wm.useShown(), waiting = surfaces.filter((s) => !shown.has(s.id));
  const focusedId = wm.useFocusedId();
  const desks = wm.useDesks();
  const active = wm.useActiveDesk();
  const prefs = usePrefs();
  const overlay = useOverlay(surface), rule = taskbarOf(prefs);
  const windows = barWindows(every, { surface, desk: active, shown }, rule);
  /** Where a window stands, when that is not here. */
  const noteOf = (w: Win) => (w.desk !== active ? desks.find((d) => d.id === w.desk)?.name : w.surface !== surface ? wm.surfaceName(w.surface) : undefined);
  const withPins = !extra || rule.extraPins;
  const [theme, setTheme] = useTheme();
  const { list } = useProjects();
  const user = useUser();
  const instance = useInstance();
  const clock = useClock();
  const { files } = store.useRoot({ project: projectId });
  const fileMap = store.byId(files ?? []);
  // A pin whose app this build does not have, or whose file is gone, is not shown (it comes back with it).
  const pins = pinsOf(projectId, prefs.pins).filter((p) => ("app" in p ? appDef(p.app) : !files || fileMap.has(p.file)));
  // Two groups in the bar (#709): the apps, then the files.
  const appPins = pins.filter((p) => "app" in p), filePins = pins.filter((p) => "file" in p);
  const pinned = (app: string) => appPins.some((p) => p.app === app);
  // Only a single-window app's pin is also its window's button; per-file apps' windows stand on their own.
  const absorbs = (app: string) => withPins && pinned(app) && !!appDef(app)?.singleton;
  const winsOf = (p: Pin) => ("app" in p && absorbs(p.app) ? windows.filter((w) => w.app === p.app && !w.panel) : []);
  const running = windows.filter((w) => w.panel || !absorbs(w.app)); // the windows' order: z churn must not shuffle the tasks
  const isActive = (w: Win) => w.id === focusedId && w.mode !== "min";
  const toggleWin = (w: Win) => (isActive(w) ? wm.minimize(w.id) : wm.focus(w.id));
  const winEntries = (wins: Win[]): MenuEntry[] => wins.map((w) => ({ id: w.id, label: w.title, checked: w.id === focusedId ? true : undefined, run: () => wm.focus(w.id) }));

  const onTask = (id: string, e: MouseEvent) => {
    const pin = pins.find((p) => pinId(p) === id);
    if (!pin) { const w = windows.find((x) => x.id === id); if (w) toggleWin(w); return; }
    const wins = winsOf(pin);
    if (wins.length === 1) toggleWin(wins[0]);
    else if (wins.length > 1) contextMenu(below(e), winEntries(wins));
    else if ("app" in pin) launch({ app: pin.app });
    else { const f = fileMap.get(pin.file); if (f) ops.openFile(f, fileMap); }
  };
  const onTaskMenu = (id: string, e: MouseEvent) => {
    const pin = pins.find((p) => pinId(p) === id);
    if (pin) {
      const wins = winsOf(pin);
      contextMenu(e, [
        ...winEntries(wins), wins.length > 0 && { separator: true },
        { id: "open", label: wins.length ? "Open again" : "Open", icon: "external", run: () => { if ("app" in pin) launch({ app: pin.app }); else { const f = fileMap.get(pin.file); if (f) ops.openFile(f, fileMap); } } },
        { id: "unpin", label: "Unpin from taskbar", icon: "pinned", run: () => togglePin(projectId, prefs.pins, pin) },
        wins.length > 0 && { id: "close", label: wins.length > 1 ? `Close ${wins.length} windows` : "Close window", icon: "close", danger: true, run: () => { for (const w of wins) void requestClose(w.id); } },
      ]);
      return;
    }
    const w = windows.find((x) => x.id === id);
    if (w) contextMenu(e, windowMenu(w, w.panel ? [] : [{ id: "pin", label: "Pin app to taskbar", icon: "pin", run: () => togglePin(projectId, prefs.pins, { app: w.app }) }, { separator: true }]));
  };

  const onGroupMenu = (ids: string[], e: MouseEvent) => {
    const wins = windows.filter((w) => ids.includes(w.id)), app = wins[0]?.app;
    if (app) contextMenu(e, [
      ...winEntries(wins), { separator: true },
      { id: "pin", label: pinned(app) ? "Unpin from taskbar" : "Pin app to taskbar", icon: pinned(app) ? "pinned" : "pin", run: () => togglePin(projectId, prefs.pins, { app }) },
      { separator: true },
      { id: "close", label: `Close ${wins.length} windows`, icon: "close", danger: true, run: () => { for (const w of wins) void requestClose(w.id); } },
    ]);
  };

  // Files dragged here from Files or the desktop are pinned at that place.
  const drops = useDropTargets();
  const [pinAt, setPinAt] = useState<number | null>(null);
  const newPins = (d: Dragged) => (ops.FILES.in(d) ?? []).filter((id) => fileMap.has(id) && !filePins.some((p) => p.file === id));
  const upright = prefs.taskbarEdge === "left" || prefs.taskbarEdge === "right";
  const indexAt = (bar: HTMLElement, e: PointerEvent) => insertAt(bar, [...bar.querySelectorAll("[data-link-id]")], e, upright ? "y" : "x").index;
  const pinTarget = drops.target("pins", {
    takes: (d) => (newPins(d).length ? "Pin to the taskbar" : null),
    onOver: (_, e, bar) => setPinAt(e && indexAt(bar, e)),
    onDrop: (d, e, bar) => { const order = [...filePins]; order.splice(indexAt(bar, e), 0, ...newPins(d).map((id) => ({ file: id }))); setPins(projectId, prefs.pins, [...appPins, ...order]); },
  });

  const projects = list ?? [];
  const project = projects.find((p) => p.id === projectId);
  const projectMenu = (e: MouseEvent) => contextMenu(below(e), [
    { heading: "Project" },
    ...projects.map((p): MenuEntry => ({ id: p.id, label: p.name, checked: p.id === projectId ? true : undefined, icon: "reel", run: () => { if (p.id !== projectId) void switchProject(p.id).then((ok) => ok && toast(`Now working on ${p.name}`)); } })),
    { separator: true },
    { id: "manage", label: "Manage projects…", icon: "settings", run: () => { launch({ app: "settings", state: { tab: "projects" } }); } },
  ]);
  const me = user.status === "signed-in" ? user.me.user : null;
  const userMenu = (e: MouseEvent) => me && contextMenu(below(e), [
    { heading: me.name ? `${me.name} · ${me.email}` : me.email },
    { id: "account", label: "Account…", icon: "user", run: () => { launch({ app: "settings", state: { tab: "account" } }); } },
    { separator: true },
    { id: "out", label: "Sign out", icon: "logout", run: () => void signOut() },
  ]);
  const deskMenu = (e: MouseEvent) => contextMenu(e, [
    { heading: "Desktops" },
    ...desks.map((d, i): MenuEntry => ({ id: d.id, label: d.name, icon: "desktop", checked: d.id === active ? true : undefined, kbd: i < 9 ? keyFor("wm", "deskGo", i) : undefined, run: () => wm.switchDesk(d.id) })),
    { separator: true },
    { id: "new", label: "New desktop", icon: "plus", kbd: keyFor("wm", "deskNew"), run: () => { wm.addDesk({ go: true }); } },
    { id: "view", label: "Task view…", icon: "task-view", kbd: keyFor("wm", "taskView"), run: () => openOverlay("taskview") },
    { id: "tasks", label: "Task manager", icon: "activity", kbd: keyFor("wm", "tasks"), run: () => { launch({ app: "tasks" }); } },
    ...osWindowMenu(),
  ]);

  /** On an empty place of the bar, and with the menu key on a button without a menu of its own. */
  const barMenu = (e: MouseEvent) => {
    const button = (e.target as Element).closest<HTMLElement>("button");
    if (e.defaultPrevented || (button && !byKey(e))) return;
    e.preventDefault();
    const r = button?.getBoundingClientRect();
    contextMenu(r ? { x: r.left, right: r.right, y: r.top < view.innerHeight / 2 ? r.bottom + 4 : r.top - 4, keyboard: true } : e, [
      { id: "view", label: "Task view…", icon: "task-view", kbd: keyFor("wm", "taskView"), run: () => openOverlay("taskview") },
      { id: "tasks", label: "Task manager", icon: "activity", kbd: keyFor("wm", "tasks"), run: () => { launch({ app: "tasks" }); } },
      { id: "desktop", label: "Show the desktop", icon: "desktop", kbd: keyFor("wm", "desktop"), run: wm.toggleDesktop },
      { separator: true },
      { id: "settings", label: "Taskbar settings", icon: "settings", run: () => { launch({ app: "settings", state: { tab: "taskbar" } }); } },
    ]);
  };

  const launcherOpen = overlay === "launcher", view = useView();
  // Esc closes the launcher wherever the focus went meanwhile (a menu opened from it takes the focus away).
  useEffect(() => {
    if (!launcherOpen) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !view.document.querySelector(".st-menuhost")) { e.stopPropagation(); closeOverlay(); } };
    view.addEventListener("keydown", esc, true);
    return () => view.removeEventListener("keydown", esc, true);
  }, [launcherOpen, view]);
  const env = envOf(instance);
  const hide = new Set(prefs.taskbarHide ?? []);
  const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  return (
    <>
      <Bar edge={prefs.taskbarEdge} align={prefs.taskbarAlign} launcherOpen={launcherOpen} onLauncher={() => openOverlay(launcherOpen ? null : "launcher")}
        leading={<TaskbarButton icon="task-view" label={`${tip("Task view", "wm", "taskView")} · ${desks.find((d) => d.id === active)?.name ?? ""}`} active={overlay === "taskview"} count={desks.length > 1 ? desks.findIndex((d) => d.id === active) + 1 : undefined}
          onClick={() => openOverlay(overlay === "taskview" ? null : "taskview")} onContextMenu={deskMenu} />}
        onPinMove={(from, to) => setPins(projectId, prefs.pins, [...moved(appPins, from, to), ...filePins])} onFileMove={(from, to) => setPins(projectId, prefs.pins, [...appPins, ...moved(filePins, from, to)])}
        onTaskOrder={wm.reorder} onForward={wm.focus} onTaskClose={(id) => void requestClose(id)} onGroupMenu={onGroupMenu} rule={rule} holds={(d) => rule.hold && !!ops.FILES.in(d)} onContextMenu={barMenu}
        pinAt={pinAt} groupProps={withPins ? pinTarget : undefined} onTask={onTask} onTaskMenu={onTaskMenu}
        pinned={(withPins ? appPins : []).map((p) => {
          const wins = winsOf(p);
          return { id: pinId(p), title: wins.length > 1 ? `${appDef(p.app)?.name} · ${wins.length} windows` : wins[0]?.title ?? appDef(p.app)?.name ?? "", icon: <AppIcon {...appSlate(p.app)} size={20} />, state: wins.some(isActive) ? "active" as const : wins.length ? "running" as const : undefined, count: wins.length };
        })}
        files={(withPins ? filePins : []).flatMap((p) => { const f = fileMap.get(p.file); return f ? [{ id: pinId(p), title: labelOf(f), icon: <AppIcon {...lookOf(f, fileMap).slate} size={20} /> }] : []; })}
        tasks={running.map((w) => ({ id: w.id, title: w.title, app: w.app, appName: appDef(w.app)?.name, used: w.z, opened: w.opened, marked: !!w.mark, note: noteOf(w), icon: <WinIcon win={w} size={20} />, state: isActive(w) ? "active" as const : w.mode === "min" ? "minimized" as const : "running" as const }))}>
        {extra && <TaskbarButton icon="window" label={`${wm.surfaceName(surface)}: closing it sends its windows to the main window`} onClick={(e) => contextMenu(below(e), osWindowMenu().slice(1))}>{wm.surfaceName(surface)}</TaskbarButton>}
        {!extra && canOpen && waiting.length > 0 && <>
          <TaskbarButton icon="restore" className="st-reopen" label={`${waiting.map((s) => wm.surfaceName(s.id)).join(", ")} of this desktop: open again`} onClick={reopen}>Reopen {count(waiting.length, "OS window")}</TaskbarButton>
          <TaskbarButton icon="window" label="Bring their windows here" onClick={bringHere} />
        </>}
        {!extra && env !== "production" && <EnvMarker env={env} className="st-env" />}
        {!extra && canOpen && !hide.has("windows") && <TaskbarButton icon="external" label="OS windows" count={shown.size || undefined} onClick={(e) => contextMenu(below(e), osWindowMenu().slice(1))} />}
        {!extra && !hide.has("project") && <TaskbarButton icon="reel" label={`Switch project · ${project?.name ?? ""}`} onClick={projectMenu}>{project?.name ?? "—"}</TaskbarButton>}
        {!hide.has("search") && <TaskbarButton icon="search" label={tip("Search", "global", "palette")} onClick={() => openOverlay("palette")} />}
        {!extra && !hide.has("theme") && <TaskbarButton icon={theme === "auto" ? "desktop" : theme === "light" ? "sun" : "moon"} label={`${THEME_LABEL[theme]} (click for ${next === "auto" ? "the system's" : next})`} onClick={() => setTheme(next)} />}
        {!extra && !hide.has("account") && <TaskbarButton icon="user" label={me ? `Account · ${me.email}` : "Account"} onClick={userMenu} />}
        {!extra && !hide.has("clock") && <TaskbarClock>{clock}</TaskbarClock>}
      </Bar>
      {launcherOpen && (
        <div className="st-launcher" data-overlay data-edge={prefs.taskbarEdge} data-align={prefs.taskbarAlign} onPointerDown={(e) => { if (e.target === e.currentTarget) closeOverlay(); }}>
          <Launcher apps={apps().filter((a) => a.tier !== "extension").map((a) => ({ id: a.id, label: a.name, glyph: a.glyph, color: a.color }))}
            extensions={apps().filter((a) => a.tier === "extension").map((a) => ({ id: a.id, label: a.name, glyph: a.glyph, color: a.color }))}
            onOpen={(id) => { closeOverlay(); launch({ app: id }); }}
            onMenu={(id, e) => contextMenu(e, [
              { id: "open", label: "Open", icon: "external", run: () => { closeOverlay(); launch({ app: id }); } },
              { id: "pin", label: pinned(id) ? "Unpin from taskbar" : "Pin to taskbar", icon: pinned(id) ? "pinned" : "pin", run: () => togglePin(projectId, prefs.pins, { app: id }) },
            ])} />
        </div>
      )}
    </>
  );
}
