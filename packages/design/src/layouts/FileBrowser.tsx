import type { ComponentChildren, JSX, Ref } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Button } from "../actions/Button";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { FileCard, FileGrid, type FileCardProps } from "../data/FileCard";
import { Table, type TableProps } from "../data/Table";
import { clickSelect, useMarquee } from "../data/useMarquee";
import { useSort } from "../drag/useSort";
import { StatusBar } from "../layout/StatusBar";
import { useGrip } from "../layout/useGrip";
import { Breadcrumb, type BreadcrumbProps } from "../navigation/Breadcrumb";
import { cx } from "../util";
import { AppFrame, type AppFrameProps } from "./AppFrame";

/** Files that stand together in a FileBrowser: a group with its heading, or everything listed as one section without one. */
export interface BrowserSection {
  id: string;
  /** The heading: what the files share. `color`: a choice's, as any CSS colour. */
  head?: { label: string; icon?: IconName; color?: string };
  /** The files in their order. */
  ids: string[];
  folded?: boolean;
}
/** The files in sight in their order: what the keys, a Shift-click and "select all" run over. A folded group's are not among them. */
export const shownIds = (sections: readonly BrowserSection[]): string[] => sections.flatMap((s) => (s.folded ? [] : s.ids));

/** A window of its own: an app frame, its panels arranged by the person (the inspector is one, the folders another where there are `places`). */
export interface BrowserWindowFrame extends Pick<AppFrameProps, "slate" | "name" | "menus" | "toolbar" | "search"> {
  kind: "window";
  dock: Pick<NonNullable<AppFrameProps["dock"]>, "layout" | "onLayoutChange" | "onReset">;
  /** The ids of the panels in `dock.layout`, and the folders' title. */
  panels: { places?: { id: string; title: string; icon: IconName }; inspector: { id: string } };
}
/** A panel inside another window: its controls on top, the folders beside the list, what is selected large below both. */
export interface BrowserPanelFrame {
  kind: "panel";
  /** Whether the folders stand beside the list. Folded away, the path line leads on. */
  places: boolean;
  onPlaces: (shown: boolean) => void;
  /** The height of the part below the border, in px. */
  previewSize: number;
  /** Called with every move of the border. */
  onPreviewSize: (px: number) => void;
  /** How far the list and the folders are scrolled, kept by the caller: a docked panel is gone while it is folded, and stands where it was once it is back. */
  scroll?: BrowserScroll;
}
export interface BrowserScroll { list: number; places: number }

/**
 * The one way files are listed and picked (#574): folders, the path, a list or cards, groups that fold, a selection like
 * an OS file manager's, and room for what is selected. It draws and selects; which files there are, what they are
 * called and what one does with them is handed in. The same in a window and docked in one (`frame`).
 */
export interface FileBrowserProps {
  frame: BrowserWindowFrame | BrowserPanelFrame;
  /** Docked: search and filter. A window has them in its frame. */
  tools?: ComponentChildren;
  /** Docked: how the files are shown: grouping, list or cards. */
  views?: ComponentChildren;
  /** Where one can go: the folder tree, and what else leads somewhere. Absent where there is one list only (a start screen). */
  places?: ComponentChildren;
  /** The way to what is listed, above it. */
  path?: Pick<BreadcrumbProps, "items" | "onNavigate" | "itemProps">;
  /** At the end of the path line: a switch of what is listed. */
  pathEnd?: ComponentChildren;
  /** About what is selected. A window always shows it; a panel only while it is not null. */
  inspector: ComponentChildren;
  status: ComponentChildren;

  /** Above the files and always in sight: what the list needs before it is of use. */
  notice?: ComponentChildren;

  view: "list" | "cards";
  sections: BrowserSection[];
  /** A click on a group's heading; without it groups do not fold. */
  onFold?: (id: string) => void;
  /** The list's columns, their order and widths, and what it is sorted by. */
  list: Pick<TableProps, "columns" | "sort" | "onSort" | "onResize" | "onReorder" | "onHeaderMenu">;
  /** A file's cells by column. */
  row: (id: string) => Record<string, ComponentChildren>;
  /** A file's card. */
  card: (id: string) => Omit<FileCardProps, "selected" | "onOpen">;
  /** Another view in place of list and cards (lanes, a map): it gets the cards, which select and open as they do in the grid. */
  other?: (card: (id: string) => JSX.Element) => ComponentChildren;
  /** In a window: something else in the middle, in place of the path and the files (the recycle bin). The panels around it stay as they are. */
  instead?: ComponentChildren;
  /** In place of an empty list. */
  empty?: ComponentChildren;

