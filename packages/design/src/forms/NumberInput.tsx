import type { JSX } from "preact";
import { Icon } from "../core/Icon";
import { cx } from "../util";
import { useCommit } from "./useCommit";

/** Clicks on the field chrome focus the input instead of blurring it. */
const ocFocusIn = (e: JSX.TargetedMouseEvent<HTMLElement>) => { if ((e.target as Element).closest("button,input,select,textarea")) return; const i = e.currentTarget.querySelector("input"); if (i && !i.disabled) { e.preventDefault(); i.focus(); } };

/** A number with a unit, in tabular mono; arrow keys and steppers change it by `step`. */
export interface NumberInputProps extends Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "size" | "value" | "onChange" | "step" | "min" | "max"> {
  value: number | null;
  /** With `commitOnBlur`, a promise as the answer keeps the typed number until it settles. */
  onChange?: (value: number) => unknown;
  /** Shown after the value, e.g. 'mm'. */
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  size?: "sm" | "md" | "lg";
  invalid?: boolean;
  /**
   * Hand the value on only on Enter, on leaving the field and when an arrow key is let go, not on every key; Esc puts
   * it back. For every value that is saved (docs/design.md, "Fields that save"), and for one whose range would cut a
   * number short while it is typed (a paper's size).
   */
  commitOnBlur?: boolean;
  /** With `commitOnBlur`: the field was left empty. Without it `value` comes back. */
  onClear?: () => unknown;
}

export function NumberInput({ value, onChange, unit, step = 1, min, max, size = "md", invalid, disabled, commitOnBlur, onClear, className, style, ...rest }: NumberInputProps) {
  const clamp = (n: number) => Math.min(max == null ? Infinity : max, Math.max(min == null ? -Infinity : min, n));
  const set = (n: number) => { if (onChange && !Number.isNaN(n)) onChange(clamp(n)); };
  const stored = value == null ? "" : String(value);
  const c = useCommit({
    value: stored,
    onCommit: (t) => (t === "" ? onClear?.() : onChange?.(Number(t))),
    read: (t) => { if (!t.trim()) return onClear ? "" : null; const n = parseFloat(t); return Number.isNaN(n) ? null : String(clamp(n)); },
  });
  const bump = (d: number) => {
    const n = clamp(Math.round(((parseFloat(commitOnBlur ? c.text : stored) || 0) + d * step) * 1e6) / 1e6);
    if (commitOnBlur) c.type(String(n)); else set(n);
  };
  const press = (d: number) => { bump(d); if (commitOnBlur) c.commit(); };
  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp") { e.preventDefault(); bump(1); }
    if (e.key === "ArrowDown") { e.preventDefault(); bump(-1); }
    if (commitOnBlur) c.field.onKeyDown(e);
  };
  // An arrow held down is one change, handed on when it is let go.
  const onKeyUp = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => { if (e.key === "ArrowUp" || e.key === "ArrowDown") c.commit(); };
  return (
    <span className={cx("oc-input", size !== "md" && "oc-input--" + size, invalid && "is-invalid", disabled && "is-disabled", className)} style={style} onMouseDown={ocFocusIn}>
      <input className="oc-input__el oc-num" inputMode="decimal" value={commitOnBlur ? c.text : stored} disabled={disabled} aria-invalid={invalid || undefined}
        onInput={e => { if (commitOnBlur) c.type(e.currentTarget.value); else set(e.currentTarget.value === "" ? 0 : parseFloat(e.currentTarget.value)); }}
        onBlur={commitOnBlur ? c.commit : undefined} onKeyDown={onKey} onKeyUp={commitOnBlur ? onKeyUp : undefined} {...rest} />
      {invalid && <Icon name="warning" className="oc-input__state" />}
      {unit && <span className="oc-input__unit">{unit}</span>}
      <span className="oc-input__steps">
        <button type="button" tabIndex={-1} aria-label="Increase" onClick={() => press(1)}><Icon name="chevron-up" size={10} /></button>
        <button type="button" tabIndex={-1} aria-label="Decrease" onClick={() => press(-1)}><Icon name="chevron-down" size={10} /></button>
      </span>
    </span>
  );
}
