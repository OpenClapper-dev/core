import type { ComponentChildren, JSX } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Button } from "../actions/Button";
import { cx } from "../util";
import { useStepBack } from "./stepBack";

/** A modal over a window (or the screen) on a scrim. */
export interface DialogProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "title"> {
  title: ComponentChildren;
  footer?: ComponentChildren;
  onClose?: () => void;
  /** Cover the viewport instead of the nearest positioned ancestor (a window). */
  fixed?: boolean;
  children?: ComponentChildren;
}

export function Dialog({ title, footer, onClose, fixed, children, className, ...rest }: DialogProps) {
  const box = useRef<HTMLDivElement>(null);
  useStepBack(onClose);
  // The keys are the dialog's from the start (Esc, Tab), also where no field of it takes the focus.
  useEffect(() => { const el = box.current; if (el && !el.contains(el.ownerDocument.activeElement)) el.focus({ preventScroll: true }); }, []);
  return (
    <div className={cx("oc-scrim", fixed && "oc-scrim--fixed")} onKeyDown={(e) => { if (e.key === "Escape" && onClose) onClose(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} className={cx("oc-dialog", className)} {...rest}>
        <div className="oc-dialog__head"><span className="oc-dialog__title">{title}</span>{onClose && <Button variant="quiet" size="sm" icon="close" label="Close" onClick={onClose} />}</div>
        <div className="oc-dialog__body">{children}</div>
        {footer && <div className="oc-dialog__foot">{footer}</div>}
      </div>
    </div>
  );
}
