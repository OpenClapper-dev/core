// INTERIM (#617): the property field type "id", a quick, minimal ID made from other properties for the shot list.
// Deliberately not the design of composed properties (#609), which replaces it: revisit then. Its value is never
// stored; it is composed from the file's other values by a pattern whenever it is read.
import { valueText, type FieldType, type PropertyDef } from "./properties.ts";

export { idPatternError, MAX_ID_PATTERN } from "./idpattern.ts";

/** The field types an ID may name: their value reads as a short text. Not another ID. */
export const ID_PART_TYPES: readonly FieldType[] = ["text", "number", "choice", "light"];

const TOKEN = /\{([^{}]*)\}/g;

/** The parts a pattern names, in order: property ids as stored, names as typed. */
export const idTokens = (pattern: string): string[] => [...pattern.matchAll(TOKEN)].map((m) => m[1].trim());

/**
 * An ID from its pattern: every token becomes that part's value text, an empty or unknown part becomes nothing, the
 * rest stays as typed. Null when no part has a value: a file whose parts are empty has no ID.
 */
export function composeId(pattern: string, valueOf: (token: string) => string | undefined): string | null {
  let any = false;
  const out = pattern.replace(TOKEN, (_, t: string) => { const v = (valueOf(t.trim()) ?? "").trim(); if (v) any = true; return v; });
  return any ? out.trim() : null;
}

type Def = { id: string; name: string; def: PropertyDef };

/** A file's ID by an ID property: its parts' values as text (only the field types an ID may name). */
export function idOf(pattern: string, values: Record<string, unknown> | undefined, defs: readonly Def[]): string | null {
  return composeId(pattern, (id) => { const d = defs.find((x) => x.id === id); return d && ID_PART_TYPES.includes(d.def.field) ? valueText(d.def, values?.[id]) : undefined; });
}

/** The stored pattern as the editor shows it: `{<property id>}` → `{Name}`; a token naming no property stays as it is. */
export function patternToNames(pattern: string, defs: readonly Def[]): string {
  return pattern.replace(TOKEN, (all, t: string) => { const d = defs.find((x) => x.id === t.trim()); return d ? `{${d.name}}` : all; });
}

/**
 * A typed pattern as stored: `{Name}` → `{<property id>}` (names matched ignoring case and spaces at the ends, among
 * the properties an ID may name). `unknown` lists what names nothing it can use; such a pattern is not saved.
 */
export function patternFromNames(text: string, defs: readonly Def[]): { pattern: string; unknown: string[] } {
  const unknown: string[] = [];
  const pattern = text.replace(TOKEN, (all, t: string) => {
    const n = t.trim().toLowerCase();
    const d = defs.find((x) => ID_PART_TYPES.includes(x.def.field) && (x.name.trim().toLowerCase() === n || x.id === t.trim()));
    if (d) return `{${d.id}}`;
    unknown.push(t.trim());
    return all;
  });
  return { pattern, unknown };
}
