/**
 * Editing a script (docs/features/script.md, "Writing"): every change of its elements as a pure function, so the editor,
 * the tests and any other client change it alike and every element's id follows one rule:
 *
 * - **Split** (Enter inside a paragraph): the first part keeps the id, the second is new. At the very start the text keeps it, and the new empty paragraph above it is the new one.
 * - **Joined** (Backspace at the start, a deletion across paragraphs): the upper one keeps its id and type; when nothing is left of the upper one, the lower one stays as it is, id and type.
 * - **Cut and pasted** in the same script: a whole paragraph comes back with its id. **Copied**, or pasted into another script: new ids.
 * - **Undone**: the ids are back as they were (the editor keeps whole states).
 * Tags lie in their element and go where its text goes.
 */
import { sideLength } from "./heading.ts";
import { charactersOf, elementId, headingOf, MAX_ELEMENT_TEXT, placesOf, scenesOf, shownText, type ScriptElement, type ScriptTag, type ScriptType } from "./script.ts";
import { fold } from "./properties.ts";

type Els = readonly ScriptElement[];
/** A place in a script: which element, and how far into its text. */
export interface Pos { i: number; at: number }
/** From one place to a later one; the same one twice is a caret. */
export interface Span { from: Pos; to: Pos }
export interface Edited { elements: ScriptElement[]; sel: Span }
export const caret = (i: number, at: number): Span => ({ from: { i, at }, to: { i, at } });
export const isCaret = (s: Span): boolean => s.from.i === s.to.i && s.from.at === s.to.at;
export const before = (a: Pos, b: Pos): boolean => a.i < b.i || (a.i === b.i && a.at < b.at);

// ---------- One element ----------

const tagged = (e: ScriptElement, text: string, tags: ScriptTag[]): ScriptElement => { const { tags: _, ...rest } = e; return tags.length ? { ...rest, text, tags } : { ...rest, text }; };
/** Its text with a part replaced; a tag keeps what is left of its words, and grows by what is typed inside it, not at its edges. */
export function spliceText(e: ScriptElement, from: number, to: number, put: string): ScriptElement {
  const by = put.length - (to - from);
  const tags = (e.tags ?? []).flatMap((t): ScriptTag[] => {
    if (t.to <= from) return [t];
    if (t.from >= to) return [{ ...t, from: t.from + by, to: t.to + by }];
    const a = t.from < from ? t.from : from + (t.to > to ? put.length : 0), b = t.to > to ? t.to + by : from;
    return b > a ? [{ ...t, from: a, to: b }] : [];
  });
  return tagged(e, e.text.slice(0, from) + put + e.text.slice(to), tags);
}
const part = (e: ScriptElement, from: number, to: number): ScriptElement => spliceText(spliceText(e, to, e.text.length, ""), 0, from, "");
/** The text of `b` at the end of `a`, which stays what it is; a tag that was split is one again. */
function join(a: ScriptElement, b: ScriptElement): ScriptElement {
  const by = a.text.length, tags = [...(a.tags ?? [])];
  for (const t of b.tags ?? []) {
    const last = tags[tags.length - 1];
    if (last && last.to === by && t.from === 0 && last.as === t.as && last.file === t.file) tags[tags.length - 1] = { ...last, to: t.to + by };
    else tags.push({ ...t, from: t.from + by, to: t.to + by });
  }
  return tagged(a, a.text + b.text, tags);
}
/** Written, not counting a parenthetical's own brackets. */
export const isBlank = (e: ScriptElement): boolean => !(e.type === "parenthetical" ? e.text.replace(/^\s*\(|\)\s*$/g, "") : e.text).trim();
/** The element as another type: brackets come with a parenthetical and go with it, a number stays with a scene heading only. */
function retype(e: ScriptElement, type: ScriptType): ScriptElement {
  if (e.type === type) return e;
  let out: ScriptElement = { ...e, type };
  if (type !== "scene") delete out.number;
  if (type === "parenthetical") { if (!out.text.startsWith("(")) out = spliceText(out, 0, 0, "("); if (!out.text.endsWith(")")) out = spliceText(out, out.text.length, out.text.length, ")"); }
  else if (e.type === "parenthetical") { if (out.text.endsWith(")")) out = spliceText(out, out.text.length - 1, out.text.length, ""); if (out.text.startsWith("(")) out = spliceText(out, 0, 1, ""); }
  return out;
}
/** Where the caret is after `retype`. */
const moved = (e: ScriptElement, to: ScriptElement, at: number) => Math.max(0, Math.min(to.text.length, at + (to.type === e.type ? 0 : to.type === "parenthetical" && !e.text.startsWith("(") ? 1 : e.type === "parenthetical" && e.text.startsWith("(") ? -1 : 0)));
const fresh = (type: ScriptType, text = ""): ScriptElement => retype({ id: elementId(), type: "action", text }, type);
const swap = (els: Els, i: number, n: number, ...by: ScriptElement[]): ScriptElement[] => [...els.slice(0, i), ...by, ...els.slice(i + n)];

