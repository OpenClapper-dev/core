/**
 * The pattern of a composed property (#609; docs/features/properties.md, "Composed"): literal text and parts, each
 * part a property, a fact of the file or a counter. Only its form is here, apart from what it gives (values.ts), so
 * properties.ts can check a definition without importing values.ts back (a require cycle on the phone).
 */

/** Facts of a file that can be parts. Days are read in UTC, as the filters read them, so every client gives the same. */
export const FACTS = ["name", "type", "created", "taken"] as const;
export type FactId = (typeof FACTS)[number];
export const FACT_LABELS: Record<FactId, string> = { name: "Name", type: "Type", created: "Created", taken: "Taken" };

export const DATE_FORMATS = ["iso", "day", "dayyear", "compact"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** How a part writes its value; what does not apply to its field type is ignored. */
export interface PartFormat {
  /** The short form: a choice's abbreviation, a number without its unit. */
  short?: true;
  /** A number padded to so many digits. */
  digits?: number;
  /** A date; none: as dates are shown everywhere ("Tue 22 Dec 2026"). */
  date?: DateFormat;
  case?: "upper" | "lower";
}
/** What stands in for a part without a value. */
export type Fallback = { text: string } | { property: string };

/** A property of the file; `of`: of a reference, that property of the file it names instead of its name. */
export interface PropertyPart extends PartFormat { property: string; of?: string; fallback?: Fallback }
export interface FactPart extends PartFormat { fact: FactId; fallback?: Fallback }
/**
 * The file's place among its siblings: the files of its type with the same value of `groupBy` (none: all of its
 * type), in the order they were created, of their names or of a property.
 */
export interface CounterPart extends PartFormat { counter: "number" | "letter"; groupBy?: string; orderBy?: string; when?: "several"; fallback?: Fallback }
export type PatternPart = PropertyPart | FactPart | CounterPart;
export type Pattern = (string | PatternPart)[];

/** `orderBy` of a counter that goes by name; any other is a property's id. */
export const BY_NAME = "name";
export const MAX_PARTS = 40;
export const MAX_PATTERN_TEXT = 200;
export const MAX_PART_DIGITS = 6;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown) => typeof v === "string" && UUID.test(v);

function textError(t: string): string | null {
  if (t.length > MAX_PATTERN_TEXT || /[\r\n]/.test(t)) return `text in a pattern is one line of at most ${MAX_PATTERN_TEXT} characters`;
  return /[{}]/.test(t) ? "a brace in a pattern's text" : null;
}

function partError(p: Record<string, unknown>): string | null {
  const kinds = ["property", "fact", "counter"].filter((k) => p[k] !== undefined);
  if (kinds.length !== 1) return "a part is a property, a fact or a counter";
  const own = { property: ["of"], fact: [], counter: ["groupBy", "orderBy", "when"] }[kinds[0] as "property" | "fact" | "counter"];
  for (const k of Object.keys(p)) if (![kinds[0], ...own, "short", "digits", "date", "case", "fallback"].includes(k)) return `a part has no "${k}"`;
  if (p.property !== undefined && !isId(p.property)) return "a part names a property by its id";
  if (p.of !== undefined && !isId(p.of)) return "of names a property by its id";
  if (p.fact !== undefined && !(FACTS as readonly unknown[]).includes(p.fact)) return `a fact is one of: ${FACTS.join(", ")}`;
  if (p.counter !== undefined && p.counter !== "number" && p.counter !== "letter") return "a counter is a number or a letter";
  if (p.groupBy !== undefined && !isId(p.groupBy)) return "groupBy names a property by its id";
  if (p.orderBy !== undefined && p.orderBy !== BY_NAME && !isId(p.orderBy)) return "orderBy is name or a property's id";
  if (p.when !== undefined && p.when !== "several") return "when is several or left out";
  if (p.short !== undefined && p.short !== true) return "short is true or left out";
  if (p.digits !== undefined && !(Number.isInteger(p.digits) && (p.digits as number) >= 1 && (p.digits as number) <= MAX_PART_DIGITS)) return `digits is 1 to ${MAX_PART_DIGITS}`;
  if (p.date !== undefined && !(DATE_FORMATS as readonly unknown[]).includes(p.date)) return `date is one of: ${DATE_FORMATS.join(", ")}`;
  if (p.case !== undefined && p.case !== "upper" && p.case !== "lower") return "case is upper or lower";
  if (p.fallback !== undefined) {
    const f = p.fallback;
    if (!isObj(f) || Object.keys(f).length !== 1 || !(isId(f.property) || (typeof f.text === "string" && f.text !== ""))) return "a fallback is a text or a property";
    if (typeof f.text === "string") return textError(f.text);
  }
  return null;
}

/** Null when a stored pattern has the right form, else what is wrong. Whether its properties exist is not asked here: `composedProblems` (values.ts). */
export function patternError(p: unknown): string | null {
  if (!Array.isArray(p) || p.length > 2 * MAX_PARTS + 1) return `a composed property has a pattern: a list of texts and at most ${MAX_PARTS} parts`;
  if (p.filter((x) => typeof x !== "string").length > MAX_PARTS) return `a pattern has at most ${MAX_PARTS} parts`;
  for (const x of p) {
    const wrong = typeof x === "string" ? textError(x) : isObj(x) ? partError(x) : "a pattern holds texts and parts";
    if (wrong) return wrong;
  }
  return null;
}

/** The properties a part reads: its own, the referenced file's, its fallback, what a counter groups and orders by. */
export const partReads = (p: PatternPart): string[] => [
  ...("property" in p ? [p.property, p.of] : "counter" in p ? [p.groupBy, p.orderBy === BY_NAME ? undefined : p.orderBy] : []),
  p.fallback && "property" in p.fallback ? p.fallback.property : undefined,
].filter((x): x is string => !!x);

/** Those of them whose text it takes: not a reference it only follows, nor what a counter groups by. */
export const partTexts = (p: PatternPart): string[] => [
  "property" in p ? p.of ?? p.property : "counter" in p && p.orderBy !== BY_NAME ? p.orderBy : undefined,
  p.fallback && "property" in p.fallback ? p.fallback.property : undefined,
].filter((x): x is string => !!x);

export const patternParts = (p: Pattern | undefined): PatternPart[] => (p ?? []).filter((x): x is PatternPart => typeof x !== "string");
