/**
 * Preferences in step (#709): the account's preferences file is changed by every Studio and phone it is open on, each
 * its own keys. The two rules both follow when the server's file comes in.
 */

/** Which answer about the file a client has: the file, and when it was last changed there. */
export interface HadPreferences { id: string; at: string }
interface Dated { id: string; created_at: string; updated_at?: string | null }
export const hadPreferences = (f: Dated): HadPreferences => ({ id: f.id, at: f.updated_at ?? f.created_at });

/** Whether an answer is older than the one a client has: it was asked for before a save, and came in after it. */
export const isOlderAnswer = (f: Dated, had: HadPreferences | null | undefined): boolean => !!had && had.id === f.id && hadPreferences(f).at < had.at;

/** The server's preferences with the keys changed here and not saved yet as they are here. */
export function withUnsaved<T extends object>(theirs: T, here: T, unsaved: Iterable<string>): T {
  const out = { ...theirs } as Record<string, unknown>;
  for (const k of unsaved) out[k] = (here as Record<string, unknown>)[k];
  return out as T;
}
