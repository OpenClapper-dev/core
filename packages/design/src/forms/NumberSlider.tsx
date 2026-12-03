import { cx } from "../util";
import { NumberInput } from "./NumberInput";
import { Slider } from "./Slider";

/**
 * A value that is dragged or typed: a slider and, beside it, its number (#551 feedback: a slider alone cannot be
 * set exactly). `factor` shows the value scaled (an opacity of 0–1 as 0–100 %), rounded to `digits`.
 */
export interface NumberSliderProps {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  factor?: number;
  digits?: number;
  label: string;
  className?: string;
}

export function NumberSlider({ value, onChange, min, max, step = 1, unit, factor = 1, digits = 0, label, className }: NumberSliderProps) {
  const k = 10 ** digits, shown = Math.round(value * factor * k) / k;
  return (
    <span className={cx("oc-numslider", className)}>
      <NumberInput size="sm" className="oc-numslider__num" aria-label={label} value={shown} unit={unit} min={min * factor} max={max * factor} step={step * factor} onChange={(n) => onChange(n / factor)} />
      <Slider aria-label={label} min={min} max={max} step={step} value={value} onChange={onChange} />
    </span>
  );
}
