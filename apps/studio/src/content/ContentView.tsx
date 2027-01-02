// The content of a file as its window lists it (#774, docs/features/files.md, "Content"): links to files and the folders
// that sort them, as rows in a tree that folds or as cards under their folders' headings. Rows and cards are dragged to
// another place, into a folder, into another file's content or out of it; a folder is made and named in place. What a click
// on a file does, and what its menu holds besides, is the window's.
import type { ComponentChildren } from "preact";
import { createPortal } from "preact/compat";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { AppIcon, Button, cx, Icon, layerOf, modeOf, useDropTargets, type Dragged, type MenuEntry } from "@openclapper/design";
import { CONTENT_FOLDER, contentFolders, contentList, contentRows, contentText, folderMisfit, isContentFolder, type ContentOp, type ContentRow } from "@openclapper/model";
import type { FileRec } from "../api";
import { useRemembered } from "../browser";
import { fileSlate, kindOf } from "../fileKinds";
import { contentName, deleteContentFolders, dragFiles, dropFiles, dropSays, FILES, showInFiles } from "../fileOps";
import { rootOf } from "../files";
import { contextMenu } from "../hosts";
import { FileLabel } from "../labels";
import type { useNaming } from "../naming";
import { withPhotos } from "../picking";
import { photosOf } from "../collections";
import { labelOf, labelTip } from "../props";
import { keyFor } from "../shortcuts";
import { Pic } from "../shots/Pic";
import { see, small } from "../shots/picture";

export type Row = ContentRow<FileRec>;
type Files = ReadonlyMap<string, FileRec>;
type Line = { left: number; top: number; width: number; height: number };

/** What a window does with the files of its content; a list that is only looked at has none of it. */
export interface ContentActs {
  run: (ops: readonly ContentOp[]) => Promise<boolean>;
  /** A click on a file, and a double click. */
  pick: (row: Row) => void; open: (row: Row) => void;
  /** The file's entries before the common ones (Use as thumbnail, Edit here). */
  menu?: (row: Row) => MenuEntry[];
  /** Its own way to take one out (a progression is deleted with its entry); true: done. */
  remove?: (row: Row) => boolean;
  /** Brings up the Files panel, to add to what is selected. */
  addFiles?: () => void;
  /** Names a file in place: folders, and what is made inside the file. */
  naming: ReturnType<typeof useNaming>;
  named: (f: FileRec) => boolean;
}
export interface ContentProps {
  /** The file, and the project's files by id with what is on its way laid over them (`useContent`). */
  f: FileRec; files: Files;
  as: "cards" | "list";
  readonly?: boolean;
  acts?: ContentActs;
  isCurrent?: (row: Row) => boolean;
  /** A file's line of facts, and what stands for the whole (Thumbnail). */
  meta?: (f: FileRec) => string; badge?: (id: string) => string | null;
  /** Instead of an empty list. */
  empty: ComponentChildren;
  /** The element of the list, for who looks for an item in it. */
  host?: { current: HTMLDivElement | null };
}

/** A folder's or a file's own words while it is not there: in the recycle bin, or gone for good (a picture of a board that was deleted). */
const missingName = (x: FileRec | undefined, files: Files) => (!x ? "This file is gone" : x.internal_of && files.get(x.internal_of)?.type === "board" ? `${labelOf(x)} · gone with its board` : `${labelOf(x)} · in the recycle bin`);

/**
 * The row or card with the focus keeps it while the list is drawn anew. One that changes its place is taken out of the page
 * and put back, or (a card past a folder) made again, and the browser drops its focus without a word.
 */
function useKeptFocus(host: { current: HTMLElement | null }) {
  const active = () => host.current?.ownerDocument.activeElement as HTMLElement | null | undefined, at = active();
  const key = at && host.current!.contains(at) ? at.dataset.place : undefined;
  useLayoutEffect(() => {
    const now = active();
    if (key === undefined || !host.current || (now && now !== now.ownerDocument.body)) return;
    [...host.current.querySelectorAll<HTMLElement>("[data-place]")].find((x) => x.dataset.place === key)?.focus();
  });
}

