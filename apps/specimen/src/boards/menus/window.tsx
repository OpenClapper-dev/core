// One window as the board proposes it: the menus in the title bar, the bar below with only the tools that are ticked,
// panels that can be hidden. The title bar is rebuilt on `AppWindow`'s classes (it has no place for menus yet); the
// bar, the dock, the status bar and every control are the design system's. `Today` is the same app on today's frame.
import type { ComponentChildren, JSX } from "preact";
import { useState } from "preact/hooks";
import { OldFrame, AppIcon, AppWindow, Dock, Icon, LockControl, SavedMark, SearchInput, StatusBar, TextInput, Toolbar, ToolbarSpacer, cx, type DockLayout, type Slate } from "@openclapper/design";
import { APPS, newEntries, type AppMenu, type Ctx, type State } from "./apps";
import { DrillMenu, MenuBar, MenuSheet, type Entry, type Item, type TopMenu } from "./tree";

export interface WinOpts {
  app: string;
  /** Open from the start: a menu's id, then the items whose submenus are open. */
  open?: string[];
  /** The keyboard stands on this menu, as after Alt or F10. */
  focus?: string;
  /** One menu button in place of the row. */
  folded?: boolean;
  /** Panels that stand in a window of their own: shown, so ticked, but not in this window. */
  detached?: string[];
  /** Panels hidden from the start. */
  hide?: string[];
  /** The tools ticked from the start, in place of the app's own choice. */
  ticked?: string[];
  /** Where the panels are listed: a menu of their own, or View › Panels. */
  panels?: "menu" | "view";
  /** Where the lock and the saved state stand: at the end of the title bar, or in the bar below. */
  marks?: "title" | "bar";
  /** The title bar's slate with a file open: the file's plain one, or the app's striped one as today. */
  slate?: "file" | "app";
  /** Where Duplicate and the recycle bin are. */
  dup?: "file" | "edit";
  /** A menu whose entries are all off now: kept, or left out. */
  empty?: "keep" | "omit";
  /** The app's own menus: each named after what it acts on, or all in one named after the app. */
  own?: "object" | "app";
  state?: State;
  style?: JSX.CSSProperties;
}

const isItem = (e: Entry): e is Item => "id" in e;
/** Without separators at the ends or twice in a row. */
const tidy = (list: Entry[]): Entry[] => list.filter((e, i, all) => !("sep" in e) || (i > 0 && i < all.length - 1 && !("sep" in all[i - 1])));
const dead = (list: Entry[]): boolean => list.filter(isItem).every((i) => i.disabled || (i.sub ? dead(i.sub) : false));

