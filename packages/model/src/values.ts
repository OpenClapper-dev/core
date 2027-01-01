/**
 * How a property's value reads (#609; docs/features/properties.md, "Reading a value"): one contract per field type
 * (its text, its short form, what it sorts by), and the reader every list, search, sort, filter and form goes
 * through, in both clients and in the Worker. A composed property (pattern.ts) has no stored value: the reader
 * makes it when it is asked for, so nobody reads `values` of a file directly to show, find or order something.
 */
import { systemDef } from "./breakdown.ts";
import { isDate, showDate } from "./dates.ts";
import { fileType } from "./files.ts";
import { inOrder, periodsCount, periodsText, type Period } from "./periods.ts";
import { BY_NAME, FACT_LABELS, FACTS, partReads, partTexts, patternParts, type CounterPart, type DateFormat, type FactId, type PartFormat, type Pattern, type PatternPart } from "./pattern.ts";
import { attachedTo, canLabel, isEmptyValue, isLight, LIGHT_LABELS, LIGHTS, MAX_TEXT, type FieldType, type Named, type PropertyDef, type ShownAs } from "./properties.ts";

// ---------- One contract per field type ----------

export type SortKey = string | number;
/** What a file a reference names is called; undefined: it is gone. */
export type Labels = (id: string) => string | undefined;
/** What every field type answers about a value that is not empty (`isEmptyValue`). */
export interface FieldContract {
  /** As a person reads it. */
  text(def: PropertyDef, v: unknown, labelOf: Labels): string;
  /** As short as it still says the same: an abbreviation, a number without its unit. */
  short(def: PropertyDef, v: unknown, labelOf: Labels): string;
  /** What it is ordered by, always of one kind per field type. */
  sort(def: PropertyDef, v: unknown, labelOf: Labels): SortKey;
}

const same = (text: FieldContract["text"]): FieldContract => ({ text, short: text, sort: text });
const list = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : typeof v === "string" ? [v] : []);
const options = (def: PropertyDef, v: unknown) => list(v).flatMap((id) => def.options?.find((o) => o.id === id) ?? []);
const latLng = (v: unknown, digits: number) => { const p = v as { lat: number; lng: number }; return `${p.lat.toFixed(digits)}, ${p.lng.toFixed(digits)}`; };
const written = same((_, v) => String(v));

export const CONTRACT: Record<FieldType, FieldContract> = {
  text: written,
  long: { ...written, short: (_, v) => String(v).trim().split("\n")[0] },
  number: { text: (d, v) => `${String(v)}${d.unit ? ` ${d.unit}` : ""}`, short: (_, v) => String(v), sort: (_, v) => Number(v) },
  yesno: { text: (_, v) => (v ? "Yes" : "No"), short: (_, v) => (v ? "Y" : "N"), sort: (_, v) => (v ? 1 : 0) },
  // In the order of the options, as menus and lanes show them.
  choice: { text: (d, v) => options(d, v)[0]?.label ?? "", short: (d, v) => { const o = options(d, v)[0]; return o?.short ?? o?.label ?? ""; }, sort: (d, v) => (d.options ?? []).findIndex((o) => o.id === v) },
  multi: {
    text: (d, v) => options(d, v).map((o) => o.label).join(", "),
    short: (d, v) => options(d, v).map((o) => o.short ?? o.label).join(","),
    sort: (d, v) => options(d, v).map((o) => String(d.options!.indexOf(o)).padStart(3, "0")).sort().join(),
  },
  date: { text: (_, v) => (isDate(v) ? showDate(v) : String(v)), short: (_, v) => String(v), sort: (_, v) => String(v) },
  periods: { text: (_, v) => periodsText(v as Period[]), short: (_, v) => periodsCount(v as Period[]), sort: (_, v) => inOrder(v as Period[])[0].from },
  phone: written,
  email: written,
  reference: same((_, v, labelOf) => list(v).map((id) => labelOf(id) ?? "Missing file").join(", ")),
  position: { text: (_, v) => latLng(v, 5), short: (_, v) => latLng(v, 3), sort: (_, v) => (v as { lat: number }).lat },
  light: { text: (_, v) => (isLight(v) ? LIGHT_LABELS[v] : ""), short: (_, v) => (v === "golden" ? "Golden" : isLight(v) ? LIGHT_LABELS[v] : ""), sort: (_, v) => LIGHTS.indexOf(v as (typeof LIGHTS)[number]) },
  // The reader hands in the value it made.
  composed: written,
};

