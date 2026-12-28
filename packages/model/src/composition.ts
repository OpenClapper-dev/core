/**
 * Compositions and templates (docs/features/compositions.md, #616): a drawing made once and placed in sketches, boards,
 * stages and other compositions, where it follows its original. It has no paper: its size is what is drawn. A template
 * is drawn the same way and says what each composition made from it (an instance) sets itself. The shapes of their
 * bodies, the rules both sides run, and how one is read: every renderer gets plain objects (`drawings`), so the Studio,
 * its pictures and the phone draw a composition alike and none of them knows of nesting or templates.
 */
import { MAX_REFS, type Body, type Ref } from "./files.ts";
import type { Colour } from "./properties.ts";
import { PENS, STROKE_UNIT, TEXT_SIZE, textHeight, textLines } from "./drawing.ts";
import { colourError, drawObjectError, keptColoursError, type DrawObject } from "./objects.ts";
import { BOARD_REACH, BOARD_UNIT, fileLayout } from "./board.ts";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_ID = /^[a-z0-9_-]{1,40}$/i;

/** So many px of a composition are one square of a flow's stage: it comes onto a stage at the size it was drawn. */
export const STAGE_SQUARE = 40;

/** What of an object a template leaves to its instances: a text's words, its colour, whether it is shown, which composition stands there. */
export type Exposes = "text" | "colour" | "shown" | "swap";
/** One property a template exposes. Its default is what the template's own object has. */
export interface Exposed { id: string; name: string; object: string; what: Exposes }
/**
 * What an instance sets. A text comes with its layout, since nobody but an editor measures letters: how wide it is in
 * sizes of its letters (`em`), and the lines it was wrapped into where the template's text wraps.
 */
export type InstanceValue = { text: string; em?: number; lines?: string[] } | { colour: Colour } | { shown: boolean } | { file: string | null };

/** What extensions keep with a composition, a template or an instance, by their id (`registerCompositionPart`). */
export type CompositionParts = Record<string, unknown>;
/** A composition drawn here. Places and sizes as on a board: from its zero, 1 is `BOARD_UNIT` px. A placed composition is an object of the kind "file". */
export interface DrawnBody { objects: DrawObject[]; colours?: string[]; ext?: CompositionParts }
/** A composition made from a template: it has no drawing of its own. `of` null: the template is gone for good. */
export interface InstanceBody { of: string | null; values: Record<string, InstanceValue>; ext?: CompositionParts }
export type CompositionBody = DrawnBody | InstanceBody;
export interface TemplateBody extends DrawnBody { exposed: Exposed[] }

export const emptyComposition = (): DrawnBody => ({ objects: [] });
export const emptyTemplate = (): TemplateBody => ({ objects: [], exposed: [] });
export const newInstance = (template: string): InstanceBody => ({ of: template, values: {} });
export const isInstance = (b: unknown): b is InstanceBody => isObj(b) && "of" in b;

/** The template a file is an instance of, else null. */
export const templateOf = (f: { type: string; body?: Record<string, unknown> }): string | null => (f.type === "composition" && isInstance(f.body) ? f.body.of : null);

// ---------- What extensions add ----------

/** Where the data of an extension stands. */
export type CompositionHost = "composition" | "instance" | "template";
/** What an extension puts on a composition, at a point of its plane and turned: a light. `data` is the extension's own. */
export interface PartMark { id: string; x: number; y: number; rot?: number; data: unknown }
/** One as it is read from a composition: its `id` with the placed compositions it lies in before it ("f1.l2"), how large it is there, and whether a placed one hides it. */
export interface Mark extends PartMark { rot: number; part: string; k: number; bare: boolean; /** The composition it is on, by its file, when that is one placed in the one that is read. */ on?: string }
/** How marks are drawn: the letters' size in the composition's units (absent: as on a board), and how far the place is turned, so that names stay upright. */
export interface Marking { letters?: number; turn?: number }
/** How the marks of a composition are drawn where it is placed: their names as large as on any other place of the surface (`letters`: a share of its width), upright. Null: hidden there. `view`: the part of its plane in the place. */
export const markingAt = (o: Pick<Spot, "w" | "rot"> & { bare?: true }, view: Rect, letters: number): Marking | null => (o.bare ? null : { letters: (letters * view[2]) / o.w, turn: o.rot ?? 0 });
/** The size of a mark's name on a board, and on a paper as a share of its width. */
export const MARK_LETTERS = 14 / BOARD_UNIT, MARK_ON_PAPER = 0.012;
/**
 * An extension's data in a body, under its id: made for the Flows extension's lights, which have a device each in a
 * composition, are slots in a template, and get their devices in an instance. It never counts for a composition's size.
 */
