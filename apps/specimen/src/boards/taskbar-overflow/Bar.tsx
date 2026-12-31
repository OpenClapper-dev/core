// The taskbar with more windows than room (#735). The design system's `Taskbar` has no such rule yet, so the bar is
// rebuilt here on its classes (`oc-taskbar`, `oc-task`): the same look, and between the pins and the right-hand group
// the window buttons follow the rule of `fit`. Every frame has its own windows: click one, close it, sort them, open
// the list behind "»". Nothing is kept.
import "./taskbar-overflow.css";
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { cx, DragCard, DragLabel, EnvMarker, Icon, moved, useSort, type IconName } from "@openclapper/design";
import { G, Slate, type GlyphName } from "./glyphs";

export interface Win { id: string; title: string; app: string; glyph: GlyphName; color: number; kind: "app" | "file"; min?: boolean; seq: number }
type Look = Omit<Win, "id" | "seq">;
const file = (title: string, app: string, glyph: GlyphName, color: number): Look => ({ title, app, glyph, color, kind: "file" });
const app = (title: string, name: string, glyph: GlyphName, color: number): Look => ({ title, app: name, glyph, color, kind: "app" });

/** Thirty windows of the seed "Ruinenlust", the first seven as in the owner's screenshot. */
const LOOKS: Look[] = [
  file("First cut", "Timeline", "tracks", 6), file("Pan from top front to back", "Flows", "keyframes", 3), file("The lot, from above", "Photo", "image", 4),
  file("Orange car", "Script", "car", 14), app("Devices", "Devices", "mobile", 9), app("Camera layouts", "Camera layouts", "camera-layout", 10), app("Files · Ruinenlust", "Files", "folder", 5),
  file("12A · Courtyard, wide", "Shot", "slate", 1), file("12B · Over the shoulder", "Shot", "slate", 1), file("Courtyard", "Set", "home", 2), file("Ruin, north wing", "Location", "location", 3),
  file("Blocking, courtyard", "Sketch", "brush", 7), file("Mood: dusk", "Board", "board", 13), file("Ruinenlust, draft 3", "Script", "script", 14), file("Day 2", "Shot list", "list", 11),
  file("12 · EXT. COURTYARD", "Script", "scene", 14), file("Mara", "Script", "character", 14), app("Optics presets", "Optics presets", "lens", 8), file("Gate, backlit", "Photo", "image", 4),
  file("Teaser", "Timeline", "tracks", 6), file("Title card", "Compositions", "composition", 7), app("Files · Rooftops", "Files", "folder", 5), file("Mara's coat", "Script", "shirt", 14),
  file("13 · The gate closes", "Shot", "slate", 1), file("14 · Stairs, handheld", "Shot", "slate", 1), file("Harbour at night", "Location", "location", 3), file("Storyboard, act 1", "Board", "board", 13),
  file("Fog pass", "Flows", "keyframes", 3), file("15 · Window, rack focus", "Shot", "slate", 1), app("Recycle bin", "Recycle bin", "trash", 12),
];
export const windows = (n: number): Win[] => Array.from({ length: n }, (_, i) => ({ ...LOOKS[i % LOOKS.length], id: `w${i}`, seq: i, min: i % 9 === 5 }));

interface Pin { id: string; title: string; glyph: GlyphName; color: number; kind: "app" | "file" }
const APP_PINS: Pin[] = [{ id: "files", title: "Files", glyph: "folder", color: 5, kind: "app" }, { id: "settings", title: "Settings", glyph: "settings", color: 0, kind: "app" }, { id: "script", title: "Script", glyph: "script", color: 14, kind: "app" }];
const FILE_PINS: Pin[] = [
  { id: "day1", title: "Day 1", glyph: "list", color: 11, kind: "file" }, { id: "court", title: "Courtyard", glyph: "home", color: 2, kind: "file" }, { id: "roof", title: "Rooftops", glyph: "collection", color: 4, kind: "file" },
  { id: "master", title: "Master timeline", glyph: "tracks", color: 6, kind: "file" }, { id: "mood", title: "Mood: dusk", glyph: "board", color: 13, kind: "file" },
];

