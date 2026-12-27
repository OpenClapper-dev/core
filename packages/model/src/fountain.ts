/**
 * Fountain text, or any plain screenplay text, as a script's elements (docs/features/script.md, "Import"; the syntax:
 * fountain.io/syntax). A way in only: what a script has no element for is kept as action or a note, and counted, so the
 * summary after an import can say so. Also what a block of text pasted from outside becomes.
 */
import { isHeading } from "./heading.ts";
import { elementId, MAX_ELEMENT_TEXT, MAX_ELEMENTS, MAX_TITLE_TEXT, SCENE_NUMBER, type ScriptElement, type ScriptType, type TitleField, type TitlePage } from "./script.ts";

/** What was read as something else than it was, or left out: how often each. */
export const CHANGED = ["emphasis", "dual", "lyrics", "centred", "pages", "boneyard", "title", "number", "cut"] as const;
export type Changed = (typeof CHANGED)[number];
export const CHANGED_LABELS: Record<Changed, string> = {
  emphasis: "bold, italic or underline removed", dual: "speeches side by side put one after the other", lyrics: "a line of lyrics read as dialogue or action", centred: "a centred line read as action",
  pages: "a forced page break left out", boneyard: "a part taken out of the script kept as a note", title: "a line of the title page without a place here kept as a note", number: "a scene number that cannot be used left out", cut: "a very long paragraph split",
};
export interface Imported { title: TitlePage; elements: ScriptElement[]; changed: Partial<Record<Changed, number>> }

const TITLE_KEYS: Record<string, TitleField> = { title: "title", credit: "credit", author: "author", authors: "author", source: "source", "draft date": "draft", draft: "draft", date: "draft", contact: "contact" };
const ANY_KEY = /^([\p{L}][\p{L} ]{0,30}):\s*(.*)$/u;
/** In capitals, with a letter in it; what stands in brackets behind a name may be small. */
const inCaps = (s: string) => /\p{L}/u.test(s) && s === s.toUpperCase();
const isCue = (s: string) => { const name = s.replace(/\s*\^$/, "").replace(/\s*\([^)]*\)/g, "").trim(); return name.length <= 50 && inCaps(name) && !/[.!?:]$/.test(name); };