export interface CompositionPart {
  id: string;
  /** What it is called where it can be hidden: "Lights". */
  label: string;
  /** Null when the data is valid there. `objects`: the drawing it lies on (an instance has none of its own). */
  check(data: unknown, at: CompositionHost, objects: readonly DrawObject[]): string | null;
  /** What stands on the drawing; for an instance `base` is its template's data. */
  marks(own: unknown, base?: unknown): PartMark[];
  /** One of them as plain objects, without any live state: everywhere but where the extension itself shows it. */
  symbol(m: Mark, how: Marking): DrawObject[];
  /** An instance's data once it leaves its template: from both. Undefined: nothing. */
  leave(own: unknown, base: unknown): unknown;
  /** A composition's data once it becomes the first instance of a new template: the template's, and what it keeps. */
  split(data: unknown): [template: unknown, instance: unknown];
  /** A composition's data with these added, which stood on one that is taken apart in it. */
  take(data: unknown, marks: readonly PartMark[], newId: (prefix?: string) => string): unknown;
}
const parts = new Map<string, CompositionPart>();
/** Adds an extension's part; the same id twice is a programming error, except with the very same object. */
export function registerCompositionPart(p: CompositionPart): void {
  const have = parts.get(p.id);
  if (have && have !== p) throw new Error(`the composition part "${p.id}" is registered twice`);
  parts.set(p.id, p);
}
let on: readonly string[] = [];
/** The extensions whose parts are shown: the ones the current project has on. A client says so before it reads compositions. */
export const showCompositionParts = (extensions: readonly string[]): void => { on = extensions; };
/** Another text once other parts are shown, for whoever keeps a reader. */
export const partsShown = (): string => on.filter((id) => parts.has(id)).join();
/** What a mark's part is called ("Lights"). */
export const partLabel = (part: string): string => parts.get(part)?.label ?? part;

const withData = (all: [string, unknown][]): CompositionParts | undefined => { const kept = all.filter(([, v]) => v !== undefined); return kept.length ? Object.fromEntries(kept) : undefined; };
const idsOf = (...exts: (CompositionParts | undefined)[]) => [...new Set(exts.flatMap((e) => Object.keys(e ?? {})))].filter((id) => parts.has(id));
/** What extensions keep with an instance that leaves its template. */
export const leaveParts = (own: CompositionParts | undefined, base: CompositionParts | undefined): CompositionParts | undefined => withData(idsOf(own, base).map((id) => [id, parts.get(id)!.leave(own?.[id], base?.[id])]));
/** What they keep with a new template and with the composition that becomes its first instance. */
export function splitParts(ext: CompositionParts | undefined): { template?: CompositionParts; instance?: CompositionParts } {
  const both = idsOf(ext).map((id) => [id, parts.get(id)!.split(ext![id])] as const);
  return { template: withData(both.map(([id, [t]]) => [id, t])), instance: withData(both.map(([id, [, i]]) => [id, i])) };
}
/** What they keep once marks of a composition that was taken apart are its host's own. */
export function takeParts(ext: CompositionParts | undefined, marks: readonly Mark[], newId: (prefix?: string) => string): CompositionParts | undefined {
  const out: CompositionParts = { ...ext };
  for (const id of new Set(marks.map((m) => m.part))) if (parts.has(id)) out[id] = parts.get(id)!.take(out[id], marks.filter((m) => m.part === id), newId);
  return Object.keys(out).length ? out : undefined;
}

