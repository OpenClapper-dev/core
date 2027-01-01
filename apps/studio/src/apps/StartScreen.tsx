import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { BAR_GAP, Button, Chip, commandsOf, type Command, type CommandMenu, EmptyState, FileBrowser, Spinner } from "@openclapper/design";
import { changedLast, START_FILES } from "@openclapper/model";
import { day, useBrowser, useRemembered, type BrowserScope } from "../browser";
import { FileInspector } from "../FileInspector";
import { copyOutEntry } from "../CopyToProject";
import { count } from "../count";
import type { FileRec, Root } from "../api";
import { kindOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { useBar } from "../Frame";
import { contextMenu, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { Lanes, LANES_DEFAULT, NoLanes, type LanesLayout } from "../Lanes";
import { usePanels } from "../panels";
import { usePlaceName } from "../projects";
import { keyFor } from "../shortcuts";
import * as wm from "../wm/wm";
import { appFor, appSlate, launch } from "./registry";
import { placeRoot } from "../place";

const changed = (f: FileRec) => f.updated_at ?? f.created_at;

/**
 * What a per-file app shows when it is opened without a file (#426, #573), as a desktop program's start screen: the
 * project's files of its type that were changed last, New, and the way to all of them in Files. It is the file browser,
 * so a file is selected, looked at, named, changed and deleted as in Files. A double click or Enter turns this window
 * into that file's window; one that is open elsewhere comes to the front instead. A search looks through every file of
 * the type.
 */
export function StartScreen({ winId, projectId, type, also = [], setTitle, setRoute, canCreate = true, adds = [], children, listed, every, more }: {
  winId: string; projectId: string; type: string; setTitle: (t: string) => void; setRoute: (r: string) => void;
  /** Other types the app opens and lists here too (the templates in Compositions). */
  also?: readonly string[];
  canCreate?: boolean;
  /** What the app adds to the File menu, a button beside New each (the master timeline in Timeline). */
  adds?: Command[];
  /** What an entry of it needs on the page (the field a file is chosen with). */
  children?: ComponentChildren;
  /** Another list than the files changed last: every file of the type in groups of the app's own, with its own line on a card (Shot list: coming and past days). */
  listed?: Required<Pick<BrowserScope, "parts" | "meta">> & Pick<BrowserScope, "said" | "visible">;
  /**
   * Every file of the type at once, by name and in groups, in place of those changed last: an app whose files are one list one
   * looks through (Team). `name` is what the app calls them together.
   */
  every?: {
    name: string;
    /** Those of them that are listed now, and their number in words. */
    only: (all: FileRec[]) => FileRec[]; counts?: ComponentChildren;
    /** The property they are grouped by, and stand in lanes by, until another is picked. */
    group?: string;
    visible?: readonly string[]; meta: (f: FileRec) => string;
    /** Beside the search; over the list; in place of an empty one. `reset`: shows everybody again. */
    tools?: ComponentChildren; notice?: ComponentChildren; none: { title: string; says: string }; reset: () => void;
    /** A new one was made. */
    made?: (f: FileRec) => void;
  };
  /** What the app adds to the menu of one file. */
  more?: (f: FileRec) => MenuEntry[];
}) {
  const root: Root = placeRoot(projectId), kind = kindOf(type), app = appFor(type)?.id ?? "", plural = kind.plural.toLowerCase();
  const project = usePlaceName(projectId);
  const [panels, setPanels, resetPanels] = usePanels(app, { right: { tabs: ["info"] } }, "start");
  const [busy, setBusy] = useState(false);
  const { files } = store.useRoot(root);
  const mine = changedLast((files ?? []).filter((f) => (f.type === type || also.includes(f.type)) && !f.internal_of));
  const open = (f: FileRec) => { wm.setResource(winId, { type: f.type, id: f.id }); };
  const [lanes, setLanes] = useRemembered<LanesLayout>(`start-${type}.lanes`, { ...LANES_DEFAULT, hideEmpty: true });
  const b = useBrowser({
    root, keep: `start-${type}`, columns: `start-${type}`, offer: [type, ...also], folder: null, ordered: !every, own: (narrowed) => (every ? every.only(mine) : narrowed || listed ? mine : mine.slice(0, START_FILES)),
    first: every ? { view: "list", group: every.group } : { view: "cards" }, laneBy: lanes.by ?? every?.group, meta: every?.meta ?? ((f) => day(changed(f))), ...listed, ...(every?.visible ? { visible: every.visible } : {}), onOpen: open,
  });
  const bar = useBar(`${app}-start`, ["browse", BAR_GAP, "view", ...adds.map((c) => c.id), ...[...also, type].map((t) => `new-${t}`)]);
  useEffect(() => { setTitle(every?.name ?? (also.length ? kind.plural : kind.label)); setRoute(""); }, [type]);
  const { chosen } = b;
  const create = async (type: string) => {
    setBusy(true);
    b.setQ("");
    const f = await b.naming.make(root, type);
    if (f) { b.selectOnly(f.id); ops.landed(f); every?.made?.(f); }
    setBusy(false);
  };
  const remove = (list: FileRec[]) => { void ops.binFiles(root, list); b.clear(); };
  const group = (f: FileRec) => (b.sel.includes(f.id) ? chosen : [f]);
  const menu = (f: FileRec, e: MouseEvent) => {
    if (!b.sel.includes(f.id)) b.selectOnly(f.id);
    const list = group(f), one = list.length === 1;
    contextMenu(e, [
      one && { id: "open", label: "Open", icon: "external", kbd: keyFor("start", "open"), run: () => open(f) },
      one && { id: "window", label: "Open in a new window", icon: "window", run: () => ops.openFile(f, b.map) },
      one && { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("start", "rename"), run: () => b.naming.rename(f) },
      one && { id: "copy", label: "Duplicate", icon: "copy", run: () => void ops.duplicateFile(f) },
      ...(one && more ? more(f) : []),
      one && copyOutEntry(f),
      one && { separator: true },
      { id: "move", label: "Move to…", icon: "folder", run: () => ops.moveFilesTo(root, b.all, list, project) },
      { separator: true },
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("start", "remove"), run: () => remove(list) },
    ]);
  };
  const step = (d: 1 | -1) => () => { const i = b.cur ? b.ids.indexOf(b.cur) : d > 0 ? -1 : b.ids.length; if (b.ids.length) b.selectOnly(b.ids[Math.min(b.ids.length - 1, Math.max(0, i + d))]); };
  useKeys(bind("start", {
    search: () => b.search.current?.querySelector("input")?.focus(),
    down: step(1), up: step(-1),
    open: () => { if (chosen.length === 1) open(chosen[0]); else return false; },
    rename: () => { if (chosen.length === 1) b.naming.rename(chosen[0]); else return false; },
    remove: () => { if (chosen.length) remove(chosen); else return false; },
    all: () => b.setSel(b.ids),
    clear: () => { if (b.sel.length || b.cur) b.clear(); else return false; },
  }));
  if (!files) return <div className="oc-app st-center"><Spinner /></div>;
  const news: Command[] = !canCreate ? [] : [...also, type].map((t) => { const label = `New ${kindOf(t).label.toLowerCase()}`; return { id: `new-${t}`, label, icon: "plus", disabled: busy, button: { text: true, primary: t === type }, run: () => void create(t) }; });
  const make = canCreate && <Button size="sm" variant="primary" icon="plus" disabled={busy} onClick={() => void create(type)}>New {kind.label.toLowerCase()}</Button>;
  const one = chosen.length === 1 ? chosen[0] : null, none = !chosen.length;
  const menus: CommandMenu[] = [
    { id: "file", label: "File", entries: [
      ...news, ...adds, "-",
      { id: "open", label: "Open", icon: "external", kbd: keyFor("start", "open"), disabled: !one, run: () => { if (one) open(one); } },
      { id: "open-window", label: "Open in a new window", icon: "window", disabled: !one, run: () => { if (one) ops.openFile(one, b.map); } }, "-",
      { id: "file-rename", label: "Rename", icon: "edit", kbd: keyFor("start", "rename"), disabled: !one, run: () => { if (one) b.naming.rename(one); } },
      { id: "duplicate", label: "Duplicate", icon: "copy", disabled: !one, run: () => { if (one) void ops.duplicateFile(one); } },
      ...commandsOf(one && more ? more(one) : []), copyOutEntry(one),
      { id: "move", label: "Move to…", icon: "folder", disabled: none, run: () => ops.moveFilesTo(root, b.all, chosen, project) }, "-",
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("start", "remove"), disabled: none, run: () => remove(chosen) },
    ] },
    { id: "edit", label: "Edit", entries: [{ id: "all", label: "Select everything listed", icon: "check", kbd: keyFor("start", "all"), disabled: !b.ids.length, run: () => b.setSel(b.ids) }] },
    { id: "view", label: "View", entries: [...b.viewCommands({ lanes: !!every }), "-",
      { id: "search", label: "Search", icon: "search", kbd: keyFor("start", "search"), button: false, run: () => b.search.current?.querySelector("input")?.focus() },
      // All of them wherever they lie: Files with the types as its filter.
      { id: "browse", label: "Browse in Files", icon: "folder-open", button: { text: true }, run: () => { launch({ app: "files", state: { types: [type, ...also] } }); } }] },
  ];
  /** How many of each type there are, where the app lists more than one. */
  const each = [type, ...also].map((t) => { const k = kindOf(t), m = mine.filter((f) => f.type === t).length; return count(m, k.label.toLowerCase(), k.plural.toLowerCase()); }).join(" · ");
  const n = b.items.length, all = mine.length;
  const asLanes = every && b.view === "lanes" && n > 0 ? (card: (id: string) => ComponentChildren) => (b.laneBy
    ? <Lanes projectId={projectId} items={b.items} files={files} map={b.map} by={b.laneBy} from={b.laneDefs} standsFor={b.standsFor} photosOf={b.photosIn} layout={lanes} onLayout={setLanes} selected={b.sel} icon={b.art.icon} onOpen={open} card={(f) => card(f.id)} />
    : <NoLanes defs={b.defs} types={b.listedTypes} />) : undefined;
  return (
    <FileBrowser {...b.listing} notice={every?.notice} other={asLanes} inspector={<FileInspector b={b} root={root} projectId={projectId} rootLabel={project} title={every?.name ?? kind.plural} open={open} />}
      frame={{ kind: "window", slate: appSlate(app), name: every?.name ?? kind.plural, menus, toolbar: bar, search: <>{every?.tools}{b.windowSearch(bar)}{children}</>, dock: { layout: panels, onLayoutChange: setPanels, onReset: resetPanels }, panels: { inspector: { id: "info" } } }}
      item={(id) => { const f = b.map.get(id)!; return { onPointerDown: (e: PointerEvent) => ops.dragFiles(e, b.map, () => group(f)), onContextMenu: (e: MouseEvent) => menu(f, e) }; }}
      empty={every && all ? <EmptyState icon="search" title="Nobody found" action={<Button size="sm" onClick={() => { b.setQ(""); b.clearFilter(); every.reset(); }}>Show everyone</Button>} />
        : every ? <EmptyState icon={kind.glyph} title={every.none.title} action={make || undefined}>{every.none.says}</EmptyState>
        : b.narrowed ? <EmptyState icon="search" title="Nothing matches" action={<Button size="sm" onClick={() => b.setQ("")}>Clear the search</Button>} />
        : <EmptyState icon={kind.glyph} title={`No ${plural} yet`} action={make || undefined}>{canCreate ? "" : `${kind.plural} are imported in Files.`}</EmptyState>}
      status={<>{b.narrowed ? `${n} of ${count(all, kind.label.toLowerCase(), plural)} match${n === 1 ? "es" : ""}` : every ? count(n, kind.label.toLowerCase(), plural) : !all ? `No ${plural}` : also.length ? each : n < all ? `${n} of ${all} ${plural}, changed last` : all === 1 ? `1 ${kind.label.toLowerCase()}` : `${all} ${plural}`}{every && !b.narrowed && every.counts}{b.sel.length > 0 && <> · <strong>{b.sel.length} selected</strong> <Chip icon="close" onToggle={b.clear}>Clear</Chip></>}</>} />
  );
}
