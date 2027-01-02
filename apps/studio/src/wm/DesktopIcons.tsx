import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { AppIcon, Dialog, FileTile, Highlight, List, ListRow, SearchInput, dragKind, dragThing, useDropTargets, useMarquee, useView, type Dragged } from "@openclapper/design";
import { matchesSearch } from "@openclapper/model";
import type { FileRec, Root } from "../api";
import { emptyBin } from "../apps/BinView";
import { apps, appSlate, launch } from "../apps/registry";
import { useFileArt } from "../fileArt";
import { kindOf, lookOf, makeableIn, newEntries, newSubmenu, targetOf } from "../fileKinds";
import * as ops from "../fileOps";
import * as store from "../files";
import { contextMenu, openDialog, toast, type MenuEntry } from "../hosts";
import { bind, useKeys } from "../keys";
import { useNaming } from "../naming";
import { setPrefs, usePrefs } from "../prefs";
import { cellAt, cellKey, cellSpot, inColumns, layOut, nearestFreeCell, type Cell, type Grid } from "./grid";
import { useOverlay } from "./overlays";
import { keyFor } from "../shortcuts";
import * as wm from "./wm";
import { FileLabel } from "../labels";
import { labelOf, namesOf, ownNameOf } from "../props";
import { placeRoot } from "../place";

const CELL = { w: 92, h: 96 };
const PAD = 12;
/** The recycle bin's icon: not a file, so it has an id of its own in the layout. */
const BIN = "bin";
/** The bin's own icon being moved on the desktop. */
const BIN_ICON = dragKind<true>("bin-icon");

/** Pick what a new shortcut opens: an app, or a file or folder of the project. */
function ShortcutPicker({ files, onPick, close }: { files: readonly FileRec[]; onPick: (t: { app: string } | { file: FileRec }) => void; close: () => void }) {
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector("input")?.focus(); }, []);
  const map = store.byId(files);
  const hitApps = apps().filter((a) => matchesSearch(q, [a.name]));
  const hitFiles = files.filter((f) => !f.internal_of && f.type !== "shortcut" && f.fixed !== "desktop" && matchesSearch(q, namesOf(f))).slice(0, 40);
  return (
    <Dialog fixed title="New shortcut" onClose={close}>
      <div ref={box} className="st-pick">
        <SearchInput value={q} onChange={setQ} placeholder="Apps, folders and files" />
        <List className="st-pick__list">
          {hitApps.map((a) => <ListRow key={a.id} leading={<AppIcon {...appSlate(a.id)} size={20} />} meta="App" onClick={() => { close(); onPick({ app: a.id }); }}><Highlight text={a.name} query={q} /></ListRow>)}
          {hitFiles.map((f) => { const l = lookOf(f, map); return <ListRow key={f.id} leading={<AppIcon {...l.slate} size={20} />} meta={kindOf(f.type).label} onClick={() => { close(); onPick({ file: f }); }}><FileLabel f={f} query={q} /></ListRow>; })}
          {!hitApps.length && !hitFiles.length && <ListRow disabled>Nothing matches</ListRow>}
        </List>
      </div>
    </Dialog>
  );
}

/**
 * The desktop's icons: the files of the place's Desktop folder (real files and folders, and
 * shortcuts to apps and to files elsewhere) and the recycle bin. Where each icon sits is a
 * preference of the account, per place. `shellMenu` is what the shell adds to the desktop's own
 * right-click menu.
 */