function partsError(ext: unknown, at: CompositionHost, objects: readonly DrawObject[]): string | null {
  if (ext === undefined) return null;
  if (!isObj(ext)) return "ext holds what extensions add, by their id";
  for (const [id, data] of Object.entries(ext)) { const p = parts.get(id), e = p ? p.check(data, at, objects) : `no extension adds "${id}" to a composition`; if (e) return e; }
  return null;
}

// ---------- What a body may hold ----------

const MAX_OBJECTS = 5000, MAX_POINTS = 200_000;
export const MAX_EXPOSED = 200, EXPOSED_NAME = 60;

function drawnError(b: Record<string, unknown>): string | null {
  if (!Array.isArray(b.objects) || b.objects.length > MAX_OBJECTS) return `at most ${MAX_OBJECTS} objects`;
  const ids = new Set<string>(), groups = new Set<string>();
  let points = 0;
  for (const o of b.objects) {
    const e = drawObjectError(o, ids, groups, { reach: BOARD_REACH, files: true });
    if (e) return e;
    points += ((o as DrawObject).pts?.length ?? 0) / 2;
  }
  if (points > MAX_POINTS) return `at most ${MAX_POINTS} points in all`;
  for (const o of b.objects as DrawObject[]) if (o.group && !groups.has(o.group)) return "an object names a group that is not there";
  return b.colours === undefined ? null : keptColoursError(b.colours);
}
function refsError(refs: readonly Ref[], want: readonly Ref[]): string | null {
  if (want.length > MAX_REFS) return `at most ${MAX_REFS} different files`;
  return refs.length !== want.length || refs.some((r, i) => r.kind !== want[i].kind || r.to !== want[i].to || r.data != null) ? "the references are the compositions placed in it, each once, then the template it is made from" : null;
}

function valueError(v: unknown): string | null {
  const no = "an instance sets a text, a colour, whether a part is shown, or a composition";
  if (!isObj(v)) return no;
  const only = (...keys: string[]) => Object.keys(v).every((k) => keys.includes(k));
  if ("text" in v) {
    const lines = v.lines === undefined || (Array.isArray(v.lines) && v.lines.length > 0 && v.lines.every((l) => typeof l === "string") && v.lines.join("").length <= 5000);
    return only("text", "em", "lines") && typeof v.text === "string" && v.text.length <= 5000 && (v.em === undefined || (typeof v.em === "number" && v.em >= 0 && v.em <= 10_000)) && lines ? null : no;
  }
  if ("colour" in v) return only("colour") ? colourError(v.colour) : no;
  if ("shown" in v) return only("shown") && typeof v.shown === "boolean" ? null : no;
  return "file" in v && only("file") && (v.file === null || (typeof v.file === "string" && UUID.test(v.file))) ? null : no;
}

/** Null when a composition's body and references are valid, one that is drawn or one made from a template. */
export function compositionError(b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  if (!isInstance(b)) {
    for (const k of Object.keys(b)) if (!["objects", "colours", "ext"].includes(k)) return `a composition has no "${k}"`;
    const drawn = b as unknown as DrawnBody;
    return drawnError(b) ?? partsError(drawn.ext, "composition", drawn.objects) ?? refsError(refs, compositionRefs(drawn));
  }
  for (const k of Object.keys(b)) if (!["of", "values", "ext"].includes(k)) return `an instance has no "${k}"`;
  if (!(b.of === null || (typeof b.of === "string" && UUID.test(b.of)))) return "of names a template, or none when it is gone";
  if (!isObj(b.values) || Object.keys(b.values).length > MAX_EXPOSED) return `an instance sets at most ${MAX_EXPOSED} properties`;
  for (const [id, v] of Object.entries(b.values)) { const e = LOCAL_ID.test(id) ? valueError(v) : "a value belongs to an exposed property by its id"; if (e) return e; }
  return partsError(b.ext, "instance", []) ?? refsError(refs, compositionRefs(b));
}

/** What of an object a template can expose. */
export const exposable = (o: Pick<DrawObject, "kind">): Exposes[] => (o.kind === "text" ? ["text", "colour", "shown"] : o.kind === "file" ? ["swap", "shown"] : o.kind === "group" ? ["shown"] : ["colour", "shown"]);