/** What is to be decided, as switches. `RULE` is what the board recommends. */
export interface Rule {
  /** Which windows go into the list first: the least recently used, those opened first, or those at the bar's end. */
  order: "lru" | "oldest" | "end";
  /** The active window is never in the list (it takes the last place in the bar). */
  keepActive: boolean;
  /** Among icons the active window keeps its name. */
  activeName: boolean;
  /** The narrowest a button with a name gets, in px; below it every button is an icon. */
  min: number;
  /** Windows of one app: each for itself, under headings in the list, or as one button in the bar. */
  group: "none" | "list" | "bar";
  /** Pinned apps and files stay whatever comes, or go into the list last, when not even the active window has room. */
  pins: "stay" | "fold";
  more: "end" | "start";
  count: "corner" | "text" | "none";
}
export const RULE: Rule = { order: "lru", keepActive: true, activeName: false, min: 88, group: "none", pins: "fold", more: "end", count: "corner" };

const ICON = 32, GAP = 2, PAD = 4, NAMED = 140;
const room = (k: number, w: number) => k * w + Math.max(0, k - 1) * GAP;

/**
 * The rule: with names while every button gets `min` px; then icons; then as many icons as fit beside "»".
 * `avail` is the room along the bar between the pins and the right-hand group. A bar at the side has no names.
 */
export function fit(avail: number, n: number, rule: Rule, upright: boolean): { named: boolean; shown: number; activeNamed: boolean } {
  if (!upright && room(n, rule.min) <= avail) return { named: true, shown: n, activeNamed: false };
  const more = rule.count === "text" && !upright ? 52 : ICON;
  for (const extra of !upright && rule.activeName ? [NAMED - ICON, 0] : [0]) {
    if (room(n, ICON) + extra <= avail) return { named: false, shown: n, activeNamed: extra > 0 };
    const shown = Math.floor((avail - extra - more) / (ICON + GAP));
    if (shown >= 1 || extra === 0) return { named: false, shown: Math.max(0, shown), activeNamed: extra > 0 };
  }
  return { named: false, shown: 0, activeNamed: false };
}

/** The `k` of them that stay in the bar, in the bar's order. */
function pick<T extends { id: string; seq: number }>(all: T[], k: number, rule: Rule, active: string | null, used: Record<string, number>): T[] {
  if (k >= all.length) return all;
  let keep = rule.order === "end" ? all.slice(0, k) : [...all].sort((a, b) => (rule.order === "oldest" ? b.seq - a.seq : (used[b.id] ?? 0) - (used[a.id] ?? 0))).slice(0, k);
  const a = all.find((w) => w.id === active);
  if (rule.keepActive && k > 0 && a && !keep.includes(a)) keep = [...keep.slice(0, k - 1), a];
  return all.filter((w) => keep.includes(w));
}

/** A frame's own windows: which is active, when each was last used, and what one does with them. */
export function useWindows(n: number, active = 0, recent: number[] = []) {
  const [wins, setWins] = useState(() => windows(n)), made = useRef(n), tick = useRef(1000);
  const [act, setAct] = useState<string | null>(`w${active}`);
  // Last used: the later a window was opened the more recently, unless the frame says otherwise.
  const [used, setUsed] = useState<Record<string, number>>(() => ({ ...Object.fromEntries(windows(n).map((w, i) => [w.id, i])), ...Object.fromEntries(recent.map((i, at) => [`w${i}`, 900 - at])), [`w${active}`]: 999 }));
  const activate = (id: string) => { setAct(id); setUsed((u) => ({ ...u, [id]: ++tick.current })); setWins((l) => l.map((w) => (w.id === id ? { ...w, min: false } : w))); };
  return {
    wins, active: act, used, activate,
    close: (id: string) => { setWins((l) => l.filter((w) => w.id !== id)); if (id === act) setAct(null); },
    add: () => { const i = made.current++, w = { ...windows(i + 1)[i], min: false }; setWins((l) => [...l, w]); activate(w.id); },
    remove: () => setWins((l) => l.slice(0, -1)),
    /** Put one window where another is. */
    move: (id: string, to: string) => setWins((l) => moved(l, l.findIndex((w) => w.id === id), l.findIndex((w) => w.id === to))),
  };
}
export type Windows = ReturnType<typeof useWindows>;

