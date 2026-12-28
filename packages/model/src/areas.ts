/**
 * Areas of a board (#590, docs/features/board.md, "Areas"): regions that link what is dropped into them. What an area can
 * do for a file, what lies in which area, what a drop changes in the files and what stands apart from them now. Pure:
 * nothing of it is stored but the area's `link`; the states are read from the files whenever the board is drawn.
 */
import { areaFile, BOARD_UNIT, PLACEABLE } from "./board.ts";
import { systemDef } from "./breakdown.ts";
import { fileType, fileTypes } from "./files.ts";
import type { AreaLink, DrawObject } from "./objects.ts";
import { allowedOptions, shownOn, type Named } from "./properties.ts";
import { setsThroughScene } from "./relations.ts";
import { PICTURE_TYPES, shotCover } from "./shot.ts";

// ---------- What lies in which area ----------

/** What the rules need of an object; the stored ones and the drawing module's are ones. */
export type AreaObject = Pick<DrawObject, "id" | "kind" | "x" | "y" | "w" | "h" | "rot" | "file" | "link" | "group" | "visible">;
type Rect = { x: number; y: number; w: number; h: number };

/** An area's parts, in px of the board: the bar with its title, its letters, its frame. */
export const AREA = { bar: 36, letters: 18, edge: 2 } as const;
/** The least side of an area that is drawn, in px of the board: room for its bar and something in it. */
export const AREA_LEAST = 120;

/** The upright box around turned ones. */
function around(objs: readonly AreaObject[]): Rect {
  const xs: number[] = [], ys: number[] = [];
  for (const o of objs) {
    const r = ((o.rot ?? 0) * Math.PI) / 180, w = Math.abs(o.w * Math.cos(r)) + Math.abs(o.h * Math.sin(r)), h = Math.abs(o.w * Math.sin(r)) + Math.abs(o.h * Math.cos(r)), cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    xs.push(cx - w / 2, cx + w / 2); ys.push(cy - h / 2, cy + h / 2);
  }
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
function covers(a: AreaObject, b: Rect): boolean {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2), dy = b.y + b.h / 2 - (a.y + a.h / 2), r = (-(a.rot ?? 0) * Math.PI) / 180;
  return Math.abs(dx * Math.cos(r) - dy * Math.sin(r)) <= a.w / 2 && Math.abs(dx * Math.sin(r) + dy * Math.cos(r)) <= a.h / 2;
}

/**
 * What lies in which area, for one state of the objects. "In" is the middle of the object; a group is one object among
 * the others, and its members count on their own only for an area of the same group. Anything but a file has to be
 * smaller than the area too, so neither an area's own surroundings nor a backdrop lies in it. A hidden area holds nothing.
 */
export function placesIn(objects: readonly AreaObject[]) {
  const at = new Map(objects.map((o, i) => [o.id, i])), byId = new Map(objects.map((o) => [o.id, o])), kids = new Map<string, AreaObject[]>();
  for (const o of objects) if (o.group) kids.set(o.group, [...(kids.get(o.group) ?? []), o]);
  const boxes = new Map<string, Rect>(), size = (r: Rect) => r.w * r.h;
  const groupBox = (id: string) => { let b = boxes.get(id); if (!b) boxes.set(id, b = around(kids.get(id) ?? [])); return b; };
  const areas = objects.filter((o) => o.kind === "area" && o.visible && (!o.group || byId.get(o.group)?.visible !== false)).sort((a, b) => size(a) - size(b) || at.get(b.id)! - at.get(a.id)!);
  const lies = (o: AreaObject, a: AreaObject): boolean => {
    if (o === a || a.group === o.id) return false;
    const box = o.kind === "group" ? groupBox(o.id) : o.group && o.group !== a.group ? groupBox(o.group) : o;
    if (!covers(a, box)) return false;
    return o.kind === "file" || size(box) < size(a) || (size(box) === size(a) && at.get(o.id)! > at.get(a.id)!);
  };
  return {
    /** The areas an object lies in, the smallest first. */
    areasOf: (o: AreaObject): AreaObject[] => areas.filter((a) => lies(o, a)),
    lies, areas,
  };
}

