import type { ComponentChildren, JSX, RefObject } from "preact";
import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { viewOf } from "../drag/session";
import { Floating } from "../overlays/Floating";
import { cx } from "../util";
import { typedTo } from "./overflow.ts";

/** A row of the list: a window, or a pinned app or file that gave way. */
export interface TaskRow {
  id: string;
  title: string;
  icon: ComponentChildren;
  /** Its app's name, said where the title does not say it. */
  app?: string;
  state?: "active" | "running" | "minimized";
  /** Where it stands, when that is not here ("Desktop 2"). */
  note?: string;
  /** What is pinned has no window to close. */
  pin?: boolean;
}

interface TaskListProps {
  anchor: RefObject<HTMLElement>;
  align?: "start" | "end";
  beside?: "left" | "right";
  /** "18 more windows", "Shot · 4 windows". */
  heading: string;
  rows: TaskRow[];
  /** The windows' rows stand under their apps' names. */
  headings?: boolean;
  /** Opened by a drag that rests on the button: the focus stays where it is. */
  dragged?: boolean;
  onPick: (row: TaskRow) => void;
  onClose?: (id: string) => void;
  onMenu?: (id: string, e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  /** What a drag resting on a window's row does. */
  hold?: (id: string) => { "data-drop": string };
  /** `back`: with a key, so the focus goes back to the button. */
  onDone: (back: boolean) => void;
}

/**
 * The list a taskbar's button opens: the windows it has no room for, or those of one app. The focus is in it while it is
 * open: ↑ ↓ Home End go along, a letter to the next name that starts with it, Enter to the window, Del closes it, Esc
 * the list; the menu key opens the row's menu.
 */
export function TaskList({ anchor, align = "end", beside, heading, rows, headings, dragged, onPick, onClose, onMenu, hold, onDone }: TaskListProps) {
  const box = useRef<HTMLDivElement>(null), typed = useRef({ text: "", at: 0 }), [cursor, setCursor] = useState(-1);
  // Nothing is pointed at to begin with but the active window; a row that went gives its place to the next one.
  const at = Math.min(cursor < 0 ? Math.max(0, rows.findIndex((r) => r.state === "active")) : cursor, rows.length - 1);
  useEffect(() => { if (!dragged) box.current?.focus({ preventScroll: true }); }, []);
  const go = (i: number) => { const to = Math.max(0, Math.min(rows.length - 1, i)); setCursor(to); box.current?.querySelectorAll("[role=option]")[to]?.scrollIntoView({ block: "nearest" }); };
  const keys = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    const row = rows[at];
    if (e.key === "ArrowDown") go(at + 1 === rows.length ? 0 : at + 1);
    else if (e.key === "ArrowUp") go(at ? at - 1 : rows.length - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(rows.length - 1);
    else if (e.key === "Enter" || e.key === " ") { if (row) onPick(row); }
    else if (e.key === "Delete") { if (row && !row.pin) onClose?.(row.id); }
    else if (e.key === "Escape" || e.key === "Tab") onDone(true);
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const t = typed.current, now = Date.now();
      t.text = (now - t.at < 700 ? t.text : "") + e.key.toLowerCase(); t.at = now;
      const hit = typedTo(t.text, at, rows.map((r) => r.title));
      if (hit >= 0) go(hit);
    } else return;
    e.preventDefault(); e.stopPropagation();
  };
  // Asked for with a key the menu is the row's the cursor is on, not the whole list's.
  const menu = (e: JSX.TargetedMouseEvent<HTMLDivElement>) => {
    const row = e.currentTarget.querySelectorAll<HTMLElement>("[role=option]")[at];
    e.preventDefault(); e.stopPropagation();
    if (e.button >= 0 || !row || !onMenu || (e.target as Element).closest("[role=option]")) return;
    const r = row.getBoundingClientRect(), view = viewOf(row);
    row.dispatchEvent(new view.PointerEvent("contextmenu", { bubbles: true, cancelable: true, button: -1, clientX: r.left + 24, clientY: r.bottom }));
  };
  const windows = rows.filter((r) => !r.pin).length;
  return (
    <Floating anchor={anchor} align={align} beside={beside} onDismiss={() => onDone(false)}>
      <div ref={box} className="oc-menu oc-tasklist" role="listbox" tabIndex={0} aria-label={heading} aria-activedescendant={rows[at] && `oc-row-${rows[at].id}`} onKeyDown={keys} onContextMenu={menu}
        onMouseDown={(e) => e.preventDefault()} onFocusOut={(e) => { const to = e.relatedTarget as Element | null; if (to && !e.currentTarget.contains(to) && !anchor.current?.contains(to) && !to.closest(".oc-menu")) onDone(false); }}>
        {windows > 0 && <div className="oc-menu__heading">{heading}</div>}
        <div className="oc-tasklist__rows">
          {rows.map((r, i) => {
            const facts = [!headings && r.app !== r.title && r.app, r.note, r.state === "minimized" && "Minimised"].filter(Boolean).join(" · ");
            return (
              <Fragment key={r.id}>
                {r.pin && !rows[i - 1]?.pin && <>{i > 0 && <div className="oc-menu__sep" />}<div className="oc-menu__heading">Pinned</div></>}
                {headings && !r.pin && rows[i - 1]?.app !== r.app && <div className="oc-menu__heading">{r.app}</div>}
                <div id={`oc-row-${r.id}`} role="option" aria-selected={r.state === "active"} title={r.title} {...(!r.pin && hold?.(r.id))} className={cx("oc-tasklist__row", i === at && !dragged && "is-cursor", r.state === "active" && "is-active")}
                  onPointerMove={() => { if (i !== at) setCursor(i); }} onClick={() => onPick(r)} onContextMenu={onMenu && ((e) => { e.preventDefault(); e.stopPropagation(); setCursor(i); onMenu(r.id, e); })}
                  onAuxClick={(e) => { if (e.button === 1 && !r.pin) { e.preventDefault(); onClose?.(r.id); } }}>
                  {r.icon}
                  <span className="oc-tasklist__name">{r.title}</span>
                  {facts && <span className="oc-tasklist__facts">{facts}</span>}
                  {!r.pin && onClose && <button type="button" tabIndex={-1} className="oc-tasklist__x" aria-label={`Close ${r.title}`} title="Close" onClick={(e) => { e.stopPropagation(); onClose(r.id); }}><Icon name="close" size={12} /></button>}
                </div>
              </Fragment>
            );
          })}
        </div>
      </div>
    </Floating>
  );
}

