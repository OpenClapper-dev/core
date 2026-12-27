/**
 * A script (docs/features/script.md, #619): a screenplay as a list of elements, one per paragraph, each with an id that
 * stays while it is edited (scriptEdit.ts says how), so what the breakdown links to a scene or a word keeps hanging on it.
 * Not Fountain text: that is a way in (fountain.ts). The shape of the body, the rules both sides run, and what is read out
 * of it: its scenes and their numbers, its characters and places, how many pages it is.
 */
import { ELEMENT_TYPES, type ElementType } from "./breakdown.ts";
import type { Ref } from "./files.ts";
import { parseHeading, placeKey, type Heading } from "./heading.ts";
import { fold } from "./properties.ts";

/** The kinds of element. A section (an act, a sequence), a synopsis (one line on a scene) and a note are the writer's: they are not on the script's pages. */
export const SCRIPT_ELEMENTS = ["scene", "action", "character", "dialogue", "parenthetical", "transition", "shot", "section", "synopsis", "note"] as const;
export type ScriptType = (typeof SCRIPT_ELEMENTS)[number];
export const SCRIPT_LABELS: Record<ScriptType, string> = {
  scene: "Scene heading", action: "Action", character: "Character", dialogue: "Dialogue", parenthetical: "Parenthetical", transition: "Transition", shot: "Shot", section: "Section", synopsis: "Synopsis", note: "Note",
};
/** Written in capitals whatever is typed: the text keeps what was typed, so another type shows it as it was. */
export const isCaps = (t: ScriptType): boolean => t === "scene" || t === "character" || t === "transition" || t === "shot";
/** Not on the script's pages. */
export const isAside = (t: ScriptType): boolean => t === "section" || t === "synopsis" || t === "note";

/** A piece of an element's text that stands for something of the breakdown: what it is, and the file it is linked to (null: none yet). */
export interface ScriptTag { from: number; to: number; as: ElementType; file: string | null }
export interface ScriptElement {
  id: string;
  type: ScriptType;
  /** One paragraph, without a line break. */
  text: string;
  /** A scene's number where it is fixed; without one it is counted (`sceneNumbers`). */
  number?: string;
  /** In order, never one over another. */
  tags?: ScriptTag[];
}
/** The title page; what is empty is left out. */
export const TITLE_FIELDS = ["title", "credit", "author", "source", "draft", "contact"] as const;
export type TitleField = (typeof TITLE_FIELDS)[number];
export type TitlePage = Partial<Record<TitleField, string>>;
export interface ScriptBody { title?: TitlePage; elements: ScriptElement[] }

export const MAX_ELEMENTS = 20_000;
export const MAX_ELEMENT_TEXT = 10_000;
export const MAX_TITLE_TEXT = 500;
const MAX_TAGS = 20_000;
export const SCENE_NUMBER = /^[\p{L}\p{N}.-]{1,10}$/u;
const ID = /^[a-z0-9]{6,20}$/, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (list: readonly string[], v: unknown) => typeof v === "string" && list.includes(v);

const LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
/** An id for a new element: unique among a script's by chance alone, 36^10. */
export const elementId = (): string => { const b = crypto.getRandomValues(new Uint8Array(10)); let s = ""; for (const x of b) s += LETTERS[x % 36]; return s; };
/** A new script: an empty scene heading to start with. */
export const emptyScript = (): ScriptBody => ({ elements: [{ id: elementId(), type: "scene", text: "" }] });