/** Null when a template's body and references are valid. */
export function templateError(b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  for (const k of Object.keys(b)) if (!["objects", "colours", "exposed", "ext"].includes(k)) return `a template has no "${k}"`;
  const wrong = drawnError(b), t = b as unknown as TemplateBody;
  if (wrong) return wrong;
  if (!Array.isArray(b.exposed) || b.exposed.length > MAX_EXPOSED) return `a template exposes at most ${MAX_EXPOSED} properties`;
  const objects = new Map(t.objects.map((o) => [o.id, o])), ids = new Set<string>(), taken = new Set<string>();
  for (const e of b.exposed as unknown[]) {
    if (!isObj(e) || Object.keys(e).length !== 4 || typeof e.id !== "string" || !LOCAL_ID.test(e.id) || ids.has(e.id)) return "each exposed property has its own id, a name, an object and what of it";
    ids.add(e.id);
    if (typeof e.name !== "string" || !e.name.trim() || e.name.length > EXPOSED_NAME) return `an exposed property has a name of at most ${EXPOSED_NAME} characters`;
    const o = objects.get(e.object as string), key = `${String(e.object)} ${String(e.what)}`;
    if (!o || !(exposable(o) as unknown[]).includes(e.what)) return "an exposed property is of an object of the template that has it";
    if (taken.has(key)) return "a property of an object is exposed once";
    taken.add(key);
  }
  return partsError(t.ext, "template", t.objects) ?? refsError(refs, compositionRefs(t));
}

/** The references a composition's or a template's body implies: "placed" for each composition in it, once (an instance: each it swaps in), then the template as "target". */
export function compositionRefs(b: CompositionBody): Ref[] {
  const once = (list: (string | null | undefined)[]) => [...new Set(list.flatMap((x) => (x ? [x.toLowerCase()] : [])))].map((to): Ref => ({ kind: "placed", to }));
  if (isInstance(b)) return [...once(Object.values(b.values).map((v) => ("file" in v ? v.file : null))), ...(b.of ? [{ kind: "target", to: b.of.toLowerCase() } as const] : [])];
  return once(b.objects.map((o) => (o.kind === "file" ? o.file : null)));
}
function eachFile(b: Body, to: (file: string) => string | null): Body {
  const of = (f: string | null | undefined) => (f ? to(f.toLowerCase()) : null);
  if (isInstance(b)) return { ...b, of: of(b.of), values: Object.fromEntries(Object.entries(b.values).map(([k, v]) => [k, "file" in v ? { file: of(v.file) } : v])) };
  return { ...b, objects: ((b.objects as DrawObject[] | undefined) ?? []).map((o) => (o.kind === "file" ? { ...o, file: of(o.file) } : o)) };
}
/** A copy's body: files that were copied along are the copies. */
export const remapComposition = (b: Body, ids: ReadonlyMap<string, string>): Body => eachFile(b, (f) => ids.get(f) ?? f);
/** The body with these files gone for good: what stood for one keeps its place and says so. */
export const forgetInComposition = (b: Body, gone: ReadonlySet<string>): Body => eachFile(b, (f) => (gone.has(f) ? null : f));

// ---------- No circles ----------

/** What reading a composition needs of the files around it. */
export interface CompositionFile { type: string; body?: Record<string, unknown>; deleted_at?: string | null; refs?: readonly { kind: string; to: string }[] | null }
interface Files { get(id: string): CompositionFile | undefined }
export const isCompositionType = (type: string | undefined): boolean => type === "composition" || type === "template";

/**
 * Whether `from` comes to `to` by what is placed in it, the template it is made from and what it swaps in, however many
 * steps that takes; also when both are the same. A composition that holds the one it would be placed in is refused. What
 * an instance swaps away still counts: the template has it, and shows it again once the value is taken back.
 */
export function holdsComposition(from: string, to: string, files: Files): boolean {
  const seen = new Set([from]);
  for (const at of seen) {
    if (at === to) return true;
    const f = files.get(at);
    if (f && isCompositionType(f.type)) for (const r of f.refs ?? []) if (r.kind === "placed" || r.kind === "target") seen.add(r.to);
  }
  return false;
}

