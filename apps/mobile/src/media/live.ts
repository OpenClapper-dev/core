import { useEffect } from "react";
import { AppState } from "react-native";
import { canCall, socket, useCanCall } from "../api";
import { useProject } from "../projects";
import { loadLibrary, rereadFile } from "./library";

/**
 * Follows what others change in the project while a screen is in front that two people work on at once (a shot list: one
 * marks on set, one plans in the Studio). The root's socket (`/api/live/root`, docs/api.md) names the files that changed
 * and those are read again; without names the library is. Only while the app is in front, and not on every screen: it
 * costs a connection, and the other tabs load when they are opened.
 */
export function useLiveProject(on: boolean) {
  const id = useProject()?.id, online = useCanCall();
  useEffect(() => {
    if (!on || !id || !online) return;
    let ws: WebSocket | null = null, tries = 0, all = false;
    let retry: ReturnType<typeof setTimeout> | undefined, soon: ReturnType<typeof setTimeout> | undefined;
    const heard = new Set<string>();
    const read = () => {
      const ids = [...heard], whole = all;
      heard.clear(); all = false;
      if (whole) void loadLibrary(); else for (const x of ids) void rereadFile(x);
    };
    const later = () => { clearTimeout(soon); soon = setTimeout(read, 250); };
    const open = () => {
      clearTimeout(retry);
      if (ws || !canCall() || AppState.currentState !== "active") return;
      const s = socket(`/api/live/root?project_id=${id}`);
      ws = s;
      // After a drop: what was missed meanwhile.
      s.onopen = () => { if (tries) { all = true; later(); } tries = 0; };
      s.onmessage = (e) => {
        let m: { type?: unknown; files?: unknown };
        try { m = JSON.parse(String(e.data)) as typeof m; } catch { return; }
        if (m.type !== "changed") return;
        if (Array.isArray(m.files)) { for (const x of m.files) if (typeof x === "string") heard.add(x); } else all = true;
        later();
      };
      s.onclose = () => { if (ws !== s) return; ws = null; retry = setTimeout(open, [2000, 5000, 15000, 30000][Math.min(tries++, 3)]); };
    };
    const close = () => { clearTimeout(retry); const s = ws; ws = null; s?.close(); };
    open();
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") open(); else close(); });
    return () => { sub.remove(); clearTimeout(soon); close(); };
  }, [on, id, online]);
}
