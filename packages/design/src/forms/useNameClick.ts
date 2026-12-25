import { useEffect, useRef } from "preact/hooks";
import { viewOf } from "../drag/session";

/** Longer than the pause between the two clicks of a double click, so opening never starts a naming first. */
const PAUSE_MS = 500;

/**
 * Click, pause, click on a name edits it, as in an OS file manager (#587). Call the answer from an item's click, before
 * it changes the selection: `alone` says that the item was already the only selected one. Only a click on the name
 * itself (marked `data-filename`) counts, and any press or key within the pause takes it back: a double click opens.
 */
export function useNameClick(onRename: (id: string) => void) {
  const latest = useRef(onRename);
  latest.current = onRename;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  return (e: MouseEvent, id: string, alone: boolean) => {
    stop.current?.();
    const t = e.target as Element;
    if (!alone || e.detail !== 1 || e.ctrlKey || e.metaKey || e.shiftKey || !t.closest("[data-filename]")) return;
    const win = viewOf(t);
    const end = () => { win.clearTimeout(timer); win.removeEventListener("pointerdown", end, true); win.removeEventListener("keydown", end, true); stop.current = null; };
    const timer = win.setTimeout(() => { end(); latest.current(id); }, PAUSE_MS);
    win.addEventListener("pointerdown", end, true); win.addEventListener("keydown", end, true);
    stop.current = end;
  };
}
