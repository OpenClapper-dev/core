/**
 * What the phone may change in a shot that someone edits in the Studio (#595): nothing under its lock, said in plain
 * words. Pure, so `editing.test.ts` covers what cannot be clicked through here.
 */
export interface Lock { by: string | null; until: string }

/** Who edits, to go before "editing it": the lock names a person by an id, which nobody reads. */
export const editorOf = (by: string | null | undefined, me: string | null): string => (by && by === me ? "You are" : "Someone is");

/** Why the name and the content of a file cannot be changed now, or null. A lock that ran out holds nobody off. */
export function lockedWhy(lock: Lock | null | undefined, me: string | null, now = Date.now()): string | null {
  if (!lock || Date.parse(lock.until) <= now) return null;
  return lock.by !== null && lock.by === me ? "You are editing it in the Studio. Stop editing there to change its name or content here."
    : "Someone is editing it in the Studio. Its name and content can be changed here when they stop.";
}

/** Makes a file that must be listed somewhere; when the listing fails, the file goes again, so none is left that nothing shows. */
export async function makeListed<T>(steps: { make: () => Promise<T>; list: () => Promise<unknown>; remove: () => Promise<unknown> }): Promise<T> {
  const made = await steps.make();
  try { await steps.list(); } catch (e) { await steps.remove().catch(() => undefined); throw e; }
  return made;
}