// ---------- Reading one ----------

/** An upright box in a composition's units: x, y, width, height. */
export type Rect = [number, number, number, number];
/** A composition as it is drawn: plain objects from the back to the front, what is nested already in its place, and the box around them (null: nothing is drawn). One that is missing in it is left as an object of the kind "file". */
export interface Drawing { objects: DrawObject[]; box: Rect | null; /** What extensions put on it (its lights), also on what is nested. */ marks: Mark[] }

/** The objects of a template with an instance's values set. A value of something that is not exposed any more does nothing. */
export function instanceObjects(t: Pick<TemplateBody, "objects" | "exposed">, values: Record<string, InstanceValue>): DrawObject[] {
  const by = new Map<string, InstanceValue[]>();
  for (const e of t.exposed) { const v = values[e.id]; if (v && (e.what === "swap" ? "file" : e.what) in v) by.set(e.object, [...(by.get(e.object) ?? []), v]); }
  return t.objects.map((o) => (by.get(o.id) ?? []).reduce<DrawObject>(withValue, o));
}
const filled = (o: Pick<DrawObject, "kind" | "fill">) => (o.kind === "rect" || o.kind === "ellipse") && o.fill != null;
/** The colour an instance sets: a shape's fill where it has one, else its line; a text's letters. */
export const colourOf = (o: Pick<DrawObject, "kind" | "stroke" | "fill">): Colour => (filled(o) ? o.fill! : o.stroke);
function withValue(o: DrawObject, v: InstanceValue): DrawObject {
  if ("shown" in v) return { ...o, visible: v.shown };
  // As wide as the one it replaces; its height comes with its own shape (`seated`).
  if ("file" in v) { const { view: _was, ...rest } = o; return { ...rest, file: v.file }; }
  if ("colour" in v) return filled(o) ? { ...o, fill: v.colour } : { ...o, stroke: v.colour };
  const size = (o.size ?? TEXT_SIZE) / BOARD_UNIT, { lines: _lines, ...rest } = o, w = o.lines || v.em === undefined ? o.w : v.em * size;
  const n = { ...rest, text: v.text, ...(o.lines ? { lines: v.lines ?? v.text.split("\n") } : {}) }, h = textHeight(textLines(n).length, size);
  // Its top left corner stays, turned as it is, as when it is typed.
  const [dx, dy] = turned([(w - o.w) / 2, (h - o.h) / 2], o.rot);
  return { ...n, w, h, x: o.x + o.w / 2 + dx - w / 2, y: o.y + o.h / 2 + dy - h / 2 };
}

const turned = ([x, y]: [number, number], deg = 0): [number, number] => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return deg ? [x * c - y * s, x * s + y * c] : [x, y]; };
const angle = (deg: number) => ((deg % 360) + 360) % 360;

/** The box around objects, turned ones by their corners, with the width of their lines; null around nothing. Never flatter than a px, so it has a shape. */
export function boxOfDrawn(objects: readonly DrawObject[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of objects) {
    if (o.kind === "group") continue;
    // A line lies on its points: half its width is around them, more at an arrow's head. A shape's line is inside its box.
    const line = o.kind === "pen" ? (o.width * PENS[o.pen ?? "pen"].scale) / 2 : o.kind === "line" ? o.width / 2 : o.kind === "arrow" ? o.width * 2.5 : 0, more = (line * STROKE_UNIT) / BOARD_UNIT;
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [dx, dy] = turned([i * (o.w / 2 + more), j * (o.h / 2 + more)], o.rot);
      x0 = Math.min(x0, cx + dx); x1 = Math.max(x1, cx + dx); y0 = Math.min(y0, cy + dy); y1 = Math.max(y1, cy + dy);
    }
  }
  if (x0 > x1) return null;
  const least = 1 / BOARD_UNIT, w = Math.max(x1 - x0, least), h = Math.max(y1 - y0, least);
  return [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h];
}

