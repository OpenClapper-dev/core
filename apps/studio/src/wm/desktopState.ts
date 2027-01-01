import { getUser } from "../user";
import type { Desk, Size, Surface, Win, WmSnapshot } from "./wm";

/**
 * The window layout of a place: geometry, z-order, the desks and their extra OS windows, per browser and account (a
 * home's windows name what is one's own, #748) in localStorage["desktop.<user>.<place>"], saved debounced. Geometry depends on the screen, so it stays
 * with the browser (docs/rewrite/09-shells.md); pins and icon places are preferences of the account.
 */

/** 4: surfaces (#567). Layouts of an older version are not read. */
const VERSION = 4;
interface Stored { v: number; windows: Omit<Win, "state" | "mark" | "off">[]; zTop: number; focusedId: string | null; desks?: Desk[]; active?: string; surfaces?: Surface[] }

const key = (place: string) => { const u = getUser(); return `desktop.${u.status === "signed-in" ? u.me.user.id : "none"}.${place}`; };

/** The desktop that is shown: what is saved is this one's, also once its account has signed out. */
let shown: string | null = null;
/** The stored layout, or null for a fresh one (also on another version or a parse failure); from now on it is the one that is saved. */
export function load(place: string): WmSnapshot | null {
  shown = key(place);
  try {
    const raw = localStorage.getItem(shown);
    if (!raw) return null;
    const s = JSON.parse(raw) as Stored;
    if (s.v !== VERSION || !Array.isArray(s.windows)) return null;
    const desks = Array.isArray(s.desks) ? s.desks.filter((d) => d && typeof d.id === "string" && typeof d.name === "string") : undefined;
    const size = (z: unknown): z is Size => !!z && typeof (z as Size).w === "number" && typeof (z as Size).h === "number";
    const surfaces = Array.isArray(s.surfaces) ? s.surfaces.filter((x) => x && typeof x.id === "string" && typeof x.desk === "string" && typeof x.n === "number" && size(x.size)).map((x) => ({ ...x, place: x.place && size(x.place) && typeof x.place.x === "number" && typeof x.place.y === "number" ? x.place : undefined })) : undefined;
    return { surfaces, windows: s.windows as Win[], zTop: s.zTop ?? 0, focusedId: s.focusedId ?? null, desks, active: s.active };
  } catch { return null; }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let pending: (() => void) | null = null;
function write(at: string, snap: WmSnapshot) {
  // Launch-intent state is transient; a restored window re-derives it.
  const s: Stored = { v: VERSION, windows: snap.windows.map(({ state: _state, mark: _mark, off: _off, ...w }) => w), zTop: snap.zTop, focusedId: snap.focusedId, desks: snap.desks, active: snap.active, surfaces: snap.surfaces };
  try { localStorage.setItem(at, JSON.stringify(s)); } catch { /* private mode: layout kept for this session */ }
}

/** Debounced (600 ms): drags and z-order changes save as one write. */
export function save(snap: WmSnapshot) {
  const at = shown;
  if (!at) return;
  pending = () => { pending = null; write(at, snap); };
  clearTimeout(timer);
  timer = setTimeout(() => pending?.(), 600);
}

/** Write out a pending save now (project switch, pagehide). */
export function flush() { clearTimeout(timer); pending?.(); }
