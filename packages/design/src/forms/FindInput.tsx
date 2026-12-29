import type { JSX } from "preact";
import { Button } from "../actions/Button";
import { cx } from "../util";
import { SearchInput } from "./SearchInput";

/**
 * Finding in a text that stays as it is (a script), as opposed to a search that filters a list: the field, which match
 * is the current one, and the buttons to the one before and after it. Enter and Shift + Enter in the field do the same.
 */
export interface FindInputProps extends Omit<JSX.HTMLAttributes<HTMLSpanElement>, "onChange"> {
  value: string;
  onChange: (value: string) => void;
  /** How many places match. */
  count: number;
  /** Which of them is the current one, from 0. */
  at: number;
  /** To the next match (1) or the one before (-1); after the last comes the first. */
  onStep: (d: 1 | -1) => void;
  /** Esc in the field. */
  onLeave?: () => void;
  /** The tooltips, with the keys that work outside the field too. */
  tips?: { find?: string; prev?: string; next?: string };
}

export function FindInput({ value, onChange, count, at, onStep, onLeave, tips = {}, className, ...rest }: FindInputProps) {
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter") { e.preventDefault(); onStep(e.shiftKey ? -1 : 1); }
    else if (e.key === "Escape" && onLeave) { e.preventDefault(); e.stopPropagation(); onLeave(); }
  };
  const step = (d: 1 | -1, icon: "chevron-up" | "chevron-down", name: string) => <Button size="sm" variant="quiet" icon={icon} label={name} disabled={!count} onClick={() => onStep(d)} />;
  return (
    <span className={cx("oc-find", className)} {...rest}>
      <SearchInput size="sm" value={value} placeholder="Find" onChange={onChange} title={tips.find} onKeyDown={key} />
      {value && <>
        <span className="oc-find__n" role="status">{count ? `${at + 1} of ${count}` : "No match"}</span>
        {/* The keys stay in the field while its buttons are pressed. */}
        <span className="oc-find__steps" onMouseDown={(e) => e.preventDefault()}>{step(-1, "chevron-up", tips.prev ?? "Previous match")}{step(1, "chevron-down", tips.next ?? "Next match")}</span>
      </>}
    </span>
  );
}
