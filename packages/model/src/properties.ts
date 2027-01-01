/**
 * Properties (docs/rewrite/04-shots.md, 07-organisation.md): the metadata of a file apart from its
 * content. A project keeps one catalogue of definitions, each a file of the type `property` in its
 * Settings folder, attached to any number of file types. A value is one row of `property_values`
 * (file, definition, JSON value). This module is the rules both sides run: what a definition may
 * say, what a value of it may be, which choices a dependent choice offers, and the defaults a new
 * project starts with.
 */

import { isEmail, isPhone, MAX_EMAIL, MAX_PHONE } from "./contact.ts";
import { isDate } from "./dates.ts";
import { patternError, type Pattern } from "./pattern.ts";
import { systemError } from "./breakdown.ts";
import { PERIODS_MEAN, periodsError, type Period, type PeriodsMean } from "./periods.ts";

export const FIELD_TYPES = ["text", "long", "number", "yesno", "choice", "multi", "date", "periods", "phone", "email", "reference", "position", "light", "composed"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export const FIELD_LABELS: Record<FieldType, string> = {
  text: "Text", long: "Long text", number: "Number", yesno: "Yes / no", choice: "Single choice", multi: "Multiple choice", date: "Date", periods: "Periods", phone: "Phone", email: "E-mail", reference: "Reference", position: "Position",
  light: "Light", composed: "Composed",
};

/**
 * The values of the field type "light": the light a file needs (#617, first read by the shot list). Fixed, unlike a
 * choice's options, so the shot list and any other app that plans by the light can rely on them: a fixed API, meant
 * to stay. Stored as the id; no value means any time.
 */
export const LIGHTS = ["dawn", "golden", "day", "dusk", "night"] as const;
export type Light = (typeof LIGHTS)[number];
export const LIGHT_LABELS: Record<Light, string> = { dawn: "Dawn", golden: "Golden hour", day: "Day", dusk: "Dusk", night: "Night" };
/** When each light is, in words; its times on a day: `windowsOf` (shotlist.ts). */
export const LIGHT_SPANS: Record<Light, string> = {
  dawn: "dawn to sunrise", golden: "sunrise to golden hour ends, golden hour starts to sunset", day: "sunrise to sunset", dusk: "sunset to dusk", night: "dusk to the next dawn",
};
export const isLight = (v: unknown): v is Light => (LIGHTS as readonly unknown[]).includes(v);

/** A colour of the design system's eight (1–8), none (0), or any as #rrggbb. */
export type Colour = number | string;
export interface ChoiceOption {
  /** Stays when the label changes, so values survive a rename. */
  id: string;
  label: string;
  color: Colour;
  /** An abbreviation ("CU" for "Close-up"): the option's short form in a composed property. */
  short?: string;
}
/** Where a property is shown: a file type, and whether it is hidden there (its values are kept). */
export interface Attachment { type: string; hidden?: boolean }

export interface PropertyDef {
  field: FieldType;
  /** For choices. */
  options?: ChoiceOption[];
  /** For a choice: its options depend on another single choice's value (line → station). Option ids of the parent → option ids of this one. */
  dependsOn?: { property: string; map: Record<string, string[]> } | null;
  /** For a reference: the file types it may point at (empty: any), and whether it holds several. */
  targets?: string[];
  many?: boolean;
  /** For a number: a unit shown after it. */
  unit?: string;
  /** For periods: what they mean (absent: "out", not available), and whether they can have times (absent: yes). */
  means?: PeriodsMean;
  times?: boolean;
  /** For a composed property: what it is made from (pattern.ts). Its value is calculated when read (values.ts), never stored. */
  pattern?: Pattern;
  /** For a composed property: two files with the same value are marked, nothing is refused. */
  unique?: boolean;
  /** Optional heading that groups properties in the list; visual only. */
  section?: string;
  /** A property the app itself brings (breakdown.ts), by its key; what the app relies on in it is fixed, and it is not deleted. */
  system?: string;
  /** The starter it was made from (`STARTERS`, people.ts), by its key: how a view finds it again under another name. It binds nothing: the property is edited and deleted like any other. */
  starter?: string;
  attached: Attachment[];
  /** Place in the catalogue. */
  order: number;
}

/** A value as stored, per field type. Absent or null: no value (the row is removed). */
export type PropertyValue = string | number | boolean | string[] | { lat: number; lng: number } | Period[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX = /^#[0-9a-f]{6}$/i;
const OPTION_ID = /^[a-z0-9][a-z0-9_-]{0,39}$/i;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const MAX_OPTIONS = 200;
export const MAX_TEXT = 500;
export const MAX_LONG = 20_000;
export const MAX_REFERENCES = 200;
export const MAX_SHORT = 12;
const STARTER_KEY = /^[a-z][a-z.]{0,39}$/;
const TYPE_ID = /^[a-z][a-z0-9-]{0,39}$/;

const colourOk = (c: unknown) => (typeof c === "number" && Number.isInteger(c) && c >= 0 && c <= 8) || (typeof c === "string" && HEX.test(c));
export const isChoice = (f: FieldType) => f === "choice" || f === "multi";

/** Null when the definition is valid, else what is wrong. */
export function definitionError(body: Record<string, unknown>): string | null {
  for (const k of Object.keys(body)) if (!["field", "options", "dependsOn", "targets", "many", "unit", "means", "times", "pattern", "unique", "section", "system", "starter", "attached", "order"].includes(k)) return `a property has no "${k}"`;
  const f = body.field;
  if (!(FIELD_TYPES as readonly unknown[]).includes(f)) return `field must be one of: ${FIELD_TYPES.join(", ")}`;
  const field = f as FieldType;
  if (!Array.isArray(body.attached) || body.attached.length > 40) return "attached must be a list of file types";
  const seen = new Set<string>();
  for (const a of body.attached) {
    if (!isObj(a) || typeof a.type !== "string" || !TYPE_ID.test(a.type)) return "each attachment names a file type";
    if (a.hidden !== undefined && typeof a.hidden !== "boolean") return "hidden is yes or no";
    if (seen.has(a.type)) return `${a.type} is attached twice`;
    seen.add(a.type);
  }
  if (typeof body.order !== "number" || !Number.isFinite(body.order)) return "order must be a number";
  if (body.section !== undefined && (typeof body.section !== "string" || body.section.length > 60)) return "section is a text of at most 60 characters";
  if (isChoice(field)) {
    if (!Array.isArray(body.options) || body.options.length > MAX_OPTIONS) return `a choice has a list of at most ${MAX_OPTIONS} options`;
    const ids = new Set<string>();
    for (const o of body.options) {
      if (!isObj(o) || typeof o.id !== "string" || !OPTION_ID.test(o.id)) return "each option has an id";
      if (typeof o.label !== "string" || !o.label.trim() || o.label.length > 80) return "each option has a label of at most 80 characters";
      if (!colourOk(o.color)) return "an option's colour is 0 to 8 or #rrggbb";
      if (o.short !== undefined && (typeof o.short !== "string" || !o.short.trim() || o.short.length > MAX_SHORT)) return `an option's abbreviation has at most ${MAX_SHORT} characters`;
      if (ids.has(o.id)) return `option id ${o.id} is used twice`;
      ids.add(o.id);
    }
    if (body.dependsOn != null) {
      const d = body.dependsOn;
      if (!isObj(d) || typeof d.property !== "string" || !UUID.test(d.property) || !isObj(d.map)) return "dependsOn names a property and maps its options";
      for (const [k, list] of Object.entries(d.map)) if (!OPTION_ID.test(k) || !Array.isArray(list) || !list.every((x) => typeof x === "string" && ids.has(x))) return "dependsOn maps the parent's options to options of this property";
    }
  } else if (body.options !== undefined || body.dependsOn != null) return "only a choice has options";
  if (field === "reference") {
    if (body.targets !== undefined && !(Array.isArray(body.targets) && body.targets.length <= 20 && body.targets.every((t) => typeof t === "string" && TYPE_ID.test(t)))) return "targets is a list of file types";
    if (body.many !== undefined && typeof body.many !== "boolean") return "many is yes or no";
  } else if (body.targets !== undefined || body.many !== undefined) return "only a reference has targets";
  if (body.unit !== undefined && (field !== "number" || typeof body.unit !== "string" || body.unit.length > 12)) return "only a number has a unit, of at most 12 characters";
  if (body.means !== undefined && (field !== "periods" || typeof body.means !== "string" || !Object.hasOwn(PERIODS_MEAN, body.means))) return `only periods mean something: ${Object.keys(PERIODS_MEAN).join(" or ")}`;
  if (body.times !== undefined && (field !== "periods" || typeof body.times !== "boolean")) return "only periods have times or not";
  if (body.starter !== undefined && (typeof body.starter !== "string" || !STARTER_KEY.test(body.starter))) return "starter is the key of a property a view offers";
  if (body.system !== undefined) { const e = systemError(body); if (e) return e; }
  if (field === "composed") return body.unique !== undefined && typeof body.unique !== "boolean" ? "unique is yes or no" : patternError(body.pattern);
  return body.pattern !== undefined || body.unique !== undefined ? "only a composed property has a pattern" : null;
}

/** Null when the value fits the definition, else what is wrong. `parent` is the value of the property this one depends on. */
export function valueError(def: PropertyDef, v: unknown, parent?: unknown): string | null {
  switch (def.field) {
    case "text": return typeof v === "string" && v.length <= MAX_TEXT && !v.includes("\n") ? null : `a text of one line, at most ${MAX_TEXT} characters`;
    case "long": return typeof v === "string" && v.length <= MAX_LONG ? null : `a text of at most ${MAX_LONG} characters`;
    case "number": return typeof v === "number" && Number.isFinite(v) ? null : "a number";
    case "yesno": return typeof v === "boolean" ? null : "yes or no";
    case "date": return isDate(v) ? null : "a date as YYYY-MM-DD";
    case "periods": return periodsError(v, def.times !== false);
    case "phone": return isPhone(v) ? null : `a phone number of digits, at most ${MAX_PHONE} characters`;
    case "email": return isEmail(v) ? null : `an e-mail address, at most ${MAX_EMAIL} characters`;
    case "light": return isLight(v) ? null : `one of: ${LIGHTS.join(", ")}`;
    case "composed": return "made from its pattern, not set";
    case "position": return isObj(v) && Object.keys(v).length === 2 && typeof v.lat === "number" && typeof v.lng === "number" && Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180 ? null : "a position: latitude and longitude";
    case "reference": {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string" && UUID.test(x))) return "a list of file ids";
      if (!def.many && v.length > 1) return "one file";
      if (v.length > MAX_REFERENCES) return `at most ${MAX_REFERENCES} files`;
      return new Set(v).size === v.length ? null : "a file named twice";
    }
    case "choice": case "multi": {
      const allowed = allowedOptions(def, parent);
      const list = def.field === "choice" ? [v] : v;
      if (def.field === "choice" ? typeof v !== "string" : !Array.isArray(v)) return def.field === "choice" ? "one of the options" : "a list of options";
      for (const x of list as unknown[]) if (typeof x !== "string" || !allowed.some((o) => o.id === x)) return def.dependsOn ? "an option that fits the property it depends on" : "one of the options";
      return def.field === "multi" && new Set(list as string[]).size !== (list as string[]).length ? "an option named twice" : null;
    }
  }
}

/** The options a choice offers now: all, or for a dependent choice those its parent's value allows (none while the parent is empty). */
export function allowedOptions(def: PropertyDef, parent?: unknown): ChoiceOption[] {
  const all = def.options ?? [];
  if (!def.dependsOn) return all;
  const keys = Array.isArray(parent) ? parent : typeof parent === "string" ? [parent] : [];
  const ok = new Set(keys.flatMap((k) => def.dependsOn!.map[k as string] ?? []));
  return all.filter((o) => ok.has(o.id));
}

/** A value set on a file with what it takes along: the choices that depend on it, and on those, lose what no longer fits. What a client shows before the server answers, which does the same. */
export function withDependents(defs: readonly { id: string; def: PropertyDef }[], values: Readonly<Record<string, unknown>>, id: string, value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = { [id]: value };
  for (const at = [id]; at.length;) {
    const parent = at.pop()!;
    for (const d of defs) {
      if (d.def.dependsOn?.property !== parent || d.id in out || isEmptyValue(values[d.id])) continue;
      const fit = fitValue(d.def, values[d.id], out[parent]);
      if (JSON.stringify(fit) !== JSON.stringify(values[d.id])) { out[d.id] = fit; at.push(d.id); }
    }
  }
  return out;
}

/** An empty value: no row. */
export const isEmptyValue = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** The files a value names (a reference), for the `refs` rows of kind "property". */
export const filesNamed = (def: PropertyDef, v: unknown): string[] => (def.field === "reference" && Array.isArray(v) ? (v as string[]) : []);

/** What is left of a value under a definition: all of it, the options of a multiple choice that still exist, or nothing (null). Options are matched by id, so renamed ones stay. A changed definition converts first: `convertValue`. */
export function fitValue(def: PropertyDef, v: unknown, parent?: unknown): PropertyValue | null {
  if (isEmptyValue(v)) return null;
  if (def.field === "multi" && Array.isArray(v)) {
    const ok = new Set(allowedOptions(def, parent).map((o) => o.id));
    const kept = (v as unknown[]).filter((x): x is string => typeof x === "string" && ok.has(x));
    return kept.length ? kept : null;
  }
  return valueError(def, v, parent) ? null : (v as PropertyValue);
}

/** Whether a property is shown on a file of this type. */
export const shownOn = (def: PropertyDef, type: string) => def.attached.some((a) => a.type === type && !a.hidden);
export const attachedTo = (def: PropertyDef, type: string) => def.attached.some((a) => a.type === type);

/** A definition as every reader gets it: a file of the type `property`. */
export interface Named { id: string; name: string; def: PropertyDef }

/** The definitions among a project's files, in catalogue order. One of a field type this version does not know (a phone older than the server) is left out. */
export const definitionsAmong = <F extends { id: string; name: string; type: string; body?: Record<string, unknown> | null }>(files: Iterable<F>): (Named & { file: F })[] =>
  [...files].filter((f) => f.type === "property" && !!f.body && (FIELD_TYPES as readonly unknown[]).includes(f.body.field))
    .map((f) => ({ id: f.id, name: f.name, def: f.body as unknown as PropertyDef, file: f })).sort((a, b) => a.def.order - b.def.order || a.name.localeCompare(b.name));

// ---------- Option ids, and what a view offers to add ----------

/** An option id from its label. */
export const optionId = (label: string, taken: Iterable<string> = []): string => {
  const base = label.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "option";
  const used = new Set(taken);
  let id = base, n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  return id;
};

/** A property a view can add with one click. */
export interface Starter {
  name: string; def: Omit<PropertyDef, "order">;
  /** A choice whose options depend on another starter's: its key, and the map as in `dependsOn`. */
  dependsOn?: { starter: string; map: Record<string, string[]> };
}

/**
 * A new project starts without properties (07-organisation.md, changed by #426): a view that needs one
 * offers to add it, made as the first template had it (09a-places.md). A position on locations for the
 * map, "Set" on shots and "Locations" on sets for who points at a set or a location.
 */
export const STARTERS: Record<"position" | "set" | "locations", Starter> = {
  position: { name: "Position", def: { field: "position", section: "Places", attached: [{ type: "location" }] } },
  set: { name: "Set", def: { field: "reference", targets: ["set"], many: false, section: "Script", attached: [{ type: "shot" }] } },
  locations: { name: "Locations", def: { field: "reference", targets: ["location"], many: true, section: "Places", attached: [{ type: "set" }] } },
};

// ---------- Shown as ----------

/** The property that labels the files of a type instead of their name, by file type (#609); a type that is not there shows the name. */
export type ShownAs = Readonly<Record<string, string>>;

/** What the project's naming files say its file types are shown as; of two files for one type the older counts, as for its pattern. */
export function shownAsAmong(files: Iterable<{ id: string; type: string; created_at: string; body?: Record<string, unknown> | null }>): ShownAs {
  const naming = [...files].filter((f) => f.type === "naming" && f.body).sort((a, b) => (a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1));
  const out: Record<string, string> = {}, seen = new Set<string>();
  for (const { body } of naming) {
    const type = String(body!.for);
    if (seen.has(type)) continue;
    seen.add(type);
    if (typeof body!.shownAs === "string") out[type] = body!.shownAs;
  }
  return out;
}

/** Whether a property can label the files of a type: one line of text, on that type. */
export const canLabel = (def: PropertyDef, type: string) => (def.field === "text" || def.field === "composed") && attachedTo(def, type);

// ---------- Naming patterns ----------

/** Tokens of a naming pattern (04-shots.md, "Names"). Facts of a photo only work on photos. */
export const NAME_TOKENS: Record<string, { label: string; photoOnly?: boolean }> = {
  type: { label: "The file type (Shot, Photo)" },
  counter: { label: "A running number per project and file type" },
  date: { label: "The date it was made, YYYY-MM-DD" },
  time: { label: "The time it was made, HH-MM" },
  device: { label: "The device that took the photo", photoOnly: true },
  focal: { label: "The lens's 35 mm focal length", photoOnly: true },
};
export const MAX_DIGITS = 6;

/** What is wrong with a pattern on a file type, one line per problem; empty when it can be used. */
export function patternProblems(pattern: string, type: string): string[] {
  const out = new Set<string>();
  if (!pattern.trim()) out.add("The pattern is empty.");
  if (pattern.length > 80) out.add("The pattern is longer than 80 characters.");
  for (const m of pattern.matchAll(/\{([^{}]*)\}/g)) {
    const t = NAME_TOKENS[m[1]];
    if (!t) out.add(`{${m[1]}} is not a token.`);
    else if (t.photoOnly && type !== "photo") out.add(`{${m[1]}} only works on photos.`);
  }
  if (/[{}]/.test(pattern.replace(/\{[^{}]*\}/g, ""))) out.add("A brace without its partner.");
  return [...out];
}

export interface NameFacts { type: string; label: string; counter: number; at: Date; device?: string | null; focal?: number | null }

/** The name a pattern gives; a fact that is missing leaves its token out. Collapses what that leaves (double spaces, a dangling separator). */
export function renderName(pattern: string, digits: number, f: NameFacts): string {
  const pad = (n: number, d = 2) => String(n).padStart(d, "0");
  const value = (t: string): string => {
    switch (t) {
      case "type": return f.label;
      case "counter": return String(f.counter).padStart(Math.max(1, Math.min(MAX_DIGITS, digits)), "0");
      case "date": return `${f.at.getFullYear()}-${pad(f.at.getMonth() + 1)}-${pad(f.at.getDate())}`;
      case "time": return `${pad(f.at.getHours())}-${pad(f.at.getMinutes())}`;
      case "device": return f.device ?? "";
      case "focal": return f.focal ? `${Math.round(f.focal)}mm` : "";
      default: return "";
    }
  };
  const name = pattern.replace(/\{([^{}]*)\}/g, (_, t: string) => value(t)).replace(/\s{2,}/g, " ").replace(/^[\s·_-]+|[\s·_-]+$/g, "").trim();
  return (name || `${f.label} ${f.counter}`).slice(0, 120);
}

/** The pattern every type starts with: "Shot 012", "Photo 0142". */
export const defaultPattern = (type: string): { pattern: string; digits: number } => ({ pattern: "{type} {counter}", digits: type === "photo" ? 4 : 3 });

// ---------- Search ----------

const MARKS = /[\u0300-\u036f]/g;

/** Text folded for search: case and accents ignored, so "uber" and "über" find "Über". */
export const fold = (s: string) => s.normalize("NFKD").replace(MARKS, "").toLowerCase().replace(/ß/g, "ss");

/** The words of a query, folded; each has to be found on its own. */
const searchWords = (query: string) => fold(query).split(/\s+/).filter(Boolean);

/** Whether every word of the query is in the name or in one of the values' text. */
export function matchesSearch(query: string, texts: readonly string[]): boolean {
  const words = searchWords(query);
  if (!words.length) return true;
  const hay = texts.map(fold).join("\n");
  return words.every((w) => hay.includes(w));
}

/**
 * Where the words of a query are in a text, as `matchesSearch` finds them: [start, end) in the text as written, in
 * order, touching ones joined. Folding changes lengths ("ß" is two letters folded, an accent written as a character
 * of its own none), so every folded letter remembers which part of the text it came from.
 */
export function matchRanges(text: string, query: string): [number, number][] {
  const words = searchWords(query);
  if (!words.length) return [];
  let bare = "", at = 0;
  const from: number[] = [], to: number[] = [];
  for (const c of text) {
    const end = at + c.length, letters = c.normalize("NFKD").replace(MARKS, "");
    // An accent on its own belongs to the letter before it.
    if (!letters) for (let i = to.length - 1, last = from[i]; i >= 0 && from[i] === last; i--) to[i] = end;
    for (let i = 0; i < letters.length; i++) { from.push(at); to.push(end); }
    bare += letters;
    at = end;
  }
  // Lower case for the whole text at once, as `fold` does it: a final sigma depends on what stands around it.
  const low = bare.toLowerCase(), source: number[] = [];
  let folded = "";
  for (let i = 0; i < low.length; i++) {
    const l = low[i] === "ß" ? "ss" : low[i];
    for (let n = 0; n < l.length; n++) source.push(i);
    folded += l;
  }
  const found: [number, number][] = [];
  for (const w of words) for (let i = folded.indexOf(w); i >= 0; i = folded.indexOf(w, i + 1)) found.push([from[source[i]], to[source[i + w.length - 1]]]);
  const out: [number, number][] = [];
  for (const r of found.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push(r);
  }
  return out;
}

/** The value that explains why a search found a file when its name does not: the first with a word the name lacks, or null. */
export function matchingValue<T extends { text: string }>(query: string, name: string, values: readonly T[]): T | null {
  const inName = fold(name), missing = searchWords(query).filter((w) => !inName.includes(w));
  if (!missing.length) return null;
  return values.find((v) => { const t = fold(v.text); return missing.some((w) => t.includes(w)); }) ?? null;
}
