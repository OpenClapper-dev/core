import { inRange } from "@openclapper/model";
import type { ComponentChildren, JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import type { IconName } from "../core/glyphs";
import { Floating } from "../overlays/Floating";
import { cx } from "../util";
import { useCommit } from "./useCommit";

/** What `DateInput` and `TimeInput` have in common for whoever uses them. */
export interface PickerProps {
  size?: "sm" | "md" | "lg";
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  /** The first and the last value that can be entered, both included. */
  min?: string;
  max?: string;
  className?: string;
  style?: JSX.CSSProperties;
  title?: string;
  "aria-label"?: string;
}
/** The value is saved like any field's (docs/design.md, "Fields that save"); null: emptied, never so when `required`. */
export type PickerValue =
  | { value: string; required: true; onCommit: (value: string) => unknown }
  | { value: string | null; required?: false; onCommit: (value: string | null) => unknown };

/** What a popover works with: the value the field shows, and `pick`, which hands one on and closes unless told to `stay`. */
export interface Picking { value: string | null; pick: (value: string | null, stay?: boolean) => void }

interface FieldProps extends PickerProps {
  value: string | null;
  required?: boolean;
  onCommit: (value: string | null) => unknown;
  /** What a typed text means; null: nothing that can be saved. */
  read: (text: string) => string | null;
  show: (value: string) => string;
  /** One step up or down with an arrow key; big: with Shift. */
  step: (value: string, by: 1 | -1, big: boolean) => string;
  icon: IconName;
  /** Names the popover and the button that opens it, e.g. "Calendar". */
  picker: string;
  children: (p: Picking) => ComponentChildren;
}

/** The field of `DateInput` and `TimeInput`: the text is typed, the icon or Alt with the down arrow opens the popover. */
export function PickerField({ value, required, onCommit, read, show, step, icon, picker, children, min, max, size = "md", invalid, disabled, className, style, title, ...rest }: FieldProps) {
  const host = useRef<HTMLSpanElement>(null), input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const good = (text: string) => { const v = read(text); return v !== null && inRange(v, min, max) ? v : null; };
  // The draft holds what the field shows, so a text typed another way ("22.12.") is no change when it means the same day.
  const c = useCommit({
    value: value ? show(value) : "",
    read: (t) => { if (!t.trim()) return required ? null : ""; const v = good(t); return v && show(v); },
    onCommit: (t) => onCommit(t ? read(t) : null),
  });
  const now = good(c.text);
  const bad = invalid || (c.typed && c.text.trim() !== "" && now === null);
  const close = () => { setOpen(false); input.current?.focus(); };
  const pick = (v: string | null, stay?: boolean) => { c.type(v ? show(v) : ""); c.commit(); if (!stay) close(); };

  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && e.altKey) { e.preventDefault(); setOpen(true); return; }
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !e.altKey) {
      e.preventDefault();
      const to = now && step(now, e.key === "ArrowUp" ? 1 : -1, e.shiftKey);
      if (to && inRange(to, min, max)) c.type(show(to));
      return;
    }
    c.field.onKeyDown(e);
  };
  // An arrow held down is one change, handed on when it is let go. A text typed and not readable yet stays.
  const onKeyUp = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => { if ((e.key === "ArrowUp" || e.key === "ArrowDown") && now) c.commit(); };
  // A click into the field selects its text, to be typed over; once in it, a click places the caret.
  const entering = useRef(false);
  const onDown = (e: JSX.TargetedMouseEvent<HTMLSpanElement>) => {
    const i = input.current;
    if (!i || (e.target as Element).closest("button")) return;
    entering.current = i.ownerDocument.activeElement !== i;
    if (e.target !== i) { e.preventDefault(); i.focus(); }
  };
  const onClick = () => { const i = input.current; if (i && entering.current && i.selectionStart === i.selectionEnd) i.select(); entering.current = false; };

  return (
    <span ref={host} className={cx("oc-input", "oc-picker", size !== "md" && "oc-input--" + size, bad && "is-invalid", disabled && "is-disabled", className)} style={style} title={title} onMouseDown={onDown} onClick={onClick}>
      <button type="button" className="oc-input__btn oc-picker__open" tabIndex={-1} disabled={disabled} aria-label={`Open the ${picker.toLowerCase()}`} aria-haspopup="dialog" aria-expanded={open} title={`${picker} (Alt + ↓)`} onClick={() => (open ? close() : setOpen(true))}><Icon name={icon} /></button>
      <input ref={input} {...rest} {...c.field} className="oc-input__el" type="text" autoComplete="off" spellcheck={false} disabled={disabled} required={required} aria-invalid={bad || undefined} onFocus={(e) => e.currentTarget.select()} onKeyDown={onKey} onKeyUp={onKeyUp} />
      {bad ? <Icon name="warning" className="oc-input__state" />
        : !required && !disabled && value && <button type="button" className="oc-input__btn" tabIndex={-1} aria-label="Clear" title="Clear" onClick={() => pick(null)}><Icon name="close" size={12} /></button>}
      {open && <Floating anchor={host} onDismiss={() => setOpen(false)}><Surface label={picker} onClose={close}>{children({ value: now, pick })}</Surface></Floating>}
    </span>
  );
}

/** The popover: Esc closes it and nothing around it, Tab stays inside, since it is drawn far from its field in the page. */
function Surface({ label, onClose, children }: { label: string; onClose: () => void; children: ComponentChildren }) {
  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); }
    if (e.key !== "Tab") return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled):not([tabindex='-1'])")];
    const first = all[0], last = all.at(-1), at = e.target;
    if (e.shiftKey ? at === first : at === last) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
  };
  return <div className="oc-popover oc-picker__pop" role="dialog" aria-label={label} onKeyDown={onKey}>{children}</div>;
}