/** The objects that go along when these (or groups of these ids) are moved: what lies in a moved area, and what lies in an area among that. */
export function carriedBy(objects: readonly AreaObject[], ids: readonly string[]): string[] {
  const { lies } = placesIn(objects), moving = new Set(ids), out: string[] = [];
  const open = objects.filter((o) => o.kind === "area" && (moving.has(o.id) || (!!o.group && moving.has(o.group))));
  for (const o of objects) if (o.group && moving.has(o.group)) moving.add(o.id);
  for (let a = open.pop(); a; a = open.pop()) {
    for (const o of objects) {
      if (o.kind === "group" || moving.has(o.id) || !lies(o, a)) continue;
      moving.add(o.id); out.push(o.id);
      if (o.kind === "area") open.push(o);
    }
  }
  return out;
}

/** Where a new area goes into the stack: under everything it is drawn around, over the areas it lies in. */
export function areaPlace(objects: readonly AreaObject[], area: AreaObject): number {
  const all = [...objects, area], { lies } = placesIn(all);
  let at = 0;
  objects.forEach((o, i) => { if (o.kind === "area" && lies(area, o)) at = 1 + (o.group ? Math.max(i, objects.findIndex((g) => g.id === o.group)) : i); });
  return at;
}

// ---------- What an area can do ----------

/** What the rules need of a file; the records of the clients are ones. */
export interface LinkFile {
  id: string; type: string; internal_of?: string | null;
  refs?: readonly { kind: string; to: string; data?: unknown }[] | null;
  values?: Readonly<Record<string, unknown>>;
}
/** The project as the rules read it: its live files by id, and its properties. */
export interface LinkWorld { files: ReadonlyMap<string, LinkFile>; defs: readonly Named[] }

/** Whether files of a type have a content list. */
export const holdsContent = (type: string): boolean => !!fileType(type)?.refs?.includes("content");
/** What the content of a file takes: a shot pictures; a set or a location any file a person makes or imports, but not what only sorts, refers or sets up. */
export const contentTakes = (type: string): readonly string[] => !holdsContent(type) ? [] : type === "shot" ? PICTURE_TYPES
  : fileTypes().filter((t) => t.roots.includes("project") && !t.holds && !t.onlyIn && !t.insideOf && !["shortcut", "filter", "preset"].includes(t.type)).map((t) => t.type);

const refersTo = (d: Named, type: string) => d.def.field === "reference" && (!d.def.targets?.length || d.def.targets.includes(type));
/** Whether a property is one an area can set: on a type that stands on boards, and not hidden there. */
const settable = (d: Named) => PLACEABLE.some((t) => shownOn(d.def, t));
/** The properties whose values an area can stand for: each file has one of them. */
export const areaProperties = (defs: readonly Named[]): Named[] => defs.filter((d) => settable(d) && (d.def.field === "yesno" || (d.def.field === "choice" && !!d.def.options?.length)));

/** Everything an area that stands for this file can do with what is dropped into it. */
export function linksFor(f: Pick<LinkFile, "id" | "type">, defs: readonly Named[]): AreaLink[] {
  return [...(holdsContent(f.type) ? [{ kind: "content", file: f.id } as const] : []), ...defs.filter((d) => settable(d) && refersTo(d, f.type)).map((d) => ({ kind: "file", property: d.id, file: f.id }) as const)];
}
/** What it does until something else is chosen: a shot gathers its content; any other file is set by the property made for its type, if there is one. */
export function firstLink(f: Pick<LinkFile, "id" | "type">, defs: readonly Named[]): AreaLink | null {
  const all = linksFor(f, defs), named = all.find((l) => l.kind === "file" && defs.find((d) => d.id === l.property)!.def.targets?.includes(f.type));
  return (f.type === "shot" ? all.find((l) => l.kind === "content") : named) ?? all[0] ?? null;
}

/** What is wrong with an area: what it stands for is gone, or cannot do this any more. It is then only a section. */
export type AreaProblem = "file" | "property" | "value";
export function areaProblem(l: AreaLink, { files, defs }: LinkWorld): AreaProblem | null {
  const f = "file" in l ? files.get(l.file ?? "") : null, d = "property" in l ? defs.find((x) => x.id === l.property) : null;
  if (l.kind === "content") return f && holdsContent(f.type) ? null : "file";
  if (!d) return "property";
  if (l.kind === "file") return !f ? "file" : refersTo(d, f.type) ? null : "property";
  if (d.def.field === "yesno" ? typeof l.value === "boolean" : d.def.field === "choice" && d.def.options?.some((o) => o.id === l.value)) return null;
  return d.def.field === "choice" ? "value" : "property";
}