export function useContentView({ f, files, as, readonly, acts, isCurrent, meta, badge, empty, host: given }: ContentProps) {
  const get = (id: string) => files.get(id), root = rootOf(f);
  const [folded, setFolded] = useRemembered<string[]>(`content.folded.${f.id}`, []), shut = new Set(folded);
  const [sel, setSel] = useState<string | null>(null), [line, setLine] = useState<{ at: Line; layer: Element } | null>(null), [inside, setInside] = useState<string | null>(null);
  const own = useRef<HTMLDivElement>(null), host = given ?? own, drops = useDropTargets();
  useKeptFocus(host);
  const all = contentRows(f, get), rows = contentRows(f, get, shut), times = new Map<string, number>();
  for (const r of all) times.set(r.id, (times.get(r.id) ?? 0) + 1);
  const selected = all.find((r) => r.key === sel);
  /** What is added goes into the folder that is selected, or the one the selected file lies in. */
  const into = selected && isContentFolder(selected.file) ? selected.file! : selected && selected.holder !== f.id ? get(selected.holder) ?? null : null;
  const fold = (id: string, on = !shut.has(id)) => setFolded(on ? [...folded.filter((x) => x !== id), id] : folded.filter((x) => x !== id));
  const folders = contentFolders(f, get);
  const off = readonly || !acts;

  // ---- What one does
  const newFolder = (at: string = into?.id ?? f.id) => {
    if (!acts) return;
    const id = crypto.randomUUID(), before = contentList(get(at) ?? f)[0] ?? null;
    if (shut.has(at)) fold(at, false);
    setSel(`${at}/${id}`);
    void acts.run([{ op: "folder", to: at, id, name: "New folder", before }]).then((ok) => { if (ok) acts.naming.rename({ id, type: CONTENT_FOLDER, name: "New folder", fixed: null } as FileRec); });
  };
  const remove = (r: Row) => {
    if (!acts) return;
    if (isContentFolder(r.file)) { void deleteContentFolders(root, [r.file!]); return; }
    if (!acts.remove?.(r)) void acts.run([{ op: "remove", from: r.holder, files: [r.id] }]);
  };
  /** One place up or down among its neighbours. */
  const step = (r: Row, by: 1 | -1) => {
    const list = all.filter((x) => x.holder === r.holder), i = list.findIndex((x) => x.key === r.key), to = i + by;
    if (to < 0 || to >= list.length) return;
    void acts?.run([{ op: "move", from: r.holder, to: r.holder, files: [r.id], before: by < 0 ? list[to].id : list[to + 1]?.id ?? null }]);
  };
  const places = (r: Row, op: "move" | "add"): MenuEntry[] => [f, ...folders].map((x) => {
    const fits = op === "add" || r.holder !== x.id ? (isContentFolder(r.file) ? !folderMisfit(x, r.file!, get) : r.file?.type !== "progression" && !contentList(x).includes(r.id)) : false;
    return { id: `${op}:${x.id}`, label: x.id === f.id ? `The top of ${labelOf(f)}` : contentName(x, files).split(" › ").slice(1).join(" › "), disabled: !fits, run: () => void acts!.run([op === "move" ? { op: "move", from: r.holder, to: x.id, files: [r.id] } : { op: "add", to: x.id, files: [r.id] }]) };
  });
  const entries = (r: Row | null): MenuEntry[] => {
    const x = r?.file, gone = !!r && (!x || !!x.deleted_at);
    if (!r) return off ? [] : [
      { id: "folder", label: "New folder", icon: "folder-plus", run: () => newFolder(f.id) },
      ...(acts!.addFiles ? [{ id: "files", label: "Add files", icon: "plus" as const, run: acts!.addFiles }] : []),
      ...(folders.length ? [{ separator: true as const }, { id: "fold", label: "Fold all", icon: "collapse" as const, run: () => setFolded(folders.map((y) => y.id)) }, { id: "unfold", label: "Unfold all", icon: "expand" as const, run: () => setFolded([]) }] : []),
    ];
    if (isContentFolder(x)) return off ? [{ id: "fold", label: shut.has(r.id) ? "Unfold" : "Fold", icon: "chevron-down", run: () => fold(r.id) }] : [
      { id: "folder", label: "New folder inside", icon: "folder-plus", run: () => newFolder(r.id) },
      ...(acts!.addFiles ? [{ id: "files", label: "Add files to it", icon: "plus" as const, run: acts!.addFiles }] : []),
      { separator: true },
      { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("shot", "rename"), run: () => acts!.naming.rename(x!) },
      { id: "move", label: "Move to", icon: "arrow-right", items: places(r, "move") },
      { id: "shortcuts", label: "Copy to Files, as shortcuts", icon: "shortcut", run: () => void toFiles(x!) },
      { separator: true },
      { id: "delete", label: "Delete", icon: "trash", danger: true, kbd: keyFor("shot", "removeItem"), run: () => remove(r) },
    ];
    if (gone) return off ? [] : [{ id: "remove", label: "Remove", icon: "close", kbd: keyFor("shot", "removeItem"), run: () => remove(r) }];
    const first = off ? [] : acts!.menu?.(r) ?? [], listed = new Set(first.flatMap((e) => ("id" in e && e.id ? [e.id] : []))), shows = { id: "show", label: "Show in Files", icon: "folder-open" as const, run: () => showInFiles(x!, files) };
    if (off) return [...(acts ? [{ id: "open", label: "Open", icon: "external" as const, run: () => acts.open(r) }] : []), ...(x!.internal_of ? [] : [shows])];
    return [
      ...first, ...(listed.has("open") || x!.type === "progression" ? [] : [{ id: "open", label: "Open", icon: "external" as const, run: () => acts!.open(r) }]), ...(x!.internal_of ? [] : [shows]),
      ...(x!.type === "progression" ? [] : folders.length ? [{ separator: true as const }, { id: "move", label: "Move to", icon: "arrow-right" as const, items: places(r, "move") }, { id: "also", label: "Also add to", icon: "plus" as const, items: places(r, "add") }] : []),
      ...(listed.has("remove") ? [] : [{ separator: true as const }, { id: "remove", label: "Remove", icon: "close" as const, kbd: keyFor("shot", "removeItem"), run: () => remove(r) }]),
    ];
  };
  const toFiles = (x: FileRec) => dropFiles(root, files, [x], null, "copy");
  const menuAt = (r: Row | null) => (e: MouseEvent) => { const list = entries(r); e.preventDefault(); e.stopPropagation(); if (r) setSel(r.key); if (list.length) contextMenu(e, list); };
  const more = (r: Row) => !off && <Button size="sm" variant="quiet" icon="more" className="sh-tile__menu" label={`More for ${r.file ? labelOf(r.file) : "this item"}`} data-nodrag onClick={menuAt(r)} />;

  // ---- Dragging: a row or a card is let go before or after another one, or on a folder.
  const picked = (d: Dragged) => withPhotos((FILES.in(d) ?? []).map((id) => get(id)).filter((x): x is FileRec => !!x && !x.deleted_at), (c) => photosOf(c, [...files.values()].filter((x) => !x.deleted_at))).filter((x) => x.id !== f.id);
  interface Aim { holder: string; before?: string | null; line?: Line }
  /** Where a drop on a row or a card goes: into a folder over its middle, else before or after it. */
  const aim = (r: Row, e: PointerEvent, el: HTMLElement): Aim => {
    const b = el.getBoundingClientRect(), cards = as === "cards" && !isContentFolder(r.file), k = cards ? (e.clientX - b.left) / b.width : (e.clientY - b.top) / b.height;
    if (isContentFolder(r.file) && (as === "cards" || (k > 0.25 && k < 0.75))) return { holder: r.id };
    const list = contentList(get(r.holder) ?? f), after = k > 0.5;
    return {
      holder: r.holder, before: after ? list[r.at + 1] ?? null : r.id,
      line: cards ? { left: after ? b.right + 2 : b.left - 4, top: b.top, width: 2, height: b.height } : { left: b.left + 8 + r.depth * 20, top: (after ? b.bottom : b.top) - 1, width: b.width - 16 - r.depth * 20, height: 2 },
    };
  };
  const target = (key: string, at: (e: PointerEvent, el: HTMLElement) => Aim) => drops.target(key, {
    takes: (d, mode, e, el) => {
      // What a row or a folder does not take, the list around it does not take in its stead.
      if (off || (key === "all" && el.ownerDocument.elementFromPoint(e.clientX, e.clientY)?.closest("[data-file-id], .sh-folder"))) return null;
      const a = at(e, el); return dropSays(root, files, picked(d), a.holder, mode, "", a.before);
    },
    onOver: (d, e, el) => {
      const a = e && at(e, el), says = a && dropSays(root, files, picked(d), a.holder, modeOf(e), "", a.before);
      setInside(says && says !== "Stays here" && !a!.line ? a!.holder : null);
      setLine(says && says !== "Stays here" && a!.line ? { at: a!.line, layer: layerOf(el) } : null);
    },
    onDrop: (d, e, el, mode) => { const a = at(e, el); setLine(null); setInside(null); if (shut.has(a.holder)) fold(a.holder, false); void dropFiles(root, files, picked(d), a.holder, mode, a.before); },
  });
  /** What every row and card has: selecting, dragging, its keys and its menu. */
  const item = (r: Row): Record<string, unknown> => ({
    ...target(r.key, (e, el) => aim(r, e, el)), "data-file-id": r.id, "data-place": r.key, tabIndex: 0,
    onPointerDown: off || !r.file || acts!.naming.id === r.id ? undefined : (e: PointerEvent) => dragFiles(e, files, () => [r.file!], () => { setLine(null); setInside(null); }, r.holder),
    onClick: (e: MouseEvent) => { e.stopPropagation(); setSel(r.key); if (!isContentFolder(r.file)) acts?.pick(r); },
    onDblClick: (e: MouseEvent) => { e.stopPropagation(); if (isContentFolder(r.file)) fold(r.id); else if (r.file && !r.file.deleted_at) acts?.open(r); },
    onContextMenu: menuAt(r),
    onKeyDown: (e: KeyboardEvent) => {
      if (e.target !== e.currentTarget) return;
      const folder = isContentFolder(r.file), done = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.altKey && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) { if (!off && (as === "cards" || /Up|Down/.test(e.key))) { done(); step(r, /Up|Left/.test(e.key) ? -1 : 1); } return; }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (folder && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { done(); fold(r.id, e.key === "ArrowLeft"); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { const kids = [...host.current!.querySelectorAll<HTMLElement>("[data-file-id]")], to = kids[kids.indexOf(e.currentTarget as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1)]; if (to) { done(); to.focus(); } }
      else if (e.key === "Enter" || e.key === " ") { done(); if (folder) fold(r.id); else if (e.key === "Enter") acts?.open(r); else acts?.pick(r); setSel(r.key); }
      else if (e.key === "Delete" && !off) { done(); remove(r); }
      else if (e.key === "F2" && !off && r.file && (folder || acts!.named(r.file))) { done(); acts!.naming.rename(r.file); }
    },
  });
  const name = (r: Row) => acts?.naming.edit(r.file!) ?? undefined;
  const twisty = (r: Row) => <button type="button" className="oc-tree__twisty" tabIndex={-1} data-nodrag aria-label={shut.has(r.id) ? "Unfold" : "Fold"} onClick={(e) => { e.stopPropagation(); fold(r.id); }} onDblClick={(e) => e.stopPropagation()}><Icon name={shut.has(r.id) ? "chevron-right" : "chevron-down"} size={12} /></button>;
  const also = (r: Row) => (times.get(r.id) ?? 0) > 1 && <span className="sh-also" title={`In ${times.get(r.id)} places of this content`}><Icon name="link" size={12} />{times.get(r.id)} places</span>;
  const cls = (r: Row) => cx(isCurrent?.(r) && "is-current", sel === r.key && "is-selected", (!r.file || r.file.deleted_at) && "is-missing", inside === r.id && isContentFolder(r.file) && drops.over !== null && "is-drop");

  // ---- Rows
  const asRow = (r: Row) => {
    const x = r.file, folder = isContentFolder(x), gone = !x || !!x.deleted_at, mark = badge?.(r.id);
    return (
      <li key={r.key} {...item(r)} role="treeitem" aria-level={r.depth + 1} aria-expanded={folder ? !shut.has(r.id) : undefined} className={cx("sh-line", folder && "sh-line--folder", cls(r))} style={{ paddingLeft: 4 + r.depth * 20 }}>
        {folder ? twisty(r) : <span className="oc-tree__twisty" />}
        {folder ? <AppIcon {...fileSlate(x!)} size={24} /> : <span className="sh-line__art sh-box"><Pic seen={small(see(r.id, files))} lazy /></span>}
        <span className="sh-line__name">{folder ? name(r) ?? x!.name : gone ? missingName(x, files) : name(r) ?? <FileLabel f={x!} />}{mark && <> <span className="sh-mark">{mark}</span></>}</span>
        <span className="sh-line__type">{folder ? contentText(x!, get) : !gone && <><AppIcon {...fileSlate(x!)} size={20} />{meta?.(x!) ?? kindOf(x!.type).label}{also(r)}</>}</span>
        {more(r)}
      </li>
    );
  };
  // ---- Cards: a folder is a heading that folds, its cards flow under it.
  const asCard = (r: Row) => {
    const x = r.file, gone = !x || !!x.deleted_at, mark = badge?.(r.id);
    return (
      <div key={r.key} {...item(r)} role="button" className={cx("sh-tile", cls(r))}>
        <span className="sh-tile__art sh-box"><Pic seen={see(r.id, files)} />{x && !gone && x.type !== "photo" && <span className="sh-tile__type"><AppIcon {...fileSlate(x)} size={20} /></span>}{x?.internal_of && !gone && <span className="sh-tile__lock" title={files.get(x.internal_of)?.type === "board" ? `Only on the board ${labelOf(files.get(x.internal_of)!)}: it goes with the board` : "An internal file"}><Icon name="lock" size={10} /></span>}{mark && <span className="sh-tile__thumb">{mark}</span>}</span>
        <span className="sh-tile__name" title={gone ? undefined : labelTip(x!)}>{gone ? missingName(x, files) : name(r) ?? labelOf(x!)}</span>
        <span className="sh-tile__meta">{!gone && (meta?.(x!) ?? kindOf(x!.type).label)}{also(r)}</span>
        {more(r)}
      </div>
    );
  };
  const section = (holder: string, depth: number): ComponentChildren => {
    const list = all.filter((r) => r.holder === holder), runs = list.reduce<Row[][]>((out, r) => { const last = out[out.length - 1]; if (!isContentFolder(r.file) && last && !isContentFolder(last[0].file)) last.push(r); else out.push([r]); return out; }, []);
    return runs.map((run) => {
      const r = run[0], x = r.file;
      if (!isContentFolder(x)) return <div key={r.key} className="sh-strip">{run.map(asCard)}</div>;
      return (
        <section key={r.key} className={cx("sh-folder", inside === r.id && drops.over !== null && "is-drop")} style={{ marginLeft: depth ? 16 : 0 }} {...target(`in:${r.key}`, () => ({ holder: r.id }))}>
          <div {...item(r)} role="button" aria-expanded={!shut.has(r.id)} className={cx("sh-folder__head", sel === r.key && "is-selected")}>{twisty(r)}<AppIcon {...fileSlate(x!)} size={20} /><strong>{name(r) ?? x!.name}</strong><span className="sh-folder__holds">{contentText(x!, get)}</span>{more(r)}</div>
          {!shut.has(r.id) && (contentRows(x!, get).length ? section(r.id, depth + 1) : <p className="sh-note">{off ? "Empty" : "Nothing in this folder yet. Drop files here."}</p>)}
        </section>
      );
    });
  };
  const list = (
    <div ref={host} className={cx("sh-content", inside === f.id && drops.over !== null && "is-drop")} {...target("all", () => ({ holder: f.id }))} onContextMenu={menuAt(null)} onClick={() => setSel(null)}>
      {!all.length ? empty : as === "list" ? <ul className="sh-lines" role="tree" aria-label={`Content of ${labelOf(f)}`}>{rows.map(asRow)}</ul> : section(f.id, 0)}
      {line && createPortal(<i className="oc-drop-line" style={line.at} />, line.layer)}
    </div>
  );
  return {
    list, rows: all, newFolder, /** The folder that is selected, where things are added. */ into,
    /** Unfolds the way to a folder and selects it. */
    reveal: (id: string) => { const way = all.filter((r) => isContentFolder(r.file)).filter((r) => r.id === id || contentRows(r.file!, get).some((x) => x.id === id)); setFolded(folded.filter((x) => !way.some((r) => r.id === x))); const r = all.find((x) => x.id === id); if (r) setSel(r.key); },
    foldAll: () => setFolded(folders.map((x) => x.id)), unfoldAll: () => setFolded([]), hasFolders: folders.length > 0,
  };
}
/** A content to look through: read, folded and opened, nothing changed (the properties of a file in Files). */
export function ContentLook({ f, files, open }: { f: FileRec; files: Files; open: (x: FileRec) => void }) {
  const v = useContentView({ f, files, as: "list", readonly: true, empty: <p className="sh-note">Nothing in the content yet</p>, acts: { run: async () => false, pick: () => {}, open: (r) => { if (r.file) open(r.file); }, naming: NO_NAMING, named: () => false } });
  return <div className="sh-look">{v.list}</div>;
}
const NO_NAMING = { id: null, rename: () => {}, make: async () => null, click: () => {}, edit: () => undefined } as unknown as ReturnType<typeof useNaming>;
