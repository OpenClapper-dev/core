import type { ComponentChildren, JSX } from "preact";
import { useId, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { cx } from "../util";
import { readLine, useCommit } from "./useCommit";

/** Clicks on the field chrome focus the input instead of blurring it. */
const ocFocusIn = (e: JSX.TargetedMouseEvent<HTMLElement>) => { if ((e.target as Element).closest("button,input,select,textarea")) return; const i = e.currentTarget.querySelector("input"); if (i && !i.disabled) { e.preventDefault(); i.focus(); } };

interface PlainProps extends Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "size" | "icon"> {
  size?: "sm" | "md" | "lg";
  icon?: IconName;
  suffix?: ComponentChildren;
  invalid?: boolean;
}

/**
 * A single-line text field. One whose value is saved takes `onCommit`, never `onChange`: `preact/compat` turns that
 * into `onInput`, a call per key (docs/design.md, "Fields that save").
 */
export interface TextInputProps extends PlainProps {
  /**
   * The field saves: it keeps its own text while it is typed in and hands it on (trimmed) on blur and Enter; Esc puts
   * `value` back, and so does a blank text when the field is `required`. A promise as the answer keeps the text until it settles.
   */
  onCommit?: (text: string) => unknown;
  /**
   * With `onCommit`: why a text cannot be saved, or null when it can. One that cannot is marked while it is typed; on blur
   * and Enter it stays in the field with the reason under it, until it is changed or Esc puts `value` back.
   */
  check?: (text: string) => string | null;
}

export function TextInput({ onCommit, check, ...rest }: TextInputProps) {
  return onCommit ? <CommitInput onCommit={onCommit} check={check} {...rest} /> : <PlainInput {...rest} />;
}

function CommitInput({ value, onCommit, check, invalid, ...rest }: PlainProps & { onCommit: (text: string) => unknown; check?: (text: string) => string | null }) {
  const c = useCommit({ value: String(value ?? ""), onCommit, read: readLine(!!rest.required, check && ((t) => check(t) === null)) });
  // Said once one is done with the text, not while it is still being typed.
  const [refused, setRefused] = useState(false), id = useId();
  const typed = c.text.trim(), wrong = check && c.typed && typed !== "" ? check(typed) : null;
  if (!check) return <PlainInput {...rest} {...c.field} invalid={invalid} />;
  return (
    <span className="oc-checked">
      <PlainInput {...rest} {...c.field} invalid={invalid || wrong !== null} aria-describedby={refused && wrong ? id : undefined}
        onInput={(e) => { setRefused(false); c.field.onInput(e); }} onBlur={() => { if (wrong === null) c.field.onBlur(); else setRefused(true); }} />
      {refused && wrong && <span id={id} className="oc-field__error" role="alert"><Icon name="warning" size={12} />{wrong}</span>}
    </span>
  );
}

function PlainInput({ size = "md", icon, suffix, invalid, disabled, className, style, ...rest }: PlainProps) {
  return (
    <span className={cx("oc-input", size !== "md" && "oc-input--" + size, invalid && "is-invalid", disabled && "is-disabled", className)} style={style} onMouseDown={ocFocusIn}>
      {icon && <Icon name={icon} />}
      <input className="oc-input__el" disabled={disabled} aria-invalid={invalid || undefined} {...rest} />
      {invalid && <Icon name="warning" className="oc-input__state" />}
      {suffix}
    </span>
  );
}
