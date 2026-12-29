import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Floating } from "./Floating";
import { cx } from "../util";

/**
 * A small non-modal surface anchored to a control, for a few fields or details. A select, a menu or a date picker in it
 * opens over it and leaves it open; Esc closes the innermost one.
 */
export interface PopoverProps {
  trigger: ComponentChildren;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end";
  /** The widest it may get, in px (default 280): a few fields fit the default, a small form needs more. */
  maxWidth?: number;
  children?: ComponentChildren;
  className?: string;
}

export function Popover({ trigger, open, defaultOpen, onOpenChange, align = "start", maxWidth, children, className }: PopoverProps) {
  const [inner, setInner] = useState(!!defaultOpen);
  const shown = open != null ? open : inner;
  const host = useRef<HTMLSpanElement>(null);
  // The surface is drawn elsewhere in the page, so its keys do not pass the host: both listen. Esc ends here, not in the window behind.
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && shown) { e.stopPropagation(); set(false); } };
  const set = (v: boolean) => { setInner(v); if (onOpenChange) onOpenChange(v); };
  // Opened from elsewhere (a menu), the keyboard comes along: Esc is this one's.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current, at = el?.ownerDocument.activeElement; if (shown && el && !host.current?.contains(at ?? null) && !el.contains(at ?? null)) el.focus({ preventScroll: true }); }, [shown]);
  return (
    <span ref={host} className={cx("oc-menu-host", align === "end" && "oc-menu-host--end")} onKeyDown={esc}>
      <span onClick={() => set(!shown)} style={{ display: "inline-flex" }}>{trigger}</span>
      {shown && <Floating anchor={host} align={align} onDismiss={() => set(false)}><div ref={box} tabIndex={-1} role="dialog" onKeyDown={esc} className={cx("oc-popover", className)} style={maxWidth ? { maxWidth } : undefined}>{children}</div></Floating>}
    </span>
  );
}
