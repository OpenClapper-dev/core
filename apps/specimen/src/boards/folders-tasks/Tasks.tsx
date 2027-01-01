// The task manager (#742): one window that lists every window by desktop and OS window, with detached panels under
// their window; close, move and go to from there. It runs: select, close, fold, search, drag a row onto a desktop. The
// real one reads the window manager's store (`wm.ts`); here a fake state stands for it, and nothing is kept.
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { AppFrame, AppIcon, AppWindow, BAR_GAP, Badge, Confirm, DragCard, DragLabel, EmptyState, Highlight, Icon, Kbd, Menu, SearchInput, Select, Toast, cx, dragKind, dragThing, useDropTargets, type CommandMenu, type IconName, type MenuItemData } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import { both } from "./Icons";
import "./folders-tasks.css";

const APPS: Record<string, [string, IconName, number]> = {
  files: ["Files", "folder", 5], shot: ["Shot", "film-frame", 1], photo: ["Photo", "image", 4], location: ["Location", "location", 3], sketch: ["Sketch", "brush", 7], board: ["Board", "board", 13],
  shotlist: ["Shot list", "list", 11], timeline: ["Timeline", "tracks", 6], flow: ["Flows", "keyframes", 11], script: ["Script", "script", 14], composition: ["Compositions", "composition", 7], devices: ["Devices", "mobile", 9], bin: ["Recycle bin", "trash", 12],
};
export interface Desk { id: string; name: string }
/** An OS window of a desktop. `n` 1 is the main window. `closed`: it opens when its desktop is shown. */
export interface Surface { id: string; desk: string; n: number; monitor?: string; closed?: boolean }
export interface Win {
  id: string; app: string; title: string; surface: string; file?: boolean;
  mode?: "min" | "max" | "left" | "right"; active?: boolean; saved?: "changed" | "unsaved"; lockedBy?: string; mark?: string;
  /** A detached panel: the window it belongs to. */
  of?: string;
}
export interface State { desks: Desk[]; surfaces: Surface[]; wins: Win[]; shown: string }
const w = (id: string, app: string, title: string, surface: string, more: Partial<Win> = {}): Win => ({ id, app, title, surface, file: title !== APPS[app][0], ...more });

/** Three desktops, two extra OS windows on the second monitor and one that is closed with its desktop, twenty windows, three detached panels. */
export const BUSY: State = {
  shown: "d1",
  desks: [{ id: "d1", name: "Scouting" }, { id: "d2", name: "Edit" }, { id: "d3", name: "Desktop 3" }],
  surfaces: [{ id: "d1.1", desk: "d1", n: 1 }, { id: "d1.2", desk: "d1", n: 2, monitor: "Monitor 2" }, { id: "d1.3", desk: "d1", n: 3, monitor: "Monitor 2" }, { id: "d2.1", desk: "d2", n: 1 }, { id: "d2.2", desk: "d2", n: 2, closed: true }, { id: "d3.1", desk: "d3", n: 1 }],
  wins: [
    w("a1", "files", "Photos", "d1.1", { active: true }), w("a2", "shot", "12A · Courtyard, wide", "d1.1", { mode: "left" }), w("a3", "shot", "13 · The gate closes", "d1.1", { mode: "right", lockedBy: "Mara" }),
    w("a4", "photo", "Gate, backlit", "d1.1"), w("a5", "location", "Old harbour", "d1.1", { mode: "min" }), w("a6", "sketch", "Floor plan", "d1.1", { saved: "changed" }), w("p1", "sketch", "Layers", "d1.2", { of: "a6" }),
    w("b1", "board", "Mood, harbour", "d1.2", { mode: "max" }), w("b2", "shotlist", "Day 2", "d1.2"),
    w("c1", "timeline", "First cut", "d1.3", { saved: "unsaved" }), w("p2", "timeline", "Tracks", "d1.3", { of: "c1" }), w("c2", "flow", "Gate lights", "d1.3", { mark: "Drives the lights" }),
    w("e1", "timeline", "Teaser", "d2.1"), w("p3", "timeline", "Properties", "d2.1", { of: "e1" }), w("e2", "script", "Ruinenlust, draft 3", "d2.1", { mode: "max" }), w("e3", "files", "Files", "d2.1"), w("e4", "composition", "Car", "d2.1"), w("e5", "sketch", "Storyboard 4", "d2.1", { mode: "min" }),
    w("f1", "photo", "Quay wall", "d2.2"), w("f2", "photo", "Crane", "d2.2"), w("f3", "board", "References", "d2.2"),
    w("g1", "devices", "Devices", "d3.1"), w("g2", "bin", "Recycle bin", "d3.1", { mode: "min" }),
  ],
};
/** The same with a desktop nothing stands on. */
export const WITH_EMPTY: State = { ...BUSY, wins: BUSY.wins.filter((x) => !x.surface.startsWith("d3")) };

