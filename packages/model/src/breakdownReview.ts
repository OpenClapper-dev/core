/**
 * The breakdown of a script (docs/features/script.md, "The breakdown"; #619): what a checkpoint would change in the
 * project, worked out before anything is changed. Pure, and in two parts, so a choice in the review costs little:
 *
 * - `compare`: the checkpoint's scenes and names against what the last breakdown settled (`BreakdownState`), the text it
 *   was made from, and the project's files.
 * - `reviewOf`: with the choices made so far, a row for each proposal and the plan that would be applied (`BreakdownPlan`).
 *
 * **Nothing is overwritten unseen.** For everything the script owns on a Scene file the state keeps what the script said
 * and what the file had when that was last settled. Now both can have moved on: only the script did, it is a change; the
 * file did (a person changed it), it is a conflict, and the file's own stays unless the reviewer says otherwise. The lists
 * (characters, props …) are put together: what the script added comes in, what it dropped goes, what a person added or took
 * out by hand stays so. What the script does not own is never read here.
 */
import { BREAKDOWN_LABELS, ELEMENT_TYPES, elementKey, isElementType, SYSTEM_PROPERTIES, type ElementType } from "./breakdown.ts";
import { MAX_BODY_BYTES, MAX_FILE_NAME, nameError } from "./files.ts";
import { placeKey } from "./heading.ts";
import { isEmptyValue, MAX_REFERENCES, MAX_TEXT } from "./properties.ts";
import { cueName, headingOf, isAside, scenesOf, type Scene, type ScriptBody, type ScriptElement } from "./script.ts";
import { tagText, wordKey } from "./scriptTags.ts";

/** What a script names: its headings' places are sets, its cues characters, its tags the rest. */
export const NAME_TYPES = ["set", ...ELEMENT_TYPES] as const;
export type NameType = "set" | ElementType;
export const NAME_LABELS: Record<NameType, [string, string]> = { ...BREAKDOWN_LABELS, set: ["Set", "Sets"] };

type Els = readonly ScriptElement[];
export interface Place { i: number; from: number; to: number }
/** Something the script names, with every place it does. */
export interface Name {
  /** Its type and its words folded; for tags linked to a file by hand, the file. */
  key: string;
  type: NameType;
  /** As the script writes it: places and cues in capitals, a tag's words with a capital first. */
  name: string;
  at: Place[];
  /** How often a character speaks. */
  lines: number;
  /** The file its tags were linked to by hand. */
  file: string | null;
}
export const nameKey = (type: NameType, text: string): string => `${type}:${(type === "set" ? placeKey(text) : wordKey(text)).slice(0, 200)}`;
const cut = (s: string) => s.slice(0, MAX_FILE_NAME).trim();
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cues = new WeakMap<ScriptElement, { name: string; key: string }>();
function cueOf(e: ScriptElement) { let c = cues.get(e); if (!c) { const name = cueName(e.text); cues.set(e, c = { name, key: nameKey("character", name) }); } return c; }

/** Everything a script names, in the order of its first use. `live`: whether a file linked by hand is still there; one that is not counts as not linked. */
export function namesIn(els: Els, live: (file: string) => boolean = () => true): Name[] {
  const out = new Map<string, Name>(), cued = new Set<string>();
  const add = (key: string, type: NameType, name: string, at: Place, file: string | null = null, cue = false) => {
    let n = out.get(key);
    if (!n) out.set(key, n = { key, type, name: cut(name), at: [], lines: 0, file });
    n.at.push(at);
    // A cue says how a character is written, whatever a tag before it did.
    if (cue) { n.lines++; if (!cued.has(key)) { cued.add(key); n.name = cut(name); } }
  };
  els.forEach((e, i) => {
    if (e.type === "scene") { const { place } = headingOf(e); if (place) { const at = e.text.indexOf(place); add(nameKey("set", place), "set", place.toUpperCase(), { i, from: Math.max(0, at), to: at < 0 ? e.text.length : at + place.length }); } }
    else if (e.type === "character") { const c = cueOf(e); if (c.name) add(c.key, "character", c.name, { i, from: 0, to: e.text.length }, null, true); }
    for (const t of e.tags ?? []) {
      const text = tagText(e, t).trim(), file = t.file && live(t.file) ? t.file : null;
      if (text) add(file ? `${t.as}=${file}` : nameKey(t.as, text), t.as, capital(text), { i, from: t.from, to: t.to }, file);
    }
  });
  return [...out.values()];
}

/** Words that say nothing about which place or thing it is. */
const SMALL = new Set(["the", "a", "an", "of", "der", "die", "das", "den", "dem", "ein", "eine", "le", "la", "les"]);
const parts = new Map<string, { words: Set<string>; digits: string; joined: string }>();
function partsOf(name: string) {
  let p = parts.get(name);
  if (!p) {
    const words = wordKey(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w && !SMALL.has(w));
    if (parts.size > 20_000) parts.clear();
    parts.set(name, p = { words: new Set(words), digits: words.filter((w) => /\d/.test(w)).join(), joined: words.join(" ") });
  }
  return p;
}
function apart(a: string, b: string, most: number): boolean {
  if (Math.abs(a.length - b.length) > most) return true;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] > most;
}
/** Whether two names may be one thing written twice: "HALL" and "MAIN HALL", "ANNA" and "ANNE". Not "MAN 1" and "MAN 2". */
export function nearNames(x: string, y: string): boolean {
  const a = partsOf(x), b = partsOf(y);
  if (!a.joined || !b.joined || a.digits !== b.digits) return false;
  const [few, many] = a.words.size <= b.words.size ? [a.words, b.words] : [b.words, a.words];
  if ([...few].every((w) => many.has(w))) return true;
  const n = Math.min(a.joined.length, b.joined.length);
  return n >= 4 && !apart(a.joined, b.joined, n >= 8 ? 2 : 1);
}