/** Reads a whole text. `pasted`: a block put into a script, where nothing at its start is a title page. */
export function readFountain(source: string, { pasted = false }: { pasted?: boolean } = {}): Imported {
  const changed: Imported["changed"] = {}, count = (k: Changed, n = 1) => { changed[k] = (changed[k] ?? 0) + n; };
  const elements: ScriptElement[] = [], title: TitlePage = {};
  // Notes and what was taken out are set aside first: they may run over several lines and hold anything.
  const aside: string[] = [];
  const keep = (text: string) => { aside.push(text.replace(/\s+/g, " ").trim()); return `\uE000${aside.length - 1}\uE000`; };
  const text = source.replace(/^\uFEFF/, "").replace(/\uE000/g, "").replace(/\r\n?|\u2028|\u2029/g, "\n").replace(/\u00a0/g, " ").replace(/\t/g, "    ")
    .replace(/\/\*([\s\S]*?)\*\//g, (_, x: string) => { if (!x.trim()) return ""; count("boneyard"); return keep(x); })
    .replace(/\[\[([\s\S]*?)\]\]/g, (_, x: string) => (x.trim() ? keep(x) : ""));
  const clean = (s: string) => {
    let hit = false;
    const out = s.replace(/\\([*_])/g, (_, c: string) => (c === "*" ? "\uE001" : "\uE002"))
      .replace(/(\*{1,3})(?=\S)([^*]*?\S)\1/g, (_, _m, x: string) => { hit = true; return x; }).replace(/(?<![\p{L}\p{N}_])_(?=\S)([^_]*?\S)_(?![\p{L}\p{N}_])/gu, (_, x: string) => { hit = true; return x; })
      .replace(/\uE001/g, "*").replace(/\uE002/g, "_");
    if (hit) count("emphasis");
    return out;
  };
  const push = (type: ScriptType, raw: string, more: Partial<ScriptElement> = {}) => {
    let t = raw.replace(/\s+/g, " ").trim();
    const notes: string[] = [];
    t = t.replace(/\s*\uE000(\d+)\uE000/g, (_, n: string) => { notes.push(aside[Number(n)]); return ""; }).trim();
    if (type !== "note") t = clean(t);
    if (t.length > MAX_ELEMENT_TEXT) count("cut");
    for (let i = 0; i === 0 ? t !== "" : i < t.length; i += MAX_ELEMENT_TEXT) elements.push({ id: elementId(), type, text: t.slice(i, i + MAX_ELEMENT_TEXT), ...(i === 0 ? more : {}) });
    for (const n of notes) for (let i = 0; i < n.length; i += MAX_ELEMENT_TEXT) elements.push({ id: elementId(), type: "note", text: n.slice(i, i + MAX_ELEMENT_TEXT) });
  };

  const lines = text.split("\n");
  let at = 0;
  while (at < lines.length && !lines[at].trim()) at++;
  // ---- The title page: "Key: value" from the first line on, a value going on in indented lines, up to an empty line.
  const first = ANY_KEY.exec(lines[at] ?? "");
  if (!pasted && first && !isHeading(lines[at]) && !/(?:TO|IN):\s*$/.test(lines[at]) && (TITLE_KEYS[first[1].toLowerCase()] || /^\s{3,}\S/.test(lines[at + 1] ?? "") || ANY_KEY.test(lines[at + 1] ?? ""))) {
    let key = "", value: string[] = [];
    const end = () => {
      const v = clean(value.map((x) => x.trim()).filter(Boolean).join(", ").replace(/\uE000(\d+)\uE000/g, (_, n: string) => aside[Number(n)])), field = TITLE_KEYS[key.toLowerCase()];
      if (key && v && field && !title[field]) title[field] = v.slice(0, MAX_TITLE_TEXT);
      else if (key && v) { count("title"); push("note", `${key}: ${v}`); }
    };
    for (; at < lines.length && lines[at].trim(); at++) {
      const k = /^\s{3,}/.test(lines[at]) ? null : ANY_KEY.exec(lines[at]);
      if (k) { end(); key = k[1]; value = [k[2]]; } else value.push(lines[at]);
    }
    end();
  }

  // Text broken at a fixed width (a plain text from another program) has no line over 80 characters: its lines are one paragraph.
  const wrapped = !lines.some((l) => l.trim().length > 80);
  const empty = (i: number) => { const l = lines[i]; return l === undefined || l.trim() === ""; };
  /** The lines of an action paragraph as the writer meant them: a line that was only broken for its width goes on. */
  const paragraphs = (list: string[]) => list.reduce<string[]>((out, l, i) => { if (i && wrapped && list[i - 1].trim().length > 45) out[out.length - 1] += ` ${l.trim()}`; else out.push(l); return out; }, []);

  while (at < lines.length) {
    if (empty(at)) { at++; continue; }
    const line = lines[at], t = line.trim(), alone = at === 0 || empty(at - 1) || elements.length === 0;
    if (/^={3,}$/.test(t)) { count("pages"); at++; continue; }
    if (/^#{1,6}\s*[^#\s]/.test(t)) { push("section", t.replace(/^#+/, "")); at++; continue; }
    if (/^=(?!=)/.test(t)) { push("synopsis", t.slice(1)); at++; continue; }
    if (/^\uE000\d+\uE000$/.test(t)) { push("note", t); at++; continue; }
    if (t.startsWith("~")) { count("lyrics"); push("action", t.slice(1)); at++; continue; }
    if (/^\.[^.\s]/.test(t) || (!t.startsWith("!") && alone && isHeading(t))) {
      // A number at the end in #…#, or in front and behind as printed scripts have it: "12  INT. HALL - DAY  12".
      const n = /\s*#([^#]+)#\s*$/.exec(t), number = n?.[1].trim();
      if (number && !SCENE_NUMBER.test(number)) count("number");
      push("scene", (n ? t.slice(0, n.index) : t).replace(/^\./, ""), number && SCENE_NUMBER.test(number) ? { number } : {});
      at++; continue;
    }
    const printed = alone ? /^(\d{1,4}[A-Z]{0,2})[.)]?\s+(\S.*?)(?:\s+\1)?$/.exec(t) : null;
    if (printed && isHeading(printed[2])) { push("scene", printed[2], { number: printed[1] }); at++; continue; }
    if (/^>.*<$/.test(t)) { count("centred"); push("action", t.slice(1, -1)); at++; continue; }
    if (t.startsWith(">")) { push("transition", t.slice(1)); at++; continue; }
    if (alone && empty(at + 1) && inCaps(t) && /(?:TO|AUF|ZU):$/.test(line.trimStart())) { push("transition", t); at++; continue; }
    if (alone && empty(at + 1) && /^(?:FADE IN|FADE OUT|ABBLENDE|AUFBLENDE)[.:]?$/.test(t)) { push("transition", t); at++; continue; }
    if (!empty(at + 1) && ((t.startsWith("@") && t.length > 1) || (!t.startsWith("!") && alone && isCue(t.replace(/\uE000\d+\uE000/g, ""))))) {
      const dual = /\^\s*$/.test(t);
      if (dual) count("dual");
      push("character", t.replace(/^@/, "").replace(/\s*\^\s*$/, ""));
      at++;
      // What is said: brackets on lines of their own, the rest one speech; a line of two spaces keeps it going.
      let said: string[] = [];
      const speech = () => { if (said.length) push("dialogue", said.join(" ")); said = []; };
      for (; at < lines.length && (lines[at].trim() || lines[at].length >= 2); at++) {
        const l = lines[at].trim();
        if (!l) { speech(); continue; }
        if (/^\(.*\)$/.test(l)) { speech(); push("parenthetical", l); continue; }
        // A bracket broken over two lines.
        if (/^\([^)]*$/.test(l) && (lines[at + 1]?.trim() ?? "").endsWith(")")) { speech(); push("parenthetical", `${l} ${lines[++at].trim()}`); continue; }
        if (l.startsWith("~")) { count("lyrics"); said.push(l.slice(1)); continue; }
        said.push(l);
      }
      speech();
      continue;
    }
    // Everything else is action, up to an empty line or a line that is something by its first sign.
    const block = [t.replace(/^!/, "")];
    for (at++; at < lines.length && !empty(at) && !/^\s*(?:#|=|>|~|!|\uE000\d+\uE000\s*$)/.test(lines[at]); at++) block.push(lines[at]);
    for (const p of paragraphs(block)) push("action", p);
  }
  return { title, elements: elements.slice(0, MAX_ELEMENTS), changed };
}
/** How many elements of each type, for the summary. */
export function countTypes(elements: readonly ScriptElement[]): Partial<Record<ScriptType, number>> { const out: Partial<Record<ScriptType, number>> = {}; for (const e of elements) out[e.type] = (out[e.type] ?? 0) + 1; return out; }
