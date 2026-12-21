// INTERIM (#617): the check of an ID property's pattern (idfield.ts), apart from it so properties.ts can run it
// without importing idfield.ts back (a require cycle on the phone). Composed properties (#609) replace it.

/** The longest pattern; tokens are stored as property ids, so a few parts fill it. */
export const MAX_ID_PATTERN = 400;
const TOKEN = /\{([^{}]*)\}/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Null when a stored pattern is valid: a text with `{<property id>}` tokens and no stray brace. */
export function idPatternError(p: unknown): string | null {
  if (typeof p !== "string" || p.length > MAX_ID_PATTERN || p.includes("\n")) return `an ID has a pattern: one line of at most ${MAX_ID_PATTERN} characters`;
  for (const m of p.matchAll(TOKEN)) if (!UUID.test(m[1])) return "each {…} of an ID's pattern names a property by its id";
  if (/[{}]/.test(p.replace(TOKEN, ""))) return "a brace without its partner in an ID's pattern";
  return null;
}
