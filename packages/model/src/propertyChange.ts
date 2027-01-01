/**
 * What becomes of a property's values when its definition changes (#598): what converts without a loss, what is a
 * conflict a person has to settle, and the rules and guesses the migration step offers for one. The client runs it
 * before saving, the Worker on the save itself, so both call the same values conflicts.
 */
import { isDate, readDate } from "./dates.ts";
import { isEmail, isPhone } from "./contact.ts";
import { periodsText, withoutTimes, type Period } from "./periods.ts";
import { fitValue, fold, isEmptyValue, isLight, LIGHT_LABELS, LIGHTS, valueError, type FieldType, type PropertyDef, type PropertyValue } from "./properties.ts";

/** A value a file has; `parent`: that of the property this one depends on. */
export interface HeldValue { id: string; value: unknown; parent?: unknown }

const isText = (f: FieldType) => f === "text" || f === "long";
/** Kept as a line of text that has to be something: a text that is one converts, the other way always. */
const isContact = (f: FieldType) => f === "phone" || f === "email";
/** The value when it fits the definition, else null. */
const valid = (to: PropertyDef, v: unknown, parent?: unknown): PropertyValue | null => (isEmptyValue(v) || valueError(to, v, parent) ? null : (v as PropertyValue));
/** The option (or the one of several alike) a text names: as written first, else folded. */
const optionLabelled = (to: PropertyDef, text: string): string | null => {
  const t = text.trim(), all = to.options ?? [];
  return (all.find((o) => o.label.trim() === t) ?? all.find((o) => fold(o.label.trim()) === fold(t)))?.id ?? null;
};
/** The labels of a choice's value; null when an option it names is gone. */
const labelsOf = (was: PropertyDef, v: unknown): string | null => {
  const labels = (Array.isArray(v) ? v : [v]).map((x) => was.options?.find((o) => o.id === x)?.label);
  return labels.includes(undefined) ? null : labels.join(", ");
};

function exactly(was: PropertyDef, to: PropertyDef, v: unknown): unknown {
  const from = was.field, at = to.field;
  if (from === at || (isText(from) && isText(at))) return v;
  if (from === "multi" && at === "choice") return Array.isArray(v) && v.length === 1 ? v[0] : null;
  if (from === "choice" && at === "multi") return [v];
  if (isText(at)) {
    if (from === "number" || from === "date" || isContact(from)) return String(v);
    if (from === "choice" || from === "multi") return labelsOf(was, v);
    if (from === "light") return isLight(v) ? LIGHT_LABELS[v] : null;
  }
  if (from === "date" && at === "periods") return [{ from: v, to: v }];
  if (isText(from)) {
    const t = String(v).trim();
    // Only a number written as it would be shown: "007" and "35.0" say more than 7 and 35.
    if (at === "number") return String(Number(t)) === t ? Number(t) : null;
    if (at === "date") return isDate(t) ? t : null;
    if (isContact(at)) return t;
    if (at === "choice") return optionLabelled(to, t);
    if (at === "multi") { const o = optionLabelled(to, t); return o && [o]; }
  }
  return null;
}

/** A value under its changed definition when nothing of it is lost, else null: a conflict. */
export const convertValue = (was: PropertyDef, to: PropertyDef, v: unknown, parent?: unknown): PropertyValue | null =>
  isEmptyValue(v) ? null : valid(to, exactly(was, to, v), parent);

/** The dry run of a change: the values that stay or convert, and those that would lose something. */
export function planChange<T extends HeldValue>(was: PropertyDef, to: PropertyDef, held: readonly T[]): { values: Map<string, PropertyValue>; conflicts: T[] } {
  const values = new Map<string, PropertyValue>(), conflicts: T[] = [];
  for (const h of held) {
    if (isEmptyValue(h.value)) continue;
    const v = convertValue(was, to, h.value, h.parent);
    if (v === null) conflicts.push(h); else values.set(h.id, v);
  }
  return { values, conflicts };
}

// ---------- Settling a conflict ----------

/** The numbers in a text, thousands with commas, a decimal point or comma; a dash inside a word ("4-5") is no minus. */
const numbersIn = (text: string): number[] =>
  [...text.matchAll(/(?:(?<![\w.,])-)?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![\d])|\d+(?:[.,]\d+)?)/g)].map((m) => Number(/,\d{3}(?:\D|$)/.test(m[0]) ? m[0].replace(/,/g, "") : m[0].replace(",", ".")));

/** An old value as text, to read a new one from; null when it has none. */
function asText(was: PropertyDef, v: unknown, nameOf: (id: string) => string | undefined): string | null {
  switch (was.field) {
    case "yesno": return v ? "Yes" : "No";
    case "choice": case "multi": return labelsOf(was, v);
    case "light": return isLight(v) ? LIGHT_LABELS[v] : null;
    case "position": { const p = v as { lat: number; lng: number }; return `${p.lat}, ${p.lng}`; }
    case "periods": return periodsText(v as Period[]);
    case "reference": { const names = (v as string[]).map(nameOf); return names.includes(undefined) ? null : names.join(", "); }
    default: return String(v);
  }
}

