import type { ComponentChildren, JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { cx } from "../util";
import { useGrip } from "./useGrip";

/** A panel with a grip on its inner edge, for inspectors and sidebars: at the left, at the right, along the top or along the bottom. Double-click the grip to go back to the default size. */
export interface ResizablePanelProps extends JSX.HTMLAttributes<HTMLDivElement> {
  side?: "left" | "right" | "top" | "bottom";
  defaultSize?: number;
  min?: number;
  max?: number;
  /** The panel can be closed down to a thin rail: with the button on the rail, or by dragging it well past its smallest size. Dragging the rail back out opens it again. */
  collapsible?: boolean;
  /** Controlled open or closed state, for a button elsewhere that does the same. */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  children?: ComponentChildren;
}

export function ResizablePanel({ side = "left", defaultSize = 220, min = 120, max = 480, collapsible, collapsed, onCollapsedChange, children, className, ...rest }: ResizablePanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(defaultSize);
  const vertical = side === "bottom" || side === "top";
  const [inner, setInner] = useState(false);
  const closed = collapsible ? (collapsed ?? inner) : false;
  const setClosed = (c: boolean) => { if (c === closed) return; setInner(c); if (onCollapsedChange) onCollapsedChange(c); };
  // Closing takes a clear pull past the smallest size; opening again takes a pull to half of it.
  const grip = useGrip(ref, size, setSize, { min, max, fromEnd: side === "right" || side === "bottom", vertical, onRaw: collapsible ? (raw) => { if (!closed && raw < min - 56) { setClosed(true); return false; } if (closed && raw > min / 2) { setClosed(false); return false; } } : undefined });
  const open = side === "left" ? "chevron-right" : side === "right" ? "chevron-left" : side === "top" ? "chevron-down" : "chevron-up";
  if (closed) return (
    <div ref={ref} className={cx("oc-panel", "oc-panel--closed", side !== "left" && `oc-panel--${side}`, className)} {...rest}>
      {/* Keyed apart from the grip: reused as the same element, the release that ends a closing pull would click the rail and reopen the panel. */}
      <button key="rail" type="button" className={cx("oc-panel__rail", vertical && "oc-panel__rail--v", grip.dragging && "is-dragging")} aria-label="Open the panel" title="Open the panel" onClick={() => setClosed(false)} onPointerDown={grip.props.onPointerDown} onPointerUp={grip.props.onPointerUp}><Icon name={open} size={12} /></button>
    </div>
  );
  return (
    <div ref={ref} className={cx("oc-panel", side !== "left" && `oc-panel--${side}`, className)} style={vertical ? { height: size } : { width: size }} {...rest}>
      <div className="oc-panel__body">{children}</div>
      <button key="grip" type="button" role="separator" aria-orientation={vertical ? "horizontal" : "vertical"} aria-label="Resize panel" title="Drag to resize, double-click to reset" aria-valuenow={size} aria-valuemin={min} aria-valuemax={max} className={cx("oc-grip", vertical && "oc-grip--v", grip.dragging && "is-dragging")} onDblClick={() => setSize(defaultSize)} {...grip.props} />
    </div>
  );
}
