import type { JSX } from "preact";
import { useRef, useState } from "preact/hooks";
import { Icon } from "../core/Icon";
import { cx } from "../util";
import { ColorPicker } from "./ColorPicker";

/** One of the eight categorical colours (1 to 8), or any colour as #rrggbb. */
export type ChosenColor = number | string;
/** A chosen colour as CSS. */
export const colorCss = (c: ChosenColor | null | undefined): string => (c == null || c === 0 ? "var(--text-secondary)" : typeof c === "number" ? `var(--cat-${c})` : c);

/**
 * Colours are always chosen the same way (docs/rewrite/ux-1-files.md): the eight predefined colours
 * and, behind "+", the design system's picker for any other. For a collection's colour and a choice
 * option's alike.
 */
export interface ColorChooserProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "onChange" | "onInput" | "value"> {
  value: ChosenColor | null | undefined;
  /** The colour chosen: a swatch clicked, or the picker let go. Safe to save. */
  onChange: (c: ChosenColor) => void;
  /** Every colour while the picker is dragged (and the value again when Esc takes it back), to show it live; never to save it. */
  onInput?: (c: ChosenColor) => void;
  label: string;
  /** Colours of one's own used before (a canvas keeps them, #551): a second row after the eight, newest first. */
  kept?: readonly string[];
  /** Takes a kept colour out of the row (right-click, or a long press on a touch screen). */
  onForget?: (c: string) => void;
}

export function ColorChooser({ value: stored, onChange, onInput, label, kept, onForget, className, ...rest }: ColorChooserProps) {
  // The colour under the picker while it is dragged: shown here at once, handed on when it is let go.
  const [live, setLive] = useState<string | null>(null);
  const start = useRef<{ was: ChosenColor | null | undefined } | null>(null);
  const value = live ?? stored;
  const own = typeof value === "string";
  // A colour of one's own that the Recent row shows is marked there, not a second time on the own button.
  const inKept = own && !!kept?.some((c) => c.toLowerCase() === (value as string).toLowerCase());
  const titled = !!kept?.length;
  const [open, setOpen] = useState(own && !inKept);
  return (
    <div className={cx("oc-colorchooser", className)} {...rest}>
      {titled && <span className="oc-colorchooser__head">Defaults</span>}
      <div className="oc-swatches" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <button type="button" key={n} role="radio" aria-checked={value === n} aria-label={`Colour ${n}`} className={cx(value === n && "is-on")} style={{ background: `var(--cat-${n})` }} onClick={() => { onChange(n); setOpen(false); }} />)}
        <button type="button" role="radio" aria-checked={own && !inKept} aria-expanded={open} aria-label="A colour of your own" title="A colour of your own" className={cx("oc-swatches__own", own && !inKept && "is-on")} style={{ background: own && !inKept ? value : undefined }} onClick={() => setOpen(!open)}>{(!own || inKept) && <Icon name="plus" size={12} />}</button>
      </div>
      {titled && <span className="oc-colorchooser__head oc-colorchooser__head--rule">Recent</span>}
      {titled && (
        <div className="oc-swatches oc-swatches--kept" role="radiogroup" aria-label={`${label}: used before`}>
          {kept!.map((c) => <button type="button" key={c} role="radio" aria-checked={value === c} aria-label={c} title={onForget ? `${c} (right-click to remove)` : c} className={cx(own && (value as string).toLowerCase() === c.toLowerCase() && "is-on")} style={{ background: c }}
            onClick={() => { onChange(c); setOpen(false); }} onContextMenu={onForget ? (e) => { e.preventDefault(); onForget(c); } : undefined} />)}
        </div>
      )}
      {open && <ColorPicker value={own ? value : "#4f6bd8"} onInput={(c) => { start.current ??= { was: stored }; setLive(c); onInput?.(c ?? start.current.was ?? 0); if (c === null) start.current = null; }}
        // Where `onInput` made it the value already, there is nothing left to hand on.
        onChange={(c) => { start.current = null; setLive(null); if (c !== stored) onChange(c); }} />}
    </div>
  );
}