/**
 * Why an area does nothing with a file: it stands for that very file; its content does not take the type; the property is
 * not one of the type's; the file lives inside another one; the choice does not go with the one it depends on.
 */
export type Misfit = "self" | "type" | "property" | "internal" | "depends";
export function misfitOf(l: AreaLink, f: LinkFile, { files, defs }: LinkWorld): Misfit | null {
  if ("file" in l && l.file === f.id) return "self";
  if (l.kind === "content") return !contentTakes(files.get(l.file ?? "")?.type ?? "").includes(f.type) ? "type" : f.internal_of && f.internal_of !== l.file ? "internal" : null;
  const def = defs.find((d) => d.id === l.property)!.def;
  if (linkedByScene(l, f, { files, defs })) return null;
  if (!shownOn(def, f.type)) return "property";
  return l.kind === "value" && def.dependsOn && !allowedOptions(def, f.values?.[def.dependsOn.property]).some((o) => o.id === l.value) ? "depends" : null;
}

const listOf = (v: unknown): readonly string[] => (Array.isArray(v) ? (v as string[]) : []);
const contentOf = (f: LinkFile | undefined): string[] => (f?.refs ?? []).filter((r) => r.kind === "content").map((r) => r.to);
/** Whether the file itself has what the area does: it is in that content, or has that value. */
function linkedItself(l: AreaLink, f: LinkFile, { files }: LinkWorld): boolean {
  if (l.kind === "content") return !!files.get(l.file ?? "")?.refs?.some((r) => r.kind === "content" && r.to === f.id);
  const v = f.values?.[l.property];
  return l.kind === "file" ? listOf(v).includes(l.file ?? "") : v === l.value;
}
/** Whether a property says which set a file plays in: a scene's Plays in, or a shot's Set, the first of its properties made for sets. Another one that names sets ("Second choice") says something else. */
const saysSet = (property: string, defs: readonly Named[]): boolean => property === systemDef(defs, "scene.set")?.id || property === defs.find((d) => d.def.field === "reference" && d.def.targets?.includes("set") && shownOn(d.def, "shot"))?.id;
/** The scene by which a shot plays in the set an area stands for (relations.ts); null: it does not, or the area is about something else. */
export function linkedByScene(l: AreaLink, f: LinkFile, { files, defs }: LinkWorld): string | null {
  if (l.kind !== "file" || f.type !== "shot" || files.get(l.file ?? "")?.type !== "set" || !saysSet(l.property, defs)) return null;
  return setsThroughScene(f, defs, (id) => files.get(id)).find((x) => x.set === l.file)?.scene ?? null;
}
/** Whether the files say what the area does: the file has it itself, or a shot plays in the area's set through its scene. */
export const isLinked = (l: AreaLink, f: LinkFile, world: LinkWorld): boolean => linkedItself(l, f, world) || !!linkedByScene(l, f, world);

/** Two areas with the same key do the same. */
export const linkKey = (l: AreaLink): string => (l.kind === "content" ? `content:${l.file}` : l.kind === "file" ? `${l.property}:${l.file}` : `${l.property}=${String(l.value)}`);

// ---------- What a drop changes ----------

/** The file an object is: a placed one, or the one an area stands for. */
export const fileBehind = (o: AreaObject): string | null => (o.kind === "file" ? o.file?.toLowerCase() ?? null : o.kind === "area" ? areaFile(o) : null);

/** The links the areas around an object ask for. Of several values for a property with one value the smallest area's counts. */
function wanted(o: AreaObject, f: LinkFile, areas: readonly AreaObject[], world: LinkWorld): { area: AreaObject; link: AreaLink }[] {
  const out: { area: AreaObject; link: AreaLink }[] = [], seen = new Set<string>();
  for (const area of areas) {
    const link = area.link;
    if (!link || areaProblem(link, world) || misfitOf(link, f, world)) continue;
    const many = link.kind === "content" || !!world.defs.find((d) => d.id === link.property)!.def.many, key = many ? linkKey(link) : (link as { property: string }).property;
    if (!seen.has(key)) { seen.add(key); out.push({ area, link }); }
  }
  return out;
}