  selected: string[];
  onSelect: (ids: string[]) => void;
  /** The file last clicked or reached with the keys: the anchor of a Shift-click. */
  cursor: string | null;
  onCursor: (id: string) => void;
  onOpen: (id: string) => void;
  /** A click on a file, before it is selected. */
  onItemClick?: (id: string, e: MouseEvent) => void;
  /** More for a file's row or card: dragging it, dropping onto it, its context menu, a class. */
  item?: (id: string) => JSX.HTMLAttributes<HTMLElement>;
  /** The cards are in an order of their own, changed by dragging them; not with groups. */
  onReorder?: (from: number, to: number) => void;
  /** More for the surface the files lie on: dropping onto it, its context menu, a class. */
  pane?: JSX.HTMLAttributes<HTMLDivElement>;
  paneRef?: Ref<HTMLDivElement>;
}

/** A group's heading: what its files share and how many they are. */
function Head({ section: { head, ids } }: { section: BrowserSection }) {
  return <span className="oc-browser__head">{head!.color ? <i style={{ background: head!.color }} /> : head!.icon && <Icon name={head!.icon} />}<strong>{head!.label}</strong><span className="oc-browser__count">{ids.length}</span></span>;
}

function Listing(p: FileBrowserProps) {
  const { sections, selected, onSelect, cursor, onCursor, onOpen, onItemClick, item, onFold, onReorder } = p;
  const order = shownIds(sections), grouped = sections.some((s) => s.head);
  const marquee = useMarquee({ items: "[data-file-id]", attr: "data-file-id", selected, onSelect });
  const sort = useSort("grid", (from, to) => onReorder?.(from, to));
  const card = (id: string, i?: number) => {
    const more = item?.(id) ?? {}, own = p.card(id);
    const click = (e: MouseEvent) => { onItemClick?.(id, e); onSelect(clickSelect(order, selected, cursor, id, e)); if (!e.shiftKey) onCursor(id); };
    return <FileCard key={id} {...(more as object)} {...own} selected={selected.includes(id)} data-file-id={id} onClick={click} onOpen={() => onOpen(id)}
      {...(onReorder && i !== undefined ? { "data-sort": true, style: sort.style(i), onPointerDown: sort.start(i), onKeyDown: sort.keys(i) } : {})} />;
  };
  const rows = (ids: string[]) => ids.map((id) => ({ ...p.row(id), id }));
  const table = () => (
    <Table selectable selected={selected} onSelect={onSelect} cursor={cursor ?? undefined} onCursor={onCursor} onOpen={onOpen} {...p.list}
      rowProps={(id) => ({ ...(item?.(id) as unknown as JSX.HTMLAttributes<HTMLTableRowElement>), "data-file-id": id, onClick: (e: MouseEvent) => onItemClick?.(id, e) })}
      {...(grouped ? { groups: sections.map((s) => ({ id: s.id, head: <Head section={s} />, rows: s.folded ? [] : rows(s.ids), collapsed: s.folded, onToggle: onFold && (() => onFold(s.id)) })) } : { rows: rows(order) })} />
  );
  const cards = () => (grouped ? sections.map((s) => (
    <section key={s.id} className="oc-browser__group">
      <button type="button" className="oc-browser__fold" aria-expanded={!s.folded} disabled={!onFold} onClick={() => onFold?.(s.id)}>{onFold && <Icon name={s.folded ? "chevron-right" : "chevron-down"} size={14} />}<Head section={s} /></button>
      {!s.folded && <FileGrid>{s.ids.map((id) => card(id))}</FileGrid>}
    </section>
  )) : <FileGrid>{order.map((id, i) => card(id, i))}{onReorder && sort.ghost((from) => <div className="oc-browser__ghost">{card(order[from])}</div>)}</FileGrid>);
  const frame = p.frame, { className, ...pane } = p.pane ?? {};
  return (
    <div className="oc-browser">
      {p.path && <div className="oc-browser__path">
        {frame.kind === "panel" && <Button size="sm" variant="quiet" icon="sidebar" label={frame.places ? "Hide the folders" : "Show the folders"} title={frame.places ? "Hide the folders" : "Show the folders"} selected={frame.places} onClick={() => frame.onPlaces(!frame.places)} />}
        <Breadcrumb {...p.path} />
        {p.pathEnd && <span className="oc-browser__end">{p.pathEnd}</span>}
      </div>}
      {p.notice}
      <div ref={p.paneRef} className={cx("oc-browser__pane", className as string | undefined)} {...pane} onPointerDown={marquee.onPointerDown}>
        {p.other ? p.other(card) : !sections.some((s) => s.ids.length) ? p.empty : p.view === "list" ? table() : cards()}
        {marquee.band}
      </div>
    </div>
  );
}

