import type { JSX } from "preact";
import { useEffect, useId, useState } from "preact/hooks";
import { cx } from "../util";

/**
 * The start-up screen's clapper (#523, the owner's pick of three prototypes): while the app loads, the arm rocks a
 * little, the stripes roll slowly along both sticks and the slate names what is loading and counts takes; when it is
 * done the slate says Action and the clapper claps once. Under reduced motion it stands still and only the words change.
 */
export interface BootClapperProps extends Omit<JSX.HTMLAttributes<HTMLDivElement>, "size" | "onDone"> {
  /** What is loading now, in a word or two: the slate's scene. */
  step?: string;
  /** Loading is over: Action, the clap, then `onDone`. */
  done?: boolean;
  /** After the clap has landed: the caller shows the app. */
  onDone?: () => void;
  /** Width in px; the slate's words need about 160 to stay legible. */
  size?: number;
}

/** How long the clap takes before the app may appear. */
export const BOOT_CLAP_MS = 700;
/** A new take this often while loading. */
const TAKE_MS = 1400;

const stripes = (y: number, h: number) => Array.from({ length: 11 }, (_, i) => {
  const x = -60 + i * 24;
  return <polygon key={i} points={`${x},${y + h} ${x + 8},${y} ${x + 20},${y} ${x + 12},${y + h}`} />;
});

export function BootClapper({ step = "Loading", done = false, onDone, size = 176, className, ...rest }: BootClapperProps) {
  const id = useId();
  const [take, setTake] = useState(1);
  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setTake((n) => n + 1), TAKE_MS);
    return () => clearInterval(t);
  }, [done]);
  useEffect(() => {
    if (!done || !onDone) return;
    const t = setTimeout(onDone, BOOT_CLAP_MS);
    return () => clearTimeout(t);
  }, [done, onDone]);
  return (
    <div className={cx("oc-bootclap", done && "is-done", className)} role="status" aria-live="polite" aria-label={done ? "Ready" : `Loading: ${step}`} style={{ width: size }} {...rest}>
      <svg viewBox="0 0 132 112" aria-hidden="true">
        <defs>
          <clipPath id={`${id}a`}><rect x="12" y="30" width="96" height="14" rx="3" /></clipPath>
          <clipPath id={`${id}s`}><rect x="12" y="46" width="96" height="12" rx="2" /></clipPath>
        </defs>
        <g className="oc-bootclap__slate">
          <g className="oc-bootclap__arm">
            <rect x="12" y="30" width="96" height="14" rx="3" fill="currentColor" />
            <g clip-path={`url(#${id}a)`}><g className="oc-bootclap__stripes">{stripes(30, 14)}</g></g>
          </g>
          <rect x="12" y="46" width="96" height="12" rx="2" fill="currentColor" />
          <g clip-path={`url(#${id}s)`}><g className="oc-bootclap__stripes">{stripes(46, 12)}</g></g>
          <rect x="14" y="60" width="92" height="44" rx="5" fill="none" stroke="currentColor" stroke-width="4" />
          <text className="oc-bootclap__label" x="22" y="75">SCENE</text>
          <text className="oc-bootclap__value" x="22" y="91">{done ? "Action" : step}</text>
          <text className="oc-bootclap__label" x="78" y="75">TAKE</text>
          <text key={take} className="oc-bootclap__value oc-bootclap__take" x="78" y="91">{take}</text>
          <line className="oc-bootclap__spark" x1="112" y1="38" x2="120" y2="32" />
          <line className="oc-bootclap__spark" x1="113" y1="45" x2="123" y2="45" />
          <line className="oc-bootclap__spark" x1="112" y1="52" x2="120" y2="58" />
        </g>
      </svg>
    </div>
  );
}