/** Why a file dragged out of an area stays linked: it is used inside the file whose content it leaves, its scene plays in the area's set, or it stands in the area a second time. */
export type Kept = { why: "progression" | "sketch" | "scene"; by: string } | { why: "thumbnail" | "internal" | "place" };
/** What still uses a file of a content list inside the file that has the list (docs/features/shots.md). */
export function usedInside(owner: LinkFile, id: string, { files }: LinkWorld): Kept | null {
  if (files.get(id)?.internal_of === owner.id) return { why: "internal" };
  for (const p of contentOf(owner)) if (files.get(p)?.type === "progression" && files.get(p)!.refs?.some((r) => r.to === id)) return { why: "progression", by: p };
  for (const f of files.values()) if (f.internal_of === owner.id && f.type === "sketch" && f.refs?.some((r) => r.kind === "base" && r.to === id)) return { why: "sketch", by: f.id };
  const refsOf = (x: LinkFile | undefined) => (x?.refs ?? []) as Parameters<typeof shotCover>[0], cover = shotCover(refsOf(owner), (x) => files.get(x)?.type ?? null, (x) => refsOf(files.get(x)).length > 0);
  return cover?.to === id ? { why: "thumbnail" } : null;
}

/** One link of one file, made or taken away. */
export interface LinkEdit { link: AreaLink; file: string; on: boolean }
/** What links come to in the files: content lists that change, and values. */
export interface LinkChanges {
  content: { owner: string; add: string[]; remove: string[] }[];
  values: { file: string; property: string; from: unknown; to: unknown }[];
}
export function changesOf(edits: readonly LinkEdit[], { files, defs }: LinkWorld): LinkChanges {
  const content = new Map<string, { owner: string; add: string[]; remove: string[] }>(), values = new Map<string, LinkChanges["values"][number]>();
  // Taken away first: a file that goes from one value's area into another's gets the new one.
  for (const e of [...edits.filter((x) => !x.on), ...edits.filter((x) => x.on)]) {
    const l = e.link;
    if (l.kind === "content") {
      const c = content.get(l.file!) ?? { owner: l.file!, add: [], remove: [] };
      content.set(l.file!, c);
      const list = e.on ? c.add : c.remove;
      if (!list.includes(e.file)) list.push(e.file);
      continue;
    }
    const key = `${l.property} ${e.file}`, from = files.get(e.file)?.values?.[l.property] ?? null, v = values.get(key) ?? { file: e.file, property: l.property, from, to: from };
    values.set(key, v);
    if (l.kind === "value") v.to = e.on ? l.value : null;
    else if (defs.find((d) => d.id === l.property)?.def.many) { const rest = listOf(v.to).filter((x) => x !== l.file); v.to = e.on ? [...rest, l.file!] : rest.length ? rest : null; }
    else v.to = e.on ? [l.file!] : null;
  }
  return { content: [...content.values()], values: [...values.values()].filter((v) => JSON.stringify(v.from) !== JSON.stringify(v.to)) };
}

export interface DropPlan {
  edits: LinkEdit[];
  /** Dragged out, and linked all the same. */
  kept: { link: AreaLink; file: string; kept: Kept }[];
  /** Dropped where nothing takes them. */
  misfits: { link: AreaLink; file: string; why: Misfit }[];
}
/**
 * What a drop changes: `moved` were dropped (or are new), `carried` went along with an area. A file gets the links of the
 * areas it has come into and loses those of the areas it has left. One that stays in its area is left as it is, also where
 * the files say something else by now. An area that stands for a file is that file. An object that has another file now
 * (Replace with…) took that one's place: the old file has left, the new one has come.
 */
