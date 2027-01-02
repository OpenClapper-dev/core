/**
 * What is counted for one account after its right password (#544, `rate_limits`): its wrong codes with how often that locked
 * it, and its mails with a code. Both Workers name the counters the same way, since a new password or the operator's reset
 * takes them back: whoever used them up is out by it.
 */
export const COUNTED = ["wrong-code", "wrong-code-locks", "code-mail-hour", "code-mail-day", "proof-mail-hour", "proof-mail-day"] as const;
export const counterOf = (what: (typeof COUNTED)[number], user: string) => `${what}:${user}`;
/** The table's key of something counted: the SHA-256 (hex) of its name. */
export async function counterKey(name: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name))), (b) => b.toString(16).padStart(2, "0")).join("");
}
/** The keys of all of an account's counters as a JSON list: `DELETE FROM rate_limits WHERE key IN (SELECT value FROM json_each(?1))`. */
export const countersOf = async (user: string): Promise<string> => JSON.stringify(await Promise.all(COUNTED.map((what) => counterKey(counterOf(what, user)))));