const MODE: Record<string, [IconName, string]> = { min: ["minus", "Minimised"], max: ["maximize", "Maximised"], left: ["sidebar", "Snapped left"], right: ["sidebar", "Snapped right"] };
/** What a window's row says of it: never a colour alone. */
function facts(x: Win, elsewhere?: string): { icon: IconName; text: string; tone?: "warn" }[] {
  const out: { icon: IconName; text: string; tone?: "warn" }[] = [];
  if (x.of) out.push({ icon: "external", text: elsewhere ? `Detached panel · in ${elsewhere}` : "Detached panel" });
  if (x.active) out.push({ icon: "cursor", text: "In front" });
  if (x.mode) out.push({ icon: MODE[x.mode][0], text: MODE[x.mode][1] });
  if (x.saved) out.push({ icon: x.saved === "unsaved" ? "warning" : "edit", text: x.saved === "unsaved" ? "Not saved" : "Changed", tone: x.saved === "unsaved" ? "warn" : undefined });
  if (x.lockedBy) out.push({ icon: "lock", text: `${x.lockedBy} is editing` });
  if (x.mark) out.push({ icon: "bulb", text: x.mark });
  return out;
}
const surfaceName = (s: Surface) => (s.n === 1 ? "Main window" : `OS window ${s.n}`);
const surfaceNote = (s: Surface) => (s.closed ? "Closed: opens with this desktop" : s.monitor ?? "This monitor");

const WIN = dragKind<string[]>("ft-windows");
/** Something drawn over the window as it would be at one moment. */
export interface Over { x: number; y: number; menu?: MenuItemData[]; cursor?: string; drag?: { name: string; count?: number; says: string | null; app?: string } }
export interface ManagerProps {
  start?: State; sel?: string[]; query?: string; app?: string; folded?: string[]; over?: Over; drop?: string; hover?: string; confirm?: string; toast?: ComponentChildren; flat?: boolean;
  /** The window's own edges inside the frame. */
  inset?: string;
}

