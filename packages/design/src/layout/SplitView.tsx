import { toChildArray, type ComponentChildren, type JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { cx } from "../util";
import { useGrip } from "./useGrip";

/** Two panes with a draggable grip between them; arrow keys move the grip by 8 px. */
export interface SplitViewProps extends JSX.HTMLAttributes<HTMLDivElement> {
  orientation?: "horizontal" | "vertical";
  /** Size of the first pane, px. */
  defaultSize?: number;
  min?: number;
  max?: number;
  /** Exactly two children. */
  children: ComponentChildren;
}

export function SplitView({ orientation = "horizontal", defaultSize = 200, min = 80, max = 600, children, className, ...rest }: SplitViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(defaultSize);
  const vertical = orientation === "vertical";
  const grip = useGrip(ref, size, setSize, { min, max, vertical });
  const [a, b] = toChildArray(children);
  return (
    <div ref={ref} className={cx("oc-split", vertical && "oc-split--v", className)} {...rest}>
      <div className="oc-split__pane" style={{ flex: "none", [vertical ? "height" : "width"]: size }}>{a}</div>
      <button type="button" role="separator" aria-orientation={vertical ? "horizontal" : "vertical"} aria-label="Resize" aria-valuenow={size}
        className={cx("oc-grip", vertical && "oc-grip--v", grip.dragging && "is-dragging")} {...grip.props} />
      <div className="oc-split__pane" style={{ flex: 1 }}>{b}</div>
    </div>
  );
}
