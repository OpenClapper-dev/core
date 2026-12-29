import { useSyncExternalStore } from "react";

/** What must be finished before the app is taken off the screen: a photo that is being taken belongs to the camera on it. */
let held = 0;
const listeners = new Set<() => void>();
const tell = () => { for (const cb of listeners) cb(); };
export async function holdScreen<T>(work: () => Promise<T>): Promise<T> {
  held++; tell();
  try { return await work(); } finally { held--; tell(); }
}
export const useHeld = (): boolean => useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => held > 0);