/** Where something stands on a surface, in fractions of its width and height, turned around its middle. */
export interface Spot { x: number; y: number; w: number; h: number; rot?: number }

/**
 * An object of a composition where that composition stands: `view`, the part of its plane that fills the place, moved,
 * scaled and turned with it. `aspect`: the surface's width over its height (1: a surface without edges).
 */
export function seat(o: DrawObject, view: Rect, at: Spot, aspect: number): DrawObject {
  const k = at.w / view[2], [dx, dy] = turned([(o.x + o.w / 2 - view[0] - view[2] / 2) * k, (o.y + o.h / 2 - view[1] - view[3] / 2) * k], at.rot);
  const w = o.w * k, h = o.h * k * aspect, rot = angle((o.rot ?? 0) + (at.rot ?? 0)), { rot: _was, ...rest } = o;
  return { ...rest, x: at.x + at.w / 2 + dx - w / 2, y: at.y + at.h / 2 + dy * aspect - h / 2, w, h, width: o.width * k, ...(o.kind === "text" ? { size: (o.size ?? TEXT_SIZE) * k } : {}), ...(rot ? { rot } : {}) };
}

/** A mark where the composition it is on stands, as `seat` moves an object: in fractions of the surface, `k` as many times as large as drawn. */
export function seatMark(m: Mark, view: Rect, at: Spot, aspect: number): Mark {
  const k = at.w / view[2], [dx, dy] = turned([(m.x - view[0] - view[2] / 2) * k, (m.y - view[1] - view[3] / 2) * k], at.rot);
  return { ...m, x: at.x + at.w / 2 + dx, y: at.y + at.h / 2 + dy * aspect, rot: angle(m.rot + (at.rot ?? 0)), k: m.k * k };
}

const near = (a: number, b: number) => Math.abs(a - b) < 2e-6;
/**
 * A placed composition with the box its original has now: what is drawn already stays where it is and as large as it is,
 * and the box grows or shrinks around it. One that does not say what it shows (`view`) keeps its width and its middle.
 */
export function seated<T extends Spot & { view?: Rect }>(o: T, box: Rect | null, aspect: number): T {
  if (!box) return o;
  const was = o.view, high = (w: number) => (w * box[3] * aspect) / box[2];
  if (!was) { const h = high(o.w); return { ...o, y: o.y + (o.h - h) / 2, h, view: box }; }
  if (was.every((v, i) => near(v, box[i])) && near(o.h, high(o.w))) return o;
  const k = o.w / was[2], [dx, dy] = turned([(box[0] + box[2] / 2 - was[0] - was[2] / 2) * k, (box[1] + box[3] / 2 - was[1] - was[3] / 2) * k], o.rot), w = box[2] * k, h = high(w);
  return { ...o, x: o.x + o.w / 2 + dx - w / 2, y: o.y + o.h / 2 + dy * aspect - h / 2, w, h, view: box };
}

