// The task manager (#742, docs/features/desktop.md): every window of every desktop in one list, by desktop and OS window,
// with detached panels under their window, and what one does with them without going there first. It reads the window
// manager's store and keeps nothing of its own but the choices of its View menu. The rows: tasks/rows.ts.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, BAR_GAP, Badge, clickSelect, commandsOf, cx, dragKind, dragThing, EmptyState, Highlight, Icon, NameEdit, SearchInput, Select, useDropTargets, type Command, type CommandMenu, type Dragged, type IconName, type Slate } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { count } from "../count";
import { fileSlate, kindOf } from "../fileKinds";
import * as store from "../files";
import { Frame } from "../Frame";
import { contextMenu, toast, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { useAppView } from "../prefs";
import { keyFor } from "../shortcuts";
import { appKey, canMove, deskKey, inFront, osKey, parentOf, TASK_VIEW, taskRows, type Grouping, type Row, type TaskView } from "../tasks/rows";
import { requestClose } from "../wm/closeGuards";
import { bringOsWindow, canOpen, closeOsWindow, newOsWindow, reopen } from "../wm/osWindows";
import { useNotes, type WindowNotes } from "../wm/windowNotes";
import * as wm from "../wm/wm";
import type { Win } from "../wm/wm";
import { appDef, appSlate, type AppProps } from "./registry";
import "../tasks/tasks.css";
import { placeRoot } from "../place";

/** Windows dragged in the list: their ids. */
const WINDOWS = dragKind<string[]>("windows");
const MODE = { min: ["minus", "Minimised"], max: ["maximize", "Maximised"], left: ["sidebar", "Snapped left"], right: ["columns", "Snapped right"] } as const;
const appName = (w: Win) => appDef(w.app)?.name ?? w.app;
/** The app beside a window's name, where that does not say it. */
const noteOf = (w: Win) => (w.title.toLowerCase().startsWith(appName(w).toLowerCase()) ? null : appName(w));
const cap = (name: string) => (name.trim() ? name.length > 40 ? "At most 40 characters" : null : "Type a name");

interface Fact { icon: IconName; text: string; warn?: boolean }
/** What a window's row says of it, an icon and words each: never a colour alone. */
function factsOf(w: Win, notes: WindowNotes | undefined, front: boolean, where: string | null): Fact[] {
  const out: Fact[] = [], mode = w.mode === "snapped" ? w.snap : w.mode;
  if (w.panel) out.push({ icon: "external", text: where ? `Detached panel · in ${where}` : "Detached panel" });
  else if (where) out.push({ icon: "desktop", text: where });
  if (front) out.push({ icon: "cursor", text: "In front" });
  if (mode && mode !== "normal" && mode in MODE) { const [icon, text] = MODE[mode as keyof typeof MODE]; out.push({ icon, text }); }
  if (notes?.saved) out.push(notes.saved === "unsaved" ? { icon: "warning", text: "Not saved", warn: true } : { icon: "edit", text: "Changed" });
  if (notes?.lockedBy) out.push({ icon: "lock", text: notes.lockedBy === "You" ? "Edited in another window of yours" : `${notes.lockedBy} is editing` });
  if (w.mark) out.push({ icon: "bulb", text: w.mark });
  return out;
}

export function TasksApp({ win: self, projectId, setTitle, setRoute }: AppProps) {
  const windows = wm.useAllWindows(), desks = wm.useDesks(), active = wm.useActiveDesk(), surfaces = wm.useAllSurfaces(), shown = wm.useShown(), notes = useNotes();
  const project = store.useRoot(placeRoot(projectId)).files, home = store.useRoot("home").files;
  const files = useMemo(() => store.byId([...(project ?? []), ...(home ?? [])]), [project, home]);
  useEffect(() => { setTitle("Task manager"); setRoute(""); }, []);

  // ---- How it is listed: the View menu, kept with the account; the search and the app, for as long as it is open.
  const [group, setGroup] = useAppView("tasks", "group", TASK_VIEW.group as string), [os, setOs] = useAppView("tasks", "os", TASK_VIEW.os as string);
  const [panels, setPanels] = useAppView("tasks", "panels", TASK_VIEW.panels), [minimised, setMinimised] = useAppView("tasks", "minimised", TASK_VIEW.minimised);
  const [appCol, setAppCol] = useAppView("tasks", "app", false), [openedCol, setOpenedCol] = useAppView("tasks", "opened", false);
  const [q, setQ] = useState(""), [app, setApp] = useState(""), [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const titleOf = (id: string) => windows.find((w) => w.id === id)?.title ?? "";
  const fits = (w: Win) => (!app || w.app === app) && matchesSearch(q, [w.title, appName(w), ...(w.panel ? [titleOf(w.panel.of)] : [])]);
  const view: TaskView = { group: group as Grouping, os: os as TaskView["os"], panels, minimised }, narrowed = !!q.trim() || !!app;
  const rows = taskRows({ desks, surfaces, windows }, view, narrowed ? fits : null, folded);
  const order = rows.flatMap((r) => (r.kind === "win" ? [r.key] : []));
  const there = new Set(order), apps = [...new Set(windows.filter((w) => !w.off).map((w) => w.app))].sort((a, b) => (appDef(a)?.name ?? a).localeCompare(appDef(b)?.name ?? b));
  useEffect(() => { if (app && !apps.includes(app)) setApp(""); }, [apps.join()]);
  const front = inFront(windows, active, shown, self.id), opened = new Map([...windows].sort((a, b) => (a.opened ?? 0) - (b.opened ?? 0)).map((w, i) => [w.id, i + 1]));
  const fold = (key: string, on = !folded.has(key)) => { const next = new Set(folded); if (on) next.add(key); else next.delete(key); setFolded(next); };
  const groups = view.group === "app" ? apps.map(appKey) : desks.flatMap((d) => [deskKey(d.id), osKey(d.id, wm.MAIN), ...surfaces.filter((s) => s.desk === d.id).map((s) => osKey(d.id, s.id))]);

  // ---- What is selected: windows, and the row the keys are at, which may be a desktop's or an OS window's.
  const [picked, setPicked] = useState<string[]>([]), [cur, setCur] = useState<string | null>(null), [naming, setNaming] = useState<string | null>(null);
  const sel = picked.filter((id) => there.has(id)), at = rows.find((r) => r.key === cur) ?? null;
  const pick = (key: string) => { setCur(key); setPicked(there.has(key) ? [key] : []); };
  const byId = (id: string) => windows.find((w) => w.id === id)!;
  const chosen = sel.map(byId), one = chosen.length === 1 ? chosen[0] : null;
  const list = useRef<HTMLDivElement>(null);
  // The row the keys went to is brought into sight and has the focus, so the menu key asks for its menu.
  const toRow = useRef(false);
  useEffect(() => { if (!toRow.current || !cur) return; toRow.current = false; const el = list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(cur)}"]`); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "nearest" }); }, [cur]);
  const step = (d: 1 | -1, more = false) => {
    if (!rows.length) return;
    const i = rows.findIndex((r) => r.key === cur), to = rows[i < 0 ? (d > 0 ? 0 : rows.length - 1) : Math.max(0, Math.min(rows.length - 1, i + d))].key;
    toRow.current = true;
    if (more) { setCur(to); if (there.has(to) && !sel.includes(to)) setPicked([...sel, to]); } else pick(to);
  };

  // ---- What one does with windows.
  const nameOfDesk = (id: string) => desks.find((d) => d.id === id)?.name ?? "";
  const placeName = (desk: string, surface: string) => (surface === wm.MAIN ? nameOfDesk(desk) : desk === active ? wm.surfaceName(surface) : `${nameOfDesk(desk)}, ${wm.surfaceName(surface)}`);
  const go = (w: Win) => wm.focus(w.id);
  const goDesk = (id: string) => wm.switchDesk(id);
  const goOs = (desk: string, surface: string) => { wm.switchDesk(desk); if (wm.isShown(surface)) wm.enterSurface(surface); else reopen(); };
  /** One after the other, each through its guard: one that is not saved asks, and one that stays keeps none of the others. */
  const close = async (ids: readonly string[]) => { for (const id of ids) if (wm.getAllWindows().some((w) => w.id === id)) await requestClose(id); };
  /** Windows of a group, closed together: a panel goes with its window, and the task manager stays, or nobody would see the rest go. */
  const closeThese = (which: (w: Win) => boolean) => void close(windows.filter((w) => w.id !== self.id && !w.panel && which(w)).map((w) => w.id));
  const move = (ids: readonly string[], desk: string, surface: string = wm.MAIN) => {
    const going = ids.map(byId).filter((w) => w && canMove(w, desk, surface));
    if (!going.length) return;
    for (const w of going) { if (w.desk !== desk) wm.moveToDesk(w.id, desk); wm.moveToSurface(w.id, surface, undefined, true); }
    toast(`${going.length === 1 ? `“${going[0].title}”` : count(going.length, "window")} moved to ${placeName(desk, surface)}`, { tone: "success" });
  };
  const minimise = (wins: readonly Win[]) => { for (const w of wins) if (w.mode !== "min") wm.minimize(w.id); };
  const restore = (w: Win) => wm.restore(w.id);
  /** Where these windows can go: the desktops, and the OS windows of the one they all stand on. */
  const places = (wins: readonly Win[]): MenuEntry[] => {
    const ids = wins.map((w) => w.id), desk = wins.length && wins.every((w) => w.desk === wins[0].desk) ? wins[0].desk : null, free = wins.some((w) => !w.panel);
    const to = (d: string, surface: string, label: string, icon: IconName): MenuEntry => { const here = wins.every((w) => w.desk === d && w.surface === surface); return { id: osKey(d, surface), label, icon, checked: here ? true : undefined, disabled: here || !wins.some((w) => canMove(w, d, surface)), run: () => move(ids, d, surface) }; };
    return [
      ...(free ? [{ heading: "Desktop" } satisfies MenuEntry, ...desks.map((d): MenuEntry => { const here = desk === d.id; return { id: deskKey(d.id), label: d.name, icon: "desktop", checked: here ? true : undefined, disabled: here, run: () => move(ids, d.id) }; }), { id: "desk-new", label: "New desktop", icon: "plus", run: () => move(ids, wm.addDesk()) } satisfies MenuEntry] : []),
      ...(desk && (canOpen || surfaces.some((s) => s.desk === desk)) ? [
        { heading: "OS window" } satisfies MenuEntry, to(desk, wm.MAIN, wm.surfaceName(wm.MAIN), "window"), ...surfaces.filter((s) => s.desk === desk).map((s) => to(desk, s.id, wm.surfaceName(s.id), "external")),
        ...(canOpen && desk === active ? [{ id: "os-new", label: "A new OS window", icon: "plus", run: () => { const s = newOsWindow(ids[0]); if (s && ids.length > 1) move(ids.slice(1), desk, s); } } satisfies MenuEntry] : []),
      ] : []),
    ];
  };
  const closeApp = (w: Win): MenuEntry => ({ id: "close-app", label: `Close all of ${appName(w)}`, icon: "close", run: () => closeThese((x) => x.app === w.app) });

  // ---- Menus: a row's, for everything selected when it is among it.
  const winMenu = (wins: readonly Win[]): MenuEntry[] => {
    const w = wins[0], many = wins.length > 1;
    return [
      ...(many ? [{ heading: count(wins.length, "window") } satisfies MenuEntry] : [{ id: "go", label: "Go to", icon: "arrow-right", kbd: keyFor("tasks", "open"), run: () => go(w) } satisfies MenuEntry]),
      !many && w.mode === "min" ? { id: "restore", label: "Restore", icon: "restore", run: () => restore(w) } : { id: "min", label: "Minimise", icon: "minus", disabled: wins.every((x) => x.mode === "min"), run: () => minimise(wins) },
      ...(!many && w.panel ? [{ id: "dock", label: "Dock again", icon: "sidebar", run: () => wm.close(w.id) } satisfies MenuEntry] : []),
      { id: "move", label: "Move to", icon: "folder", items: places(wins) },
      { separator: true },
      { id: "close", label: many ? `Close ${wins.length} windows` : "Close", icon: "close", danger: true, kbd: keyFor("tasks", "close"), run: () => void close(wins.map((x) => x.id)) },
      ...(many ? [] : [closeApp(w)]),
    ];
  };
  const deskMenu = (id: string): MenuEntry[] => [
    { id: "go", label: "Go to", icon: "arrow-right", kbd: keyFor("tasks", "open"), disabled: id === active, run: () => goDesk(id) },
    { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("tasks", "rename"), run: () => setNaming(id) },
    { id: "new", label: "New desktop", icon: "plus", run: () => { wm.addDesk(); } },
    { separator: true },
    { id: "close-all", label: "Close all on this desktop", icon: "close", disabled: !windows.some((w) => w.desk === id && w.id !== self.id), run: () => closeThese((w) => w.desk === id) },
    { id: "remove", label: "Remove the desktop", icon: "trash", danger: true, disabled: desks.length === 1, run: () => removeDesk(id) },
  ];
  /** Its windows go to the desktop before it, as in the task view. */
  const removeDesk = (id: string) => {
    const n = windows.filter((w) => w.desk === id && !w.panel).length, i = desks.findIndex((d) => d.id === id), heir = desks[i > 0 ? i - 1 : 1];
    wm.removeDesk(id);
    if (n && heir) toast(`${count(n, "window")} moved to ${heir.name}`);
  };
  const osMenu = (desk: string, surface: string): MenuEntry[] => [
    { id: "go", label: "Go to", icon: "arrow-right", kbd: keyFor("tasks", "open"), run: () => goOs(desk, surface) },
    ...(surface !== wm.MAIN && canOpen ? [{ id: "here", label: "Bring it here", icon: "desktop", run: () => bringOsWindow(surface) } satisfies MenuEntry] : []),
    { separator: true },
    { id: "close-all", label: "Close all in this OS window", icon: "close", disabled: !windows.some((w) => w.desk === desk && w.surface === surface && w.id !== self.id), run: () => closeThese((w) => w.desk === desk && w.surface === surface) },
    ...(surface !== wm.MAIN ? [{ id: "close", label: "Close the OS window", icon: "external", run: () => closeOsWindow(surface) } satisfies MenuEntry] : []),
  ];
  const menuOf = (r: Row): MenuEntry[] => (r.kind === "win" ? winMenu(sel.includes(r.key) ? chosen : [r.win]) : r.kind === "desk" ? deskMenu(r.desk.id) : r.kind === "os" ? osMenu(r.desk, r.surface) : [{ id: "close-app", label: `Close all of ${appDef(r.app)?.name ?? r.app}`, icon: "close", run: () => closeThese((w) => w.app === r.app) }]);
  const openRow = (r: Row) => { if (r.kind === "win") go(r.win); else if (r.kind === "desk") goDesk(r.desk.id); else if (r.kind === "os") goOs(r.desk, r.surface); else fold(r.key); };

  const search = useRef<HTMLSpanElement>(null);
  useKeys(bind("tasks", {
    search: () => search.current?.querySelector("input")?.focus(),
    down: () => step(1), up: () => step(-1), more: (e) => step(e.key === "ArrowDown" ? 1 : -1, true),
    left: () => { if (!at) return false; if (at.kind !== "win" && !folded.has(at.key)) fold(at.key, true); else { const up = parentOf(rows, at.key); if (up) { toRow.current = true; pick(up); } } return undefined; },
    right: () => { if (!at || at.kind === "win") return false; if (folded.has(at.key)) fold(at.key, false); return undefined; },
    open: () => { if (!at) return false; openRow(at); return undefined; },
    close: () => { if (!sel.length) return false; void close(sel); return undefined; },
    rename: () => { if (at?.kind !== "desk") return false; setNaming(at.desk.id); return undefined; },
    all: () => setPicked(order),
    clear: () => { if (sel.length || cur) { setPicked([]); setCur(null); } else if (q) setQ(""); else return false; return undefined; },
  }), !naming);

  // ---- Dragging windows onto a desktop or an OS window.
  const drops = useDropTargets();
  const slateOf = (w: Win): Slate => { const f = w.resource && files.get(w.resource.id); return f ? fileSlate(f) : w.resource ? { kind: "file", glyph: kindOf(w.resource.type).glyph, color: kindOf(w.resource.type).color } : appSlate(w.app); };
  const thing = (w: Win): Dragged => { const ids = sel.includes(w.id) ? sel : [w.id]; return WINDOWS.of(ids, { icon: ids.length > 1 ? <Icon name="window" /> : w.panel ? <Icon name="sidebar" /> : <AppIcon {...slateOf(w)} size={20} />, name: ids.length > 1 ? count(ids.length, "window") : w.title, count: ids.length }); };
  const target = (key: string, desk: string, surface: string) => drops.target(key, {
    takes: (d) => ((WINDOWS.in(d) ?? []).some((id) => { const w = byId(id); return !!w && canMove(w, desk, surface); }) ? `Move to ${placeName(desk, surface)}` : null),
    onDrop: (d) => move(WINDOWS.in(d)!, desk, surface),
  });

  const menus: CommandMenu[] = [
    { id: "view", label: "View", entries: [
      { id: "group", label: "Grouped by", button: false, value: group, pick: setGroup, options: [{ value: "desk", label: "Desktop" }, { value: "app", label: "App" }, { value: "none", label: "Nothing" }] },
      { id: "os-rows", label: "OS windows as rows", button: false, disabled: group !== "desk", value: os, pick: setOs, options: [{ value: "several", label: "Where a desktop has several" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }] }, "-",
      { id: "panels", label: "Detached panels", button: false, checked: panels, run: () => setPanels(!panels) }, { id: "minimised", label: "Minimised windows", button: false, checked: minimised, run: () => setMinimised(!minimised) }, "-",
      { id: "columns", label: "Columns", items: [{ id: "col-app", label: "App", button: false, checked: appCol, run: () => setAppCol(!appCol) }, { id: "col-opened", label: "Opened", button: false, checked: openedCol, run: () => setOpenedCol(!openedCol) }] }, "-",
      { id: "expand", label: "Expand all", icon: "expand", disabled: group === "none" || !folded.size, run: () => setFolded(new Set()) }, { id: "collapse", label: "Collapse all", icon: "collapse", disabled: group === "none", run: () => setFolded(new Set(groups)) },
    ] },
    { id: "window", label: "Window", entries: [
      { id: "go", label: "Go to", icon: "arrow-right", kbd: keyFor("tasks", "open"), disabled: !one, button: { text: true }, run: () => { if (one) go(one); } },
      { id: "min", label: one?.mode === "min" ? "Restore" : "Minimise", icon: one?.mode === "min" ? "restore" : "minus", disabled: !chosen.length, run: () => { if (one?.mode === "min") restore(one); else minimise(chosen); } },
      { id: "dock", label: "Dock again", icon: "sidebar", disabled: !one?.panel, run: () => { if (one?.panel) wm.close(one.id); } },
      { id: "move", label: "Move to", icon: "folder", disabled: !chosen.length, button: { text: true }, items: commandsOf(places(chosen)) }, "-",
      { id: "close", label: chosen.length > 1 ? `Close ${chosen.length} windows` : "Close", icon: "close", danger: true, kbd: keyFor("tasks", "close"), disabled: !chosen.length, button: { text: "Close" }, run: () => void close(sel) },
      { id: "close-app", label: one ? `Close all of ${appName(one)}` : "Close all of its app", icon: "close", disabled: !one, run: () => { if (one) closeThese((w) => w.app === one.app); } } satisfies Command,
    ] },
    { id: "desktop", label: "Desktop", entries: [
      { id: "desk-new", label: "New desktop", icon: "plus", run: () => { wm.addDesk(); } },
      { id: "desk-rename", label: "Rename", icon: "edit", kbd: keyFor("tasks", "rename"), disabled: at?.kind !== "desk", run: () => { if (at?.kind === "desk") setNaming(at.desk.id); } }, "-",
      { id: "desk-remove", label: "Remove the desktop", icon: "trash", danger: true, disabled: at?.kind !== "desk" || desks.length === 1, run: () => { if (at?.kind === "desk") removeDesk(at.desk.id); } },
    ] },
  ];

  const ofAll = windows.filter((w) => !w.off), nPanels = ofAll.filter((w) => w.panel).length;
  /** Where an OS window is, or why it is not to be seen. */
  const osNote = (desk: string, surface: string) => { if (surface === wm.MAIN) return ""; const s = wm.getSurface(surface); return desk !== active ? "Closed: opens with this desktop" : !shown.has(surface) ? "Closed: Go to opens it" : s?.place?.on?.label || "Open"; };
  /** A window's place, where the rows above it do not say it. */
  const whereOf = (r: Extract<Row, { kind: "win" }>) => {
    const w = r.win;
    if (group !== "desk") return desks.length > 1 || surfaces.length ? placeName(w.desk, w.surface) : null;
    if (r.owner && r.depth > 0 && order.includes(r.owner.id)) return r.owner.surface !== w.surface ? wm.surfaceName(w.surface) : null;
    return os === "never" && w.surface !== wm.MAIN ? wm.surfaceName(w.surface) : null;
  };
  const head = (r: Exclude<Row, { kind: "win" }>, o: { icon: IconName | preact.VNode; name: preact.ComponentChildren; more?: preact.ComponentChildren; state?: string; depth: number; drop?: object }) => (
    <div key={r.key} {...o.drop} role="treeitem" data-row={r.key} data-menurow="" tabIndex={cur === r.key ? 0 : -1} aria-level={o.depth + 1} aria-expanded={!folded.has(r.key)} aria-selected={cur === r.key}
      className={cx("oc-row", "tm-row", r.kind === "os" ? "tm-row--os" : "tm-row--head", cur === r.key && "is-selected", drops.over === r.key && "is-drop")} style={{ paddingLeft: 8 + o.depth * 24 }}
      onClick={() => pick(r.key)} onDblClick={() => openRow(r)} onContextMenu={(e) => { pick(r.key); contextMenu(e, menuOf(r)); }}>
      <button type="button" tabIndex={-1} className="oc-tree__twisty" aria-label={folded.has(r.key) ? "Expand" : "Collapse"} onClick={(e) => { e.stopPropagation(); fold(r.key); }} onDblClick={(e) => e.stopPropagation()}><Icon name={folded.has(r.key) ? "chevron-right" : "chevron-down"} size={12} /></button>
      {typeof o.icon === "string" ? <Icon name={o.icon} /> : o.icon}{o.name}
      <span className="tm-count">{r.n}</span>{o.more}
      <span className="tm-state">{o.state && <span>{o.state}</span>}</span>
    </div>
  );
  return (
    <Frame app="tasks" slate={appSlate("tasks")} name="Task manager" menus={menus} bar={["go", "move", "close", BAR_GAP]}
      search={<>
        <Select size="sm" aria-label="App" value={app} onChange={setApp} style={{ width: 130 }} options={[{ value: "", label: "Every app" }, ...apps.map((a) => ({ value: a, label: appDef(a)?.name ?? a }))]} />
        <span ref={search} className="st-search"><SearchInput size="sm" value={q} onChange={setQ} placeholder="Windows" style={{ width: "100%" }} /></span>
      </>}
      status={<>{count(ofAll.length - nPanels, "window")}{nPanels > 0 && <> · {count(nPanels, "detached panel")}</>} · {count(desks.length, "desktop")}{surfaces.length > 0 && <> · {count(surfaces.length, "extra OS window")}</>}{sel.length > 0 && <> · <strong>{sel.length} selected</strong></>}</>}>
      <div ref={list} className="tm" role="tree" aria-label="Windows" aria-multiselectable="true" onClick={(e) => { if (e.target === e.currentTarget) { setPicked([]); setCur(null); } }}>
        <div className="tm-head" role="presentation"><span>Name</span>{appCol && <span className="tm-app">App</span>}{openedCol && <span className="tm-opened">Opened</span>}<span className="tm-state">State</span></div>
        {!rows.length && <EmptyState icon="search" title="No window matches" />}
        {rows.map((r) => {
          if (r.kind === "desk") {
            const d = r.desk;
            return <>
              {head(r, { icon: "desktop", depth: 0, drop: target(r.key, d.id, wm.MAIN), more: d.id === active && <Badge tone="accent" icon="eye">Shown</Badge>,
                name: naming === d.id ? <NameEdit name={d.name} aria-label="Name of the desktop" check={cap} onSave={(n) => wm.renameDesk(d.id, n)} onDone={() => setNaming(null)} /> : <strong className="tm-name">{d.name}</strong> })}
              {!r.n && !folded.has(r.key) && !narrowed && <div key={`${r.key}:empty`} className="tm-empty">No window on this desktop</div>}
            </>;
          }
          if (r.kind === "os") return head(r, { icon: r.surface === wm.MAIN ? "window" : "external", depth: 1, drop: target(r.key, r.desk, r.surface), name: <span className="tm-name">{wm.surfaceName(r.surface)}</span>, state: osNote(r.desk, r.surface) });
          if (r.kind === "app") return head(r, { icon: <AppIcon {...appSlate(r.app)} size={20} />, depth: 0, name: <strong className="tm-name">{appDef(r.app)?.name ?? r.app}</strong> });
          const w = r.win, on = sel.includes(w.id), note = appCol || group === "app" ? null : noteOf(w), facts = factsOf(w, notes.get(w.id), front.has(w.id), whereOf(r));
          return (
            <div key={w.id} role="treeitem" data-row={w.id} data-menurow="" tabIndex={cur === w.id ? 0 : -1} aria-level={r.depth + 1} aria-selected={on} className={cx("oc-row", "tm-row", on && "is-selected", w.mode === "min" && "is-min")} style={{ paddingLeft: 8 + r.depth * 24 }}
              onPointerDown={(e) => dragThing(e, () => thing(w))} onClick={(e) => { setPicked(clickSelect(order, sel, cur && there.has(cur) ? cur : null, w.id, e)); if (!e.shiftKey) setCur(w.id); }} onDblClick={() => go(w)}
              onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); void close([w.id]); } }}
              onContextMenu={(e) => { if (!on) pick(w.id); contextMenu(e, menuOf(r)); }}>
              {w.panel ? <Icon name="sidebar" /> : <AppIcon {...slateOf(w)} size={20} />}
              <span className="tm-name" title={w.title}><Highlight text={w.panel && r.owner ? w.title.replace(` – ${r.owner.title}`, "") : w.title} query={q} />{w.panel ? <small> · of {r.owner?.title ?? "a window that is gone"}</small> : note && <small> · <Highlight text={note} query={q} /></small>}</span>
              {appCol && <span className="tm-app">{appName(w)}</span>}{openedCol && <span className="tm-opened">{opened.get(w.id)}</span>}
              <span className="tm-state">{facts.map((f) => <span key={f.text} className={cx(f.warn && "is-warn")} title={f.text}><Icon name={f.icon} size={14} /><i>{f.text}</i></span>)}</span>
              <button type="button" data-nodrag tabIndex={-1} className="tm-x" aria-label={w.panel ? `Dock ${w.title} again` : `Close ${w.title}`} title={w.panel ? "Dock again" : "Close"} onClick={(e) => { e.stopPropagation(); void close([w.id]); }} onDblClick={(e) => e.stopPropagation()}><Icon name="close" size={12} /></button>
            </div>
          );
        })}
      </div>
    </Frame>
  );
}