const WIN_MENU = (x: Win | undefined, many: number): MenuItemData[] => many > 1 ? [
  { heading: `${many} windows` } as MenuItemData,
  { id: "min", label: "Minimise", icon: "minus" }, { id: "move", label: "Move to", icon: "arrow-right", items: [{ id: "m1", label: "Scouting" }] },
  { separator: true } as MenuItemData,
  { id: "close", label: `Close ${many} windows`, icon: "close", kbd: "Del", danger: true },
] : [
  { id: "go", label: "Go to", icon: "arrow-right", kbd: "↵" },
  x?.mode === "min" ? { id: "restore", label: "Restore", icon: "restore" } : { id: "min", label: "Minimise", icon: "minus" },
  ...(x?.of ? [{ id: "dock", label: "Dock again", icon: "sidebar" as const }] : []),
  { id: "move", label: "Move to", icon: "folder", items: [{ id: "m1", label: "Scouting" }, { id: "m2", label: "Edit" }] },
  { separator: true } as MenuItemData,
  { id: "close", label: "Close", icon: "close", kbd: "Del" }, { id: "close-app", label: `Close all of ${x ? APPS[x.app][0] : "this app"}`, icon: "close" },
];
export const MOVE_MENU: MenuItemData[] = [
  { heading: "Desktop" } as MenuItemData, { id: "d1", label: "Scouting", checked: true, radio: true }, { id: "d2", label: "Edit", checked: false, radio: true }, { id: "d3", label: "Desktop 3", checked: false, radio: true }, { id: "dn", label: "New desktop", icon: "plus" },
  { separator: true } as MenuItemData,
  { heading: "OS window" } as MenuItemData, { id: "s1", label: "Main window", checked: true, radio: true }, { id: "s2", label: "OS window 2 · Monitor 2", checked: false, radio: true }, { id: "s3", label: "OS window 3 · Monitor 2", checked: false, radio: true }, { id: "sn", label: "A new OS window", icon: "external" },
];
export const DESK_MENU: MenuItemData[] = [
  { id: "go", label: "Go to", icon: "arrow-right", kbd: "↵" }, { id: "rename", label: "Rename", icon: "edit", kbd: "F2" }, { id: "new", label: "New desktop", icon: "plus" },
  { separator: true } as MenuItemData,
  { id: "close", label: "Close all on this desktop", icon: "close" }, { id: "remove", label: "Remove the desktop", icon: "trash", danger: true },
];
export const OS_MENU: MenuItemData[] = [
  { id: "go", label: "Go to", icon: "arrow-right", kbd: "↵" }, { id: "here", label: "Bring it here", icon: "desktop" },
  { separator: true } as MenuItemData,
  { id: "close-all", label: "Close all in this OS window", icon: "close" }, { id: "close", label: "Close the OS window", icon: "external" },
];
export const winMenu = (id: string, many = 1) => WIN_MENU(BUSY.wins.find((x) => x.id === id), many);