// ---------- Text in, text out ----------

/**
 * What a selection is replaced with: nothing, or pieces, one per paragraph. `inline`: a single piece that is part of a
 * paragraph, so it goes into the one it is put in, whatever type that has.
 */
export function replace(els: Els, { from, to }: Span, pieces: Els = [], inline = false): Edited {
  const n = to.i - from.i + 1, a = part(els[from.i], 0, from.at), z = part(els[to.i], to.at, els[to.i].text.length);
  if (!pieces.length) {
    if (from.i === to.i) return { elements: swap(els, from.i, 1, spliceText(els[from.i], from.at, to.at, "")), sel: caret(from.i, from.at) };
    if (!a.text && z.text) return { elements: swap(els, from.i, n, z), sel: caret(from.i, 0) };
    return { elements: swap(els, from.i, n, join(a, z)), sel: caret(from.i, from.at) };
  }
  // On an empty line, or over whole paragraphs, what comes stands as it is; else its ends join the text around it, which
  // keeps its id and its type.
  const mid = [...pieces];
  if (a.text || (inline && !z.text)) mid[0] = join(a, mid[0]);
  const last = mid[mid.length - 1], at = last.text.length;
  if (z.text) { const all = join(last, z); mid[mid.length - 1] = a.text && (mid.length === 1 || from.i === to.i) ? all : { ...z, text: all.text, ...(all.tags ? { tags: all.tags } : {}) }; }
  return { elements: swap(els, from.i, n, ...mid), sel: caret(from.i + mid.length - 1, at) };
}
/** INT., EXT. and the like, typed at the start of an action line, make it a scene heading. Without the full stop only in capitals: "innen" begins sentences too. */
const STARTS = /^(?:INT|EXT|I\/E|INT\/EXT|INNEN|AUSSEN|INNEN\/AUSSEN) $/, STARTS_STOP = /^(?:int|ext|i\/e|int\.?\/ext|innen|aussen|außen|innen\/aussen)\.$/i;
/** Types text over a selection: it goes into the element the selection begins in. */
export function type(els: Els, sel: Span, text: string): Edited {
  const cut = isCaret(sel) ? { elements: els as ScriptElement[], sel } : replace(els, sel), { i, at } = cut.sel.from, e = cut.elements[i];
  const room = MAX_ELEMENT_TEXT - e.text.length, put = text.slice(0, Math.max(0, room));
  let to = spliceText(e, at, at, put);
  if (e.type === "action" && at + put.length === to.text.length && (STARTS.test(to.text) || STARTS_STOP.test(to.text))) to = retype(to, "scene");
  return { elements: swap(cut.elements, i, 1, to), sel: caret(i, at + put.length) };
}
/** Backspace (`-1`) or Delete (`1`) with nothing selected, at an edge of a paragraph: it is joined with its neighbour. Null when there is none. */
export function joinAt(els: Els, { i, at }: Pos, dir: -1 | 1): Edited | null {
  const e = els[i];
  // An empty parenthetical is nothing but its brackets: they go at once.
  if (e.type === "parenthetical" && isBlank(e) && dir < 0) return setType(els, { from: { i, at }, to: { i, at } }, "dialogue");
  if (dir < 0) {
    if (at > 0) return null;
    // Nothing above it: a line that is no action becomes one.
    if (i === 0) return e.type === "action" ? null : setType(els, caret(i, 0), "action");
    return replace(els, { from: { i: i - 1, at: els[i - 1].text.length }, to: { i, at: 0 } });
  }
  return at < e.text.length || i === els.length - 1 ? null : replace(els, { from: { i, at }, to: { i: i + 1, at: 0 } });
}