/** Null when a script's body and references are valid. */
export function scriptError(b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(b)) if (k !== "title" && k !== "elements") return `a script has no "${k}"`;
  if (b.title !== undefined) {
    if (!isObj(b.title)) return "the title page is an object";
    for (const [k, v] of Object.entries(b.title)) {
      if (!has(TITLE_FIELDS, k)) return `a title page has no "${k}"`;
      if (typeof v !== "string" || !v.trim() || v.length > MAX_TITLE_TEXT) return `a title page's ${k} is a text of at most ${MAX_TITLE_TEXT} characters`;
    }
  }
  if (!Array.isArray(b.elements) || !b.elements.length || b.elements.length > MAX_ELEMENTS) return `a script has 1 to ${MAX_ELEMENTS} elements`;
  const ids = new Set<string>();
  let tags = 0;
  for (const [i, e] of b.elements.entries()) {
    const wrong = (what: string) => `element ${i + 1}: ${what}`;
    if (!isObj(e)) return wrong("is not an object");
    for (const k of Object.keys(e)) if (!["id", "type", "text", "number", "tags"].includes(k)) return wrong(`has no "${k}"`);
    if (typeof e.id !== "string" || !ID.test(e.id)) return wrong("its id is 6 to 20 small letters and digits");
    if (ids.has(e.id)) return wrong(`the id ${e.id} is used twice`);
    ids.add(e.id);
    if (!has(SCRIPT_ELEMENTS, e.type)) return wrong(`its type is one of: ${SCRIPT_ELEMENTS.join(", ")}`);
    if (typeof e.text !== "string" || e.text.length > MAX_ELEMENT_TEXT || /[\n\r]/.test(e.text)) return wrong(`its text is one paragraph of at most ${MAX_ELEMENT_TEXT} characters`);
    if (e.number !== undefined && (e.type !== "scene" || typeof e.number !== "string" || !SCENE_NUMBER.test(e.number))) return wrong("only a scene heading has a number, of at most 10 letters, digits, dots and dashes");
    if (e.tags === undefined) continue;
    if (!Array.isArray(e.tags) || !e.tags.length || (tags += e.tags.length) > MAX_TAGS) return wrong(`its tags are a list; a script has at most ${MAX_TAGS}`);
    let at = 0;
    for (const t of e.tags) {
      if (!isObj(t) || Object.keys(t).some((k) => !["from", "to", "as", "file"].includes(k)) || !has(ELEMENT_TYPES, t.as) || !(t.file === null || (typeof t.file === "string" && UUID.test(t.file)))) return wrong("a tag has a place in the text, a type and a file or null");
      if (!Number.isInteger(t.from) || !Number.isInteger(t.to) || (t.from as number) < at || (t.to as number) <= (t.from as number) || (t.to as number) > e.text.length) return wrong("its tags are in order, inside the text and never over one another");
      at = t.to as number;
    }
  }
  const want = scriptRefs(b as unknown as ScriptBody);
  if (refs.length !== want.length || refs.some((r, i) => r.kind !== want[i].kind || r.to !== want[i].to || r.data != null)) return "the references are the files its tags are linked to, each once, in the order of the text";
  return null;
}

/** The references a script's body implies: the files its tags are linked to, each once. */
export const scriptRefs = (b: Pick<ScriptBody, "elements">): Ref[] => [...new Set(b.elements.flatMap((e) => e.tags?.flatMap((t) => t.file ?? []) ?? []))].map((to) => ({ kind: "target", to }));
const eachTag = (b: Record<string, unknown>, to: (file: string) => string | null): Record<string, unknown> => ({
  ...b, elements: (b.elements as ScriptElement[] | undefined ?? []).map((e) => (e.tags ? { ...e, tags: e.tags.map((t) => (t.file ? { ...t, file: to(t.file) } : t)) } : e)),
});
/** A copy's body: files that were copied along are the copies. */
export const remapScript = (b: Record<string, unknown>, ids: ReadonlyMap<string, string>) => eachTag(b, (f) => ids.get(f) ?? f);
/** The body with these files gone: their tags stay, linked to nothing. */
export const forgetInScript = (b: Record<string, unknown>, gone: ReadonlySet<string>) => eachTag(b, (f) => (gone.has(f) ? null : f));

/** An element's text as the page shows it. */
export const shownText = (e: Pick<ScriptElement, "type" | "text">): string => (isCaps(e.type) ? e.text.toUpperCase() : e.text);

// ---------- Scenes ----------

/** A scene of a script: its heading's place in the list, where the next one begins, its number and what its heading says. */
export interface Scene { id: string; at: number; end: number; number: string; heading: Heading; text: string }

