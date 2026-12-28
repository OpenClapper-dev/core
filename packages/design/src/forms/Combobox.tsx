import { matchesSearch } from "@openclapper/model";
import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { Floating } from "../overlays/Floating";
import { Highlight } from "../core/Highlight";
import { Icon } from "../core/Icon";
import { cx } from "../util";

/** Pick one from a long list by typing; arrow keys move the cursor, Enter picks. */
export interface ComboboxProps {
  /** `also`: another name of it, found by typing too and shown after the label. */
  options: { value: string; label: string; also?: string }[];
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  /** Offers "Create “…”" for a typed text that matches no option, so a list can be reused and extended in one field. */
  onCreate?: (label: string) => void;
  size?: "sm" | "md" | "lg";
  invalid?: boolean;
  disabled?: boolean;
  defaultOpen?: boolean;
  className?: string;
  style?: JSX.CSSProperties;
}

export function Combobox({ options = [], value, onChange, onCreate, placeholder, size = "md", invalid, disabled, defaultOpen, className, style }: ComboboxProps) {
  const [open, setOpen] = useState(!!defaultOpen);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const host = useRef<HTMLSpanElement>(null);
  const current = options.find(o => o.value === value);
  const shown = options.filter(o => matchesSearch(query, [o.label, o.also ?? ""]));
  const typed = query.trim();
  const canCreate = !!onCreate && typed !== "" && !options.some(o => o.label.toLowerCase() === typed.toLowerCase());
  const create = () => { if (onCreate) onCreate(typed); setOpen(false); setQuery(""); };
  const pick = (o: { value: string }) => { if (onChange) onChange(o.value); setOpen(false); setQuery(""); };
  const onKey = (e: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setCursor(c => Math.min(c + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)); }
    else if (e.key === "Enter" && open && shown[cursor]) { e.preventDefault(); pick(shown[cursor]); }
    else if (e.key === "Enter" && open && canCreate) { e.preventDefault(); create(); }
    else if (e.key === "Escape") { setOpen(false); setQuery(""); }
  };
  const onDown = (e: JSX.TargetedMouseEvent<HTMLSpanElement>) => {
    if (disabled || (e.target as Element).closest(".oc-listbox")) return;
    const inp = e.currentTarget.querySelector("input");
    if (!inp || e.target === inp) return;
    e.preventDefault();
    if (inp.ownerDocument.activeElement === inp) setOpen(o => !o); else inp.focus();
  };
  return (
    <span ref={host} className="oc-combo" style={style} onMouseDown={onDown}>
      <span className={cx("oc-input", size !== "md" && "oc-input--" + size, invalid && "is-invalid", disabled && "is-disabled", className)}>
        <input className="oc-input__el" role="combobox" aria-expanded={open} aria-invalid={invalid || undefined} disabled={disabled} placeholder={placeholder}
          value={open && query ? query : (!query ? (current ? current.label : value ?? "") : query)}
          onFocus={e => { setOpen(true); e.currentTarget.select(); }} onClick={e => { setOpen(true); if (!query) e.currentTarget.select(); }} onBlur={() => { setOpen(false); setQuery(""); }}
          onInput={e => { setQuery(e.currentTarget.value); setCursor(0); setOpen(true); }} onKeyDown={onKey} />
        <Icon name="chevron-down" />
      </span>
      {open && (
        <Floating anchor={host} matchWidth onDismiss={() => { setOpen(false); setQuery(""); }}><ul className="oc-listbox" role="listbox">
          {shown.length ? shown.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value} className={cx("oc-option", i === cursor && "is-cursor")}
              onMouseDown={e => { e.preventDefault(); pick(o); }} onMouseEnter={() => setCursor(i)}>
              <Icon name="check" className="oc-option__check" /><Highlight text={o.label} query={query} />{o.also && <small className="oc-option__also"><Highlight text={o.also} query={query} /></small>}
            </li>
          )) : !canCreate && <li className="oc-option oc-option--empty">No matches</li>}
          {canCreate && <li role="option" aria-selected={false} className={cx("oc-option", !shown.length && "is-cursor")} onMouseDown={e => { e.preventDefault(); create(); }}><Icon name="plus" className="oc-option__check" style={{ visibility: "visible" }} />Create “{typed}”</li>}
        </ul></Floating>
      )}
    </span>
  );
}