/** States a frame shows without a pointer: what is pointed at, pressed or has the focus, and a drag on its way. */
export interface Force {
  more?: "hover" | "pressed" | "focus";
  /** A row of the list, counted from 0. */
  row?: { i: number; state: "hover" | "close" | "focus" | "rest" };
  /** A window's button with its name shown, as the pointer resting on it shows it. */
  tip?: number;
  task?: { i: number; state: "hover" | "pressed" | "focus" | "lifted" };
  /** A drag: the card this far from the bar's left and above its foot, and what a drop would do (null: not here). `says: undefined` leaves the label out. */
  ghost?: { x: number; y: number; card: { glyph: GlyphName; color: number; name: string }; says?: string | null };
  /** The line where a dragged file would be pinned, before that pinned file. */
  pinAt?: number;
}

const windowsOf = (n: number) => `${n} more ${n === 1 ? "window" : "windows"}`;

interface ListProps { rows: Win[]; pins: Pin[]; heading: string; active: string | null; grouped: boolean; force?: Force; start?: number; onPick: (id: string) => void; onClose: (id: string) => void; onDone: () => void }
/** The list behind "»": a row per window, in the bar's order; Enter goes there, Del or a middle click closes it. */
function MoreList({ rows, pins, heading, active, grouped, force, start = 0, onPick, onClose, onDone }: ListProps) {
  const box = useRef<HTMLDivElement>(null), [cursor, setCursor] = useState(start);
  const at = Math.min(cursor, rows.length - 1), typed = useRef({ text: "", at: 0 });
  useEffect(() => { if (!force) box.current?.focus(); }, []);
  // Kept inside the window it is in: beside a bar at the side it would run out at the top.
  useLayoutEffect(() => {
    const el = box.current!, view = el.ownerDocument.defaultView!, r = el.getBoundingClientRect(), EDGE = 4;
    const dx = r.left < EDGE ? EDGE - r.left : r.right > view.innerWidth - EDGE ? view.innerWidth - EDGE - r.right : 0, dy = r.top < EDGE ? EDGE - r.top : 0;
    if (dx || dy) el.style.translate = `${dx}px ${dy}px`;
  }, []);
  useEffect(() => { box.current?.querySelector(".is-cursor")?.scrollIntoView({ block: "nearest" }); }, [at]);
  const keys = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    const go = (i: number) => { e.preventDefault(); setCursor(Math.max(0, Math.min(rows.length - 1, i))); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(rows.length - 1);
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (rows[at]) onPick(rows[at].id); }
    else if (e.key === "Delete") { e.preventDefault(); if (rows[at]) onClose(rows[at].id); }
    else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); onDone(); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Typing goes to the next window whose name starts so.
      const t = typed.current, now = Date.now();
      t.text = now - t.at < 700 ? t.text + e.key.toLowerCase() : e.key.toLowerCase(); t.at = now;
      const hit = [...rows.keys()].find((i) => rows[(at + i + (t.text.length > 1 ? 0 : 1)) % rows.length].title.toLowerCase().startsWith(t.text));
      if (hit != null) setCursor((at + hit + (t.text.length > 1 ? 0 : 1)) % rows.length);
    }
  };
  const forced = (i: number) => (force?.row?.i === i ? force.row.state : null);
  return (
    <div ref={box} className="oc-menu tb-list" role="listbox" tabIndex={0} aria-label={heading} aria-activedescendant={rows[at] ? `tb-${rows[at].id}` : undefined} onKeyDown={keys}>
      <div className="oc-menu__heading">{heading}</div>
      <div className="tb-list__rows">
        {rows.map((w, i) => (
          <div key={w.id}>
            {grouped && rows[i - 1]?.app !== w.app && <div className="oc-menu__heading tb-list__app">{w.app}</div>}
            <div id={`tb-${w.id}`} role="option" aria-selected={w.id === active} title={w.title}
              className={cx("tb-row", i === at && !force && "is-cursor", w.id === active && "is-active", forced(i) === "hover" && "is-hover", forced(i) === "close" && "is-hover", forced(i) === "focus" && "is-cursor", forced(i) === "rest" && "is-rest")}
              onPointerMove={() => setCursor(i)} onClick={() => onPick(w.id)} onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(w.id); } }}>
              <Slate kind={w.kind} glyph={w.glyph} color={w.color} size={20} />
              <span className="tb-row__name">{w.title}</span>
              {(w.min || (!grouped && w.app !== w.title)) && <span className="tb-row__app">{grouped || w.app === w.title ? "Minimised" : w.min ? `${w.app} · minimised` : w.app}</span>}
              <button type="button" tabIndex={-1} className={cx("tb-row__x", forced(i) === "close" && "is-hover")} aria-label={`Close ${w.title}`} title="Close" onClick={(e) => { e.stopPropagation(); onClose(w.id); }}><Icon name="close" size={12} /></button>
            </div>
          </div>
        ))}
      </div>
      {pins.length > 0 && <>
        {rows.length > 0 && <div className="oc-menu__sep" />}
        <div className="oc-menu__heading">Pinned</div>
        {pins.map((p) => <div key={p.id} role="option" aria-selected={false} className="tb-row" onClick={onDone}><span className="oc-task__link"><Slate kind={p.kind} glyph={p.glyph} color={p.color} size={20} />{p.kind === "file" && <span className="oc-task__cue"><Icon name="shortcut" size={8} stroke={3} /></span>}</span><span className="tb-row__name">{p.title}</span></div>)}
      </>}
    </div>
  );
}