const letters = (n: number): string => (n >= 26 ? letters(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + (n % 26));
/**
 * The numbers of a script's scenes, in order. Counted 1, 2, 3 while none is fixed. Once some are (numbers are locked, or
 * came with an import), those stay and a scene between them takes the one before it with a letter: 12, 12A, 12B, 13; one
 * before the first takes the letter in front: A1. After the last one the count goes on: 13, 14. A number that is there already is not given twice.
 */
export function sceneNumbers(scenes: readonly Pick<ScriptElement, "number">[]): string[] {
  const fixed = new Set(scenes.flatMap((s) => (s.number ? [s.number.toUpperCase()] : [])));
  if (!fixed.size) return scenes.map((_, i) => String(i + 1));
  const first = scenes.find((s) => s.number)!.number!;
  const last = scenes.reduce((at, s, i) => (s.number ? i : at), 0), whole = /^\d+/.exec(scenes[last].number!)?.[0];
  let before: string | null = null, n = 0, next = Number(whole) + 1;
  return scenes.map((s, i) => {
    if (s.number) { before = s.number; n = 0; return s.number; }
    if (whole && i > last) { while (fixed.has(String(next))) next++; return String(next++); }
    let to: string;
    do { to = before === null ? `${letters(n)}${first}` : `${before}${letters(n)}`; n++; } while (fixed.has(to.toUpperCase()));
    return to;
  });
}
const headings = new WeakMap<ScriptElement, Heading>();
/** What a heading's element says, read once per state of it. */
export function headingOf(e: ScriptElement): Heading { let h = headings.get(e); if (!h) headings.set(e, h = parseHeading(e.text)); return h; }
/** The scenes of a script; what stands before the first heading is in none. */
export function scenesOf(elements: readonly ScriptElement[]): Scene[] {
  const at: number[] = [];
  elements.forEach((e, i) => { if (e.type === "scene") at.push(i); });
  const numbers = sceneNumbers(at.map((i) => elements[i]));
  return at.map((i, n) => ({ id: elements[i].id, at: i, end: at[n + 1] ?? elements.length, number: numbers[n], heading: headingOf(elements[i]), text: elements[i].text }));
}

// ---------- Characters and places ----------

/** The character a cue names, in capitals: "Anna (V.O.)" and "ANNA (CONT'D)" are ANNA. */
export const cueName = (text: string): string => text.replace(/\([^)]*\)?/g, " ").replace(/\^\s*$/, "").replace(/\s+/g, " ").trim().toUpperCase();
/** What is named how often, in the order of its first use; a name written differently (case, accents) is one. */
function counted(names: Iterable<string>, key: (s: string) => string): { name: string; count: number }[] {
  const out = new Map<string, { name: string; count: number }>();
  for (const name of names) { const k = key(name), had = out.get(k); if (!k) continue; if (had) had.count++; else out.set(k, { name, count: 1 }); }
  return [...out.values()];
}
/** The characters a script's cues name. */
export const charactersOf = (elements: readonly ScriptElement[]) => counted(elements.flatMap((e) => (e.type === "character" ? [cueName(e.text)] : [])), fold);
/** The places its headings name. */
export const placesOf = (elements: readonly ScriptElement[]) => counted(elements.flatMap((e) => (e.type === "scene" ? [headingOf(e).place.toUpperCase()] : [])), placeKey);

// ---------- How long it is ----------

/** A page as screenwriting programs set it: lines to a page, and characters to a line of each element (12 point, ten to the inch, on US Letter). */
const PAGE_LINES = 54;
const LINE: Record<ScriptType, number> = { scene: 60, action: 60, character: 38, dialogue: 35, parenthetical: 25, transition: 60, shot: 60, section: 0, synopsis: 0, note: 0 };
/** Empty lines before an element. */
const BEFORE: Record<ScriptType, number> = { scene: 2, action: 1, character: 1, dialogue: 0, parenthetical: 0, transition: 1, shot: 1, section: 0, synopsis: 0, note: 0 };
interface Size { words: number; lines: number }
const sizes = new WeakMap<ScriptElement, Size>();
function sizeOf(e: ScriptElement): Size {
  let s = sizes.get(e);
  if (s) return s;
  if (isAside(e.type)) s = { words: 0, lines: 0 };
  else {
    const words = e.text.split(/\s+/).filter(Boolean), width = LINE[e.type];
    let lines = 1, at = 0;
    for (const w of words) { if (at && at + 1 + w.length > width) { lines++; at = w.length; } else at += (at ? 1 : 0) + w.length; }
    s = { words: words.length, lines: lines + BEFORE[e.type] };
  }
  sizes.set(e, s);
  return s;
}
/** Words, and pages as they would be printed: an approximation, no page is broken anywhere. */
export function scriptLength(elements: readonly ScriptElement[]): { words: number; pages: number } {
  let words = 0, lines = 0;
  for (const e of elements) { const s = sizeOf(e); words += s.words; lines += s.lines; }
  return { words, pages: words ? Math.max(1, Math.ceil(lines / PAGE_LINES)) : 0 };
}

// ---------- Checkpoints ----------

/** How many checkpoints a person can set on a file, and how many the app keeps of those it sets itself (before a roll back; older ones go). */
export const MAX_CHECKPOINTS = 100;
export const MAX_AUTO_CHECKPOINTS = 20;