// ---------- Enter, Tab and the type of an element ----------

/** What follows an element on Enter, and what an empty one becomes. */
export const AFTER: Record<ScriptType, { enter: ScriptType; empty: ScriptType; tab: ScriptType }> = {
  scene: { enter: "action", empty: "action", tab: "action" },
  action: { enter: "action", empty: "scene", tab: "character" },
  character: { enter: "dialogue", empty: "action", tab: "parenthetical" },
  dialogue: { enter: "character", empty: "action", tab: "parenthetical" },
  parenthetical: { enter: "dialogue", empty: "dialogue", tab: "dialogue" },
  transition: { enter: "scene", empty: "action", tab: "scene" },
  shot: { enter: "action", empty: "action", tab: "character" },
  section: { enter: "scene", empty: "action", tab: "action" },
  synopsis: { enter: "action", empty: "action", tab: "action" },
  note: { enter: "action", empty: "action", tab: "action" },
};
/** What Tab makes of an empty element, one after the other; Shift + Tab goes the other way round, on any element. */
const ROUND: Partial<Record<ScriptType, ScriptType>> = { scene: "action", action: "character", character: "transition", transition: "scene", dialogue: "parenthetical", parenthetical: "dialogue", shot: "action", section: "action", synopsis: "action", note: "action" };
const BACK: Partial<Record<ScriptType, ScriptType>> = { scene: "transition", action: "scene", character: "action", transition: "character", dialogue: "character", parenthetical: "dialogue", shot: "action", section: "action", synopsis: "action", note: "action" };

/** A line of action in capitals that ends like a transition is one. */
const CUTS = /^(?=.*\p{L})[^\p{Ll}]*(?:TO|AUF|ZU):$|^(?:FADE IN|FADE OUT|FADE TO BLACK|ABBLENDE|AUFBLENDE)[.:]?$/u;
/** The caret counts as at the end before a parenthetical's closing bracket too, so Enter there leaves it. */
const atEnd = (e: ScriptElement, at: number) => at >= e.text.length || (e.type === "parenthetical" && e.text.slice(at).trim() === ")");
const caretOf = (e: ScriptElement) => (e.type === "parenthetical" && isBlank(e) ? 1 : e.text.length);