export function Manager({ start = BUSY, sel = [], query = "", app: app0 = "", folded: folded0 = [], over, drop, hover, confirm: confirm0, toast: toast0, flat, inset = "0" }: ManagerProps) {
  const [st, setSt] = useState(start), [selected, setSelected] = useState(sel), [anchor, setAnchor] = useState<string | null>(null);
  const [q, setQ] = useState(query), [app, setApp] = useState(app0), [folded, setFolded] = useState(folded0);
  const [ask, setAsk] = useState<string | null>(confirm0 ?? null), [said, setSaid] = useState<ComponentChildren>(toast0), [pick, setPick] = useState(false);
  const drops = useDropTargets();
  const win = (id: string) => st.wins.find((x) => x.id === id)!;
  const fits = (x: Win) => (!app || x.app === app) && (!q || matchesSearch(q, [x.title, APPS[x.app][0], x.of ? win(x.of)?.title ?? "" : ""]));
  /** The rows in sight, in order: what the keys and a Shift-click run over. */
  const rows: ({ kind: "desk"; desk: Desk; n: number } | { kind: "os"; s: Surface; n: number } | { kind: "win"; x: Win; depth: number })[] = [];
  for (const d of st.desks) {
    const ss = st.surfaces.filter((s) => s.desk === d.id), here = st.wins.filter((x) => ss.some((s) => s.id === x.surface) && fits(x));
    if ((q || app) && !here.length) continue;
    rows.push({ kind: "desk", desk: d, n: here.filter((x) => !x.of).length });
    if (folded.includes(d.id)) continue;
    // A desktop that is one OS window needs no row for it.
    const several = ss.length > 1 && !flat;
    for (const s of ss) {
      const mine = here.filter((x) => x.surface === s.id);
      if ((q || app) && !mine.length) continue;
      if (several) rows.push({ kind: "os", s, n: mine.filter((x) => !x.of).length });
      if (several && folded.includes(s.id)) continue;
      // A detached panel stands under its window, wherever it is; one whose window is elsewhere or not listed stands alone.
      const tops = mine.filter((x) => !x.of || !st.wins.some((y) => y.id === x.of && fits(y)));
      for (const x of tops) { rows.push({ kind: "win", x, depth: several ? 2 : 1 }); for (const p of st.wins.filter((y) => y.of === x.id && fits(y))) rows.push({ kind: "win", x: p, depth: (several ? 2 : 1) + 1 }); }
    }
  }
  const order = rows.flatMap((r) => (r.kind === "win" ? [r.x.id] : []));
  const click = (id: string, e: MouseEvent) => {
    if (e.shiftKey && anchor) { const a = order.indexOf(anchor), b = order.indexOf(id); setSelected(order.slice(Math.min(a, b), Math.max(a, b) + 1)); return; }
    setSelected(e.ctrlKey || e.metaKey ? (selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]) : [id]); setAnchor(id);
  };
  /** Closing goes through the close guards: a window with changes that are not saved asks first. */
  const close = (ids: string[], sure = false) => {
    const risky = ids.map(win).find((x) => x.saved === "unsaved");
    if (risky && !sure) { setAsk(risky.id); return; }
    setSt((s) => ({ ...s, wins: s.wins.filter((x) => !ids.includes(x.id) && !(x.of && ids.includes(x.of))) })); setSelected([]); setAsk(null);
  };
  const go = (x: Win) => { const d = st.surfaces.find((s) => s.id === x.surface)!.desk; setSt((s) => ({ ...s, shown: d, wins: s.wins.map((y) => ({ ...y, active: y.id === x.id, mode: y.id === x.id && y.mode === "min" ? undefined : y.mode })) })); setSaid(`Went to ${x.title}`); };
  const fold = (id: string) => setFolded((f) => (f.includes(id) ? f.filter((y) => y !== id) : [...f, id]));
  const thing = (x: Win) => { const ids = selected.includes(x.id) ? selected : [x.id]; return WIN.of(ids, { icon: ids.length > 1 ? <Icon name="window" /> : <AppIcon kind={x.file ? "file" : "app"} glyph={APPS[x.app][1]} color={APPS[x.app][2]} size={20} />, name: ids.length > 1 ? `${ids.length} windows` : x.title, count: ids.length }); };
  const target = (key: string, to: Surface, name: string) => drops.target(key, {
    takes: (d) => { const ids = WIN.in(d); return !ids || ids.every((id) => win(id).surface === to.id) ? null : `Move to ${name}`; },
    onDrop: (d) => { const ids = WIN.in(d)!; setSt((s) => ({ ...s, wins: s.wins.map((x) => (ids.includes(x.id) ? { ...x, surface: to.id, active: false } : x)) })); setSaid(`${ids.length === 1 ? win(ids[0]).title : `${ids.length} windows`} moved to ${name}`); },
  });
  const keys = (e: KeyboardEvent) => {
    const at = order.indexOf(selected[selected.length - 1] ?? "");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { const to = order[Math.max(0, Math.min(order.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))]; if (to) { setSelected([to]); setAnchor(to); } }
    else if (e.key === "Delete" && selected.length) close(selected);
    else if (e.key === "Enter" && selected.length === 1) go(win(selected[0]));
    else if (e.key === "Escape") setSelected([]);
    else return;
    e.preventDefault();
  };
  const one = selected.length === 1 ? win(selected[0]) : undefined, none = !selected.length;
  const menus: CommandMenu[] = [
    { id: "view", label: "View", entries: [
      { id: "group", label: "Grouped by", value: "desk", pick: () => {}, options: [{ value: "desk", label: "Desktop" }, { value: "app", label: "App" }, { value: "none", label: "Nothing" }] },
      { id: "os", label: "OS windows as rows", value: "several", pick: () => {}, options: [{ value: "several", label: "Where a desktop has several" }, { value: "always", label: "Always" }, { value: "never", label: "Never" }] },
      { id: "panels", label: "Detached panels", checked: true, run: () => {} }, { id: "minimised", label: "Minimised windows", checked: true, run: () => {} },
      "-", { id: "expand", label: "Expand all", icon: "expand", run: () => setFolded([]) }, { id: "collapse", label: "Collapse all", icon: "collapse", run: () => setFolded(st.desks.map((d) => d.id)) },
    ] },
    { id: "window", label: "Window", entries: [
      { id: "go", label: "Go to", icon: "arrow-right", kbd: "↵", disabled: !one, button: { text: "Go to" }, run: () => one && go(one) },
      { id: "min", label: one?.mode === "min" ? "Restore" : "Minimise", icon: one?.mode === "min" ? "restore" : "minus", disabled: none },
      { id: "move", label: "Move to…", icon: "folder", disabled: none, button: { text: "Move to" }, run: () => setPick(!pick) },
      { id: "dock", label: "Dock again", icon: "sidebar", disabled: !one?.of },
      "-", { id: "close", label: selected.length > 1 ? `Close ${selected.length} windows` : "Close", icon: "close", kbd: "Del", disabled: none, button: { text: "Close" }, run: () => close(selected) },
      { id: "close-app", label: one ? `Close all of ${APPS[one.app][0]}` : "Close all of this app", icon: "close", disabled: !one, run: () => one && close(st.wins.filter((x) => x.app === one.app).map((x) => x.id)) },
    ] },
    { id: "desktop", label: "Desktop", entries: [{ id: "new", label: "New desktop", icon: "plus", run: () => setSt((s) => ({ ...s, desks: [...s.desks, { id: `d${s.desks.length + 1}`, name: `Desktop ${s.desks.length + 1}` }], surfaces: [...s.surfaces, { id: `d${s.desks.length + 1}.1`, desk: `d${s.desks.length + 1}`, n: 1 }] })) }, { id: "rename", label: "Rename", icon: "edit", kbd: "F2", disabled: true }, "-", { id: "remove", label: "Remove the desktop", icon: "trash", danger: true, disabled: true }] },
  ];
  const panels = st.wins.filter((x) => x.of).length, extra = st.surfaces.filter((s) => s.n > 1).length;
  const used = [...new Set(st.wins.map((x) => x.app))];
  const asked = ask ? win(ask) : null;
  return (
    <div className="ft-fill">
      <AppWindow title="Task manager" focused resizable={false} onClose={() => {}} onMinimize={() => {}} onMaximize={() => {}} style={{ inset, minWidth: 0 }}>
        <AppFrame slate={{ kind: "app", glyph: "apps", color: 12 }} name="Task manager" menus={menus} toolbar={{ first: ["go", "move", "close", BAR_GAP], choice: {}, onChange: () => {} }}
          search={<><Select size="sm" aria-label="App" value={app} onChange={setApp} style={{ width: 130 }} options={[{ value: "", label: "Every app" }, ...used.map((a) => ({ value: a, label: APPS[a][0] }))]} /><SearchInput size="sm" value={q} onChange={setQ} placeholder="Windows" style={{ width: 140 }} /></>}
          status={<>{st.wins.length - panels} windows · {panels} detached panels · {st.desks.length} desktops · {extra} extra OS windows{selected.length > 0 && <> · <strong>{selected.length} selected</strong></>}</>}>
          <div className="ft-tm" role="tree" tabIndex={0} onKeyDown={keys}>
            <div className="ft-tm__head"><span>Name</span><span>State</span></div>
            {rows.length === 0 && <EmptyState icon="search" title="No window with that name" />}
            {rows.map((r) => {
              if (r.kind === "desk") {
                const main = st.surfaces.find((s) => s.desk === r.desk.id && s.n === 1)!, isDrop = drops.over === r.desk.id || drop === r.desk.id;
                return (
                  <>
                    <div key={r.desk.id} className={cx("oc-row", "ft-tm__row", "ft-tm__desk", isDrop && "is-drop", hover === r.desk.id && "ft-hover")} {...target(r.desk.id, main, r.desk.name)} onClick={() => fold(r.desk.id)}>
                      <button type="button" tabIndex={-1} className="oc-tree__twisty" aria-label={folded.includes(r.desk.id) ? "Expand" : "Collapse"}><Icon name={folded.includes(r.desk.id) ? "chevron-right" : "chevron-down"} size={12} /></button>
                      <Icon name="desktop" /><strong className="ft-tm__name">{r.desk.name}</strong>
                      <span className="ft-tm__count">{r.n}</span>
                      {st.shown === r.desk.id && <Badge tone="accent" icon="eye">Shown</Badge>}
                      <span className="ft-tm__state" />
                    </div>
                    {!folded.includes(r.desk.id) && r.n === 0 && !q && !app && <div className="ft-tm__empty" style={{ paddingLeft: 48 }}>No window on this desktop</div>}
                  </>
                );
              }
              if (r.kind === "os") {
                const isDrop = drops.over === r.s.id || drop === r.s.id;
                return (
                  <div key={r.s.id} className={cx("oc-row", "ft-tm__row", "ft-tm__os", isDrop && "is-drop", r.s.closed && "is-closed", hover === r.s.id && "ft-hover")} style={{ paddingLeft: 24 }} {...target(r.s.id, r.s, surfaceName(r.s))} onClick={() => fold(r.s.id)}>
                    <button type="button" tabIndex={-1} className="oc-tree__twisty" aria-label="Fold"><Icon name={folded.includes(r.s.id) ? "chevron-right" : "chevron-down"} size={12} /></button>
                    <Icon name={r.s.n === 1 ? "window" : "external"} /><span className="ft-tm__name">{surfaceName(r.s)}</span>
                    <span className="ft-tm__count">{r.n}</span>
                    <span className="ft-tm__state"><span>{surfaceNote(r.s)}</span></span>
                  </div>
                );
              }
              const x = r.x, on = selected.includes(x.id), owner = x.of ? st.wins.find((y) => y.id === x.of) : undefined;
              return (
                <div key={x.id} role="treeitem" aria-selected={on} className={cx("oc-row", "ft-tm__row", on && "is-selected", hover === x.id && "ft-hover", x.mode === "min" && "is-min")} style={{ paddingLeft: 8 + r.depth * 24 }}
                  onClick={(e) => click(x.id, e)} onDblClick={() => go(x)} onPointerDown={(e) => dragThing(e, () => thing(x))}>
                  {x.of ? <Icon name="sidebar" /> : <AppIcon kind={x.file ? "file" : "app"} glyph={APPS[x.app][1]} color={APPS[x.app][2]} size={20} />}
                  <span className="ft-tm__name"><Highlight text={x.title} query={q} />{x.of ? <small> · of {owner?.title ?? "a window that is gone"}</small> : x.file && <small> · <Highlight text={APPS[x.app][0]} query={q} /></small>}</span>
                  <span className="ft-tm__state">{facts(x, owner && owner.surface !== x.surface ? surfaceName(st.surfaces.find((s) => s.id === x.surface)!) : undefined).map((f) => <span key={f.text} className={cx(f.tone === "warn" && "is-warn")} title={f.text}><Icon name={f.icon} size={14} /><i>{f.text}</i></span>)}</span>
                  <button type="button" data-nodrag className={cx("ft-tm__x", hover === x.id && "is-shown")} aria-label={`Close ${x.title}`} onClick={(e) => { e.stopPropagation(); close([x.id]); }}><Icon name="close" size={12} /></button>
                </div>
              );
            })}
          </div>
        </AppFrame>
      </AppWindow>
      {pick && <div className="ft-over" style={{ left: 82, top: 68 }}><Menu items={MOVE_MENU} onSelect={() => setPick(false)} /></div>}
      {asked && <Confirm title={`Close “${asked.title}”?`} danger confirmLabel="Close" onCancel={() => setAsk(null)} onConfirm={() => close(selected.length ? selected : [asked.id], true)} message="Its last changes are not saved and would be lost." />}
      {said && <div className="ft-toast"><Toast tone="success" onDismiss={() => setSaid(null)}>{said}</Toast></div>}
      {over?.menu && <div className="ft-over" style={{ left: over.x, top: over.y }}><Menu items={over.menu} cursor={over.cursor} /></div>}
      {over?.drag && <div className="ft-over ft-ghost" style={{ left: over.x, top: over.y }}><Icon name="cursor" className="ft-pointer" /><DragCard icon={over.drag.count ? <Icon name="window" /> : <AppIcon kind="file" glyph={APPS[over.drag.app ?? "shot"][1]} color={APPS[over.drag.app ?? "shot"][2]} size={20} />} name={over.drag.name} count={over.drag.count} /><DragLabel says={over.drag.says} /></div>}
    </div>
  );
}
export const manager = (p: ManagerProps) => function Tasks() { return <Manager {...p} />; };
/** The window in Sun and in Set. */
export const managerBoth = (p: ManagerProps) => both(() => <Manager {...p} />);