// ---------- What is remembered ----------

/** What a breakdown settled for a scene, by its heading's id. */
export interface SceneLink {
  file: string;
  /** What the script said about the scene, so the editor sees whether that changed (`sceneMarks`). */
  sign: string;
  /** The name the breakdown gave the file. */
  name: string;
  /** What the script said, by property; for the lists the files it put there. */
  seen: Record<string, unknown>;
  /** What the file had where that was something else, and the reviewer kept it. */
  kept?: Record<string, unknown>;
  /** The scene was cut, and its file binned or kept as omitted. */
  gone?: "bin" | "kept";
}
/** The file a name stands for. */
export interface NameLink { file: string; name: string; /** The script names it no more; its file was binned or stays. */ gone?: "bin" | "kept" }
/** What the last breakdown left behind, kept beside the script and outside its text: editing and rolling back do not touch it. */
export interface BreakdownState {
  scenes: Record<string, SceneLink>;
  /** By `nameKey`. */
  names: Record<string, NameLink>;
  /** The folder its files are made in. */
  folder: string | null;
  /** The rows that were skipped, by id. */
  skipped: string[];
}
export const NO_STATE: BreakdownState = { scenes: {}, names: {}, folder: null, skipped: [] };

/** The properties of a scene that the script owns, besides the lists. */
export const OWNED = ["scene.number", "scene.side", "scene.time", "scene.set", "scene.synopsis", "scene.script"] as const;

const EMPTY_LIST: readonly string[] = [];
const listOf = (v: unknown): readonly string[] => (Array.isArray(v) ? (v as string[]) : EMPTY_LIST);
const same = (a: unknown, b: unknown) => (isEmptyValue(a) && isEmptyValue(b)) || JSON.stringify(a) === JSON.stringify(b);