/** A value at hand as a person reads it (an old value in the migration step). A file's value is read with `propertyReader`. */
export const valueText = (def: PropertyDef, v: unknown, labelOf: Labels = () => undefined): string => (isEmptyValue(v) ? "" : CONTRACT[def.field].text(def, v, labelOf));

// One language, whatever the device's: a counter gives the same letter in every client and in the Worker.
const words = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
/** Orders two sort keys; one without a value (null) comes last, in both directions. */
export function bySortKey(a: SortKey | null, b: SortKey | null, dir: 1 | -1 = 1): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return dir * (typeof a === "number" && typeof b === "number" ? a - b : words.compare(String(a), String(b)));
}

/** What a scene is called wherever it is shown: "2 · EXT. QUAY - NIGHT". */
export const sceneLabel = (number: string, name: string): string => `${number} · ${name}`;
/** Orders scenes by their numbers as a script does: 9, 10, A12, 12, 12A, 13. */
export function sceneKey(number: string): string {
  const m = /^\s*(\p{L}*)\s*(\d+)(.*)$/u.exec(number);
  return m ? `${m[2].padStart(6, "0")} ${m[1] ? "0" : "1"} ${m[1]}${m[3].trim()}` : `999999 2 ${number}`;
}

// ---------- Composing ----------

const DATES: Record<DateFormat, (y: string, m: string, d: string) => string> = {
  iso: (y, m, d) => `${y}-${m}-${d}`, day: (_, m, d) => `${d}.${m}.`, dayyear: (y, m, d) => `${d}.${m}.${y}`, compact: (y, m, d) => `${y}${m}${d}`,
};
/** A day in a part's format. */
export const dateAs = (date: string, format?: DateFormat): string => { if (!format) return showDate(date); const [y, m, d] = date.split("-"); return DATES[format](y, m, d); };

const padded = (n: number, digits = 1) => { const [whole, rest] = String(Math.abs(n)).split("."); return `${n < 0 ? "-" : ""}${whole.padStart(digits, "0")}${rest ? `.${rest}` : ""}`; };

/** 1 → A, 26 → Z, 27 → AA. */
export function letters(n: number): string {
  let out = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) out = String.fromCharCode(65 + ((x - 1) % 26)) + out;
  return out;
}

const SEPARATORS = "[\\s\\-–—_.,:;/\\\\|·•+&]*";
const AFTER = new RegExp(`${SEPARATORS}$`), BEFORE = new RegExp(`^${SEPARATORS}`);
const OPEN = "([<", CLOSE = ")]>";

/** The two texts around a part without a value as one: of the separators on its sides one is left, at an end of the value none, and brackets around it go. */
function closeGap(left: string, right: string, first: boolean, last: boolean): string {
  const at = OPEN.indexOf(left.trimEnd().at(-1) || " ");
  if (at >= 0 && right.trimStart()[0] === CLOSE[at]) { left = left.trimEnd().slice(0, -1); right = right.trimStart().slice(1); }
  const l = AFTER.exec(left)![0], r = BEFORE.exec(right)![0];
  if (first && l === left) return left + right.slice(r.length);
  if (last && r === right) return left.slice(0, left.length - l.length) + right;
  return left + (l ? right.slice(r.length) : right);
}

/** A pattern with its parts' values filled in; a part without one goes with its separator. Null when no part has a value. */
export function fillPattern(pattern: Pattern, valueOf: (part: PatternPart) => string): string | null {
  const texts = [""], values: string[] = [];
  for (const x of pattern) { if (typeof x === "string") texts[texts.length - 1] += x; else { values.push(valueOf(x)); texts.push(""); } }
  if (!values.some(Boolean)) return null;
  for (let i = values.indexOf(""); i >= 0; i = values.indexOf("")) {
    texts.splice(i, 2, closeGap(texts[i], texts[i + 1], i === 0, i === values.length - 1));
    values.splice(i, 1);
  }
  return texts.map((t, i) => t + (values[i] ?? "")).join("").trim().slice(0, MAX_TEXT) || null;
}

// ---------- Reading ----------

/** What the reader needs of a file; the records of both clients are ones. */
export interface PropertyFile {
  id: string; name: string; type: string; created_at: string; deleted_at?: string | null;
  values?: Readonly<Record<string, unknown>>;
  photo?: { taken_at: string | null } | null;
}