/**
 * The new value the migration step starts a conflict with, or null: only what the old value itself says ("35 mm" is
 * 35, what is left of a multiple choice). Which of several to keep is for a rule or a person.
 */
export function suggestValue(was: PropertyDef, to: PropertyDef, v: unknown, parent?: unknown, nameOf: (id: string) => string | undefined = () => undefined): PropertyValue | null {
  const exact = convertValue(was, to, v, parent);
  if (exact !== null) return exact;
  if (was.field === to.field) return to.field === "multi" ? fitValue(to, v, parent) : null;
  const text = asText(was, v, nameOf)?.trim();
  if (!text) return null;
  const guess = (): unknown => {
    switch (to.field) {
      case "text": return text.replace(/\s*\n\s*/g, " ");
      case "long": return text;
      case "number": { const n = numbersIn(text); return n.length === 1 ? n[0] : null; }
      // Only with its year: without one a date is guessed from today, and this value may be years old.
      case "date": return /^\D*\d.*\b\d{4}\b|^\d{4}-/.test(text) && !/^[+-]/.test(text) ? readDate(text, "2000-01-01") : null;
      case "choice": return optionLabelled(to, text);
      case "multi": { const all = text.split(",").map((t) => optionLabelled(to, t)); return all.includes(null) ? null : [...new Set(all)]; }
      // The one number or address among other words.
      case "phone": { const all = text.match(/\+?\d[\d\s()/.\-–]*\d/g)?.filter(isPhone) ?? []; return all.length === 1 ? all[0] : null; }
      case "email": { const all = text.split(/[\s,;<>()]+/).filter(isEmail); return all.length === 1 ? all[0] : null; }
      case "periods": { const day = /\b\d{4}\b/.test(text) ? readDate(text, "2000-01-01") : null; return day && [{ from: day, to: day }]; }
      case "yesno": return fold(text) === "yes" ? true : fold(text) === "no" ? false : null;
      case "light": return LIGHTS.find((l) => fold(LIGHT_LABELS[l]) === fold(text)) ?? null;
      default: return null;
    }
  };
  return valid(to, guess(), parent);
}

export interface ChangeRule { id: string; label: string; pick: (v: unknown, parent?: unknown) => PropertyValue | null }

/** The rules that settle every conflict of a change at once; none for most changes. */
export function changeRules(was: PropertyDef, to: PropertyDef): ChangeRule[] {
  const one = (wrap: (x: string) => PropertyValue) => {
    // Among those the new definition takes: an option removed, or not allowed by the parent, is passed over.
    const fits = (v: unknown, parent?: unknown) => (Array.isArray(v) ? (v as string[]) : []).filter((x) => valid(to, wrap(x), parent) !== null);
    const pick = (choose: (list: string[]) => string | undefined) => (v: unknown, parent?: unknown) => { const x = choose(fits(v, parent)); return x === undefined ? null : wrap(x); };
    return [{ id: "first", label: "Keep the first", pick: pick((l) => l[0]) }, { id: "last", label: "Keep the last", pick: pick((l) => l.at(-1)) }, pick] as const;
  };
  if (was.field === "multi" && to.field === "choice") {
    const [first, last, pick] = one((x) => x);
    return [first, last, { id: "order", label: "Keep the one that comes first in the options", pick: pick((l) => to.options?.find((o) => l.includes(o.id))?.id) }];
  }
  if (was.field === "reference" && to.field === "reference" && !to.many) { const [first, last] = one((x) => [x]); return [first, last]; }
  if (was.field === "periods" && to.field === "periods") return [{ id: "days", label: "Keep the days, without the times", pick: (v) => valid(to, withoutTimes(v as Period[])) }];
  if (isText(was.field) && to.field === "number") return [{ id: "number", label: "Take the first number in the text", pick: (v) => valid(to, numbersIn(String(v))[0]) }];
  return [];
}

/** Conflicts with the same old value, the most files first; between multiple choices, those with the same option that is gone. */
export function conflictGroups(was: PropertyDef, to: PropertyDef, conflicts: readonly HeldValue[]): { key: string; old: unknown; ids: string[] }[] {
  const byOption = was.field === "multi" && to.field === "multi", kept = new Set((to.options ?? []).map((o) => o.id));
  const out = new Map<string, { key: string; old: unknown; ids: string[] }>();
  for (const c of conflicts) {
    for (const old of byOption ? (c.value as string[]).filter((x) => !kept.has(x)).map((x) => [x]) : [c.value]) {
      const key = JSON.stringify(old);
      if (!out.has(key)) out.set(key, { key, old, ids: [] });
      out.get(key)!.ids.push(c.id);
    }
  }
  return [...out.values()].sort((a, b) => b.ids.length - a.ids.length);
}
