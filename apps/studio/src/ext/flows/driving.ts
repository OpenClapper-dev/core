// Which flow of this page drives the lights (docs/features/flows.md, "A window per flow", #615): Live, Play, Passive and
// Run belong to one flow at a time. The first flow opened drives; another one does once its window is told to, and when
// the window of the one that drives closes, none does.
import { useEffect, useState } from "preact/hooks";

/** The flow that drives: its name for the other windows, whether it plays from here, and what ends all it does with the lights. */
export interface Driver { id: string; name: string; playing: boolean; stop: () => void }
let driver: Driver | null = null;
const listeners = new Set<() => void>();
const changed = () => { for (const cb of listeners) cb(); };

/** What a flow's commands and claims go under in the hardware link. */
export const sourceOf = (id: string) => `flow:${id}`;
export const getDriver = () => driver;
/** From now on this flow drives; the one that did is stopped. */
export function drive(d: Driver) {
  if (driver?.id === d.id) return;
  const was = driver;
  driver = d;
  was?.stop();
  changed();
}
/** A window's first word: its flow drives when none does. */
export function driveIfFree(d: Driver) { if (!driver) drive(d); }
/** What the others are told of the flow that drives. */
export function tellDriver(id: string, patch: Partial<Omit<Driver, "id">>) {
  if (driver?.id !== id) return;
  driver = { ...driver, ...patch };
  changed();
}
/** Its window closed. */
export function letGo(id: string) {
  if (driver?.id !== id) return;
  driver = null;
  changed();
}
export function useDriver(): Driver | null {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); cb(); return () => { listeners.delete(cb); }; }, []);
  return driver;
}
