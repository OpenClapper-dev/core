// What a window's title bar says of its file (#742): not saved, or somebody else edits it. The Studio's Frame says it here
// for whoever lists the windows (the task manager). Beside the window manager's store: it changes with every save, and
// nobody else has to draw again for it.
import { useEffect, useState } from "preact/hooks";

export interface WindowNotes { saved?: "changed" | "unsaved"; lockedBy?: string }
const notes = new Map<string, WindowNotes>(), listeners = new Set<() => void>();

/** What a window says now; null: nothing, or it is gone. */
export function setNotes(winId: string, n: WindowNotes | null) {
  const was = notes.get(winId), empty = !n?.saved && !n?.lockedBy;
  if (empty ? !was : was?.saved === n!.saved && was?.lockedBy === n!.lockedBy) return;
  if (empty) notes.delete(winId); else notes.set(winId, n!);
  for (const cb of listeners) cb();
}
export function useNotes(): ReadonlyMap<string, WindowNotes> {
  const [, tick] = useState(0);
  useEffect(() => { const cb = () => tick((n) => n + 1); listeners.add(cb); return () => { listeners.delete(cb); }; }, []);
  return notes;
}