/** Ends the paragraph at the caret and goes on with an element of the type that follows (`next`). In the middle of a text the rest of it goes along. */
function goOn(els: Els, sel: Span, next: (e: ScriptElement) => ScriptType): Edited {
  const cut = isCaret(sel) ? { elements: els as ScriptElement[], sel } : replace(els, sel), { i, at } = cut.sel.from;
  let e = cut.elements[i];
  if (atEnd(e, at)) {
    if (e.type === "action" && CUTS.test(e.text.trim())) e = retype(e, "transition");
    const n = fresh(next(e));
    return { elements: swap(cut.elements, i, 1, e, n), sel: caret(i + 1, caretOf(n)) };
  }
  if (at === 0) return { elements: swap(cut.elements, i, 0, fresh(e.type === "scene" ? "action" : e.type)), sel: caret(i + 1, 0) };
  const rest = { ...part(e, at, e.text.length), id: elementId() }, { number: _, ...tail } = rest;
  // The rest of a paragraph stays what it was; of a cue or a bracket it is what is said, of a heading what happens.
  const type = e.type === "character" || e.type === "parenthetical" ? "dialogue" : e.type === "scene" ? "action" : e.type;
  let head = part(e, 0, at), t: ScriptElement = tail;
  if (e.type === "parenthetical") { if (!head.text.endsWith(")")) head = spliceText(head, head.text.length, head.text.length, ")"); t = spliceText(t, t.text.endsWith(")") ? t.text.length - 1 : t.text.length, t.text.length, ""); }
  return { elements: swap(cut.elements, i, 1, head, { ...t, type }), sel: caret(i + 1, 0) };
}
/** Enter. */
export function enter(els: Els, sel: Span): Edited {
  const e = els[sel.from.i];
  if (isCaret(sel) && isBlank(e)) return setType(els, sel, AFTER[e.type].empty);
  return goOn(els, sel, (x) => AFTER[x.type].enter);
}
/** Shift + Enter: another paragraph of the same type. */
export const enterSame = (els: Els, sel: Span): Edited => goOn(els, sel, (x) => x.type);
/** Tab, or Shift + Tab (`back`): an empty element becomes the next type round, a written one is followed by what Tab gives after it. */
export function tab(els: Els, sel: Span, back = false): Edited {
  const i = sel.from.i, e = els[i];
  if (back) return setType(els, sel, BACK[e.type]!);
  if (sel.from.i !== sel.to.i) return { elements: els as ScriptElement[], sel };
  if (isBlank(e)) return setType(els, sel, ROUND[e.type]!);
  // Inside what someone says, the bracket goes in where the caret is, and the rest is said after it.
  if (e.type === "dialogue" && isCaret(sel) && sel.from.at > 0 && !atEnd(e, sel.from.at)) {
    const head = part(e, 0, sel.from.at), rest = { ...part(e, sel.from.at, e.text.length), id: elementId() }, lead = /^\s*/.exec(rest.text)![0].length;
    return { elements: swap(els, i, 1, head, fresh("parenthetical"), spliceText(rest, 0, lead, "")), sel: caret(i + 1, 1) };
  }
  if (!atEnd(e, sel.from.at) && isCaret(sel)) return { elements: swap(els, i + 1, 0, fresh(AFTER[e.type].tab)), sel: caret(i + 1, AFTER[e.type].tab === "parenthetical" ? 1 : 0) };
  return goOn(els, sel, (x) => AFTER[x.type].tab);
}
/** Every element a selection touches becomes this type. */
export function setType(els: Els, sel: Span, type: ScriptType): Edited {
  const to = els.slice(sel.from.i, sel.to.i + 1).map((e) => retype(e, type)), end = (p: Pos): Pos => { const e = to[p.i - sel.from.i], was = els[p.i]; return { i: p.i, at: isBlank(e) ? caretOf(e) : moved(was, e, p.at) }; };
  return { elements: swap(els, sel.from.i, to.length, ...to), sel: { from: end(sel.from), to: end(sel.to) } };
}
/** A scene, its heading with everything up to the next, goes to another place among the scenes. */
export function moveScene(els: Els, from: number, to: number): ScriptElement[] {
  const scenes = scenesOf(els), s = scenes[from];
  if (!s || from === to || !scenes[to]) return els as ScriptElement[];
  const block = els.slice(s.at, s.end), rest = [...els.slice(0, s.at), ...els.slice(s.end)], left = scenes.filter((x) => x !== s), next = left[to];
  const at = next ? rest.findIndex((e) => e.id === next.id) : rest.length;
  return swap(rest, at, 0, ...block);
}

// ---------- The clipboard ----------

