import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { nextEntry } from "./place.ts";
import { stepBack } from "./stepBack";

/** Marks the box of a submenu, which lies elsewhere in the page than its menu. */
export const SUBMENU = "data-submenu";
const inSub = (el: Element | null | undefined) => el?.closest?.(`[${SUBMENU}]`);
/** Whether something is in one of the submenus that are open. */
export const isInSubmenu = (t: EventTarget | null): boolean => !!inSub(t as Element | null);

const itemsOf = (menu: Element) => [...menu.querySelectorAll<HTMLButtonElement>(":scope > .oc-menu__item:not(:disabled)")];
/** The innermost menu that is open, from this one on. */
function innermost(menu: HTMLElement): HTMLElement {
  const id = menu.querySelector(":scope > .oc-menu__item[aria-expanded=true]")?.getAttribute("aria-controls"), sub = id ? menu.ownerDocument.getElementById(id) : null;
  return sub ? innermost(sub) : menu;
}

/**
 * The keys of an open menu, the same for a button's menu and a context menu: the arrows, Home, End and a letter move in
 * a list, → and Enter go into a submenu, ← and Esc one step back, Tab closes. They work wherever the focus is while the
 * menu is open; the first of them brings it into the menu, and it goes back when the menu closes, unless the chosen
 * entry put it somewhere of its own (a name to edit). `keys`: opened with a key, so the focus is in it at once.
 * `beside`: it is one of a row of menus: ← and → that go nowhere in it go to the menu before (-1) or after (1), and a
 * key it has no use for reaches nothing under it.
 */
export function useMenuKeys(root: RefObject<HTMLElement>, onClose: (() => void) | undefined, keys?: boolean, beside?: (d: 1 | -1) => void) {
  const close = useRef(onClose), side = useRef(beside);
  close.current = onClose; side.current = beside;
  useEffect(() => {
    const menu = root.current!, doc = menu.ownerDocument, before = doc.activeElement as HTMLElement | null;
    const within = () => { const f = doc.activeElement; return menu.contains(f) || isInSubmenu(f); };
    if (keys) itemsOf(menu)[0]?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const focused = doc.activeElement?.closest<HTMLElement>(".oc-menu"), inside = within(), at = inside && focused ? focused : innermost(menu), list = itemsOf(at);
      // The pointer may have come first: the keys go on from the item it is on.
      const now = list.findIndex((b) => (inside ? b === doc.activeElement : b.matches(":hover") || b.getAttribute("aria-expanded") === "true")), item = list[now];
      const to = nextEntry(e.key, now, list.map((b) => b.querySelector(".oc-menu__label")?.textContent ?? ""), inside);
      if (to >= 0) list[to].focus();
      else if (e.key === "Escape") stepBack();
      else if (e.key === "Tab") close.current?.();
      else if (e.key === "ArrowLeft" && isInSubmenu(at)) stepBack();
      else if (e.key === "ArrowRight" && item?.hasAttribute("aria-haspopup")) item.click();
      else if (side.current) { if (e.key === "ArrowLeft" || e.key === "ArrowRight") side.current(e.key === "ArrowLeft" ? -1 : 1); else if (inside && (e.key === "Enter" || e.key === " ")) return; }
      // Its own, though they do nothing here: they must not reach what lies under the menu.
      else if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault(); e.stopPropagation();
    };
    doc.addEventListener("keydown", key, true);
    return () => { doc.removeEventListener("keydown", key, true); if (within()) before?.focus({ preventScroll: true }); };
  }, []);
}