/** A window's state and its menus as the options ask for them: shared by the window, the sheet of its menus and the phone's editor. */
function useWindow(o: WinOpts) {
  const app = APPS[o.app];
  const [s, setS] = useState<State>({ ...app.init, ...o.state }), [last, setLast] = useState("");
  const [ticked, setTicked] = useState(() => new Set(o.ticked ?? app.tools.filter((t) => t.on).map((t) => t.id)));
  const [hidden, setHidden] = useState(() => new Set(o.hide ?? [])), [layout, setLayout] = useState<DockLayout>(app.layout);
  const [editing, setEditing] = useState(true), [name, setName] = useState(app.file?.name ?? app.name);
  const c: Ctx = { s, set: (k, v) => setS((now) => ({ ...now, [k]: v })), did: setLast };
  const flip = <T,>(set: Set<T>, x: T) => { const next = new Set(set); if (!next.delete(x)) next.add(x); return next; };

  // View › Toolbar: every tool with its check mark, under the menu it comes from; a long list one step further in.
  const order = app.menus(c).map((m) => m.label), from = [...new Set(app.tools.map((t) => t.menu))].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const tick = (id: string): Item => { const t = app.tools.find((x) => x.id === id)!; return { id: `tool.${id}`, label: t.label, checked: ticked.has(id), run: () => setTicked((now) => flip(now, id)) }; };
  const always = [app.search && "The search", app.saved && "The saved state", app.lock && "The lock"].filter((x): x is string => !!x);
  const toolbar: Entry[] = [
    ...(app.tools.length > 10 ? from.map((m): Item => ({ id: `tools.${m}`, label: m, sub: app.tools.filter((t) => t.menu === m).map((t) => tick(t.id)) }))
      : from.flatMap((m): Entry[] => [{ heading: m }, ...app.tools.filter((t) => t.menu === m).map((t) => tick(t.id))])),
    ...(always.length ? [{ sep: true } as Entry, { heading: "Always there" } as Entry, ...always.map((label): Item => ({ id: `always.${label}`, label, checked: true, disabled: true }))] : []),
    { sep: true }, { id: "tools.reset", label: "Reset the toolbar", run: () => setTicked(new Set(app.tools.filter((t) => t.on).map((t) => t.id))) },
  ];
  const panelEntries: Entry[] = [
    ...app.panels.map((p): Item => ({ id: `panel.${p.id}`, label: p.title, checked: !hidden.has(p.id), run: () => setHidden((now) => flip(now, p.id)) })),
    { sep: true }, { id: "panels.reset", label: "Reset panels", run: () => { setLayout(app.layout); setHidden(new Set()); } },
  ];

  let menus: AppMenu[] = app.menus(c).map((m) => ({ ...m, entries: [...m.entries] }));
  const of = (id: string) => menus.find((m) => m.id === id);
  if (o.dup === "edit") {
    const moved = of("file")!.entries.filter((e) => isItem(e) && (e.id === "dup" || e.id === "bin"));
    of("file")!.entries = tidy(of("file")!.entries.filter((e) => !moved.includes(e)));
    of("edit")!.entries.push({ sep: true }, ...moved);
  }
  of("view")!.entries.push({ sep: true }, { id: "toolbar", label: "Toolbar", sub: toolbar }, ...(o.panels === "view" ? [{ id: "panels", label: "Panels", sub: panelEntries } satisfies Item] : []));
  const own = menus.filter((m) => m.own);
  if (o.own === "app" && own.length) menus = [...menus.filter((m) => !m.own && m.id !== "go"), { id: "own", label: app.name, entries: own.flatMap((m, i): Entry[] => [...(i ? [{ sep: true } as Entry] : []), { heading: m.label }, ...m.entries]) }, ...menus.filter((m) => m.id === "go")];
  if (o.empty === "omit") menus = menus.filter((m) => !dead(m.entries));
  const tops: TopMenu[] = [...menus, ...(o.panels === "view" ? [] : [{ id: "panels", label: "Panels", entries: panelEntries }])];

  return { app, c, s, tops, ticked, hidden, layout, setLayout, editing, setEditing, name, setName, last };
}

export function Win(o: WinOpts) {
  const { app, c, s, tops, ticked, hidden, layout, setLayout, editing, setEditing, name, setName, last } = useWindow(o), marks = o.marks ?? "title";
  const slate: Slate = app.file && o.slate !== "app" ? { kind: "file", glyph: app.file.glyph, color: app.color } : { kind: "app", glyph: app.glyph, color: app.color };
  const lock = app.lock && <LockControl what={app.lock} editing={editing} by={null} onEdit={() => setEditing(true)} onStop={() => setEditing(false)} />;
  const saved = app.saved && editing && <SavedMark state="saved" />;
  const search = app.search && <SearchInput size="sm" value={String(s.q ?? "")} placeholder={app.search} onChange={(q) => c.set("q", q)} style={{ width: 150 }} />;
  const drawn = (end: boolean) => app.tools.filter((t) => ticked.has(t.id) && !!t.end === end).map((t) => (
    <span key={t.id} className="mn-tool">{t.id === "new" ? <MenuBar folded as="primary" button={<><Icon name="plus" />New<Icon name="chevron-down" /></>} menus={[]} flat={newEntries(c, !!s.newFlat)} /> : t.draw(c)}</span>
  ));
  const left = drawn(false), right = drawn(true), inBar = marks === "bar" && (lock || saved);
  const bar = left.length > 0 || right.length > 0 || !!search || !!inBar;
  const panels = app.panels.filter((p) => !hidden.has(p.id) && !o.detached?.includes(p.id)).map((p) => ({ id: p.id, title: p.title, icon: p.icon, slim: p.slim, body: p.body(c) }));
  return (
    <section className={cx("oc-window", "is-focused", "mn-win")} style={o.style} aria-label={name}>
      <header className="oc-window__bar mn-bar">
        <AppIcon {...slate} size={16} />
        {s.renaming
          ? <TextInput size="sm" className="mn-rename" value={name} required aria-label="Name" autoFocus onCommit={(to) => { setName(to); c.set("renaming", false); }} onBlur={() => c.set("renaming", false)} />
          : <span className="mn-name" title={name}>{name}</span>}
        <MenuBar menus={tops} folded={o.folded} open={o.open} focus={o.focus} />
        <span className="mn-grow" />
        {marks === "title" && <span className="mn-marks" onPointerDown={(e) => e.stopPropagation()}>{saved}{lock}</span>}
        <span className="oc-window__controls">
          <button type="button" className="oc-window__ctl" aria-label="Minimise"><Icon name="minus" size={12} /></button>
          <button type="button" className="oc-window__ctl" aria-label="Maximise"><Icon name="maximize" size={12} /></button>
          <button type="button" className="oc-window__ctl oc-window__ctl--close" aria-label="Close"><Icon name="close" size={12} /></button>
        </span>
      </header>
      <div className="oc-window__content"><div className="oc-app">
        {bar && <Toolbar className="mn-tools">{marks === "bar" && lock}{marks === "bar" && saved}{left}{search}<ToolbarSpacer />{right}</Toolbar>}
        <Dock panels={panels} layout={layout} onLayoutChange={setLayout} zoneSizes={app.zoneSizes}><div className="oc-app__main">{app.middle(c)}</div></Dock>
        <StatusBar>{app.status(c)}{last && <span className="mn-last">Chosen: {last}</span>}</StatusBar>
      </div></div>
    </section>
  );
}