export interface PropertyReader<D extends Named = Named> {
  readonly defs: readonly D[];
  /** The value: as stored, or made from its pattern. Undefined: none. */
  value(f: PropertyFile, d: Named): unknown;
  /** The value as a person reads it; empty without one. */
  text(f: PropertyFile, d: Named): string;
  /** What the file is ordered by; null without a value (`bySortKey` puts it last). */
  sort(f: PropertyFile, d: Named): SortKey | null;
  /** Every property the file has a value of, as text: what a search looks at. */
  texts(f: PropertyFile): { id: string; label: string; text: string }[];
  /**
   * What the file is called wherever it is shown: the property its type is shown as, or its name when there is none or it
   * is empty (#609); a scene's name comes after its number (`sceneLabel`). The name itself is for naming the file, sorting
   * by name and files that are not the project's.
   */
  label(f: PropertyFile): string;
  /** What the file is ordered by in a list by name: its name, a scene by its number. */
  nameOrder(f: PropertyFile): string;
  /** The file's name where the label is something else, to show beside it; null when the label is the name or has it in it. */
  ownName(f: PropertyFile): string | null;
  /** Whether the property should be unique and another file has the same value. */
  repeated(f: PropertyFile, d: Named): boolean;
}

/** What both clients say of a value that should be unique and is not: a warning, since nothing is blocked. */
export const REPEATED_VALUE = "Another file has the same value";

/**
 * Reads the property values of a project's files. Made once per state of the files (a list's render, a search) and
 * shared: what it composes, the groups of the counters and the repeated values are worked out on first use, each once,
 * so a list costs one pass over the files however many cells it has. `files`: every file of the project the client
 * knows, for the siblings and for what references name; a file among them is read as it is there, whichever record of it
 * is asked with (the phone puts what waits to be sent on top). `shownAs`: what labels a file of each type (`shownAsAmong`).
 */
