/**
 * Tags in a script (docs/features/script.md, "Tagging"): a piece of the text that stands for a prop, a vehicle, an extra.
 * Every change of them as a pure function on the elements, so it goes through the editor's history as typing does. Tags
 * never lie one over another: a new one takes the place of those it touches; two side by side stay two.
 */
import type { ElementType } from "./breakdown.ts";
import { fold } from "./properties.ts";
import type { ScriptElement, ScriptTag, ScriptType } from "./script.ts";
import { findText, type Pos } from "./scriptEdit.ts";

type Els = readonly ScriptElement[];
/** Where a tag is: its element's place in the list, and where in the text it begins. */
export interface TagRef { i: number; from: number }
/** Words longer than this are no name of anything. */
export const MAX_TAG_TEXT = 120;

/** What can be tagged: what happens and what is said. A cue is a character and a heading names its set by themselves. */
export const canTag = (t: ScriptType): boolean => t === "action" || t === "dialogue" || t === "parenthetical" || t === "shot";
/** Words written alike are one thing: case, accents and spaces aside. */
export const wordKey = (text: string): string => fold(text).replace(/\s+/g, " ").trim();

const EDGE = /[\s.,;:!?…"“”„'‘’«»()[\]–—-]/u, WORD = /[\p{L}\p{N}]/u;
/** What a selection means to tag: without the spaces and marks at its edges, without a possessive s; at a caret the word it stands in. Null when nothing is left. */
export function tagSpan(text: string, from: number, to: number): { from: number; to: number } | null {
  if (from === to) {
    const inWord = (k: number) => k >= 0 && k < text.length && (WORD.test(text[k]) || (/['’-]/.test(text[k]) && WORD.test(text[k - 1] ?? "") && WORD.test(text[k + 1] ?? "")));
    while (inWord(from - 1)) from--;
    while (inWord(to)) to++;
  }
  while (from < to && EDGE.test(text[from])) from++;
  while (from < to && EDGE.test(text[to - 1])) to--;
  if (/['’]s$/i.test(text.slice(from, to))) to -= 2;
  return to > from && to - from <= MAX_TAG_TEXT ? { from, to } : null;
}

const withTags = (e: ScriptElement, tags: ScriptTag[]): ScriptElement => { const { tags: _, ...rest } = e; return tags.length ? { ...rest, tags } : rest; };
const swap = (els: Els, change: ReadonlyMap<number, ScriptElement>): ScriptElement[] => (change.size ? els.map((e, i) => change.get(i) ?? e) : (els as ScriptElement[]));
function put(e: ScriptElement, tag: ScriptTag): ScriptElement {
  return withTags(e, [...(e.tags ?? []).filter((t) => t.to <= tag.from || t.from >= tag.to), tag].sort((a, b) => a.from - b.from));
}
/** Tags a piece of one element; the tags it touches make way. */
export const setTag = (els: Els, i: number, span: { from: number; to: number }, as: ElementType, file: string | null = null): ScriptElement[] => swap(els, new Map([[i, put(els[i], { from: span.from, to: span.to, as, file })]]));
/** The tag at a place in the text; at the seam of two the one that begins there. */
export function tagAt(els: Els, { i, at }: Pos): ScriptTag | null {
  const tags = els[i]?.tags ?? [];
  return tags.find((t) => t.from <= at && at < t.to) ?? tags.find((t) => t.to === at) ?? null;
}
export const tagText = (e: Pick<ScriptElement, "text">, t: Pick<ScriptTag, "from" | "to">): string => e.text.slice(t.from, t.to);

/** Every tag of a category on the same words, in the order of the text. */
export function sameTags(els: Els, as: ElementType, text: string): TagRef[] {
  const want = wordKey(text);
  return els.flatMap((e, i) => (e.tags ?? []).flatMap((t) => (t.as === as && wordKey(tagText(e, t)) === want ? [{ i, from: t.from }] : [])));
}
/** Where the same words stand untagged, as whole words, in what can be tagged. */
export function untagged(els: Els, text: string): { i: number; from: number; to: number }[] {
  return findText(els, text.trim()).filter(({ i, from, to }) => {
    const e = els[i];
    return canTag(e.type) && !WORD.test(e.text[from - 1] ?? "") && !WORD.test(e.text[to] ?? "") && !e.tags?.some((t) => t.from < to && t.to > from);
  });
}
/** Tags all of those too. */
export const tagAll = (els: Els, text: string, as: ElementType, file: string | null = null): ScriptElement[] => tagPlaces(els, untagged(els, text), as, file);
/** Tags these places, each in an element that can be tagged, over whatever tags are there. */
export function tagPlaces(els: Els, places: readonly { i: number; from: number; to: number }[], as: ElementType, file: string | null = null): ScriptElement[] {
  const to = new Map<number, ScriptElement>();
  for (const p of places) to.set(p.i, put(to.get(p.i) ?? els[p.i], { from: p.from, to: p.to, as, file }));
  return swap(els, to);
}
/** Changes these tags: another category (which lets go of the file, one of the old category), another file, or null: they are removed. */
export function changeTags(els: Els, at: readonly TagRef[], change: { as?: ElementType; file?: string | null } | null): ScriptElement[] {
  const to = new Map<number, ScriptElement>();
  for (const { i, from } of at) {
    const e = to.get(i) ?? els[i];
    to.set(i, withTags(e, (e.tags ?? []).flatMap((t) => (t.from !== from ? [t] : change ? [{ ...t, ...(change.as && change.as !== t.as ? { as: change.as, file: null } : {}), ...(change.file !== undefined ? { file: change.file } : {}) }] : []))));
  }
  return swap(els, to);
}