export interface BarProps {
  state: Windows;
  rule?: Partial<Rule>;
  edge?: "bottom" | "left";
  /** The bar of an extra OS window: its name and Search, without project, theme, account and clock. */
  extra?: boolean;
  /** How many files are pinned (of five). */
  files?: number;
  /** The list stands open. */
  open?: boolean;
  force?: Force;
  /** The glyph of the project's button. */
  project?: GlyphName;
}

/** The taskbar on the design system's classes, with the rule for more windows than room. */
export function Bar({ state, rule: r, edge = "bottom", extra, files = 2, open: startOpen, force, project = "slate" }: BarProps) {
  const rule = { ...RULE, ...r }, upright = edge === "left";
  const { wins, active } = state, root = useRef<HTMLDivElement>(null);
  // The room the windows have, and how many pins were in the list when it was measured: the two belong together.
  const tasks = useRef<HTMLDivElement>(null), [seen, setSeen] = useState<{ avail: number; folded: number } | null>(null), avail = seen?.avail ?? null;
  const [open, setOpen] = useState<string | null>(startOpen ? "more" : null);
  const allPins = [...APP_PINS, ...FILE_PINS.slice(0, files)];

  // A unit is what gets a button: a window, or with `group: "bar"` the windows of one app.
  const units = rule.group === "bar" ? [...new Set(wins.map((w) => w.app))].map((a) => wins.filter((w) => w.app === a)) : wins.map((w) => [w]);
  const idOf = (u: Win[]) => (u.length > 1 ? `app:${u[0].app}` : u[0].id), holds = (u: Win[]) => u.some((w) => w.id === active);
  const need = wins.length ? ICON + (units.length > 1 ? GAP + ICON : 0) : 0;
  // Pins go into the list from the end, files before apps, once not even the active window and "»" have room.
  const [folded, setFolded] = useState(0), foldedNow = useRef(0);
  foldedNow.current = folded;
  const total = seen ? seen.avail + (allPins.length - seen.folded) * (ICON + GAP) : null;
  const folds = (slack: number) => (rule.pins === "fold" && total != null ? Math.max(0, Math.min(allPins.length, Math.ceil((need + allPins.length * (ICON + GAP) - total + slack) / (ICON + GAP)))) : 0);
  // They come back only once there is a little more room than they need: a separator that goes with them must not bring them back.
  const fold = folds(0) > folded ? folds(0) : Math.min(folded, folds(24));
  useLayoutEffect(() => { if (fold !== folded) setFolded(fold); });
  const pins = allPins.slice(0, allPins.length - folded), gone = allPins.slice(allPins.length - folded);

  // Measured against where the right-hand group belongs, so that it is right (and below zero) also while the bar runs over.
  const read = () => {
    const el = tasks.current, bar = root.current, sys = bar?.querySelector(".oc-taskbar__group--system");
    if (!el || !bar || !sys) return;
    const b = bar.getBoundingClientRect(), t = el.getBoundingClientRect(), g = sys.getBoundingClientRect();
    const now = Math.floor(upright ? b.bottom - PAD - g.height - GAP - t.top : b.right - PAD - g.width - GAP - t.left);
    setSeen((was) => (was && was.avail === now && was.folded === foldedNow.current ? was : { avail: now, folded: foldedNow.current }));
  };
  useLayoutEffect(() => {
    const sized = new (root.current!.ownerDocument.defaultView!.ResizeObserver)(read);
    sized.observe(root.current!);
    sized.observe(root.current!.querySelector(".oc-taskbar__group--system")!);
    return () => sized.disconnect();
  }, [upright]);
  useLayoutEffect(read, [upright, folded, files, extra]);

  const grouped = units.some((u) => u.length > 1);
  const f = avail == null ? null : fit(avail, units.length, grouped ? { ...rule, min: Infinity } : rule, upright);
  const asUnit = units.map((u) => ({ id: idOf(u), seq: Math.max(...u.map((w) => w.seq)), u }));
  const unitUsed = Object.fromEntries(asUnit.map((x) => [x.id, Math.max(...x.u.map((w) => state.used[w.id] ?? 0))]));
  const shown = f ? pick(asUnit, f.shown, rule, asUnit.find((x) => holds(x.u))?.id ?? null, unitUsed) : [];
  const hidden = asUnit.filter((x) => !shown.includes(x)).flatMap((x) => x.u);
  const sort = useSort(upright ? "y" : "x", (from, to) => { const a = shown[from]?.u[0], g = shown[to]?.u, b = g?.[to > from ? g.length - 1 : 0]; if (a && b) state.move(a.id, b.id); });

  // A click beside the list closes it.
  useEffect(() => {
    if (!open) return undefined;
    const doc = root.current!.ownerDocument, away = (e: PointerEvent) => { if (!(e.target as Element).closest(".tb-more")) setOpen(null); };
    doc.addEventListener("pointerdown", away, true);
    return () => doc.removeEventListener("pointerdown", away, true);
  }, [open]);
  const done = (id: string) => { setOpen(null); root.current?.querySelector<HTMLElement>(`[data-more="${id}"]`)?.focus(); };
  const pickWin = (id: string) => { state.activate(id); setOpen(null); };
  const list = (id: string, rows: Win[], heading: string, withPins: boolean) => open === id && (rows.length > 0 || (withPins && gone.length > 0)) && (
    <MoreList rows={rows} pins={withPins ? gone : []} heading={heading} active={active} grouped={rule.group === "list"} force={force} onPick={pickWin} onClose={state.close} onDone={() => done(id)} />
  );

  const forcedTask = (i: number) => (force?.task?.i === i ? force.task.state : null);
  const moreHolds = hidden.some((w) => w.id === active), n = hidden.length + gone.length;
  const more = f && n > 0 && (
    <span className="tb-more" key="more">
      <button type="button" data-more="more" aria-haspopup="listbox" aria-expanded={open === "more"} aria-label={hidden.length ? windowsOf(hidden.length) : "Pinned"} title={hidden.length ? windowsOf(hidden.length) : "Pinned"}
        className={cx("oc-task", rule.count !== "text" && "oc-task--icon", (open === "more" || moreHolds) && "is-active", force?.more && `is-${force.more}`)}
        onClick={() => setOpen(open === "more" ? null : "more")} onKeyDown={(e) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setOpen("more"); } }}>
        <G name={upright ? "more-y" : "more-x"} />
        {rule.count === "text" && <span className="oc-task__label">{n}</span>}
        {rule.count === "corner" && <span className="oc-task__count">{n}</span>}
      </button>
      {list("more", hidden, hidden.length ? windowsOf(hidden.length) : "Pinned", true)}
    </span>
  );
  const button = (x: (typeof asUnit)[number], i: number) => {
    const w = x.u[0], many = x.u.length > 1, on = holds(x.u), named = !upright && (f!.named || (f!.activeNamed && on)) && !many;
    const st = forcedTask(i), title = many ? `${w.app} · ${x.u.length} windows` : w.title;
    const b = (
      <button key={x.id} type="button" data-task-id={x.id} data-more={x.id} title={title} aria-pressed={on} data-sort="task" style={sort.style(i)} onPointerDown={sort.start(i)} onKeyDown={sort.keys(i)}
        className={cx("oc-task", !named && "oc-task--icon", on ? "is-active" : x.u.every((v) => v.min) ? "is-minimized" : "is-running", st && `is-${st}`, st === "lifted" && "oc-task--lifted", open === x.id && "is-active")}
        onClick={() => (many ? setOpen(open === x.id ? null : x.id) : state.activate(w.id))} onAuxClick={(e) => { if (e.button === 1 && !many) { e.preventDefault(); state.close(w.id); } }}>
        <Slate kind={many ? "app" : w.kind} glyph={w.glyph} color={w.color} size={20} />
        {named && <span className="oc-task__label">{w.title}</span>}
        {many && <span className="oc-task__count">{x.u.length}</span>}
        {force?.tip === i && <span className="tb-tip">{title}</span>}
      </button>
    );
    return many ? <span className="tb-more" key={x.id}>{b}{list(x.id, x.u, `${w.app} · ${x.u.length} windows`, false)}</span> : b;
  };
  const sys = (icon: IconName, label: string, text?: ComponentChildren) => <button type="button" className={cx("oc-task", !text && "oc-task--icon")} title={label} aria-label={label}><Icon name={icon} />{text && <span className="oc-task__label">{text}</span>}</button>;
  const apps = pins.filter((p) => p.kind === "app"), links = pins.filter((p) => p.kind === "file");
  return (
    <div ref={root} role="toolbar" aria-label="Taskbar" aria-orientation={upright ? "vertical" : "horizontal"} className={cx("oc-taskbar", `oc-taskbar--${edge}`, "tb-bar")}>
      <button type="button" className="oc-task oc-task--icon" aria-label="Launcher"><Icon name="grid" /></button>
      {sys("task-view", "Task view")}
      <span className="oc-taskbar__sep" />
      {pins.length > 0 && <>
        <div className="oc-taskbar__group tb-pins">
          {apps.map((p) => <button key={p.id} type="button" className="oc-task oc-task--icon" title={p.title}><Slate kind="app" glyph={p.glyph} color={p.color} size={20} /></button>)}
          {apps.length > 0 && links.length > 0 && <span className="oc-taskbar__sep" />}
          {links.map((p, i) => <button key={p.id} type="button" className={cx("oc-task", "oc-task--icon", force?.pinAt === i && "is-drop-before")} title={p.title}><span className="oc-task__link"><Slate kind="file" glyph={p.glyph} color={p.color} size={20} /><span className="oc-task__cue"><Icon name="shortcut" size={8} stroke={3} /></span></span></button>)}
        </div>
        <span className="oc-taskbar__sep" />
      </>}
      <div ref={tasks} className={cx("tb-tasks", f?.named && "is-named")} style={{ "--tb-min": `${rule.min}px` }}>
        {rule.more === "start" && more}
        {f && shown.map(button)}
        {rule.more === "end" && more}
        {sort.ghost((i) => <span className={cx("oc-task", "oc-task--lifted", !f?.named && "oc-task--icon")}><Slate kind={shown[i].u[0].kind} glyph={shown[i].u[0].glyph} color={shown[i].u[0].color} size={20} />{f?.named && <span className="oc-task__label">{shown[i].u[0].title}</span>}</span>)}
      </div>
      <div className="oc-taskbar__group oc-taskbar__group--system">
        {extra ? <>{sys("window", "OS window 2: closing it sends its windows to the main window", upright ? undefined : "OS window 2")}{sys("search", "Search")}</> : <>
          {!upright && <EnvMarker env="development" />}
          {sys("external", "OS windows")}
          <button type="button" className={cx("oc-task", upright && "oc-task--icon")} title="Switch project · Ruinenlust"><G name={project} />{!upright && <span className="oc-task__label">Ruinenlust</span>}</button>
          {sys("search", "Search")}{sys("sun", "Sun")}{sys("user", "Account")}
          <span className="oc-taskbar__clock">14:32</span>
        </>}
      </div>
      {force?.ghost && <div className="tb-ghost" style={{ left: force.ghost.x, bottom: force.ghost.y }}>
        <DragCard icon={<Slate kind="file" glyph={force.ghost.card.glyph} color={force.ghost.card.color} size={20} />} name={force.ghost.card.name} />
        {force.ghost.says !== undefined && <DragLabel says={force.ghost.says} />}
      </div>}
    </div>
  );
}