export function propertyReader<D extends Named>(defs: readonly D[], files: Iterable<PropertyFile>, shownAs: ShownAs = {}): PropertyReader<D> {
  const live = [...files].filter((f) => !f.deleted_at);
  const byId = new Map(live.map((f) => [f.id, f])), defOf = new Map(defs.map((d) => [d.id, d as Named]));
  const ofType = new Map<string, PropertyFile[]>();
  for (const f of live) { const l = ofType.get(f.type); if (l) l.push(f); else ofType.set(f.type, [f]); }
  const labelOf: Labels = (id) => { const f = byId.get(id); return f && label(f); };
  const made = new Map<string, Map<string, string>>(), places = new Map<string, Map<string, { at: number; of: number }>>(), seen = new Map<string, Map<string, number>>();
  // A cycle is refused when a definition is saved; one that got here anyway ends in an empty part.
  const busy = new Set<string>();

  const now = (f: PropertyFile) => byId.get(f.id) ?? f;

  function compose(asked: PropertyFile, d: Named): string {
    const f = now(asked);
    let mine = made.get(d.id);
    if (!mine) made.set(d.id, mine = new Map());
    const had = mine.get(f.id);
    if (had !== undefined) return had;
    const key = `${d.id}:${f.id}`;
    if (busy.has(key) || !attachedTo(d.def, f.type)) return "";
    busy.add(key);
    try {
      const out = fillPattern(d.def.pattern ?? [], (p) => partText(f, p)) ?? "";
      mine.set(f.id, out);
      return out;
    } finally { busy.delete(key); }
  }

  const value = (f: PropertyFile, d: Named): unknown => {
    const v = d.def.field === "composed" ? compose(f, d) : now(f).values?.[d.id];
    return isEmptyValue(v) ? undefined : v;
  };
  const text = (f: PropertyFile, d: Named) => valueText(d.def, value(f, d), labelOf);
  const numbers = systemDef([...defOf.values()], "scene.number");
  const numberOf = (f: PropertyFile) => (f.type === "scene" && numbers ? text(f, numbers).trim() : "");
  /** The property a file is shown as. One that is gone, no longer on the type or of another field type now is no label: the name is. */
  const shown = (f: PropertyFile): string => { const d = defOf.get(shownAs[f.type] ?? ""); return d && canLabel(d.def, f.type) ? text(f, d).trim() : ""; };
  function label(asked: PropertyFile): string {
    const f = now(asked), own = shown(f), number = own ? "" : numberOf(f);
    return own || (number ? sceneLabel(number, f.name) : f.name);
  }
  const nameOrder = (asked: PropertyFile): string => { const f = now(asked); return f.type === "scene" ? `${sceneKey(numberOf(f))} ${f.name}` : f.name; };

  /** A property's value in a part's format; a file that is gone is no value here. */
  function propertyText(f: PropertyFile, id: string, p: PartFormat, of?: string): string {
    const d = defOf.get(id), v = d && value(f, d);
    if (!d || v === undefined) return "";
    if (d.def.field === "reference") {
      const named = (v as string[]).flatMap((x) => byId.get(x) ?? []);
      return named.map((x) => (of ? propertyText(x, of, p) : label(x))).filter(Boolean).join(", ");
    }
    if (d.def.field === "date" && isDate(v)) return p.short && !p.date ? dateAs(v, "iso") : dateAs(v, p.date);
    if (d.def.field === "number") return `${padded(v as number, p.digits)}${d.def.unit && !p.short ? ` ${d.def.unit}` : ""}`;
    return CONTRACT[d.def.field][p.short ? "short" : "text"](d.def, v, labelOf);
  }

  /** Where each file of a type stands among its siblings. */
  function placesOf(p: CounterPart, type: string): Map<string, { at: number; of: number }> {
    const key = `${type}:${p.groupBy ?? ""}:${p.orderBy ?? ""}`;
    const had = places.get(key);
    if (had) return had;
    const out = new Map<string, { at: number; of: number }>(), groups = new Map<string, PropertyFile[]>();
    places.set(key, out);
    const by = p.groupBy ? defOf.get(p.groupBy) : undefined, order = p.orderBy && p.orderBy !== BY_NAME ? defOf.get(p.orderBy) : undefined;
    for (const f of ofType.get(type) ?? []) {
      const v = by ? value(f, by) : "";
      // Without a value it is in no group, so it has no siblings to count.
      if (v === undefined || (p.groupBy && !by)) continue;
      const g = JSON.stringify(Array.isArray(v) ? [...v].sort() : typeof v === "string" ? v.trim() : v), l = groups.get(g);
      if (l) l.push(f); else groups.set(g, [f]);
    }
    const age = (a: PropertyFile, b: PropertyFile) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1);
    for (const l of groups.values()) {
      const keys = p.orderBy ? new Map(l.map((f) => [f.id, order ? sort(f, order) : p.orderBy === BY_NAME ? f.name : null])) : null;
      l.sort((a, b) => (keys ? bySortKey(keys.get(a.id)!, keys.get(b.id)!) : 0) || age(a, b));
      l.forEach((f, i) => out.set(f.id, { at: i + 1, of: l.length }));
    }
    return out;
  }

  function partValue(f: PropertyFile, p: PatternPart): string {
    if ("property" in p) return propertyText(f, p.property, p, p.of);
    if ("counter" in p) {
      const at = placesOf(p, f.type).get(f.id);
      return !at || (p.when === "several" && at.of < 2) ? "" : p.counter === "letter" ? letters(at.at) : padded(at.at, p.digits);
    }
    switch (p.fact) {
      case "name": return f.name;
      case "type": return fileType(f.type)?.label ?? f.type;
      case "created": return dateAs(f.created_at.slice(0, 10), p.date);
      case "taken": return f.photo?.taken_at ? dateAs(f.photo.taken_at.slice(0, 10), p.date) : "";
    }
  }
  function partText(f: PropertyFile, p: PatternPart): string {
    const line = (t: string) => t.replace(/\s+/g, " ").trim(), cased = (t: string) => (p.case === "upper" ? t.toUpperCase() : p.case === "lower" ? t.toLowerCase() : t);
    const own = line(partValue(f, p));
    if (own || !p.fallback) return cased(own);
    // A fixed text is what was typed; a property that stands in is written as the part is.
    return "text" in p.fallback ? p.fallback.text : cased(line(propertyText(f, p.fallback.property, p)));
  }

  function sort(f: PropertyFile, d: Named): SortKey | null {
    const v = value(f, d);
    if (v !== undefined && d.def.system === "scene.number") return sceneKey(String(v));
    // By the scenes it names, in the script's order; other files by what they are called.
    if (v !== undefined && d.def.field === "reference") return list(v).map((id) => { const to = byId.get(id); return !to ? "Missing file" : to.type === "scene" ? nameOrder(to) : label(to); }).join(", ");
    return v === undefined ? null : CONTRACT[d.def.field].sort(d.def, v, labelOf);
  }

  return {
    defs, value, text, sort, label, nameOrder,
    ownName: (f) => { const n = now(f), own = shown(n); return own && own !== n.name ? n.name : null; },
    texts: (f) => defs.flatMap((d) => { const t = text(f, d); return t ? [{ id: d.id, label: d.name, text: t }] : []; }),
    repeated(f, d) {
      if (d.def.field !== "composed" || !d.def.unique) return false;
      let n = seen.get(d.id);
      if (!n) {
        seen.set(d.id, n = new Map());
        for (const a of d.def.attached) for (const x of ofType.get(a.type) ?? []) { const t = compose(x, d); if (t) n.set(t, (n.get(t) ?? 0) + 1); }
      }
      return (n.get(compose(f, d)) ?? 0) > 1;
    },
  };
}

