// The specimen's links (docs/development.md, "The specimen app"): everything is in the hash, `#/<path>?<query>`, so
// any page, board, frame and state inside one can be handed over as a URL.
import { useEffect, useState } from "preact/hooks";

export interface Route { path: string[]; query: URLSearchParams }

/** Fired when the query changes in place (history.replaceState fires no hashchange). */
const CHANGED = "oc-route";

/** The hash as a path and a query. */
export function readRoute(): Route {
  const raw = location.hash.replace(/^#\/?/, "");
  const q = raw.indexOf("?");
  const path = (q < 0 ? raw : raw.slice(0, q)).split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  return { path, query: new URLSearchParams(q < 0 ? "" : raw.slice(q + 1)) };
}

/** A hash for a path and a query. */
export function hashOf(path: readonly string[], query?: URLSearchParams | Record<string, string>): string {
  const qs = new URLSearchParams(query).toString();
  return `#/${path.map(encodeURIComponent).join("/")}${qs ? `?${qs}` : ""}`;
}

/** Re-renders on every change of the hash, the query's in-place changes included. */
export function useRoute(): Route {
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => tick((n) => n + 1);
    addEventListener("hashchange", on); addEventListener(CHANGED, on);
    return () => { removeEventListener("hashchange", on); removeEventListener(CHANGED, on); };
  }, []);
  return readRoute();
}

/**
 * Changes the query in place, without a history entry (a variant switched is not a page to go back to). `replace`
 * starts from an empty query; a null or empty value removes the key.
 */
export function setQuery(changes: Record<string, string | null>, replace = false): void {
  const { path, query } = readRoute();
  const next = replace ? new URLSearchParams() : query;
  for (const [k, v] of Object.entries(changes)) { if (v === null || v === "") next.delete(k); else next.set(k, v); }
  const hash = hashOf(path, next);
  if (hash === location.hash) return;
  history.replaceState(history.state, "", hash);
  dispatchEvent(new Event(CHANGED));
}

/** Messages between a board and the frames it embeds (same origin only). */
export type FrameMessage =
  | { oc: "params"; params: Record<string, string> }
  | { oc: "param"; name: string; value: string | null }
  | { oc: "escape" }
  | { oc: "wheel"; x: number; y: number; dy: number };

/** Inside a frame embedded in a board: tells the board. */
export function toBoard(m: FrameMessage): void {
  if (window.parent !== window) window.parent.postMessage(m, location.origin);
}

/**
 * A value kept in the link's query (`?variant=b`), for a variant or any state worth handing over. On a board it is
 * passed to every frame; set inside a frame it goes up to the board's link and to the other frames, so the board's
 * URL always holds it. For board authors: `const [variant, setVariant] = useParam("variant", "a")`.
 */
export function useParam(name: string, fallback = ""): [string, (value: string | null) => void] {
  const { query } = useRoute();
  const set = (value: string | null) => { setQuery({ [name]: value }); toBoard({ oc: "param", name, value }); };
  return [query.get(name) ?? fallback, set];
}
