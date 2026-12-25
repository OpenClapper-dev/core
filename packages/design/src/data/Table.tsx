import type { ComponentChildren, JSX } from "preact";
import { useRef } from "preact/hooks";
import { Icon } from "../core/Icon";
import { moved, useSort } from "../drag/useSort";
import { dragBorder } from "../layout/useGrip";
import { cx } from "../util";
import { clickSelect } from "./useMarquee";

/** A column of a Table. */
export interface TableColumn {
  key: string;
  label: string;
  /** Right-aligned, tabular figures in the sans. */
  numeric?: boolean;
  /** Mono for codes, IDs, hashes and timecode. */
  mono?: boolean;
  sortable?: boolean;
  width?: number | string;
}

export type TableRow = { id: string } & Record<string, ComponentChildren>;
/**
 * A group of a Table's rows under a heading row. With `onToggle` the group folds: a chevron leads the heading and a
 * click on the heading (not on a control in it) folds or unfolds it; `collapsed` hides its rows.
 */
export interface TableGroup { id: string; head: ComponentChildren; rows: TableRow[]; collapsed?: boolean; onToggle?: () => void }

/** A dense data table: sticky header, sortable columns, row selection, numeric columns right-aligned with tabular figures. */
export interface TableProps extends Omit<JSX.HTMLAttributes<HTMLTableElement>, "onSelect" | "onResize"> {
  columns: TableColumn[];
  rows?: TableRow[];
  /**
   * The rows in groups instead of `rows` (#520): each group under a heading row across the width (its name, a
   * count, actions); selection runs across the groups as if they were one list.
   */
  groups?: TableGroup[];
  sort?: { key: string; dir: "asc" | "desc" };
  onSort?: (sort: { key: string; dir: "asc" | "desc" }) => void;
  selected?: string[];
  onSelect?: (ids: string[]) => void;
  /** Row with the keyboard cursor. */
  cursor?: string;
  /** Several rows can be selected, as in an OS file manager: a click selects the row, Ctrl/⌘-click adds or removes it, Shift-click selects the range from the cursor. */
  selectable?: boolean;
  /** The row last clicked (the anchor of a Shift-click). */
  onCursor?: (id: string) => void;
  /** A row was double-clicked. */
  onOpen?: (id: string) => void;
  /** More for one row's element: dragging it, dropping onto it, its context menu, a class; its `onClick` runs before the row is selected. */
  rowProps?: (id: string) => JSX.HTMLAttributes<HTMLTableRowElement> | undefined;
  /**
   * Columns can be resized by dragging a header's right edge (#426); called with the new width when the drag ends.
   * The table then lays its columns out at fixed widths (a column without one gets 160 px) with an empty column
   * after them taking the rest, so a drag moves only that edge.
   */
  onResize?: (key: string, width: number) => void;
  /** Columns can be put in another order by dragging their header (#426), or with Alt ← → on a header that sorts; called with the keys in the new order. */
  onReorder?: (keys: string[]) => void;
  /**
   * A right-click anywhere on the header row, also right of the last column (`column` null), or Shift+F10 or the menu
   * key on a focused header: the place for optional columns (docs/design.md, "Columns"). `at` is where to open the
   * menu; `fit` sizes that column to its widest cell, through `onResize`.
   */
  onHeaderMenu?: (at: HeaderMenuAt, column: string | null, fit: (() => void) | null) => void;
}
/** Where a header's menu opens; `keyboard`: it was asked for with a key, so the menu takes the focus. */
export interface HeaderMenuAt { x: number; y: number; keyboard: boolean }

/** A column's width when the table is resizable and the column names none. */
const COL_W = 160;
const clampWidth = (w: number) => Math.max(48, Math.min(1200, Math.round(w)));

/** How wide a column must be to show every cell whole: its table is laid out freely for one measure, which is never painted. */
function fitWidth(th: HTMLTableCellElement): number {
  const table = th.closest("table")!, was = { css: table.style.cssText, w: th.style.width };
  table.style.tableLayout = "auto"; table.style.width = "max-content"; th.style.width = "auto";
  const w = th.getBoundingClientRect().width;
  table.style.cssText = was.css; th.style.width = was.w;
  return clampWidth(Math.ceil(w));
}

/** A header's right edge: dragging it sizes the column, live; the width is reported once at the end, Esc puts it back. */
function Grip({ th, onDone }: { th: () => HTMLTableCellElement | null; onDone: (w: number) => void }) {
  const down = (e: JSX.TargetedPointerEvent<HTMLSpanElement>) => {
    const el = th();
    if (!el) return;
    e.stopPropagation();
    const w0 = el.getBoundingClientRect().width, was = el.style.width;
    let w = w0;
    dragBorder(e, false, {
      move: (d) => { w = clampWidth(w0 + d); el.style.width = `${w}px`; },
      drop: () => { if (w !== w0) onDone(w); },
      cancel: () => { el.style.width = was; },
    });
  };
  return <span className="oc-table__grip" role="separator" aria-orientation="vertical" title="Drag to resize the column" onPointerDown={down} onClick={(e) => e.stopPropagation()} />;
}

