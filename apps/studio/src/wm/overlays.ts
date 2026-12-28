import { useEffect, useState } from "preact/hooks";
import { activePage, onPages, pageOf } from "../pages";
import { MAIN } from "./wm";

/**
 * The shell's global overlays (Go to…, the shortcut sheet, the task view, the launcher), opened from any app: the
 * shell renders them above every window of the OS window they were opened in. One at a time.
 */
export type OverlayId = "palette" | "sheet" | "taskview" | "launcher";
let open: { id: OverlayId; page: string } | null = null;
const listeners = new Set<() => void>();
export function openOverlay(o: OverlayId | null) { open = o && { id: o, page: activePage() }; for (const cb of listeners) cb(); }
export const closeOverlay = () => openOverlay(null);
onPages(() => { if (open && !pageOf(open.page)) closeOverlay(); });
/** The overlay of an OS window, if one is open there. */
export function useOverlay(page = MAIN): OverlayId | null {
  const get = () => (open?.page === page ? open.id : null), [o, setO] = useState(get);
  useEffect(() => { const cb = () => setO(get()); cb(); listeners.add(cb); return () => { listeners.delete(cb); }; }, [page]);
  return o;
}
