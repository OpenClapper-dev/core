import type { ButtonProps } from "./Button";
import { Button } from "./Button";
import { cx } from "../util";

/**
 * Something that is on or off, as a button: a large target where a switch would be small (a remote's controls, #709).
 * On is filled and ticked, so it reads without colour and also while disabled. `tone="record"`: red while on, for what runs a recording.
 */
export interface ToggleButtonProps extends Omit<ButtonProps, "variant" | "selected" | "onChange" | "onClick" | "loading" | "iconAfter"> {
  on: boolean;
  onChange: (on: boolean) => void;
  tone?: "accent" | "record";
}

export function ToggleButton({ on, onChange, tone = "accent", icon, className, ...rest }: ToggleButtonProps) {
  return <Button {...rest} variant={on ? "primary" : "secondary"} selected={on} icon={icon ?? (on ? "check" : undefined)} className={cx(on && tone === "record" && "oc-btn--record", className)} onClick={() => onChange(!on)} />;
}
