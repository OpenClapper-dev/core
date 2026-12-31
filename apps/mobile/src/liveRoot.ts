import { AppState } from "react-native";
import { canCall, socket } from "./api";

/**
 * A root's socket (`/api/live/root`, docs/api.md), open while the app is in front: it names the files that changed, from
 * any client. `heard` gets their ids, once for a burst; null: anything may have changed (the message names none, or the
 * socket was away). `root`: the query that names the root.
 */
export function followRoot(root: string, heard: (files: string[] | null) => void): { /** Opens it if it can be and is not. */ open: () => void; /** Ends it, for good. */ stop: () => void } {
  let ws: WebSocket | null = null, tries = 0, all = false, over = false;
  let retry: ReturnType<typeof setTimeout> | undefined, soon: ReturnType<typeof setTimeout> | undefined;
  const ids = new Set<string>();
  const tell = () => { const files = all ? null : [...ids]; ids.clear(); all = false; heard(files); };
  const later = () => { clearTimeout(soon); soon = setTimeout(tell, 250); };
  const open = () => {
    clearTimeout(retry);
    if (over || ws || !canCall() || AppState.currentState !== "active") return;
    const s = socket(`/api/live/root?${root}`);
    ws = s;
    // After a drop: what was missed meanwhile.
    s.onopen = () => { if (tries) { all = true; later(); } tries = 0; };
    s.onmessage = (e) => {
      let m: { type?: unknown; files?: unknown };
      try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
      if (m.type !== "changed") return;
      if (Array.isArray(m.files)) { for (const x of m.files) if (typeof x === "string") ids.add(x); } else all = true;
      later();
    };
    s.onclose = () => { if (ws !== s) return; ws = null; retry = setTimeout(open, [2000, 5000, 15000, 30000][Math.min(tries++, 3)]); };
  };
  const close = () => { clearTimeout(retry); const s = ws; ws = null; s?.close(); };
  open();
  const sub = AppState.addEventListener("change", (st) => { if (st === "active") open(); else close(); });
  return { open, stop: () => { over = true; sub.remove(); clearTimeout(soon); close(); } };
}
