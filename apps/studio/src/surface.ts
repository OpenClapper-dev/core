/**
 * The page of an extra OS window (surface.html#<surface>, #567). It holds no Studio of its own: it hands itself to the
 * page that opened it, which draws into it (wm/osWindows.ts). It is there for what only this side can do: ask again after
 * either page was loaded afresh, and go when the Studio is gone.
 */
declare global {
  interface Window {
    /** The Studio takes an extra OS window: "taken", or "gone" when it has no such surface now. Undefined while its desktop is not there yet. */
    openclapperSurface?: (extra: Window) => "taken" | "gone";
    /** The Studio's page goes away (a reload, or for good): the window asks for the next one. */
    openclapperLeft?: () => void;
  }
}

const ASK_MS = 150, LOOK_MS = 700;
/** How long the Studio may take to come back after a reload, signing in not included: then the window closes, and its taskbar offers to reopen it. */
const PATIENCE_MS = 25_000;
let since = Date.now(), taken = false;

/** The Studio that opened this window, null when there is none any more or another site stands in its place. */
function studio(): Window | null {
  try { const o = window.opener as Window | null; return o && !o.closed && o.location.origin === location.origin ? o : null; } catch { return null; }
}
function leave() {
  window.close();
  // The browser closes only what a page opened: a window it brought back by itself stays, and says what it is.
  document.body.style.cssText = "margin:0;height:100vh;display:grid;place-items:center;font:15px/1.5 system-ui,sans-serif;text-align:center";
  document.body.textContent = "This window belongs to a Studio that is not open any more. Close it; the Studio’s taskbar offers to reopen it.";
}
function ask() {
  const o = studio();
  if (!o || Date.now() - since > PATIENCE_MS) { leave(); return; }
  const answer = o.openclapperSurface?.(window);
  if (answer === "gone") { leave(); return; }
  if (answer === "taken") taken = true; else setTimeout(ask, ASK_MS);
}
window.openclapperLeft = () => { if (!taken) return; taken = false; since = Date.now(); setTimeout(ask, ASK_MS); };
setInterval(() => { if (taken && !studio()) leave(); }, LOOK_MS);
ask();

export {};
