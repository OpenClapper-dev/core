import type { JSX } from "preact";
import { useRef } from "preact/hooks";
import { scrollerOf } from "../drag/session";
import { cx } from "../util";

/**
 * The ways to go somewhere, one below the other in a panel that scrolls: folder trees, lists of entries (`Tree`,
 * `SidebarNav`). What is clicked stays under the pointer: when a click leaves less below it (another folder's
 * tree is shorter), the column keeps its length until the person scrolls back, instead of being pushed down.
 * What stands above something must not change with a click on it; that is up to the caller, by its order.
 */
export function Places({ className, children, ...rest }: JSX.HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null), end = useRef<(() => void) | null>(null);
  const hold = () => {
    const el = ref.current!, pane = scrollerOf(el, "y");
    end.current?.();
    if (!pane) return;
    // Down to the end of what is in sight and no further: scrolled back, the empty rest goes.
    const keep = () => {
      const top = el.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      el.style.minHeight = pane.scrollTop > 0 ? `${pane.clientHeight - top}px` : "";
      if (pane.scrollTop <= 0) end.current?.();
    };
    pane.addEventListener("scroll", keep);
    end.current = () => { pane.removeEventListener("scroll", keep); end.current = null; };
    keep();
  };
  return <div ref={ref} className={cx("oc-places", className)} onClickCapture={hold} {...rest}>{children}</div>;
}