export function DesktopIcons({ projectId, shellMenu }: { projectId: string; shellMenu: MenuEntry[] }) {
  const root: Root = placeRoot(projectId);
  const { files, bin } = store.useRoot(root);
  const prefs = usePrefs();
  const focused = wm.useFocusedId(), front = wm.useFront();
  const overlay = useOverlay();
  const box = useRef<HTMLDivElement>(null), view = useView();
  const [size, setSize] = useState({ w: 1200, h: 700 });
  const [sel, setSel] = useState<string[]>([]);
  const grab = useRef<{ dx: number; dy: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = box.current!;
    const fit = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    fit();
    const ro = new view.ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const all = files ?? [];
  const map = useMemo(() => store.byId(all), [files]);
  const art = useFileArt(files, map);
  const desktop = store.fixedFolder(all, "desktop");
  // A shortcut whose target is gone is not shown; it comes back with its target.
  const icons = all.filter((f) => desktop && f.container === desktop.id && !(f.type === "shortcut" && !targetOf(f, map))).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const grid: Grid = { w: CELL.w, h: CELL.h, pad: PAD, cols: Math.max(1, Math.floor((size.w - PAD) / CELL.w)), rows: Math.max(1, Math.floor((size.h - PAD) / CELL.h)) };
  const saved = prefs.icons[projectId] ?? {};
  const showBin = prefs.binOnDesktop;
  // The bin first: without a place of its own it takes the top left cell (#709).
  const ids = [...(showBin ? [BIN] : []), ...icons.map((f) => f.id)];
  const cells = useMemo(() => layOut(ids, saved, grid), [ids.join(), JSON.stringify(saved), grid.cols, grid.rows]);
  const save = (next: Record<string, Cell>) => setPrefs({ icons: { ...prefs.icons, [projectId]: { ...Object.fromEntries(cells), ...next } } });
  const chosen = sel.map((id) => map.get(id)).filter((f): f is FileRec => !!f && icons.includes(f));
  useEffect(() => { setSel((s) => s.filter((id) => ids.includes(id))); }, [ids.join()]);

  const here = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const open = (f: FileRec) => ops.openFile(f, map);
  const naming = useNaming(box, map, open);
  const openBin = () => { launch({ app: "bin" }); };
  const remove = (list: FileRec[]) => { if (list.length) { void ops.binFiles(root, list); setSel([]); } };

  /** Put icons on the free cells nearest to where each is wanted, leaving the others where they are. */
  const place = (wanted: [string, Cell][]) => {
    const moving = new Set(wanted.map(([id]) => id));
    const taken = new Set([...cells].filter(([id]) => !moving.has(id)).map(([, c]) => cellKey(c)));
    const next: Record<string, Cell> = {};
    for (const [id, want] of wanted) { const c = nearestFreeCell(taken, want, grid.cols, grid.rows); taken.add(cellKey(c)); next[id] = c; }
    save(next);
  };
  const arrange = () => {
    const rank = (f: FileRec) => { const t = targetOf(f, map); return t && "app" in t ? 0 : kindOf(f.type).holds || (t && "file" in t && kindOf(t.file.type).holds) ? 1 : 2; };
    const order = [...icons].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })).map((f) => f.id);
    setPrefs({ icons: { ...prefs.icons, [projectId]: inColumns([...(showBin ? [BIN] : []), ...order], grid.rows) } });
  };

  // ---- Selecting: click, Ctrl-click, Shift-click, and a rubber band on the empty desktop.
  const pick = (id: string, e: MouseEvent) => {
    wm.focusDesktop();
    if (e.ctrlKey || e.metaKey) setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    else if (e.shiftKey) setSel((s) => (s.includes(id) ? s : [...s, id]));
    else setSel([id]);
  };
  const marquee = useMarquee({ items: "[data-icon-id]", attr: "data-icon-id", selected: sel, onSelect: setSel });

  // ---- Dragging: icons move as files do, so a folder icon, the bin, Files and the taskbar all take them.
  const drops = useDropTargets();
  const dragStart = (id: string) => (e: PointerEvent) => {
    const p = here(e), s = cellSpot(grid, cells.get(id)!), done = () => { grab.current = null; };
    grab.current = { dx: p.x - s.x, dy: p.y - s.y, x: p.x, y: p.y };
    if (id === BIN) { dragThing(e, () => BIN_ICON.of(true, { icon: <AppIcon {...appSlate("bin")} size={20} />, name: "Recycle bin" }), done); return; }
    ops.dragFiles(e, map, () => { if (sel.includes(id)) return chosen; setSel([id]); return [map.get(id)!]; }, done);
  };
  const filesOf = (d: Dragged) => (ops.FILES.in(d) ?? []).map((id) => map.get(id)).filter((f): f is FileRec => !!f);
  /** Icons of the desktop dragged on it: they get another place. */
  const own = (d: Dragged) => !!grab.current && filesOf(d).length > 0 && filesOf(d).every((f) => cells.has(f.id));
  const desk = drops.target("desk", {
    takes: (d, mode) => (BIN_ICON.in(d) || (mode === "move" && own(d)) ? "Move here" : desktop ? ops.dropSays(root, map, filesOf(d), desktop.id, mode, "") : null),
    onDrop: (d, e, _el, mode) => {
      const p = here(e), g = grab.current;
      if (BIN_ICON.in(d)) { place([[BIN, cellAt(grid, p.x - (g?.dx ?? CELL.w / 2), p.y - (g?.dy ?? CELL.h / 2))]]); return; }
      const dragged = filesOf(d);
      if (g && mode === "move" && own(d)) {
        // Icons of the desktop: each goes to the free cell nearest to its own drop spot.
        const dx = p.x - g.x, dy = p.y - g.y;
        place(dragged.map((f) => { const s = cellSpot(grid, cells.get(f.id)!); return [f.id, cellAt(grid, s.x + dx, s.y + dy)]; }));
        return;
      }
      // Files from elsewhere go into the Desktop folder, copies and shortcuts are made there; their icons land around the drop point.
      const want = cellAt(grid, p.x - CELL.w / 2, p.y - CELL.h / 3);
      void ops.dropFiles(root, map, dragged, desktop!.id, mode).then((ids) => { if (ids.length) place(ids.map((id) => [id, want])); });
    },
  });
  const dropInto = (target: FileRec | typeof BIN) => {
    return drops.target(target === BIN ? BIN : target.id, {
      takes: (d, mode) => (target !== BIN ? ops.dropSays(root, map, filesOf(d), target.id, mode, "") : !ops.dragsLinks(filesOf(d)) && filesOf(d).some((f) => !f.fixed) ? "Move to the recycle bin" : null),
      onDrop: (d, _e, _el, mode) => { if (target === BIN) remove(filesOf(d)); else void ops.dropFiles(root, map, filesOf(d), target.id, mode).then((ids) => { if (ids.length && mode === "move") setSel([]); }); },
    });
  };

  // ---- Menus.
  const iconMenu = (f: FileRec, e: MouseEvent) => {
    const list = sel.includes(f.id) && chosen.length > 1 ? chosen : [f];
    if (!sel.includes(f.id)) setSel([f.id]);
    const t = targetOf(f, map);
    contextMenu(e, list.length > 1 ? [
      { id: "open", label: `Open all ${list.length}`, icon: "external", run: () => list.forEach(open) },
      { separator: true },
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("desktop", "remove"), run: () => remove(list) },
    ] : [
      { id: "open", label: "Open", icon: "external", kbd: keyFor("desktop", "open"), run: () => open(f) },
      { id: "rename", label: f.type === "shortcut" ? "Rename shortcut" : "Rename", icon: "edit", kbd: keyFor("desktop", "rename"), run: () => naming.rename(f) },
      { id: "files", label: f.type === "shortcut" && t && "file" in t ? "Show what it opens" : "Show in Files", icon: "folder-open", disabled: f.type === "shortcut" && !!t && "app" in t,
        run: () => ops.openFolder(f.type === "shortcut" && t && "file" in t ? t.file.container : desktop?.id ?? null) },
      { separator: true },
      { id: "bin", label: "Move to the recycle bin", icon: "trash", danger: true, kbd: keyFor("desktop", "remove"), run: () => remove([f]) },
    ]);
  };
  const deskMenu = (e: MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    const p = here(e);
    const want = cellAt(grid, p.x - CELL.w / 2, p.y - CELL.h / 3);
    const make = (type: string) => void naming.make(root, type, desktop!.id).then((f) => { if (f) { place([[f.id, want]]); setSel([f.id]); } });
    const shortcut: MenuEntry = { id: "shortcut", label: "Shortcut…", icon: "shortcut", run: () => openDialog((close) => <ShortcutPicker files={all} close={close} onPick={(t) => void ops.makeShortcut(root, all, t, desktop!.id).then((f) => f && place([[f.id, want]]))} />) };
    // As in Files, with the shortcut after the folder.
    const [folder, ...types] = desktop ? newEntries(makeableIn(desktop, false), make) : [];
    contextMenu(e, [
      ...newSubmenu(folder ? [folder, shortcut, ...types] : []),
      { id: "arrange", label: "Arrange icons", icon: "grid", disabled: !icons.length, run: arrange },
      { id: "open", label: "Open the Desktop folder", icon: "folder-open", disabled: !desktop, run: () => ops.openFolder(desktop!.id) },
      { separator: true },
      ...shellMenu,
    ]);
  };
  const binMenu = (e: MouseEvent) => contextMenu(e, [
    { id: "open", label: "Open", icon: "external", run: openBin },
    { id: "empty", label: "Empty the recycle bin", icon: "trash", danger: true, disabled: !bin?.length, run: () => void emptyBin(root, bin?.length ?? 0) },
    { separator: true },
    { id: "hide", label: "Remove the recycle bin from the desktop", icon: "eye-off", run: () => { setPrefs({ binOnDesktop: false }); toast("The recycle bin is in Files and the launcher. Settings › Appearance brings its icon back."); } },
  ]);

  // ---- Keys, while the desktop itself has the focus.
  const step = (dc: number, dr: number) => () => {
    const from = cells.get(sel[sel.length - 1] ?? "") ?? { c: dc < 0 ? grid.cols : -1, r: dr < 0 ? grid.rows : -1 };
    const ahead = [...cells].filter(([, c]) => (dc ? Math.sign(c.c - from.c) === dc : Math.sign(c.r - from.r) === dr));
    const best = ahead.sort(([, a], [, b]) => (a.c - from.c) ** 2 + (a.r - from.r) ** 2 - ((b.c - from.c) ** 2 + (b.r - from.r) ** 2))[0];
    if (best) setSel([best[0]]);
  };
  useKeys(bind("desktop", {
    open: () => { if (sel.includes(BIN)) openBin(); else if (chosen.length) chosen.forEach(open); else return false; },
    all: () => setSel(icons.map((f) => f.id)),
    clear: () => { if (sel.length) setSel([]); else return false; },
    rename: () => { if (chosen.length === 1) naming.rename(chosen[0]); else return false; },
    remove: () => { if (chosen.length) remove(chosen); else return false; },
    left: step(-1, 0), right: step(1, 0), up: step(0, -1), down: step(0, 1),
  }), focused === null && front === wm.MAIN && !overlay);

  const at = (id: string) => { const s = cellSpot(grid, cells.get(id) ?? { c: 0, r: 0 }); return { left: s.x, top: s.y, width: CELL.w }; };
  return (
    <div ref={box} className="st-desk" {...desk} onPointerDown={(e) => { if (e.button === 0 && e.target === e.currentTarget) wm.focusDesktop(); marquee.onPointerDown(e); }} onContextMenu={deskMenu}>
      {icons.map((f) => {
        const l = lookOf(f, map);
        const folderLike = kindOf(f.type).holds;
        return (
          <div key={f.id} className="st-icon" style={at(f.id)} data-icon-id={f.id} onPointerDown={dragStart(f.id)} {...(folderLike ? dropInto(f) : {})}>
            <FileTile name={labelOf(f)} own={ownNameOf(f)} icon={art.icon(f, 36)} shortcut={l.shortcut} selected={sel.includes(f.id)} dropTarget={drops.over === f.id} nameEdit={naming.edit(f)}
              onClick={(e) => { naming.click(e, f.id, sel.length === 1 && sel[0] === f.id); pick(f.id, e); }} onDblClick={() => open(f)} onContextMenu={(e) => iconMenu(f, e)} />
          </div>
        );
      })}
      {showBin && (
        <div className="st-icon" style={at(BIN)} data-no-marquee onPointerDown={dragStart(BIN)} {...dropInto(BIN)}>
          <FileTile name="Recycle bin" kind="bin" meta={bin?.length ? String(bin.length) : undefined} selected={sel.includes(BIN)} dropTarget={drops.over === BIN} className={bin?.length ? "st-bin-full" : undefined}
            onClick={(e) => pick(BIN, e)} onDblClick={openBin} onContextMenu={binMenu} title={bin?.length ? `${bin.length} in the recycle bin` : "Empty"} />
        </div>
      )}
      {marquee.band}
    </div>
  );
}