/** The most objects one composition is read as: nesting multiplies them. */
const MOST = 20_000;
/** Reads compositions from the files around them, each worked out once: make one per state of the files. */
export interface Drawings {
  /** A composition or a template as it is drawn now; null when it is missing, or the template it is made from is. */
  of(id: string | null | undefined): Drawing | null;
}
/** `shown`: the extensions whose parts are read, when others than the current project's. */
export function drawings(files: Files, shown: readonly string[] = on): Drawings {
  const known = new Map<string, Drawing | null>(), open = new Set<string>();
  const read = (id: string): Drawing | null => {
    const f = files.get(id), own = f && !f.deleted_at && isCompositionType(f.type) ? ownObjects(f.body, files) : null;
    if (!own) return null;
    const out: DrawObject[] = [], marks = ownMarks(f!.body, files, shown);
    for (const { group: _g, ...o } of shownObjects(own)) {
      const d = o.kind === "file" ? of(o.file) : null;
      if (!d) { out.push(o); continue; }
      const box = roomOf(d);
      if (!box) continue;
      const at = seated(o, box, 1);
      for (const x of d.objects) out.push({ ...seat(x, box, at, 1), id: `${o.id}.${x.id}`, opacity: x.opacity * o.opacity });
      for (const m of d.marks) marks.push({ ...seatMark(m, box, at, 1), id: `${o.id}.${m.id}`, bare: m.bare || !!o.bare, on: m.on ?? o.file! });
      if (out.length > MOST) return null;
    }
    return { objects: out, box: boxOfDrawn(out), marks };
  };
  const of = (id: string | null | undefined): Drawing | null => {
    // One that holds itself after all (the server refuses to save one) ends here.
    if (!id || open.has(id)) return null;
    const had = known.get(id);
    if (had !== undefined) return had;
    open.add(id);
    const d = read(id);
    open.delete(id);
    known.set(id, d);
    return d;
  };
  return { of };
}
/** What the shown extensions put on a file itself, an instance's from its template with what it keeps. */
function ownMarks(body: Record<string, unknown> | undefined, files: Files, shown: readonly string[]): Mark[] {
  const ext = body?.ext as CompositionParts | undefined, t = isInstance(body) && body.of ? files.get(body.of) : undefined, base = t?.body?.ext as CompositionParts | undefined;
  return idsOf(ext, base).filter((id) => shown.includes(id)).flatMap((id) => parts.get(id)!.marks(ext?.[id], isInstance(body) ? base?.[id] ?? null : undefined).map((m): Mark => ({ rot: 0, ...m, part: id, k: 1, bare: false })));
}
/** The objects of a composition's or a template's own drawing, an instance's from its template with its values set; null: the template is missing. Compositions placed in it stay placed. */
export function ownObjects(body: Record<string, unknown> | undefined, files: Files): DrawObject[] | null {
  if (!isInstance(body)) return (body?.objects as DrawObject[] | undefined) ?? [];
  const t = body.of ? files.get(body.of) : undefined;
  return t && !t.deleted_at && t.type === "template" ? instanceObjects({ ...emptyTemplate(), ...(t.body as Partial<TemplateBody> | undefined) }, body.values) : null;
}
/** The objects that are seen, back to front, without the groups themselves. */
export function shownObjects(objects: readonly DrawObject[]): DrawObject[] {
  const groups = new Map(objects.filter((o) => o.kind === "group").map((o) => [o.id, o]));
  return objects.filter((o) => o.kind !== "group" && o.visible && (!o.group || groups.get(o.group)?.visible !== false));
}
/** The part of its plane a composition is placed by: the box around what is drawn, and a place of its own while it holds only marks. Null: it is empty. */
export const roomOf = (d: Pick<Drawing, "box" | "marks">): Rect | null => d.box ?? (d.marks.length ? EMPTY_VIEW : null);
/** Its marks that are not hidden, as plain objects over the drawing. */
export const symbolsOf = (d: Pick<Drawing, "marks">, how: Marking = {}): DrawObject[] => d.marks.flatMap((m) => (m.bare ? [] : parts.get(m.part)?.symbol(m, how) ?? []));
/** Everything there is to draw of it: the drawing, and over it its marks (`how` null: without them). */
export const everything = (d: Drawing, how: Marking | null = {}): DrawObject[] => (how && d.marks.length ? [...d.objects, ...symbolsOf(d, how)] : d.objects);
/** The part of its plane a picture of it shows: its box, and what of its marks lies beyond. */
export function pictureView(d: Drawing, how: Marking | null = {}): Rect | null {
  const over = how && boxOfDrawn(symbolsOf(d, how)), b = d.box;
  if (!b || !over) return b ?? over;
  const x = Math.min(b[0], over[0]), y = Math.min(b[1], over[1]);
  return [x, y, Math.max(b[0] + b[2], over[0] + over[2]) - x, Math.max(b[1] + b[3], over[1] + over[3]) - y];
}
/** A drawing in fractions of a box that shows `view` and has its shape, for whoever draws a composition into an element or a picture of its own; `how` null: without marks. */
export const inView = (d: Drawing, view: Rect, how: Marking | null = {}): DrawObject[] => everything(d, how).map((o) => seat(o, view, { x: 0, y: 0, w: 1, h: 1 }, view[2] / view[3]));

// ---------- Placing, taking apart, putting together ----------

