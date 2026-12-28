import { useEffect, useState } from "preact/hooks";
import { allPages, eachPage, main } from "./pages";

/**
 * Light, dark, or as the system says. The design system reads `data-theme` on the root element
 * (packages/design tokens.css); index.html sets it before the first paint from the same key. The
 * choice is a preference of the account (prefs.ts); the key in this browser is its copy for that
 * first paint.
 */
export type Theme = "auto" | "light" | "dark";
export const THEMES: readonly Theme[] = ["auto", "light", "dark"];
export const THEME_LABEL: Record<Theme, string> = { auto: "Theme: as the system", light: "Theme: light", dark: "Theme: dark" };
const KEY = "theme";

const read = (): Theme => { try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "auto"; } catch { return "auto"; } };
const dark = () => main?.matchMedia("(prefers-color-scheme: dark)");

let theme = read();
const listeners = new Set<(t: Theme) => void>();
/** Told about every change, whoever made it (prefs.ts keeps the theme with the account). */
export function onTheme(cb: (t: Theme) => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

/** What is showing right now, whichever way it was chosen. */
export const shownTheme = (): "light" | "dark" => { if (theme !== "auto") return theme; const mq = dark(); return mq && mq.matches ? "dark" : "light"; };
function apply() { for (const { view } of allPages()) view.document.documentElement.setAttribute("data-theme", shownTheme()); }
eachPage(apply);
const mq = dark();
if (mq) mq.addEventListener("change", () => { if (theme === "auto") apply(); });

export const getTheme = () => theme;
export function setTheme(t: Theme) {
  theme = t;
  try { if (t === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch { /* private mode: kept for this session */ }
  apply();
  for (const cb of listeners) cb(t);
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, set] = useState(theme);
  useEffect(() => { listeners.add(set); set(theme); return () => { listeners.delete(set); }; }, []);
  return [t, setTheme];
}