/** What a selection holds, as elements; a paragraph that is only partly in it has a new id, so pasting it never takes the id of the rest. */
export function copy(els: Els, { from, to }: Span): ScriptElement[] {
  return els.slice(from.i, to.i + 1).map((e, n, all) => {
    const a = n === 0 ? from.at : 0, b = n === all.length - 1 ? to.at : e.text.length;
    return a === 0 && b === e.text.length ? e : { ...part(e, a, b), id: elementId() };
  });
}
/** Takes a selection away to be put elsewhere: the empty line that is left of whole paragraphs is a new one, so theirs come back with them. */
export function cutOut(els: Els, sel: Span): Edited {
  const d = replace(els, sel), { i } = d.sel.from, e = els[sel.from.i], whole = sel.from.at === 0 && (sel.to.i > sel.from.i || sel.to.at === e.text.length);
  return whole && d.elements[i].id === e.id && !d.elements[i].text ? { ...d, elements: swap(d.elements, i, 1, { ...fresh(e.type), text: "" }) } : d;
}
/** Copied elements ready to be put into a script: one whose id is in it already (a copy, not a move) or that comes from another script gets a new one, and there no number and no link to a file. */
export function landing(pieces: Els, els: Els, sameScript: boolean): ScriptElement[] {
  const there = new Set(els.map((e) => e.id));
  return pieces.map((e) => {
    if (sameScript && !there.has(e.id)) { there.add(e.id); return e; }
    const { number: _n, tags, ...rest } = e;
    return { ...rest, id: elementId(), ...(tags && sameScript ? { tags } : {}) };
  });
}
/** Elements as plain text, for other programs: paragraphs apart, what is said under who says it. */
export function plainText(pieces: Els): string {
  return pieces.filter((e, _, all) => e.text || all.length === 1).map((e, i, all) => `${i === 0 ? "" : (e.type === "dialogue" || e.type === "parenthetical") && ["character", "dialogue", "parenthetical"].includes(all[i - 1].type) ? "\n" : "\n\n"}${shownText(e)}`).join("");
}

// ---------- What can be written next ----------