export function planDrop(before: readonly AreaObject[], after: readonly AreaObject[], moved: readonly string[], carried: readonly string[], world: LinkWorld): DropPlan {
  const was = placesIn(before), is = placesIn(after), had = new Map(before.map((o) => [o.id, o])), plan: DropPlan = { edits: [], kept: [], misfits: [] };
  const keysIn = (o: AreaObject, f: LinkFile, p: typeof is) => new Map(wanted(o, f, p.areasOf(o), world).map((w) => [linkKey(w.link), w.link]));
  const along = new Set(carried), all = new Set([...moved, ...carried]), done = new Set<string>();
  const edit = (link: AreaLink, file: string, on: boolean) => { const k = `${on} ${linkKey(link)} ${file}`; if (!done.has(k)) { done.add(k); plan.edits.push({ link, file, on }); } };
  /** A file is out of the areas these links are of; `now`: those it is still in by the same object, null when another file took its place. */
  const leave = (f: LinkFile, o: AreaObject, left: ReadonlyMap<string, AreaLink>, now: ReadonlyMap<string, AreaLink> | null) => {
    for (const [key, link] of left) {
      if (now?.has(key) || !isLinked(link, f, world)) continue;
      const again = after.some((x) => x.id !== o.id && fileBehind(x) === f.id && keysIn(x, f, is).has(key)), scene = linkedByScene(link, f, world);
      // Its own Set goes; what follows from its scene cannot.
      if (scene && !again && linkedItself(link, f, world)) edit(link, f.id, false);
      const kept = again ? { why: "place" as const } : scene ? { why: "scene" as const, by: scene } : link.kind === "content" ? usedInside(world.files.get(link.file!)!, f.id, world) : null;
      // Being the thumbnail holds a file that is dragged out by accident; one that is replaced was meant to go.
      if (!kept || (!now && kept.why === "thumbnail")) edit(link, f.id, false);
      else if (!plan.kept.some((k) => k.file === f.id && linkKey(k.link) === key)) plan.kept.push({ link, file: f.id, kept });
    }
  };
  for (const o of after) {
    if (!all.has(o.id) && !(o.group && all.has(o.group))) continue;
    const id = fileBehind(o), f = id ? world.files.get(id) : undefined, before_ = had.get(o.id), oldId = before_ ? fileBehind(before_) : null;
    const gone = before_ && oldId && oldId !== id ? world.files.get(oldId) : undefined, old = oldId === id ? before_ : undefined;
    if (gone) leave(gone, o, keysIn(before_!, gone, was), null);
    if (!f) continue;
    const left = old ? keysIn(old, f, was) : new Map<string, AreaLink>(), now = keysIn(o, f, is);
    leave(f, o, left, now);
    for (const [key, link] of now) if (!left.has(key) && !isLinked(link, f, world)) edit(link, f.id, true);
    if (now.size || along.has(o.id)) continue;
    const old_ = new Set(old ? was.areasOf(old).map((a) => a.id) : []);
    const no = is.areasOf(o).find((a) => !old_.has(a.id) && a.link && !areaProblem(a.link, world));
    if (no) plan.misfits.push({ link: no.link!, file: f.id, why: misfitOf(no.link!, f, world)! });
  }
  // Out of one area and into another that does the same, by another place of the file: nothing happened to it.
  plan.edits = plan.edits.filter((e) => e.on || !plan.edits.some((x) => x.on && x.file === e.file && linkKey(x.link) === linkKey(e.link)));
  return plan;
}

/** A content list with files added (at a place, else at its end) and taken out, and the edit that brings the list back. */
export interface ContentEdit { add: { id: string; at?: number }[]; remove: string[] }
export function editContent(list: readonly string[], e: ContentEdit): { list: string[]; back: ContentEdit } {
  const gone = list.flatMap((id, at) => (e.remove.includes(id) ? [{ id, at }] : [])), out = list.filter((id) => !e.remove.includes(id)), added: string[] = [];
  for (const { id, at } of [...e.add].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity) || 0)) {
    if (out.includes(id)) continue;
    out.splice(Math.min(at ?? out.length, out.length), 0, id);
    if (!list.includes(id)) added.push(id);
  }
  return { list: out, back: { add: gone, remove: added } };
}

// ---------- How the board stands to the files now ----------

