import { useEffect, useRef, useState } from "preact/hooks";
import { dockPanels, type DockLayout } from "@openclapper/design";
import { getPrefs, onPrefsLoaded, setPrefs } from "./prefs";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The arrangement kept under a key. One that doesn't place exactly the app's panels is from another version: a panel it lacks could not be reached, so the app's own counts. */
function kept(key: string, initial: DockLayout): DockLayout {
  const l = getPrefs().panels[key];
  return l && same(dockPanels(l).sort(), dockPanels(initial).sort()) ? l : initial;
}

/**
 * Where a window's panels sit, kept with the account under the app's id (`variant` for a window of the app with an
 * arrangement of its own), and the way back to `initial`. An open window keeps its arrangement while another window
 * of the app is arranged: what an app shows on its own (a tab brought to the front) must not move a second window.
 */
export function usePanels(app: string, initial: DockLayout, variant?: string): [DockLayout, (l: DockLayout) => void, () => void] {
  const key = variant ? `${app}-${variant}` : app;
  const own = useRef(initial);
  const [layout, setLayout] = useState(() => kept(key, own.current));
  // The window may be there before the account's preferences are.
  useEffect(() => { const read = () => setLayout(kept(key, own.current)); read(); return onPrefsLoaded(read); }, [key]);
  const set = (l: DockLayout) => {
    setLayout(l);
    if (!same(l, kept(key, own.current))) setPrefs({ panels: { ...getPrefs().panels, [key]: l } });
  };
  const reset = () => {
    setLayout(own.current);
    const { [key]: _was, ...others } = getPrefs().panels;
    setPrefs({ panels: others });
  };
  return [layout, set, reset];
}