/** What the editor offers at the caret: `part` of the element's text is replaced by the one that is taken, and `goesOn` says that Enter then ends the paragraph too. */
export interface Offer { from: number; items: string[]; goesOn: boolean; /** Something was typed for them, so the first can be taken at once. */ typed: boolean }
const MOST = 8;
const TIMES_EN = ["DAY", "NIGHT", "MORNING", "EVENING", "DAWN", "DUSK", "CONTINUOUS", "LATER"], TIMES_DE = ["TAG", "NACHT", "MORGEN", "ABEND", "MORGENDÄMMERUNG", "ABENDDÄMMERUNG", "SPÄTER"];
/** The characters of the script on a cue, the parts of a heading on a scene heading; null when there is nothing to offer. The caret has to stand at the end of the text. */
export function offerAt(els: Els, { i, at }: Pos): Offer | null {
  const e = els[i];
  if (!e || at !== e.text.length || (e.type !== "character" && e.type !== "scene")) return null;
  const others = els.filter((x) => x !== e);
  const make = (from: number, items: string[], typed: string, goesOn: boolean): Offer | null => {
    const want = fold(typed), list = [...new Set(items)].filter((x) => fold(x).startsWith(want) && fold(x).trimEnd() !== want.trimEnd()).slice(0, MOST);
    return list.length ? { from, items: list, goesOn, typed: want.trim() !== "" } : null;
  };
  if (e.type === "character") {
    if (e.text.includes("(")) return null;
    // Whoever spoke before the last one is the likeliest to answer; then the most frequent.
    const spoke = els.slice(0, i).filter((x) => x.type === "character").map((x) => fold(x.text.replace(/\(.*$/, "")).trim()).reverse(), last = spoke[0], other = spoke.find((x) => x !== last);
    const names = charactersOf(others).sort((a, b) => Number(fold(b.name) === other) - Number(fold(a.name) === other) || Number(fold(a.name) === last) - Number(fold(b.name) === last) || b.count - a.count);
    return make(0, names.map((x) => x.name), e.text, true);
  }
  const written = others.filter((x) => x.type === "scene").map((x) => x.text), german = written.filter((t) => /innen|au(?:ss|ß)en/i.test(t)).length > written.length / 2 || /^(?:inn|a)/i.test(e.text);
  const side = sideLength(e.text);
  if (!side) return make(0, german ? ["INNEN. ", "AUSSEN. ", "INNEN/AUSSEN. "] : ["INT. ", "EXT. ", "INT./EXT. "], e.text, false);
  const rest = e.text.slice(side), dash = written.filter((t) => t.includes(" – ")).length > written.length / 2 ? " – " : " - ";
  const places = placesOf(others).sort((a, b) => b.count - a.count).map((p) => p.name + dash);
  const cut = /^(.*\S\s+[-–—]+\s+)(.*)$/u.exec(rest);
  if (cut) {
    const used = others.flatMap((x) => (x.type === "scene" && headingOf(x).time ? [headingOf(x).time.toUpperCase()] : [])), n = (t: string) => used.filter((x) => x === t).length;
    const times = [...new Set([...used, ...(german ? TIMES_DE : TIMES_EN)])].sort((a, b) => n(b) - n(a));
    const time = make(side + cut[1].length, times, cut[2], true);
    if (time) return time;
  }
  return make(side, places, rest, false);
}
/** Takes one of them. */
export function take(els: Els, i: number, offer: Offer, item: string): Edited {
  const e = els[i], to = spliceText(e, offer.from, e.text.length, item);
  return { elements: swap(els, i, 1, to), sel: caret(i, to.text.length) };
}

// ---------- Find ----------

/** A text folded (case and accents aside), and for each of its places the one in the text itself. */
export function foldedText(text: string): { plain: string; at: number[] } {
  // Folded one character at a time, so a place in the folded text is one in the text.
  const at: number[] = [];
  let k = 0;
  for (const c of text) { for (let n = fold(c).length; n > 0; n--) at.push(k); k += c.length; }
  at.push(k);
  return { plain: fold(text), at };
}
/** Every place of a text in the script, in order; case and accents aside. */
export function findText(els: Els, query: string): { i: number; from: number; to: number }[] {
  const want = fold(query);
  if (!want) return [];
  const out: { i: number; from: number; to: number }[] = [];
  els.forEach((e, i) => {
    if (!fold(e.text).includes(want)) return;
    const { plain, at } = foldedText(e.text), k = e.text.length;
    for (let p = plain.indexOf(want); p >= 0; p = plain.indexOf(want, p + want.length)) { let end = at[p + want.length] ?? k; const from = at[p] ?? k; if (end <= from) end = from + 1; out.push({ i, from, to: end }); }
  });
  return out;
}

/**
 * Which of the places found is the current one, given where it was before the query or the text changed: the nearest in
 * the same element, else the first after it, else the first of all. -1 without any.
 */
export function hitAt(hits: readonly { i: number; from: number }[], was: Pos): number {
  let near = -1;
  hits.forEach((h, n) => { if (h.i === was.i && (near < 0 || Math.abs(h.from - was.at) < Math.abs(hits[near].from - was.at))) near = n; });
  return near >= 0 ? near : hits.length ? Math.max(0, hits.findIndex((h) => h.i > was.i)) : -1;
}

// ---------- Scene numbers ----------

/** Writes each scene's counted number into its heading, so it stays whatever comes between (a new scene is then 12A). */
export function lockNumbers(els: Els): ScriptElement[] { const n = new Map(scenesOf(els).map((s) => [s.id, s.number])); return els.map((e) => (e.type === "scene" && !e.number ? { ...e, number: n.get(e.id)! } : e)); }
/** Takes every fixed number away: they are counted again. */
export const unlockNumbers = (els: Els): ScriptElement[] => els.map((e) => { if (!e.number) return e; const { number: _, ...rest } = e; return rest; });