/** What a placed file (or an area that stands for one) lacks and has: links its areas ask for that the files do not have, and links whose area it is outside of. */
export interface ObjectLinks { missing: AreaLink[]; outside: AreaLink[] }
export interface AreaState {
  problem: AreaProblem | null;
  /** The objects in it that are not linked. */
  unlinked: string[];
  /** How many files in it are linked. */
  linked: number;
  /** Files that are linked but stand nowhere on the board. */
  notPlaced: string[];
}

/** The files a link holds that can stand on a board, in the order of the content, or of the project. */
export function linkedFiles(l: AreaLink, world: LinkWorld): string[] {
  const can = (f: LinkFile | undefined): f is LinkFile => !!f && PLACEABLE.includes(f.type) && !misfitOf(l, f, world);
  if (l.kind === "content") return contentOf(world.files.get(l.file ?? "")).filter((id) => can(world.files.get(id)));
  // What lives inside another file is not found by its values; it is seen there.
  return [...world.files.values()].filter((f) => !f.internal_of && isLinked(l, f, world) && can(f)).map((f) => f.id);
}

export function boardLinks(objects: readonly AreaObject[], world: LinkWorld): { areas: Map<string, AreaState>; objects: Map<string, ObjectLinks> } {
  const { areasOf } = placesIn(objects), areas = new Map<string, AreaState>(), out = new Map<string, ObjectLinks>();
  const links = new Map<string, AreaLink>(), onBoard = new Set<string>(), files: { o: AreaObject; f: LinkFile; around: AreaObject[] }[] = [];
  for (const o of objects) {
    if (o.kind === "area") {
      const problem = o.link ? areaProblem(o.link, world) : null;
      areas.set(o.id, { problem, unlinked: [], linked: 0, notPlaced: [] });
      if (o.link && !problem) links.set(linkKey(o.link), o.link);
    }
    const id = fileBehind(o), f = id ? world.files.get(id) : undefined;
    if (f) { onBoard.add(f.id); files.push({ o, f, around: areasOf(o) }); }
  }
  /** The links whose area a file stands in, whether it is linked or not. */
  const inside = new Set<string>();
  for (const { o, f, around } of files) {
    for (const a of around) if (a.link) inside.add(`${linkKey(a.link)} ${f.id}`);
    const missing: AreaLink[] = [];
    for (const { area, link } of wanted(o, f, around, world)) {
      if (isLinked(link, f, world)) areas.get(area.id)!.linked++;
      else { missing.push(link); areas.get(area.id)!.unlinked.push(o.id); }
    }
    if (missing.length) out.set(o.id, { missing, outside: [] });
  }
  for (const [key, link] of links) {
    const held = linkedFiles(link, world), set = new Set(held), notPlaced = held.filter((id) => !onBoard.has(id));
    for (const o of objects) if (o.kind === "area" && o.link && linkKey(o.link) === key) areas.get(o.id)!.notPlaced = notPlaced;
    for (const { o, f } of files) {
      if (inside.has(`${key} ${f.id}`) || !(set.has(f.id) || (f.internal_of && isLinked(link, f, world) && !misfitOf(link, f, world)))) continue;
      const x = out.get(o.id) ?? { missing: [], outside: [] };
      x.outside.push(link); out.set(o.id, x);
    }
  }
  return { areas, objects: out };
}

/** Between files that are placed in an area, and to its frame, in px of the board. */
const GAP = 24;
/**
 * Places for more files in an area, in units of the board: rows from the left, under what lies in it already, no wider than
 * the area. `h`: how high it has to be for them.
 */
export function roomIn(area: Rect, lying: readonly Rect[], sizes: readonly { w: number; h: number }[]): { places: Rect[]; h: number } {
  const gap = GAP / BOARD_UNIT, left = area.x + gap, room = Math.max(area.w - 2 * gap, gap), places: Rect[] = [];
  let x = left, y = Math.max(area.y + AREA.bar / BOARD_UNIT + gap, ...lying.map((r) => r.y + r.h + gap)), high = 0;
  for (const s of sizes) {
    const k = Math.min(1, room / s.w), w = s.w * k, h = s.h * k;
    if (x > left && x + w > left + room + 1e-9) { x = left; y += high + gap; high = 0; }
    places.push({ x, y, w, h });
    x += w + gap; high = Math.max(high, h);
  }
  return { places, h: Math.max(area.h, y + high + gap - area.y) };
}
