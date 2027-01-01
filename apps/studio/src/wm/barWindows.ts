import { MAIN, type Win } from "./wm.ts";

/** What a person set about several bars and desktops (Settings › Taskbar, #735). */
export interface BarRule {
  /** An extra OS window has a taskbar of its own. */
  extraBar: boolean;
  /** Which bars have a window's button: that of the OS window it stands in, the main one too, or every one. */
  extraWindows: "own" | "main" | "all";
  /** The windows of the other desktops have buttons, too. */
  desks: "this" | "all";
}

/**
 * The windows a surface's taskbar has buttons for, in the windows' order. Without bars of their own the extra OS windows'
 * windows are on the main one, or a minimised one could not be brought back. Another desktop's windows stand on no OS
 * window that is there now: they are the main bar's, and every bar's where every bar has all. What waits for an OS window
 * that is not open is left to Reopen.
 */
export function barWindows(all: readonly Win[], at: { surface: string; desk: string; shown: ReadonlySet<string> }, rule: BarRule): Win[] {
  const where = rule.extraWindows === "own" && !rule.extraBar ? "main" : rule.extraWindows, others = where === "all" || (where === "main" && at.surface === MAIN);
  return all.filter((w) => {
    if (w.off) return false;
    if (w.desk !== at.desk) return rule.desks === "all" && (at.surface === MAIN || where === "all");
    return w.surface === at.surface || (others && (w.surface === MAIN || at.shown.has(w.surface)));
  });
}
