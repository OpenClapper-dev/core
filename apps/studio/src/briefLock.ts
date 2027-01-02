import { fileType } from "@openclapper/model";
import * as api from "./api";

/** Someone else, or another window, edits the file that was to change. */
export class Held extends Error { by: string | null; constructor(by: string | null) { super("held"); this.by = by; } }

/**
 * Changes a file no window of this page edits, under its edit lock where its type has one: taken for as long as the change
 * takes. `run` gets the lock's token for its save (`as`: one that holds another lock already, where two files change at once). Refused (`Held`) while the lock is someone else's.
 */
export async function underLock<T>(id: string, type: string | undefined, run: (holder: string | undefined) => Promise<T>, as?: string): Promise<T> {
  const holder = fileType(type)?.lockable ? as ?? `b${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}` : undefined;
  if (holder) {
    await api.locksLeft.free(id);
    const got = await api.takeLock(id, holder);
    if (!got.ok) throw new Held(got.lock?.by ?? null);
  }
  try { return await run(holder); } finally { if (holder) await api.releaseLock(id, holder); }
}
