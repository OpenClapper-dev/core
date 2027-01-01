import type { JSX, Ref } from "preact";
import { createPortal } from "preact/compat";
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { Kbd } from "../core/Kbd";
import type { IconName } from "../core/glyphs";
import { layerOf, viewOf } from "../drag/session";
import { cx } from "../util";
import { FloatOwner } from "./Floating";
import { SUBMENU } from "./menuKeys";
import { floatBeside } from "./place.ts";
import { useStepBack } from "./stepBack";

/** What one can choose in a menu. An `id` is its own in the whole menu, the submenus included. */
export interface MenuItem {
  id: string; label: string; icon?: IconName; kbd?: string; danger?: boolean; disabled?: boolean; checked?: boolean;
  /** Shown where the pointer rests on it: why the entry is off. */
  title?: string;
  /** One of several, with `checked`: choosing it is done with, where a plain check mark is set among others. */
  radio?: boolean;
  /** A submenu: it opens beside the item, which does nothing by itself. */
  items?: MenuItemData[];
  separator?: undefined; heading?: undefined;
}
interface MenuLine { separator: true; heading?: undefined }
interface MenuHeading { heading: string; separator?: undefined }
/** One entry of a menu: an item, a separator or a heading. */
export type MenuItemData = MenuItem | MenuLine | MenuHeading;
/** The same with what it does: an item runs its action, or has a submenu of such entries. */
export type MenuEntry =
  | (Omit<MenuItem, "items"> & { items?: undefined; run: () => void })
  | (Omit<MenuItem, "items"> & { items: MenuEntry[]; run?: undefined })
  | MenuLine | MenuHeading;
/** An entry of a menu, wherever in it it stands. */
export function entryOf(entries: readonly MenuEntry[], id: string): Exclude<MenuEntry, MenuLine | MenuHeading> | undefined {
  for (const e of entries) { if (e.separator || e.heading != null) continue; if (e.id === id) return e; const deeper = e.items && entryOf(e.items, id); if (deeper) return deeper; }
  return undefined;
}
/** Whether a menu stays open after this entry: a check mark that is set among others. */
export const staysOpen = (e: Pick<MenuItem, "checked" | "radio"> | undefined): boolean => !!e && e.checked != null && !e.radio;
/** Runs the entry with this id, wherever in the menu it stands. */
export function runEntry(entries: readonly MenuEntry[], id: string): boolean {
  return entries.some((e) => { if (e.separator || e.heading != null) return false; if (e.items) return runEntry(e.items, id); if (e.id !== id) return false; e.run(); return true; });
}

/** The menu surface shared by dropdown and context menus. */
export interface MenuProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "onSelect"> {
  items: MenuItemData[];
  onSelect?: (id: string) => void;
  /** Item with the keyboard cursor. */
  cursor?: string;
  /** Goes into an entry's submenu in place of opening it beside the entry (a small screen: `DrillMenu`). */
  onInto?: (id: string) => void;
  menuRef?: Ref<HTMLDivElement>;
}

/** A press on a menu takes the focus from a field, which keeps what was typed, but not from a text one writes in: the menu acts on what is selected there. */
export const keepCaret = (e: MouseEvent) => { const at = (e.currentTarget as HTMLElement).ownerDocument.activeElement as HTMLElement | null; if (at?.isContentEditable && !(e.target as HTMLElement).closest("input, textarea, select")) e.preventDefault(); };

/** How long the pointer rests on an item before its submenu opens, and before one that is open gives way to another item: longer, since the way into it leads over its neighbours. */
const OPEN_AFTER = 150, LEAVE_AFTER = 300;

