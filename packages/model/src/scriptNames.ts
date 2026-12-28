/**
 * A character's name in a script (docs/features/script.md): its cues renamed with its file, and where the action names it
 * without a tag. Pure; what is changed goes through the editor's history like everything else.
 */
import { nameKey, type BreakdownState, type Name } from "./breakdownReview.ts";
import { fold } from "./properties.ts";
import { cueName, type ScriptElement } from "./script.ts";
import { foldedText, spliceText } from "./scriptEdit.ts";

type Els = readonly ScriptElement[];
/** An element's text before and after a change, by the element's id. */
export interface TextChange { id: string; from: string; to: string }

/**
 * The cues of a character with its new name, for the ones a breakdown linked to its file and those written as the file
 * was called. What stands in brackets after the name stays. Empty too where the name could not be read back from a cue.
 */
export function cueRenames(els: Els, names: BreakdownState["names"] | undefined, character: { file: string; was: string; name: string }): TextChange[] {
  const to = character.name.replace(/\s+/g, " ").trim(), was = nameKey("character", cueName(character.was)), now = nameKey("character", cueName(to));
  if (cueName(to) !== to.toUpperCase()) return [];
  return els.flatMap((e) => {
    if (e.type !== "character") return [];
    const name = cueName(e.text), key = nameKey("character", name), link = names?.[key];
    if (!name || key === now || (link ? link.file !== character.file : key !== was)) return [];
    // The name up to its brackets; a cue that begins with them is written anew with them behind.
    const rest = /\s*[(^].*$/.exec(e.text)?.[0] ?? "", head = e.text.slice(0, e.text.length - rest.length).trim();
    return [{ id: e.id, from: e.text, to: head ? to + rest : [to, ...(e.text.match(/\([^)]*\)?/g) ?? [])].join(" ") }];
  });
}
/** Puts changes into the elements that still read as they did; `back`: takes them back. */
export function changeTexts(els: Els, changes: readonly TextChange[], back = false): ScriptElement[] {
  const by = new Map(changes.map((c) => [c.id, back ? { from: c.to, to: c.from } : c]));
  return els.map((e) => { const c = by.get(e.id); return c && c.from === e.text ? spliceText(e, 0, e.text.length, c.to) : e; });
}

/** A place where the action names a character and no tag says so. `key`: the character's (`nameKey`). */
export interface Mention { i: number; from: number; to: number; key: string }
const CAPITAL = /^[^\p{Ll}]/u;
const found = new WeakMap<ScriptElement, { of: string; at: Omit<Mention, "i">[] }>();
/**
 * Where the action names a known character untagged: whole words, case and accents aside but with a capital first ("Man",
 * not "man"), the longer name before the shorter one in it. Read once per element and set of names.
 */
export function mentionsOf(els: Els, characters: readonly string[]): Mention[] {
  const names = [...new Map(characters.flatMap((n) => { const f = fold(n).replace(/\s+/g, " ").trim(); return f.length > 1 ? [[f, nameKey("character", n)] as const] : []; }))].sort((a, b) => b[0].length - a[0].length || (a[0] < b[0] ? -1 : 1));
  if (!names.length) return [];
  const of = names.map((n) => n[0]).join("\n"), keys = new Map(names), any = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map((n) => n[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\p{N}])`, "gu");
  return els.flatMap((e, i) => {
    if (e.type !== "action") return [];
    let had = found.get(e);
    if (had?.of !== of) {
      const { plain, at } = foldedText(e.text);
      found.set(e, had = { of, at: [...plain.matchAll(any)].flatMap((m) => {
        const from = at[m.index], to = at[m.index + m[0].length];
        if (!CAPITAL.test(e.text.slice(from)) || e.tags?.some((t) => t.from < to && t.to > from)) return [];
        return [{ from, to, key: keys.get(m[0])! }];
      }) });
    }
    return had.at.map((m) => ({ i, ...m }));
  });
}
/** The characters a mention can be of: those the script names, and the project's by name and label. */
export const knownCharacters = (names: readonly Name[], files: readonly { name: string; label?: string }[]): string[] => [...names.filter((n) => n.type === "character").map((n) => n.name), ...files.flatMap((f) => (f.label && f.label !== f.name ? [f.name, f.label] : [f.name]))];