export function FileBrowser(p: FileBrowserProps) {
  const { frame, places, inspector, status } = p;
  if (frame.kind === "panel") return <DockedBrowser {...p} frame={frame} />;
  const { layout, onLayoutChange, onReset } = frame.dock, at = frame.panels;
  return (
    <AppFrame className="oc-browserwindow" slate={frame.slate} name={frame.name} menus={frame.menus} toolbar={frame.toolbar} search={frame.search} status={status}
      dock={{ layout, onLayoutChange, onReset, zoneSizes: { left: 220, right: 300, bottom: 220 }, panels: [...(at.places ? [{ ...at.places, body: places }] : []), { ...at.inspector, title: "Properties", icon: "info", body: inspector }] }}>
      {p.instead ?? <Listing {...p} />}
    </AppFrame>
  );
}

/** How long the preview waits after a first file is selected, in ms: it takes the lower part of the list, where the second click of a double click may still be on its way. */
const PREVIEW_AFTER = 350;

function DockedBrowser(p: FileBrowserProps & { frame: BrowserPanelFrame }) {
  const ref = useRef<HTMLDivElement>(null);
  const wanted = p.inspector != null, [open, setOpen] = useState(wanted);
  useEffect(() => {
    if (!wanted) { setOpen(false); return; }
    const t = setTimeout(() => setOpen(true), PREVIEW_AFTER);
    return () => clearTimeout(t);
  }, [wanted]);
  // The file that was selected may lie where the preview is now.
  useEffect(() => { if (open && p.cursor) [...ref.current?.parentElement?.querySelectorAll("[data-file-id]") ?? []].find((el) => el.getAttribute("data-file-id") === p.cursor)?.scrollIntoView({ block: "nearest" }); }, [open]);
  const { previewSize, onPreviewSize, scroll } = p.frame, top = useRef<HTMLDivElement>(null);
  const boxes = () => (["list", "places"] as const).map((k) => [k, top.current?.querySelector(k === "list" ? ".oc-browser__pane" : ".oc-browser__places")] as const);
  useLayoutEffect(() => { if (scroll) for (const [k, el] of boxes()) if (el) el.scrollTop = scroll[k]; }, [p.frame.places]);
  const onScroll = (e: Event) => { if (scroll) for (const [k, el] of boxes()) if (el === e.target) scroll[k] = el!.scrollTop; };
  // The list keeps room for its path line and a few rows.
  const [most, setMost] = useState(560);
  const grip = useGrip(ref, previewSize, onPreviewSize, { min: 140, max: most, vertical: true, fromEnd: true });
  const measure = () => { const h = ref.current?.parentElement?.clientHeight; if (h) setMost(Math.max(140, h - 160)); };
  return (
    <div className="oc-browser oc-browser--panel">
      <div className="oc-browser__bar">{p.tools}<span className="oc-browser__end">{p.views}</span></div>
      <div ref={top} className="oc-browser__top" onScrollCapture={onScroll}>
        {p.frame.places && <div className="oc-browser__places">{p.places}</div>}
        <Listing {...p} />
      </div>
      {wanted && open && (
        <div ref={ref} className="oc-browser__preview" style={{ height: previewSize }}>
          <button type="button" role="separator" aria-orientation="horizontal" aria-label="Resize the preview" title="Drag to resize" aria-valuenow={previewSize} aria-valuemin={140} aria-valuemax={most}
            className={cx("oc-grip", "oc-grip--v", grip.dragging && "is-dragging")} onPointerEnter={measure} onFocus={measure} {...grip.props} />
          <div className="oc-browser__inspector">{p.inspector}</div>
        </div>
      )}
      <StatusBar>{p.status}</StatusBar>
    </div>
  );
}
