import { appDef, launch } from "../apps/registry";
import { main } from "../pages";
import * as wm from "./wm";
import type { Win } from "./wm";

/**
 * URL ⇄ windows. In: a hash is a launch command, `#/<app>[/<rest>]`: on boot (after the desktop is
 * restored) and on every hashchange it opens or focuses that app's window, so deep links work.
 * Out: the address bar shows the route of the main window's focused window (replaceState, no history entries); the
 * desktop itself is `#/`. An address belongs to the main window: what it opens opens there, also while an extra OS
 * window is in use.
 */
export const DESKTOP_HASH = "#/";
const isDesktopHash = (h: string) => h === "" || h === "#" || h === DESKTOP_HASH;

/** Open (or focus) the window a hash addresses; the desktop hash, or an app this build does not have, opens nothing. */
export function openHash(hash: string) {
  if (isDesktopHash(hash)) return;
  const [app, ...rest] = hash.replace(/^#\/?/, "").split("/");
  const def = appDef(decodeURIComponent(app));
  if (!def) return;
  wm.enterSurface(wm.MAIN);
  // A reload restores the window the address names: an app with several windows would open one more for it.
  const route = rest.join("/"), there = def.multi && wm.getAllWindows().find((w) => !w.panel && w.app === def.id && (w.route ?? "") === route);
  if (there) { wm.focus(there.id); return; }
  launch({ app: def.id, ...def.fromRoute?.(route) });
}

/** The hash for a window: its app, and what the app last reported after it. */
export const windowHash = (w: Win): string => `#/${w.app}${w.route ? `/${w.route}` : ""}`;

/**
 * Keep the address bar on the focused window, and open windows for typed or pasted hashes. Writes
 * only when the focused window or its route changes.
 */
export function startRouteBridge(): () => void {
  let last: string | null = null;
  const sync = () => {
    const id = wm.ownerOf(wm.getMainFocused()), f = id ? wm.getAllWindows().find((w) => w.id === id) : undefined;
    const want = f ? windowHash(f) : DESKTOP_HASH;
    const key = `${f?.id ?? ""} ${want}`;
    if (key === last) return;
    last = key;
    if (main.location.hash !== want && !(isDesktopHash(main.location.hash) && want === DESKTOP_HASH)) main.history.replaceState(main.history.state, "", want);
  };
  const onHash = () => { openHash(main.location.hash); sync(); };
  main.addEventListener("hashchange", onHash);
  const unsub = wm.subscribe(sync);
  sync();
  return () => { main.removeEventListener("hashchange", onHash); unsub(); };
}