/** Every menu of a window laid open, to read what each holds. */
export const sheet = (o: WinOpts) => () => { const w = useWindow(o); return <MenuSheet menus={w.tops} />; };

/** A frame's component for a window that fills it. */
export const win = (o: WinOpts) => () => <div className="mn-page"><Win {...o} /></div>;

/** The same app on today's frame: two slates and two names, the bar's fixed places, and ⋯ at the end. */
export function Today({ app: id }: { app: string }) {
  const app = APPS[id], [s, setS] = useState<State>(app.init), [layout, setLayout] = useState<DockLayout>(app.layout), [editing, setEditing] = useState(true);
  const c: Ctx = { s, set: (k, v) => setS((now) => ({ ...now, [k]: v })), did: () => {} };
  const tools = (end: boolean): ComponentChildren => app.tools.filter((t) => t.on && !!t.end === end && t.id !== "new").map((t) => <span key={t.id} className="mn-tool">{t.draw(c)}</span>);
  return (
    <div className="mn-page">
      <AppWindow title={app.file?.name ?? app.name} icon={<AppIcon kind="app" glyph={app.glyph} color={app.color} size={16} />} focused resizable={false} onMinimize={() => {}} onMaximize={() => {}} onClose={() => {}} style={{ inset: 0, width: "auto", height: "auto" }}>
        <OldFrame slate={app.file ? { kind: "file", glyph: app.file.glyph, color: app.color } : { kind: "app", glyph: app.glyph, color: app.color }} name={app.file?.name ?? app.name} onRename={app.file ? () => {} : undefined}
          lock={app.lock && <LockControl what={app.lock} editing={editing} by={null} onEdit={() => setEditing(true)} onStop={() => setEditing(false)} />} saved={app.saved && <SavedMark state="saved" />}
          tools={<>{tools(false)}{app.search && <SearchInput size="sm" value="" placeholder={app.search} style={{ width: 150 }} />}</>} views={tools(true)}
          menu={[{ id: "copy", label: "Duplicate", icon: "copy", run: () => {} }, { separator: true }, { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, run: () => {} }]}
          dock={{ layout, onLayoutChange: setLayout, onReset: () => setLayout(app.layout), zoneSizes: app.zoneSizes, panels: app.panels.map((p) => ({ id: p.id, title: p.title, icon: p.icon, slim: p.slim, body: p.body(c) })) }}
          status={app.status(c)}>
          {app.middle(c)}
        </OldFrame>
      </AppWindow>
    </div>
  );
}

/**
 * An editor inside the phone app (`hosted`): no window, so no title bar. The bar starts with the one menu button, and
 * its menu goes one step in at a time, since nothing can open beside it on a screen this narrow. No keys are shown.
 */
export function Hosted(o: WinOpts & { menuOpen?: string[] }) {
  const { app, c, tops, ticked, hidden, layout, setLayout } = useWindow(o);
  const small = (end: boolean) => app.tools.filter((t) => ticked.has(t.id) && !!t.end === end).map((t) => <span key={t.id} className="mn-tool">{t.draw(c)}</span>);
  return (
    <div className="mn-host"><OldFrame hosted slate={{ kind: "file", glyph: app.glyph, color: app.color }} name={app.name}
      tools={<><DrillMenu menus={tops} open={o.menuOpen} />{app.saved && <SavedMark state="saved" />}{small(false)}</>} views={small(true)}
      dock={{ sheets: "below", layout, onLayoutChange: setLayout, onReset: () => setLayout(app.layout), panels: app.panels.filter((p) => !hidden.has(p.id)).map((p) => ({ id: p.id, title: p.title, icon: p.icon, slim: p.slim, body: p.body(c) })) }}
      status={app.status(c)}>
      {app.middle(c)}
    </OldFrame></div>
  );
}
