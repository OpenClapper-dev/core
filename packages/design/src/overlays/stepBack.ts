import { useEffect, useRef } from "preact/hooks";

/** What is open over the page, the innermost last: each with what closes it. */
const open: (() => void)[] = [];

/**
 * Something that lies over the page and that "back" closes before it leaves the page (a menu, a list, a dialog, a sheet):
 * registered while `close` is there. For a page in a phone app's web view, where Android's back is the way out.
 */
export function useStepBack(close: (() => void) | null | undefined) {
  const now = useRef(close);
  now.current = close;
  useEffect(() => {
    if (!close) return undefined;
    const run = () => now.current?.();
    open.push(run);
    return () => { const i = open.lastIndexOf(run); if (i >= 0) open.splice(i, 1); };
  }, [!!close]);
}
/** Closes the innermost thing that is open; whether there was one. */
export function stepBack(): boolean { const run = open[open.length - 1]; run?.(); return !!run; }