const K = ({ k, children }: { k: string; children: ComponentChildren }): JSX.Element => <tr><th><Kbd keys={k} /></th><td>{children}</td></tr>;
function KeysIn() {
  return (
    <div className="ft-page">
      <h3>Pointer and keys</h3>
      <table><tbody>
        <K k="Ctrl + Alt + T">Opens the task manager, or brings it forward: there is one. Also in the taskbar's right-click menu, in Ctrl + K and in the launcher</K>
        <K k="↑ / ↓">The row above, below. Shift adds rows, Ctrl + A selects every window in sight</K>
        <K k="← / →">Folds and opens a desktop or an OS window; on a window ← goes to what it stands in</K>
        <K k="↵">Go to: its desktop is shown, its OS window comes forward, the window gets the focus. A double click does the same. The task manager stays open</K>
        <K k="Del">Close what is selected. A window with changes that are not saved asks first, as its own ✕ does. On a desktop: nothing; Remove is in its menu</K>
        <K k="F2">Rename the selected desktop in its row</K>
        <K k="/">To the search. Esc empties it, then clears the selection</K>
        <K k="Shift + F10">The menu of the selected row, as a right-click</K>
        <K k="Drag">A window, or several, onto a desktop or an OS window: “Move to Edit”. Onto where it stands: “Not here”</K>
        <K k="Middle-click">Close that window</K>
      </tbody></table>
      <h4>Why not Ctrl + Shift + Esc</h4>
      <p>Windows opens its own task manager with Ctrl + Shift + Esc and Chrome its own with Shift + Esc, so neither is expected to reach a page; that was not tried in a browser on Windows and is to be checked when it is built. Ctrl + Alt + T follows the shell's other keys (Ctrl + Alt + V task view, D desktop, N new desktop, W close) and is free in the shortcut table.</p>
    </div>
  );
}
export const Keys = both(KeysIn);