// ---------- What is wrong with a pattern, and its parts by name ----------

/**
 * What a definition cannot be used with: `unknown`, the properties a composed one names that are not among `defs`;
 * `cycle`, the names on the way back to itself (it would be made from itself), or null. A reference read as text gives
 * the labels of the files it may point at, so what those types are shown as (`shownAs`) is on the way too.
 */
export function composedProblems(self: { id: string; name: string }, def: PropertyDef, defs: readonly Named[], shownAs: ShownAs = {}): { unknown: string[]; cycle: string[] | null } {
  const byId = new Map(defs.map((d) => [d.id, d])), parts = (d: PropertyDef) => (d.field === "composed" ? [...new Set(patternParts(d.pattern).flatMap(partReads))] : []);
  const fieldOf = (id: string) => (id === self.id ? def : byId.get(id)?.def)?.field;
  // A reference only followed (`of`) or grouped by gives no label.
  const reads = (d: PropertyDef): string[] => (d.field === "reference" ? Object.entries(shownAs).flatMap(([type, id]) => (!d.targets?.length || d.targets.includes(type) ? [id] : []))
    : [...new Set(patternParts(d.pattern).flatMap((p) => partReads(p).filter((id) => fieldOf(id) !== "reference" || partTexts(p).includes(id))))]);
  const tried = new Set<string>();
  const back = (ids: string[]): string[] | null => {
    for (const id of ids) {
      if (id === self.id) return [self.name];
      const d = byId.get(id);
      if (!d || tried.has(id)) continue;
      tried.add(id);
      const rest = back(reads(d.def));
      if (rest) return [d.name, ...rest];
    }
    return null;
  };
  const way = back(reads(def));
  return { unknown: parts(def).filter((id) => id !== self.id && !byId.has(id)), cycle: way && [self.name, ...way] };
}

/** Why the files of a type cannot be shown as this property, or null: it is not one of the project's, not on the type, not a text, or made from the label itself. */
export function shownAsProblem(type: string, id: string, defs: readonly Named[], shownAs: ShownAs): string | null {
  const d = defs.find((x) => x.id === id);
  if (!d) return "the property is not in this project";
  if (!attachedTo(d.def, type)) return `"${d.name}" is not on ${(fileType(type)?.plural ?? type).toLowerCase()}`;
  if (!canLabel(d.def, type)) return `"${d.name}" is neither a text nor a composed property`;
  const { cycle } = composedProblems(d, d.def, defs, { ...shownAs, [type]: id });
  return cycle && `"${d.name}" would be made from itself: ${cycle.join(" → ")}`;
}

/** What a part is called: its property's name ("Set → Code" for a referenced file's), a fact, "Counter". */
export function partName(p: PatternPart, defs: readonly Named[]): string {
  const name = (id: string) => defs.find((d) => d.id === id)?.name ?? "Missing property";
  return "property" in p ? `${name(p.property)}${p.of ? ` → ${name(p.of)}` : ""}` : "fact" in p ? FACT_LABELS[p.fact] : "Counter";
}

/**
 * Typed text as texts and parts: `{Scene}`, `{Set → Code}` (or `>`), `{Name}`, `{Counter}`, case ignored; a property
 * wins over a fact of the same name. `unknown` lists what names nothing: its braces stay in the text, and such a
 * pattern cannot be saved.
 */
export function patternFromText(text: string, defs: readonly Named[]): { pattern: Pattern; unknown: string[] } {
  const pattern: Pattern = [], unknown: string[] = [];
  const add = (t: string) => { if (!t) return; if (typeof pattern.at(-1) === "string") pattern[pattern.length - 1] += t; else pattern.push(t); };
  const find = (n: string) => defs.find((d) => d.name.trim().toLowerCase() === n);
  const read = (token: string): PatternPart | null => {
    const whole = token.trim().toLowerCase(), d = find(whole);
    if (d) return { property: d.id };
    const fact = FACTS.find((x: FactId) => FACT_LABELS[x].toLowerCase() === whole);
    if (fact) return { fact };
    if (whole === "counter") return { counter: "number" };
    const [ref, of] = whole.split(/\s*(?:→|>)\s*/).map(find);
    return ref?.def.field === "reference" && of ? { property: ref.id, of: of.id } : null;
  };
  for (const x of text.split(/(\{[^{}]*\})/)) {
    const part = /^\{[^{}]*\}$/.test(x) ? read(x.slice(1, -1)) : null;
    if (part) pattern.push(part);
    else { if (/[{}]/.test(x)) unknown.push(x); add(x); }
  }
  return { pattern, unknown };
}
