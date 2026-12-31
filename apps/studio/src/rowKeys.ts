import { byKey } from "./hosts";
import { overlayOpen } from "./keys";
import { eachPage } from "./pages";
import * as wm from "./wm/wm";

/** What has a context menu of its own in a list: a table's row, a card, a list's row (set by the design system with `onContextMenu`). */
const ROW = "[data-menurow]", CURRENT = ["aria-selected", "aria-current", "aria-pressed"].map((a) => `${ROW}[${a}="true"]`).join(), LIST = "nav, [role=grid], [role=listbox], ul";

/** The selected row the keys act on, for a menu asked for with the focus on `at`; the row with the keyboard's cursor before others that are selected. */
function rowFor(at: Element): Element | null {
  const own = at.closest(ROW), pick = (el: Element | null | undefined) => el?.querySelector(`${ROW}.is-cursor`) ?? el?.querySelector(CURRENT) ?? null;
  // The arrow keys move the selection, not the focus: that stays on the row that was clicked.
  if (own) return pick(own.closest(".oc-browser__pane, .st-desk") ?? own.closest(LIST)) ?? own;
  const page = at.ownerDocument, focused = wm.getFocusedId(), box = at.closest(".st-filespanel, [data-win-id]") ?? page.querySelector(focused === null ? ".st-desk" : `[data-win-id="${focused}"]`), middle = box?.querySelector(".oc-app__main");
  return middle?.querySelector(ROW) ? pick(middle) : pick(box);
}

/**
 * Shift + F10 and the menu key open the context menu of the selected row (docs/design.md, "Menus"). The browser asks for
 * a menu where the focus is, which is seldom the row the arrow keys selected; so the question is asked again on that
 * row, as if it had been right-clicked, and each list needs its `onContextMenu` only. A text field keeps the browser's
 * menu, and what answers for itself (a header row, a stage) is left alone.
 */
export function startRowKeys(): () => void {
  return eachPage(({ view }) => {
    // Not `e.target`: with the focus nowhere that is whatever lies in the page's corner.
    const ask = (first: boolean) => (e: MouseEvent) => {
      const { body, activeElement } = view.document, at = activeElement ?? body, nowhere = at === body;
      if (!e.isTrusted || !byKey(e) || e.defaultPrevented || (nowhere || !!at.closest(ROW)) !== first) return;
      if (at.closest("input, textarea, select, [contenteditable], th") || overlayOpen(view.document)) return;
      const row = rowFor(at);
      // Nothing selected in the window in use: no menu, and not the desktop's from under it.
      if (!row && !(nowhere && wm.getFocusedId() !== null)) return;
      e.preventDefault(); e.stopPropagation();
      if (!row) return;
      row.scrollIntoView({ block: "nearest" });
      const r = row.getBoundingClientRect();
      row.dispatchEvent(new view.PointerEvent("contextmenu", { bubbles: true, cancelable: true, button: -1, clientX: r.left + Math.min(24, r.width / 2), clientY: r.bottom }));
    };
    const before = ask(true), elsewhere = ask(false);
    view.addEventListener("contextmenu", before, true); view.addEventListener("contextmenu", elsewhere);
    return () => { view.removeEventListener("contextmenu", before, true); view.removeEventListener("contextmenu", elsewhere); };
  });
}
