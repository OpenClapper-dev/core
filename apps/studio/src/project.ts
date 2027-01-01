import { useEffect, useState } from "preact/hooks";

/**
 * The place one works in (#748): a project by its id, or Home (place.ts). The desktop, its windows and
 * every app are scoped to it. The one used last is remembered per browser in localStorage["project"], the
 * one of this tab across a reload in sessionStorage. Whether the id still names a project one reaches is
 * the shell's call, once the list is there; so is where a new tab starts (`startAt`).
 */
const of = (s: "localStorage" | "sessionStorage"): string | null => { try { return globalThis[s]?.getItem("project") ?? null; } catch { return null; } };
/** The place used last in this browser. */
export const lastPlace = (): string | null => of("localStorage");
/** The place this tab was in before it was reloaded; null: a fresh start. */
let current = of("sessionStorage");
const listeners = new Set<(id: string | null) => void>();
/** Asked before a switch; any guard resolving false vetoes it (unsaved edits in an app). */
const guards = new Set<(next: string) => boolean | Promise<boolean>>();

export const getProjectId = () => current;

/** Set without asking (the start, the first pick among the places). */
export function setProjectId(id: string) {
  if (id === current) return;
  current = id;
  try { sessionStorage.setItem("project", id); localStorage.setItem("project", id); } catch { /* private mode: kept while the page is open */ }
  for (const cb of listeners) cb(id);
}

/**
 * Switch to another place: every beforeProjectSwitch guard may veto first. Resolves
 * whether the switch happened.
 */
export async function switchProject(id: string): Promise<boolean> {
  if (id === current) return true;
  for (const g of [...guards]) if (!(await g(id))) return false;
  setProjectId(id);
  return true;
}

/** Register a guard for project switches (an app with unsaved edits confirms or vetoes). */
export function beforeProjectSwitch(guard: (next: string) => boolean | Promise<boolean>): () => void {
  guards.add(guard);
  return () => { guards.delete(guard); };
}

export function onProjectChange(cb: (id: string | null) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** The place as state. */
export function useProjectId(): string | null {
  const [id, setId] = useState(current);
  useEffect(() => onProjectChange(setId), []);
  return id;
}