export function Table({ columns = [], rows: flat = [], groups, sort, onSort, selected = [], onSelect, cursor, selectable, onCursor, onOpen, rowProps, onResize, onReorder, onHeaderMenu, className, ...rest }: TableProps) {
  const emit = (ids: string[]) => onSelect && onSelect(ids);
  const ths = useRef(new Map<string, HTMLTableCellElement>());
  // The headers are the items; the cells below follow when the header is dropped.
  const order = useSort("x", (from, to) => onReorder?.(moved(columns.map((c) => c.key), from, to)));
  const fixed = !!onResize;
  const headerMenu = (at: HeaderMenuAt, th: Element | null) => {
    const el = th as HTMLTableCellElement | null, key = el ? columns[el.cellIndex]?.key ?? null : null;
    onHeaderMenu!(at, key, key && onResize ? () => onResize(key, fitWidth(el!)) : null);
  };
  const menuKey = (e: JSX.TargetedKeyboardEvent<HTMLTableCellElement>) => {
    if (e.key !== "ContextMenu" && !(e.key === "F10" && e.shiftKey)) return;
    e.preventDefault(); e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    headerMenu({ x: r.left, y: r.bottom, keyboard: true }, e.currentTarget);
  };
  const rows = groups ? groups.flatMap((g) => (g.collapsed ? [] : g.rows)) : flat;
  const row = (r: TableRow) => {
    const sel = selected.includes(r.id);
    const { className: rowClass, onClick: also, ...more } = rowProps?.(r.id) ?? {};
    const click = (e: JSX.TargetedMouseEvent<HTMLTableRowElement>) => {
      also?.(e);
      if (!selectable) { emit([r.id]); return; }
      emit(clickSelect(rows.map(x => x.id), selected, cursor ?? null, r.id, e)); onCursor?.(r.id);
    };
    return (
      <tr key={r.id} {...more} data-row-id={r.id} aria-selected={sel} className={cx(cursor === r.id && "is-cursor", rowClass as string | undefined)} onClick={click} onDblClick={onOpen ? () => onOpen(r.id) : undefined}>
        {columns.map(c => <td key={c.key} className={cx(c.numeric && "is-num", c.mono && "is-mono")}>{r[c.key]}</td>)}
        {fixed && <td className="oc-table__fill" />}
      </tr>
    );
  };
  return (
    <table role="grid" className={cx("oc-table", fixed && "is-fixed", className)} {...rest}>
      <thead><tr title={onHeaderMenu ? "Right-click for columns" : undefined} onContextMenu={onHeaderMenu ? (e) => { e.preventDefault(); headerMenu({ x: e.clientX, y: e.clientY, keyboard: false }, (e.target as Element).closest("th")); } : undefined}>
        {columns.map((c, i) => {
          const dir = sort && sort.key === c.key ? sort.dir : null;
          return (
            <th key={c.key} ref={(el) => { if (el) ths.current.set(c.key, el); else ths.current.delete(c.key); }} data-sort={onReorder ? "column" : undefined} style={{ width: fixed ? c.width ?? COL_W : c.width, ...order.style(i) }}
              className={cx(c.numeric && "is-num", c.mono && "is-mono", onResize && "is-resizable", onReorder && "is-movable")}
              title={onReorder ? `Drag to move the column${onHeaderMenu ? ", right-click for columns" : ""}` : undefined} tabIndex={onHeaderMenu && !c.sortable ? 0 : undefined}
              onPointerDown={onReorder ? order.start(i) : undefined} onKeyDown={(e) => { if (onReorder) order.keys(i)(e); if (onHeaderMenu) menuKey(e); }} aria-sort={dir ? (dir === "asc" ? "ascending" : "descending") : undefined}>
              {c.sortable
                ? <button type="button" className="oc-table__sort" onClick={() => onSort && onSort({ key: c.key, dir: dir === "asc" ? "desc" : "asc" })}>{c.label}<Icon name={dir === "desc" ? "arrow-down" : dir === "asc" ? "arrow-up" : "sort"} size={12} /></button>
                : c.label}
              {onResize && <Grip th={() => ths.current.get(c.key) ?? null} onDone={(w) => onResize(c.key, w)} />}
            </th>
          );
        })}
        {fixed && <th className="oc-table__fill" aria-hidden="true" />}
        {order.ghost((i) => <div className={cx("oc-table__ghost", columns[i].numeric && "is-num")}>{columns[i].label}</div>)}
      </tr></thead>
      {groups ? groups.map((g) => (
        <tbody key={g.id} className="oc-table__group">
          <tr className={cx("oc-table__group-head", g.onToggle && "is-foldable")} onClick={g.onToggle ? (e) => { if (!(e.target as Element).closest("button, a, input, select") || (e.target as Element).closest(".oc-table__fold")) g.onToggle!(); } : undefined}>
            <th scope="rowgroup" colSpan={columns.length + (fixed ? 1 : 0)}><div className="oc-table__group-row">
              {g.onToggle && <button type="button" className="oc-table__fold" aria-expanded={!g.collapsed} aria-label={g.collapsed ? "Unfold the group" : "Fold the group"}><Icon name={g.collapsed ? "chevron-right" : "chevron-down"} size={14} /></button>}
              {g.head}
            </div></th>
          </tr>
          {!g.collapsed && g.rows.map(row)}
        </tbody>
      )) : <tbody>{rows.map(row)}</tbody>}
    </table>
  );
}