/** A short print of a text: two that differ have different ones, near enough. */
function print(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
interface Content { scene: Scene; names: Name[]; synopsis: string; sign: string }
/** What a breakdown reads out of each scene. */
function contents(els: Els, names: readonly Name[]): Content[] {
  const scenes = scenesOf(els), of = new Int32Array(els.length).fill(-1);
  scenes.forEach((s, n) => of.fill(n, s.at, s.end));
  const inside = scenes.map(() => new Set<Name>());
  for (const n of names) for (const p of n.at) if (of[p.i] >= 0) inside[of[p.i]].add(n);
  return scenes.map((scene, n) => {
    const synopsis = els.slice(scene.at, scene.end).filter((e) => e.type === "synopsis" && e.text.trim()).map((e) => e.text.trim()).join(" ").slice(0, MAX_TEXT);
    const h = scene.heading, list = [...inside[n]];
    return { scene, names: list, synopsis, sign: print(JSON.stringify([scene.text.trim().toUpperCase(), h.side, h.timeId, synopsis, list.map((x) => x.key).sort()])) };
  });
}
/** What the scene navigator shows: broken down and as it was then, changed since in something a breakdown reads, or new. The number is not looked at: it moves with every scene before it. */
export type SceneMark = "same" | "changed" | "new";
export function sceneMarks(els: Els, state: BreakdownState | null, live: (file: string) => boolean = () => true, names: readonly Name[] = namesIn(els, live)): Map<string, SceneMark> {
  return new Map(contents(els, names).map(({ scene, sign }) => { const l = state?.scenes[scene.id]; return [scene.id, !l || l.gone || !live(l.file) ? "new" : l.sign === sign ? "same" : "changed"]; }));
}

// ---------- The comparison ----------

/** A file of the project as the comparison needs it. */
export interface ProjectFile { id: string; type: string; name: string; /** What it is shown as, where that is not its name. */ label?: string; /** In the recycle bin. */ binned?: boolean; /** Of a scene: its values by the app's keys. */ values?: Readonly<Record<string, unknown>> }
export interface CompareInput {
  /** The script's file: its id and its name. */
  script: { id: string; name: string };
  /** The checkpoint's text. */
  now: ScriptBody;
  /** The text of the checkpoint broken down last; null: none, or it is gone. */
  was: ScriptBody | null;
  state: BreakdownState | null;
  files: readonly ProjectFile[];
  /** How many shots name a scene's file. */
  shots?: ReadonlyMap<string, number>;
}
/** `known`: broken down before. `missing`: its file was deleted. `link`: a file has that name. `rename`: another name stood there. */
type NameKind = "known" | "missing" | "link" | "rename" | "new" | "tagged";
interface NameCase { n: Name; kind: NameKind; standard: string; link?: NameLink; was?: { key: string; name: string; file: string }; like?: Target; binned?: boolean }
/** What a name can be the same as: a file, or another name of this script. */
export interface Target { value: string; name: string; file: boolean }
interface SceneCase { c: Content; link: SceneLink | null; exact: ProjectFile | null; /** The scene this one's text was in, or whose text is in this one now. */ from: string | null }
export interface Comparison {
  input: CompareInput; state: BreakdownState;
  names: NameCase[]; scenes: SceneCase[];
  cut: { id: string; link: SceneLink; after: string | null; number: string; text: string; into: string | null; shots: number }[];
  live: ReadonlyMap<string, ProjectFile>; binned: ReadonlyMap<string, ProjectFile>;
}

const headingName = (s: Scene) => cut(s.text.replace(/\s+/g, " ").toUpperCase()) || "SCENE";
/** Which scene each element is in. */
function homes(els: Els): Map<string, string> { const out = new Map<string, string>(); for (const s of scenesOf(els)) for (let i = s.at + 1; i < s.end; i++) if (els[i].text.trim() && !isAside(els[i].type)) out.set(els[i].id, s.id); return out; }
/** The scene that most of a scene's elements are in elsewhere, if it is more than half of them. */
function movedTo(of: string, here: ReadonlyMap<string, string>, there: ReadonlyMap<string, string>): string | null {
  const n = new Map<string, number>();
  let all = 0;
  for (const [el, home] of here) if (home === of) { all++; const to = there.get(el); if (to && to !== of) n.set(to, (n.get(to) ?? 0) + 1); }
  const [best] = [...n].sort((a, b) => b[1] - a[1]);
  return best && best[1] * 2 > all ? best[0] : null;
}

/** Works out everything that does not depend on a choice. */
export function compare(input: CompareInput): Comparison {
  const { now, was } = input, state = input.state ?? NO_STATE, els = now.elements;
  const live = new Map<string, ProjectFile>(), binned = new Map<string, ProjectFile>();
  for (const f of input.files) (f.binned ? binned : live).set(f.id, f);
  const byName = new Map<string, ProjectFile>(), ofType = new Map<string, ProjectFile[]>();
  for (const f of live.values()) {
    const list = ofType.get(f.type);
    if (list) list.push(f); else ofType.set(f.type, [f]);
    if (f.type !== "set" && !isElementType(f.type)) continue;
    for (const text of [f.name, f.label ?? ""]) { const k = nameKey(f.type, text); if (text && !byName.has(k)) byName.set(k, f); }
  }
  const all = namesIn(els, (id) => live.has(id)), keys = new Set(all.map((n) => n.key));
  const linked = (n: Name) => { const l = state.names[n.key], f = l && live.get(l.file); return f?.type === n.type ? l : null; };

  // A name that is new where another one stood, which the script has no more: that one was renamed, perhaps.
  const renamed = new Map<string, { key: string; name: string; file: string }>();
  if (was) {
    const wasNames = namesIn(was.elements, (id) => live.has(id)), wasKeys = new Set(wasNames.map((n) => n.key));
    // How many of the script's names each file stands for.
    const used = new Map<string, number>();
    for (const n of all) { const f = n.file ?? linked(n)?.file; if (f) used.set(f, (used.get(f) ?? 0) + 1); }
    const lost = wasNames.flatMap((n) => { const l = keys.has(n.key) || n.file ? null : linked(n); return l ? [{ n, l, ids: new Set(n.at.map((p) => was.elements[p.i].id)) }] : []; });
    const pairs = lost.length ? all.filter((n) => !n.file && !wasKeys.has(n.key) && (linked(n) || !byName.has(n.key))).flatMap((n) => lost.flatMap((x) => {
      // One that was called so before (rolled back): the file has both names already, and goes back to this one.
      const had = linked(n)?.file, fits = had ? had === x.l.file && used.get(had) === 1 && nameKey(n.type, live.get(had)!.name) === x.n.key : !used.has(x.l.file);
      const hits = fits && x.n.type === n.type ? n.at.filter((p) => x.ids.has(els[p.i].id)).length : 0;
      return hits * 2 >= n.at.length && hits > 0 ? [{ n, x, hits }] : [];
    })).sort((a, b) => b.hits - a.hits) : [];
    const taken = new Set<string>();
    for (const { n, x } of pairs) if (!renamed.has(n.key) && !taken.has(x.l.file)) { renamed.set(n.key, { key: x.n.key, name: x.n.name, file: x.l.file }); taken.add(x.l.file); }
  }

  const skipped = new Set(state.skipped), before = new Map<NameType, Name[]>();
  const names = all.map((n): NameCase => {
    if (n.file) return { n, kind: "tagged", standard: `file:${n.file}` };
    const l = state.names[n.key], back = linked(n) && renamed.get(n.key);
    if (back) return { n, kind: "rename", was: back, link: l, standard: skipped.has(n.key) ? "skip" : "rename" };
    if (linked(n)) return { n, kind: "known", link: l, standard: `file:${l.file}` };
    const std = (x: string) => (skipped.has(n.key) ? "skip" : x), exact = byName.get(n.key);
    if (exact) return { n, kind: "link", standard: std(`file:${exact.id}`) };
    if (l) {
      const there = binned.get(l.file)?.type === n.type;
      // Binned by a breakdown because the script had it no more, and now it is back; else a person deleted it.
      return { n, kind: "missing", link: l, binned: there, standard: std(l.gone === "bin" ? (there ? "restore" : "make") : "skip") };
    }
    const r = renamed.get(n.key);
    // One like it: a file first, else a name further up in the script.
    const near = (ofType.get(n.type) ?? []).find((f) => f.id !== r?.file && (nearNames(n.name, f.name) || (!!f.label && nearNames(n.name, f.label))));
    const others = before.get(n.type) ?? [], other = near ? undefined : others.find((x) => nearNames(n.name, x.name));
    before.set(n.type, [...others, n]);
    const like: Target | undefined = near ? { value: `file:${near.id}`, name: near.label ?? near.name, file: true } : other && { value: `with:${other.key}`, name: other.name, file: false };
    if (r) {
      // A file a person gave another name keeps it. Only a character is taken to be the same one unasked: at another place or thing the words may mean another one.
      const f = live.get(r.file)!, own = wordKey(f.name) === wordKey(state.names[r.key].name);
      return { n, kind: "rename", was: r, like, standard: std(n.type === "character" || nearNames(n.name, r.name) ? (own ? "rename" : `file:${r.file}`) : "make") };
    }
    return { n, kind: "new", like, standard: std("make") };
  });

  const inside = contents(els, all), there = new Set(inside.map((c) => c.scene.id));
  const claimed = new Set(Object.values(state.scenes).map((s) => s.file)), sceneFiles = new Map<string, ProjectFile>();
  for (const f of ofType.get("scene") ?? []) {
    const of = listOf(f.values?.["scene.script"]);
    if (!claimed.has(f.id) && (!of.length || of.includes(input.script.id))) for (const text of [f.name, f.label ?? ""]) if (text && !sceneFiles.has(wordKey(text))) sceneFiles.set(wordKey(text), f);
  }
  const homeNow = homes(els), homeWas = was ? homes(was.elements) : new Map<string, string>();
  const scenes = inside.map((c): SceneCase => {
    const link = state.scenes[c.scene.id] ?? null, key = wordKey(headingName(c.scene)), exact = link ? null : sceneFiles.get(key) ?? null;
    if (exact) sceneFiles.delete(key);
    return { c, link, exact, from: link ? null : movedTo(c.scene.id, homeNow, homeWas) };
  });
  const order = was ? scenesOf(was.elements) : [], cutScenes: Comparison["cut"] = [];
  const text = new Map(order.map((s) => [s.id, s]));
  for (const id of [...order.map((s) => s.id), ...Object.keys(state.scenes).filter((x) => !text.has(x))]) {
    const link = state.scenes[id];
    if (!link || link.gone || there.has(id) || !live.has(link.file)) continue;
    let after: string | null = null;
    for (const s of order) { if (s.id === id) break; if (there.has(s.id)) after = s.id; }
    cutScenes.push({ id, link, after: text.has(id) ? after : inside[inside.length - 1]?.scene.id ?? null, number: String(link.seen["scene.number"] ?? ""), text: link.name, into: movedTo(id, homeWas, homeNow), shots: input.shots?.get(link.file) ?? 0 });
  }
  return { input, state, names, scenes, cut: cutScenes, live, binned };
}

// ---------- The review ----------

/** What a proposal is about. `same`: nothing to do. */
export type RowKind = "new" | "link" | "rename" | "missing" | "gone" | "change" | "back" | "cut" | "conflict" | "renumber" | "same";
/**
 * What can be done with a row. `make` a file, `rename` the file it had, `restore` it from the recycle bin, `take` the
 * script's, `keep` what the project has, `omit`: keep the file, marked as omitted, `bin` it, `skip`: nothing now, asked
 * again next time. And `file:<id>` (it is that file) and `with:<name key>` (it is the same as that one).
 */
export type Choices = Readonly<Record<string, string>>;
/** One thing that changes on a file: a property (`from` what the file has, `to` what it gets), a list's files, or its name. */
export interface FieldChange { key: string; from?: unknown; to?: unknown; added?: string[]; removed?: string[] }
export interface ReviewRow {
  id: string;
  group: "scene" | NameType;
  kind: RowKind;
  /** The name, or a scene's heading. */
  title: string;
  /** A scene's number. */
  number?: string;
  /** Where the checkpoint has it; null for what it has no more. */
  at: Place | null;
  /** How often the script has it. */
  uses?: number;
  choice: string;
  options: string[];
  /** The file it is, or would be. */
  file: string | null;
  /** Whether that file is made by this breakdown. */
  makes: boolean;
  changes: FieldChange[];
  /** The other side of a conflict: the file was changed by hand and the script was not, or both were. */
  both?: boolean;
  /** Something of nearly the same name. */
  like?: Target;
  /** The name that stood there before. */
  was?: string;
  /** The heading's id of the scene this one was split from, or that has its text now. */
  scene?: string | null;
  shots?: number;
  binned?: boolean;
  /** Skipped the last time. */
  again?: boolean;
  /** `renumber`: every scene that gets another number. */
  numbers?: { id: string; from: string; to: string }[];
}
export type PlanValues = Record<string, Record<string, unknown>>;
/** What applying a review does, all of it or nothing (the Worker's `breakdowns.ts`). */
export interface BreakdownPlan {
  /** This breakdown's own id: sent twice, it is done once. */
  id: string;
  /** The breakdown it was compared with; another one meanwhile refuses this. */
  after: string | null;
  /** The folder new files are made in; `name` when it is made too. */
  folder: { id: string; name?: string } | null;
  make: { id: string; type: string; name: string }[];
  rename: { id: string; from: string; to: string }[];
  bin: string[];
  restore: string[];
  /** The new values of scenes by the app's keys, null for none, and what the review saw there: a file changed meanwhile refuses the plan. */
  values: PlanValues;
  saw: PlanValues;
  state: BreakdownState;
}
export interface Review {
  rows: ReviewRow[];
  plan: BreakdownPlan;
  /** Files. `skipped`: rows left for the next time. */
  counts: { made: number; changed: number; binned: number; restored: number; skipped: number; conflicts: number };
}
/** Whether a row says something would happen, or asks. */
export const isProposal = (r: ReviewRow): boolean => r.kind !== "same";

interface Settled { is: "none" | "change" | "conflict"; both: boolean }
/** Three sides of one property: what the script says, what the file has, and what both were when it was last settled. */
function settle(link: SceneLink | null, key: string, says: unknown, has: unknown): Settled {
  const no: Settled = { is: "none", both: false };
  if (same(says, has)) return no;
  const settled = !!link && key in link.seen, said = settled ? link.seen[key] : null;
  // Where the script says nothing and never did, what a person wrote on the file is nobody's concern.
  if (isEmptyValue(says) && isEmptyValue(said)) return no;
  if (!settled) return { is: isEmptyValue(has) ? "change" : "conflict", both: true };
  const had = link.kept && key in link.kept ? link.kept[key] : said, moved = !same(says, said), touched = !same(has, had);
  if (!moved && !touched) return no;
  return moved && !touched && same(had, said) ? { is: "change", both: false } : { is: "conflict", both: moved };
}

/** `newId`: the id a new file gets, the same for the same key each time it is asked. `ids`: this breakdown's own and the one it comes after. */
export function reviewOf(cmp: Comparison, choices: Choices, newId: (key: string) => string, ids: { id: string; after: string | null }): Review {
  const { input, live, binned } = cmp, skippedBefore = new Set(cmp.state.skipped);
  const rows: ReviewRow[] = [], make: BreakdownPlan["make"] = [], rename: BreakdownPlan["rename"] = [], bin = new Set<string>(), restore = new Set<string>();
  const values: PlanValues = {}, saw: PlanValues = {}, skipped: string[] = [];
  const next: BreakdownState = { scenes: { ...cmp.state.scenes }, names: { ...cmp.state.names }, folder: cmp.state.folder && live.has(cmp.state.folder) ? cmp.state.folder : null, skipped };
  const allowed = (type: string, options: readonly string[], c: string) => options.includes(c) || (c.startsWith("file:") && live.get(c.slice(5))?.type === type);
  const pick = (id: string, type: string, options: string[], standard: string): string => {
    const c = choices[id] !== undefined && allowed(type, options, choices[id]) ? choices[id] : standard;
    if (c === "skip") skipped.push(id);
    return c;
  };

  // ---------- Names: which file each one is ----------
  const byKey = new Map(cmp.names.map((x) => [x.n.key, x])), chosen = new Map<string, string>();
  const optionsOf = (x: NameCase): string[] => (x.kind === "tagged" ? [] : x.kind === "known" ? ["make"] : [...(x.binned ? ["restore"] : []), ...(x.kind === "rename" ? ["rename"] : []), "make", "skip"]);
  const isWith = (x: NameCase, c: string) => { const t = c.startsWith("with:") ? byKey.get(c.slice(5)) : undefined; return !!t && t !== x && t.n.type === x.n.type; };
  for (const x of cmp.names) {
    const c = choices[x.n.key];
    chosen.set(x.n.key, x.kind !== "tagged" && c !== undefined && isWith(x, c) ? c : pick(x.n.key, x.n.type, optionsOf(x), x.standard));
  }
  interface Is { file: string | null; makes: boolean }
  const is = new Map<string, Is>();
  const resolve = (x: NameCase, path: Set<string>): Is => {
    const had = is.get(x.n.key);
    if (had) return had;
    let c = chosen.get(x.n.key)!;
    path.add(x.n.key);
    // Two that are each said to be the other: the one that is reached first is made.
    if (c.startsWith("with:") && path.has(c.slice(5))) { c = "make"; chosen.set(x.n.key, c); }
    let r: Is;
    if (c.startsWith("with:")) r = resolve(byKey.get(c.slice(5))!, path);
    else if (c.startsWith("file:")) r = { file: c.slice(5), makes: false };
    else if (c === "make") { const id = newId(x.n.key); make.push({ id, type: x.n.type, name: x.n.name }); r = { file: id, makes: true }; }
    else if (c === "restore") { restore.add(x.link!.file); r = { file: x.link!.file, makes: false }; }
    else if (c === "rename") { const f = live.get(x.was!.file)!; if (f.name !== x.n.name) rename.push({ id: f.id, from: f.name, to: x.n.name }); r = { file: f.id, makes: false }; }
    else r = { file: x.link && live.has(x.link.file) ? x.link.file : null, makes: false };
    is.set(x.n.key, r);
    return r;
  };
  for (const x of cmp.names) {
    const { n } = x, r = resolve(x, new Set()), choice = chosen.get(n.key)!;
    if (r.file && x.kind !== "tagged") next.names[n.key] = { file: r.file, name: n.name };
    // One that was broken down before and is given another file now is a change like any other.
    const moved = x.kind === "known" && r.file !== x.link!.file;
    rows.push({
      id: n.key, group: n.type, kind: x.kind === "known" ? (moved ? "link" : "same") : x.kind === "tagged" ? "same" : x.kind, title: n.name, at: n.at[0], uses: n.at.length, choice, options: optionsOf(x), file: r.file, makes: r.makes, changes: [],
      ...(x.like ? { like: x.like } : {}), ...(x.was ? { was: x.was.name } : {}), ...(x.binned ? { binned: true } : {}), ...(x.kind !== "known" && skippedBefore.has(n.key) ? { again: true } : {}),
    });
  }
  // What the script names no more: its file stays unless the reviewer bins it. A set is a place of the project; it is left alone.
  const used = new Set([...is.values()].flatMap((r) => r.file ?? [])), said = new Set<string>();
  for (const [key, l] of Object.entries(cmp.state.names)) {
    const type = key.slice(0, key.indexOf(":")), f = live.get(l.file);
    if (byKey.has(key) || l.gone || !isElementType(type) || used.has(l.file) || !f) continue;
    const id = `gone:${l.file}`, first = !said.has(l.file);
    said.add(l.file);
    const choice = first ? pick(id, type, ["keep", "bin", "skip"], "keep") : choices[id] ?? "keep";
    if (first) rows.push({ id, group: type, kind: "gone", title: l.name, at: null, choice, options: ["keep", "bin", "skip"], file: l.file, makes: false, changes: [] });
    if (choice === "bin") bin.add(l.file);
    if (choice !== "skip") next.names[key] = { ...l, gone: choice === "bin" ? "bin" : "kept" };
  }

  // ---------- Scenes ----------
  /** A file that is there once the plan is applied. */
  const stands = (id: string) => (live.has(id) && !bin.has(id)) || restore.has(id) || made.has(id);
  const made = new Set(make.map((m) => m.id));
  const give = (file: string, key: string, v: unknown, has?: unknown) => {
    (values[file] ??= {})[key] = isEmptyValue(v) ? null : v;
    if (!made.has(file)) (saw[file] ??= {})[key] = isEmptyValue(has) ? null : has;
  };
  const numbers: NonNullable<ReviewRow["numbers"]> = [], renumbered: (() => void)[] = [];
  const cutsAfter = new Map<string | null, ReviewRow[]>();
  for (const x of cmp.cut) {
    const id = `cut:${x.id}`, options = ["bin", "omit", "skip"], choice = pick(id, "scene", options, skippedBefore.has(id) ? "skip" : x.shots ? "omit" : "bin");
    if (choice === "bin") bin.add(x.link.file); else if (choice === "omit") give(x.link.file, "scene.omitted", true, live.get(x.link.file)!.values?.["scene.omitted"]);
    if (choice !== "skip") next.scenes[x.id] = { ...x.link, gone: choice === "bin" ? "bin" : "kept" };
    cutsAfter.set(x.after, [...(cutsAfter.get(x.after) ?? []), { id, group: "scene", kind: "cut", title: x.text, number: x.number, at: null, choice, options, file: x.link.file, makes: false, changes: [], scene: x.into, shots: x.shots, ...(skippedBefore.has(id) ? { again: true } : {}) }]);
  }
  rows.push(...(cutsAfter.get(null) ?? []));
  for (const { c, link: stored, exact, from } of cmp.scenes) {
    const { scene } = c, id = `scene:${scene.id}`, again = skippedBefore.has(id), name = headingName(scene);
    const f = stored ? live.get(stored.file) : undefined;
    let kind: RowKind, options: string[], standard: string;
    if (stored && f) { kind = stored.gone ? "back" : "change"; options = ["take", "skip"]; standard = "take"; }
    else if (stored) { const inBin = binned.has(stored.file); kind = stored.gone ? "back" : "missing"; options = [...(inBin ? ["restore"] : []), "make", "skip"]; standard = stored.gone ? (inBin ? "restore" : "make") : "skip"; }
    else { kind = exact ? "link" : "new"; options = ["make", "skip"]; standard = exact ? `file:${exact.id}` : "make"; }
    const choice = pick(id, "scene", options, again ? "skip" : standard);
    const row: ReviewRow = { id, group: "scene", kind, title: name, number: scene.number, at: { i: scene.at, from: 0, to: scene.text.length }, choice, options, file: null, makes: false, changes: [], ...(from ? { scene: from } : {}), ...(stored && !f && binned.has(stored.file) ? { binned: true } : {}), ...(again ? { again } : {}) };
    // Which file the scene is, and what was settled for it.
    let file: string | null, link: SceneLink | null = null;
    if (choice === "make") { file = newId(id); make.push({ id: file, type: "scene", name }); made.add(file); row.makes = true; }
    else if (choice.startsWith("file:")) file = choice.slice(5);
    else { file = stored && (f || choice === "restore") ? stored.file : null; link = stored; if (choice === "restore") restore.add(stored!.file); }
    row.file = file;
    if (!file || (choice === "skip" && stored?.gone)) { if (choice === "skip" && !f) row.file = null; rows.push(row, ...(cutsAfter.get(scene.id) ?? [])); continue; }

    const has = row.makes ? {} : (live.get(file) ?? binned.get(file))?.values ?? {}, take = choice !== "skip";
    const seen: Record<string, unknown> = { ...link?.seen }, kept: Record<string, unknown> = { ...link?.kept }, conflicts: ReviewRow[] = [];
    let open = !take;
    const done = (key: string, says: unknown, stays?: unknown) => { seen[key] = isEmptyValue(says) ? null : says; if (stays === undefined || same(stays, says)) delete kept[key]; else kept[key] = isEmptyValue(stays) ? null : stays; };
    const place = c.names.find((n) => n.type === "set"), set = place && is.get(place.key)!.file;
    const says: Record<string, unknown> = {
      "scene.number": scene.number.slice(0, MAX_TEXT), "scene.side": scene.heading.side, "scene.time": scene.heading.timeId, "scene.synopsis": c.synopsis, "scene.script": [input.script.id],
      // A place whose set was skipped says nothing yet.
      ...(place && !set ? {} : { "scene.set": set ? [set] : null }),
    };
    for (const key of OWNED) {
      if (!(key in says)) continue;
      const v = says[key], s = settle(link, key, v, has[key]);
      if (s.is === "none") { if (same(v, has[key]) || !(link && key in link.seen)) done(key, v); continue; }
      if (s.is === "change") {
        if (key === "scene.number" && kind === "change") { numbers.push({ id: scene.id, from: String(has[key] ?? ""), to: String(v) }); renumbered.push(() => { give(file!, key, v, has[key]); done(key, v); }); continue; }
        if (row.makes || take) { give(file, key, v, has[key]); done(key, v); }
        row.changes.push({ key, from: has[key] ?? null, to: isEmptyValue(v) ? null : v });
        continue;
      }
      const cid = `${id}:${key}`, ch = pick(cid, "", ["keep", "take", "skip"], "keep");
      if (ch === "take") { give(file, key, v, has[key]); done(key, v); } else if (ch === "keep") done(key, v, has[key] ?? null); else open = true;
      conflicts.push({ id: cid, group: "scene", kind: "conflict", title: name, number: scene.number, at: row.at, choice: ch, options: ["keep", "take", "skip"], file, makes: false, changes: [{ key, from: has[key] ?? null, to: isEmptyValue(v) ? null : v }], both: s.both });
    }
    for (const t of ELEMENT_TYPES) {
      const key = elementKey(t), had = listOf(link?.seen[key]), now = listOf(has[key]), old = new Set(had);
      const wants = [...new Set(c.names.flatMap((n) => { if (n.type !== t) return []; const r = is.get(n.key)!.file; return r ?? (cmp.state.names[n.key] && old.has(cmp.state.names[n.key].file) ? [cmp.state.names[n.key].file] : []); }))], want = new Set(wants);
      const removed = now.filter((x) => old.has(x) && !want.has(x)), added = wants.filter((x) => !old.has(x) && !now.includes(x) && stands(x)).slice(0, Math.max(0, MAX_REFERENCES - now.length + removed.length));
      if (!added.length && !removed.length) { if (take) seen[key] = wants; continue; }
      if (take) { give(file, key, [...now.filter((x) => !removed.includes(x)), ...added], now); seen[key] = wants; }
      row.changes.push({ key, added, removed });
    }
    if (kind === "back" && !row.makes && has["scene.omitted"]) { if (take) give(file, "scene.omitted", null, has["scene.omitted"]); row.changes.push({ key: "scene.omitted", from: true, to: null }); }
    // Its name follows the heading while it is the one a breakdown gave it; a name a person gave it is theirs.
    let called = link?.name ?? name;
    const fileNow = live.get(file) ?? binned.get(file);
    if (!row.makes && link && fileNow && link.name !== name) {
      if (fileNow.name === link.name) { row.changes.push({ key: "name", from: link.name, to: name }); if (take) { rename.push({ id: file, from: fileNow.name, to: name }); called = name; } }
      else if (take) called = name;
    }
    if (kind === "change" && !row.changes.length) { row.kind = "same"; if (choice === "skip") { skipped.splice(skipped.lastIndexOf(id), 1); open = conflicts.some((x) => x.choice === "skip"); row.choice = "take"; } }
    next.scenes[scene.id] = { file, name: called, seen, sign: open ? link?.sign ?? "" : c.sign, ...(Object.keys(kept).length ? { kept } : {}) };
    rows.push(row, ...conflicts, ...(cutsAfter.get(scene.id) ?? []));
  }
  if (numbers.length) {
    const again = skippedBefore.has("renumber"), choice = pick("renumber", "", ["take", "skip"], again ? "skip" : "take");
    if (choice === "take") for (const go of renumbered) go();
    rows.push({ id: "renumber", group: "scene", kind: "renumber", title: "", at: null, choice, options: ["take", "skip"], file: null, makes: false, changes: [], numbers, ...(again ? { again } : {}) });
  }

  let folder: BreakdownPlan["folder"] = null;
  if (make.length) {
    if (next.folder) folder = { id: next.folder };
    else {
      // One of that name is there already where an undone breakdown left files behind.
      const tail = " – breakdown", name = `${input.script.name.slice(0, MAX_FILE_NAME - tail.length)}${tail}`, there = input.files.find((f) => f.type === "folder" && !f.binned && f.name === name);
      next.folder = there?.id ?? newId("folder"); folder = there ? { id: there.id } : { id: next.folder, name };
    }
  }
  // A file that goes to the bin needs no other change.
  for (const id of bin) { delete values[id]; delete saw[id]; }
  const changed = new Set([...rename.map((r) => r.id), ...Object.keys(values)].filter((id) => !made.has(id)));
  const groups = ["scene", ...NAME_TYPES], sorted = rows.map((r, i) => ({ r, i })).sort((a, b) => groups.indexOf(a.r.group) - groups.indexOf(b.r.group) || a.i - b.i).map((x) => x.r);
  return {
    rows: sorted,
    plan: { ...ids, folder, make, rename, bin: [...bin], restore: [...restore], values, saw, state: next },
    counts: { made: make.length, changed: changed.size, binned: bin.size, restored: restore.size, skipped: skipped.length, conflicts: rows.filter((r) => r.kind === "conflict").length },
  };
}

// ---------- What the server takes ----------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const ids = (v: unknown, most: number): v is string[] => Array.isArray(v) && v.length <= most && v.every(isId) && new Set(v).size === v.length;
/** The most files one breakdown makes or changes. */
export const MAX_BREAKDOWN = 5000;
const KEYS = new Set(SYSTEM_PROPERTIES.filter((p) => p.key.startsWith("scene.")).map((p) => p.key)), GONE = [undefined, "bin", "kept"];
const MADE = new Set<unknown>(["scene", ...NAME_TYPES]);

/** Null when a state is one. */
export function stateError(s: unknown): string | null {
  if (!isObj(s) || !isObj(s.scenes) || !isObj(s.names) || !(s.folder === null || isId(s.folder)) || !Array.isArray(s.skipped) || s.skipped.some((x) => typeof x !== "string")) return "state has scenes, names, a folder and what was skipped";
  for (const l of Object.values(s.scenes)) if (!isObj(l) || !isId(l.file) || typeof l.sign !== "string" || typeof l.name !== "string" || !isObj(l.seen) || !(l.kept === undefined || isObj(l.kept)) || !GONE.includes(l.gone as string)) return "state: a scene has a file, a name and what was seen";
  for (const l of Object.values(s.names)) if (!isObj(l) || !isId(l.file) || typeof l.name !== "string" || !GONE.includes(l.gone as string)) return "state: a name has a file";
  return new TextEncoder().encode(JSON.stringify(s)).byteLength > MAX_BODY_BYTES ? "state is too large" : null;
}
/** Null when a plan has the shape of one. Whether it fits the project is the server's to look up. */
export function planError(p: unknown): string | null {
  if (!isObj(p)) return "expected a plan";
  if (!isId(p.id) || !(p.after === null || isId(p.after))) return "id names this breakdown, after the one before it or null";
  if (!(p.folder === null || (isObj(p.folder) && isId(p.folder.id) && (p.folder.name === undefined || nameError(p.folder.name) === null)))) return "folder is an id, with a name when it is made";
  if (!Array.isArray(p.make) || p.make.length > MAX_BREAKDOWN || !p.make.every((m) => isObj(m) && isId(m.id) && MADE.has(m.type) && nameError(m.name) === null)) return "make lists files with an id, a type of the breakdown and a name";
  if (new Set([...p.make.map((m) => (m as { id: string }).id), ...(isObj(p.folder) ? [p.folder.id] : [])]).size !== p.make.length + (p.folder ? 1 : 0)) return "make names an id twice";
  if (!Array.isArray(p.rename) || p.rename.length > MAX_BREAKDOWN || !p.rename.every((r) => isObj(r) && isId(r.id) && typeof r.from === "string" && nameError(r.to) === null)) return "rename lists files with their old and new names";
  if (!ids(p.bin, MAX_BREAKDOWN) || !ids(p.restore, MAX_BREAKDOWN)) return "bin and restore are lists of file ids";
  for (const part of ["values", "saw"] as const) {
    const v = p[part];
    if (!isObj(v) || Object.keys(v).length > MAX_BREAKDOWN) return `${part} is an object of scenes`;
    for (const [id, of] of Object.entries(v)) if (!isId(id) || !isObj(of) || Object.keys(of).some((k) => !KEYS.has(k))) return `${part} holds the app's own properties of scenes only`;
  }
  return stateError(p.state);
}