/** What an empty composition is placed as, until something is drawn in it. */
export const EMPTY_VIEW: Rect = [-0.16, -0.12, 0.32, 0.24];
/** The place of a composition put down at its own size around a point of a surface `width` px wide. */
export function placedAt(box: Rect | null, at: readonly [number, number], width: number, aspect: number): Spot & { view: Rect } {
  const view = box ?? EMPTY_VIEW, w = (view[2] * BOARD_UNIT) / width, h = (w * view[3] * aspect) / view[2];
  return { x: at[0] - w / 2, y: at[1] - h / 2, w, h, view };
}
/** Where a board's frame shows the picture of what is placed in it, turned with the frame. */
export function pictureOnBoard(o: Spot, aspect: number): Spot {
  const p = fileLayout(o.w, aspect).picture, [dx, dy] = turned([p.x + p.w / 2 - o.w / 2, p.y + p.h / 2 - o.h / 2], o.rot);
  return { x: o.x + o.w / 2 + dx - p.w / 2, y: o.y + o.h / 2 + dy - p.h / 2, w: p.w, h: p.h, ...(o.rot ? { rot: o.rot } : {}) };
}
/** The frame on a board whose picture stands in this upright box: the other way round. */
export function frameAround(p: Spot): Spot {
  const aspect = p.w / p.h, w = p.w / fileLayout(1, aspect).picture.w, l = fileLayout(w, aspect);
  return { x: p.x - l.picture.x, y: p.y - l.picture.y, w, h: l.h };
}

/**
 * A placed composition as plain objects that follow nothing, each where it stood (`at`: its place, already `seated`). What
 * is nested comes apart too. Several are a group with the composition's name, unless it stood in a group itself. What
 * shows of its marks comes along as drawings (`how` null: they do not).
 */
export function detached(d: Drawing, at: Spot & { opacity: number; group?: string | null }, aspect: number, name: string, newId: (prefix?: string) => string, how: Marking | null = {}): DrawObject[] {
  const box = roomOf(d), all = everything(d, how);
  if (!box) return [];
  const group = at.group ?? (all.length > 1 ? newId("g") : null);
  const out = all.map((o): DrawObject => ({ ...seat(o, box, at, aspect), id: newId(), opacity: o.opacity * at.opacity, visible: true, locked: false, ...(group ? { group } : {}) }));
  return group && !at.group ? [...out, { id: group, kind: "group", name: name.slice(0, 120), x: 0, y: 0, w: 0, h: 0, stroke: 0, width: 0, opacity: 1, visible: true, locked: false }] : out;
}

/**
 * Objects of a surface `width` px wide as a composition's own, as large as they are there, around its zero; and the box
 * they filled on the surface, which the composition takes when it is placed instead of them.
 */
export function gathered(objects: readonly DrawObject[], width: number, aspect: number): { objects: DrawObject[]; place: Spot & { view: Rect } } {
  const k = width / BOARD_UNIT;
  const flat = objects.map((o): DrawObject => ({ ...o, x: o.x * k, y: (o.y / aspect) * k, w: o.w * k, h: (o.h / aspect) * k, width: o.width * k, ...(o.kind === "text" ? { size: (o.size ?? TEXT_SIZE) * k } : {}) }));
  const whole = (v: number) => Math.round(v * BOARD_UNIT) / BOARD_UNIT, box = boxOfDrawn(shownObjects(flat)) ?? EMPTY_VIEW, ox = whole(box[0] + box[2] / 2), oy = whole(box[1] + box[3] / 2);
  const groups = new Set(objects.filter((o) => o.kind === "group").map((o) => o.id));
  return {
    // A member taken out of a group that stays behind is no member any more.
    objects: flat.map(({ group, ...o }) => ({ ...o, ...(o.kind === "group" ? {} : { x: o.x - ox, y: o.y - oy }), ...(group && groups.has(group) ? { group } : {}) })),
    place: { x: box[0] / k, y: (box[1] / k) * aspect, w: box[2] / k, h: (box[3] / k) * aspect, view: [box[0] - ox, box[1] - oy, box[2], box[3]] },
  };
}