function ColumnsIn() {
  return (
    <div className="ft-page">
      <h3>What the list shows, and what would be a choice</h3>
      <table>
        <thead><tr><th>Part</th><th>From the start</th><th>A choice (View, kept with the account)</th></tr></thead>
        <tbody>
          <tr><th>Grouping</th><td>Desktop › OS window › window › its detached panels</td><td>Grouped by: Desktop, App, Nothing</td></tr>
          <tr><th>OS windows</th><td>A row only where a desktop has several; the main window first</td><td>Always, never</td></tr>
          <tr><th>Name</th><td>The slate (striped: no file open), the file's label, then the app where the name does not say it</td><td>None</td></tr>
          <tr><th>State</th><td>In front, Minimised, Maximised, Snapped left or right, Changed or Not saved, “Mara is editing”, what a window does (“Drives the lights”): an icon and words; icons alone in a narrow window</td><td>None</td></tr>
          <tr><th>More columns</th><td>None</td><td>App as a column, Opened (the order windows were opened in)</td></tr>
          <tr><th>Detached panels, minimised windows</th><td>Listed</td><td>Left out</td></tr>
          <tr><th>Order</th><td>Desktops and OS windows by number; windows as in the taskbar</td><td>By name, by app</td></tr>
          <tr><th>Later</th><td>What runs without a window: the upload queue, a playing flow</td><td /></tr>
        </tbody>
      </table>
    </div>
  );
}
export const Columns = both(ColumnsIn);