export function Menu({ items = [], onSelect, cursor, onInto, menuRef, className, ...rest }: MenuProps) {
  const hasSlot = items.some((i) => !i.separator && i.heading == null && (i.icon || i.checked != null));
  const [open, setOpen] = useState<{ id: string; keys: boolean } | null>(null), name = useId();
  const timer = useRef<ReturnType<typeof setTimeout>>(), stay = () => clearTimeout(timer.current);
  useEffect(() => stay, []);
  /** The pointer or the keyboard is on an item: after a moment its submenu opens, and another one's closes. */
  const on = (it: MenuItem, opens: boolean) => {
    stay();
    if (onInto || open?.id === it.id || (!open && !(opens && it.items))) return;
    timer.current = setTimeout(() => setOpen(opens && it.items && !it.disabled ? { id: it.id, keys: false } : null), open ? LEAVE_AFTER : OPEN_AFTER);
  };
  return (
    <div ref={menuRef} role="menu" onMouseDown={keepCaret} className={cx("oc-menu", className)} {...rest}>
      {items.map((it, i) => {
        if (it.separator) return <div key={i} role="separator" className="oc-menu__sep" />;
        if (it.heading != null) return <div key={i} className="oc-menu__heading">{it.heading}</div>;
        const shown = open?.id === it.id && !!it.items, list = `${name}-${it.id}`;
        return (
          <button key={it.id} type="button" role={it.radio ? "menuitemradio" : it.checked != null ? "menuitemcheckbox" : "menuitem"} aria-checked={it.checked != null ? !!it.checked : undefined} disabled={it.disabled} title={it.title}
            aria-haspopup={it.items ? "menu" : undefined} aria-expanded={it.items ? shown : undefined} aria-controls={shown ? list : undefined}
            className={cx("oc-menu__item", it.danger && "oc-menu__item--danger", (cursor === it.id || shown) && "is-cursor")}
            onPointerEnter={(e) => { if (e.pointerType !== "touch") on(it, true); }} onFocus={() => on(it, false)}
            // Pressed with a key (no pointer: detail 0) it is entered.
            onClick={(e) => { if (!it.items) { onSelect?.(it.id); return; } if (onInto) { onInto(it.id); return; } stay(); setOpen({ id: it.id, keys: e.detail === 0 }); }}>
            {hasSlot && (it.checked ? <Icon name="check" /> : it.icon ? <Icon name={it.icon} /> : <span className="oc-menu__slot" />)}
            <span className="oc-menu__label">{it.label}</span>
            {it.kbd && <Kbd keys={it.kbd} />}
            {it.items && <Icon name="chevron-right" size={12} />}
            {shown && <Submenu id={list} label={it.label} items={it.items!} keys={open!.keys} onSelect={onSelect} onEnter={stay} onClose={() => { stay(); setOpen(null); }} />}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A submenu beside its item, on the side where it fits. It is drawn over the page like every floating surface, or its
 * menu, which may scroll, would cut it off; the surfaces it was opened from count it as theirs.
 */
function Submenu({ id, label, items, keys, onSelect, onEnter, onClose }: { id: string; label: string; items: MenuItemData[]; keys: boolean; onSelect?: (id: string) => void; onEnter: () => void; onClose: () => void }) {
  const mark = useRef<HTMLSpanElement>(null), box = useRef<HTMLDivElement>(null), own = useContext(FloatOwner);
  const [layer, setLayer] = useState<Element | null>(null);
  useLayoutEffect(() => { setLayer(layerOf(mark.current!)); }, []);
  useStepBack(onClose);
  useLayoutEffect(() => {
    const el = box.current, item = mark.current?.closest<HTMLElement>(".oc-menu__item");
    if (!el || !item) return undefined;
    const view = viewOf(item), off = own?.(el);
    const place = () => {
      const from = item.closest<HTMLElement>(`[${SUBMENU}]`)?.dataset.side === "left" ? "left" : "right";
      const at = floatBeside(item.getBoundingClientRect(), { w: el.offsetWidth, h: el.offsetHeight }, { w: view.innerWidth, h: view.innerHeight }, from);
      el.dataset.side = at.side;
      Object.assign(el.style, { left: `${at.left}px`, top: `${at.top}px`, visibility: "" });
    };
    place();
    view.addEventListener("resize", place); view.addEventListener("scroll", place, true);
    if (keys) el.querySelector<HTMLElement>(".oc-menu__item:not(:disabled)")?.focus({ preventScroll: true });
    return () => {
      off?.(); view.removeEventListener("resize", place); view.removeEventListener("scroll", place, true);
      if (el.contains(el.ownerDocument.activeElement)) item.focus({ preventScroll: true });
    };
  }, [layer]);
  return (
    <>
      <span ref={mark} hidden />
      {layer && createPortal(
        <div ref={box} {...{ [SUBMENU]: "" }} className="oc-floating oc-floating--sub" style={{ visibility: "hidden" }} onPointerEnter={onEnter} onContextMenu={(e) => e.preventDefault()}>
          <Menu id={id} aria-label={label} items={items} onSelect={onSelect} />
        </div>, layer)}
    </>
  );
}
