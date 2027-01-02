/**
 * Areas of a board (#590, docs/features/board.md, "Areas"): regions that link what is dropped into them. What an area can
 * do for a file, what lies in which area, what a drop changes in the files and what stands apart from them now. Pure:
 * nothing of it is stored but the area's `link`; the states are read from the files whenever the board is drawn.
 */
import { areaFile, BOARD_UNIT, PLACEABLE } from "./board.ts";
import { systemDef } from "./breakdown.ts";
import { applyContent, contentFiles, contentList, contentMisfit, contentOwner, contentRows, folderMisfit, holdsContent, isContentFolder, type ContentOp } from "./content.ts";
import type { AreaLink, DrawObject } from "./objects.ts";
import { allowedOptions, shownOn, type Named } from "./properties.ts";
import { setsThroughScene } from "./relations.ts";
import { COVERED_TYPES, shotCover } from "./shot.ts";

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
  id: string; type: string; name?: string; internal_of?: string | null;
  refs?: readonly { kind: string; to: string; data?: unknown }[] | null;
  values?: Readonly<Record<string, unknown>>;
}
/** The project as the rules read it: its live files by id, and its properties. */
export interface LinkWorld { files: ReadonlyMap<string, LinkFile>; defs: readonly Named[] }
/** The file whose content an area stands for: the file itself, or the one its content folder belongs to (content.ts). */
export const areaOwner = (l: AreaLink, files: ReadonlyMap<string, LinkFile>): LinkFile | undefined => (l.kind === "content" ? contentOwner(files.get(l.file ?? ""), (id) => files.get(id)) : undefined);

const refersTo = (d: Named, type: string) => d.def.field === "reference" && (!d.def.targets?.length || d.def.targets.includes(type));
/** Whether a property is one an area can set: on a type that stands on boards, and not hidden there. */
const settable = (d: Named) => PLACEABLE.some((t) => shownOn(d.def, t));
/** The properties whose values an area can stand for: each file has one of them. */
export const areaProperties = (defs: readonly Named[]): Named[] => defs.filter((d) => settable(d) && (d.def.field === "yesno" || (d.def.field === "choice" && !!d.def.options?.length)));

/** Everything an area that stands for this file can do with what is dropped into it; for a folder of a content it is its content only. */
export function linksFor(f: Pick<LinkFile, "id" | "type">, defs: readonly Named[]): AreaLink[] {
  return [...(holdsContent(f.type) ? [{ kind: "content", file: f.id } as const] : []), ...defs.filter((d) => !isContentFolder(f) && settable(d) && refersTo(d, f.type)).map((d) => ({ kind: "file", property: d.id, file: f.id }) as const)];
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
  if (l.kind === "content") return f && holdsContent(f.type) && areaOwner(l, files) ? null : "file";
  if (!d) return "property";
  if (l.kind === "file") return !f ? "file" : refersTo(d, f.type) ? null : "property";
  if (d.def.field === "yesno" ? typeof l.value === "boolean" : d.def.field === "choice" && d.def.options?.some((o) => o.id === l.value)) return null;
  return d.def.field === "choice" ? "value" : "property";
}

/**
 * Why an area does nothing with a file: it stands for that very file; its content does not take the type; the property is
 * not one of the type's; the file lives inside another one; the choice does not go with the one it depends on; a content
 * folder would lie in itself, too deep, or holds what that content does not take.
 */
export type Misfit = "self" | "type" | "property" | "internal" | "depends" | "folder";
export function misfitOf(l: AreaLink, f: LinkFile, { files, defs }: LinkWorld): Misfit | null {
  if ("file" in l && l.file === f.id) return "self";
  if (l.kind === "content") {
    const holder = files.get(l.file ?? ""), get = (id: string) => files.get(id);
    return !holder ? "type" : isContentFolder(f) ? (folderMisfit(holder, f, get) ? "folder" : null) : contentMisfit(holder, f, get);
  }
  // A folder of a content has no properties.
  if (isContentFolder(f)) return "property";
  const def = defs.find((d) => d.id === l.property)!.def;
  if (linkedByScene(l, f, { files, defs })) return null;
  if (!shownOn(def, f.type)) return "property";
  return l.kind === "value" && def.dependsOn && !allowedOptions(def, f.values?.[def.dependsOn.property]).some((o) => o.id === l.value) ? "depends" : null;
}

const listOf = (v: unknown): readonly string[] => (Array.isArray(v) ? (v as string[]) : []);
/** Whether the list of this very holder names a file: the content's own, or that folder's. */
const isListed = (holder: string | null, id: string, files: ReadonlyMap<string, LinkFile>) => contentList(files.get(holder ?? "")).includes(id);
/** Whether the file itself has what the area does: it is in that content, also in a folder of it, or has that value. */
function linkedItself(l: AreaLink, f: LinkFile, { files }: LinkWorld): boolean {
  if (l.kind === "content") { const holder = files.get(l.file ?? ""); return !!holder && contentRows(holder, (id) => files.get(id)).some((r) => r.id === f.id); }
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

/**
 * The links the areas around an object ask for. Of several values for a property with one value the smallest area's counts.
 * What lies in the area of a content folder is that folder's: the area of its file around it, or of another content, does
 * not ask for it besides.
 */
function wanted(o: AreaObject, f: LinkFile, areas: readonly AreaObject[], world: LinkWorld): { area: AreaObject; link: AreaLink }[] {
  const out: { area: AreaObject; link: AreaLink }[] = [], seen = new Set<string>();
  let sorted = false;
  for (const area of areas) {
    const link = area.link;
    if (!link || areaProblem(link, world) || misfitOf(link, f, world) || (link.kind === "content" && sorted)) continue;
    if (link.kind === "content" && isContentFolder(world.files.get(link.file!))) sorted = true;
    const many = link.kind === "content" || !!world.defs.find((d) => d.id === link.property)!.def.many, key = many ? linkKey(link) : (link as { property: string }).property;
    if (!seen.has(key)) { seen.add(key); out.push({ area, link }); }
  }
  return out;
}

/** Why a file dragged out of an area stays linked: it is used inside the file whose content it leaves, its scene plays in the area's set, it lies in a folder of that content, or it stands in the area a second time. */
export type Kept = { why: "progression" | "sketch" | "scene" | "folder"; by: string } | { why: "thumbnail" | "internal" | "place" };
/** What still uses a file of a content list inside the file that has the list (docs/features/shots.md). */
export function usedInside(owner: LinkFile, id: string, { files }: LinkWorld): Kept | null {
  if (files.get(id)?.internal_of === owner.id) return { why: "internal" };
  for (const p of contentList(owner)) if (files.get(p)?.type === "progression" && files.get(p)!.refs?.some((r) => r.to === id)) return { why: "progression", by: p };
  for (const f of files.values()) if (f.internal_of === owner.id && f.type === "sketch" && f.refs?.some((r) => r.kind === "base" && r.to === id)) return { why: "sketch", by: f.id };
  const cover = !COVERED_TYPES.includes(owner.type) ? null : shotCover(contentFiles(owner, (x) => files.get(x)).map((to) => ({ kind: "content", to })), (x) => files.get(x)?.type ?? null, (x) => !!files.get(x)?.refs?.length, owner.type);
  return cover?.to === id ? { why: "thumbnail" } : null;
}

/** One link of one file, made or taken away. */
export interface LinkEdit { link: AreaLink; file: string; on: boolean }
/** What links come to in the files: changes of contents (content.ts), and values. */
export interface LinkChanges {
  content: ContentOp[];
  values: { file: string; property: string; from: unknown; to: unknown }[];
}
export function changesOf(edits: readonly LinkEdit[], { files, defs }: LinkWorld): LinkChanges {
  const values = new Map<string, LinkChanges["values"][number]>(), out = edits.filter((x) => !x.on), on = edits.filter((x) => x.on), content: ContentOp[] = [];
  const holder = (e: LinkEdit) => (e.link.kind === "content" ? e.link.file! : null), put = (o: ContentOp) => {
    // Files that do the same together are one change.
    const same = content.find((x) => x.op === o.op && JSON.stringify({ ...x, files: 0 }) === JSON.stringify({ ...o, files: 0 }));
    if (same && "files" in same && "files" in o) same.files.push(...o.files.filter((x) => !same.files.includes(x))); else content.push(o);
  };
  const left = out.filter((e) => holder(e));
  for (const e of on) {
    const to = holder(e);
    if (!to) continue;
    const f = files.get(e.file);
    if (isContentFolder(f)) { put({ op: "move", from: f!.internal_of!, to, files: [e.file] }); continue; }
    // Out of one place and into another is a move: of one file of several places that one goes.
    const i = left.findIndex((x) => x.file === e.file);
    if (i >= 0) put({ op: "move", from: holder(left.splice(i, 1)[0])!, to, files: [e.file] }); else put({ op: "add", to, files: [e.file] });
  }
  for (const e of left) put({ op: "remove", from: holder(e)!, files: [e.file] });
  // Taken away first: a file that goes from one value's area into another's gets the new one.
  for (const e of [...out, ...on]) {
    const l = e.link;
    if (l.kind === "content") continue;
    const key = `${l.property} ${e.file}`, from = files.get(e.file)?.values?.[l.property] ?? null, v = values.get(key) ?? { file: e.file, property: l.property, from, to: from };
    values.set(key, v);
    if (l.kind === "value") v.to = e.on ? l.value : null;
    else if (defs.find((d) => d.id === l.property)?.def.many) { const rest = listOf(v.to).filter((x) => x !== l.file); v.to = e.on ? [...rest, l.file!] : rest.length ? rest : null; }
    else v.to = e.on ? [l.file!] : null;
  }
  // What is so already changes nothing.
  return { content: applies(content, files) ? content : [], values: [...values.values()].filter((v) => JSON.stringify(v.from) !== JSON.stringify(v.to)) };
}
const applies = (ops: readonly ContentOp[], files: ReadonlyMap<string, LinkFile>) => { if (!ops.length) return false; const r = applyContent(ops, (id) => files.get(id)); return !r.ok || r.change.lists.size + r.change.moved.size > 0; };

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
 *
 * A content folder's area is that folder: let go in another content's area, or another folder's, the folder goes there with
 * everything in it. Out of its file's area nothing changes, it is still that folder; and a new area for one (a copy, one
 * that was dragged in) moves nothing.
 */
export function planDrop(before: readonly AreaObject[], after: readonly AreaObject[], moved: readonly string[], carried: readonly string[], world: LinkWorld): DropPlan {
  const was = placesIn(before), is = placesIn(after), had = new Map(before.map((o) => [o.id, o])), plan: DropPlan = { edits: [], kept: [], misfits: [] };
  const keysIn = (o: AreaObject, f: LinkFile, p: typeof is) => new Map(wanted(o, f, p.areasOf(o), world).map((w) => [linkKey(w.link), w.link]));
  const along = new Set(carried), all = new Set([...moved, ...carried]), done = new Set<string>();
  const edit = (link: AreaLink, file: string, on: boolean) => { const k = `${on} ${linkKey(link)} ${file}`; if (!done.has(k)) { done.add(k); plan.edits.push({ link, file, on }); } };
  const get = (id: string) => world.files.get(id);
  /** What holds a file in a content it was dragged out of. */
  const stays = (link: AreaLink, f: LinkFile, now: ReadonlyMap<string, AreaLink> | null): Kept | null => {
    const owner = areaOwner(link, world.files)!, at = contentRows(owner, get).filter((r) => r.id === f.id);
    // It is there by a folder that has no area around it, which is not what was dragged.
    if (!isListed((link as { file: string }).file, f.id, world.files)) return { why: "folder", by: at[0].holder };
    // To another place of the same content, or in another folder of it as well: the file as a whole still has it.
    return at.length > 1 || [...(now ?? new Map<string, AreaLink>()).values()].some((l) => areaOwner(l, world.files)?.id === owner.id) ? null : usedInside(owner, f.id, world);
  };
  /** Whether a file that has come into an area is to be linked there. */
  const wants = (link: AreaLink, f: LinkFile, left: ReadonlyMap<string, AreaLink>, fresh: boolean): boolean => {
    if (link.kind !== "content") return !isLinked(link, f, world);
    if (isListed(link.file, f.id, world.files) || (fresh && isContentFolder(f))) return false;
    // It is there by a folder already; out of that folder's area it goes up, from elsewhere nothing changes.
    return !isLinked(link, f, world) || [...left.values()].some((l) => areaOwner(l, world.files)?.id === areaOwner(link, world.files)?.id);
  };
  /** A file is out of the areas these links are of; `now`: those it is still in by the same object, null when another file took its place. */
  const leave = (f: LinkFile, o: AreaObject, left: ReadonlyMap<string, AreaLink>, now: ReadonlyMap<string, AreaLink> | null) => {
    for (const [key, link] of left) {
      if (now?.has(key) || isContentFolder(f) || !isLinked(link, f, world)) continue;
      const again = after.some((x) => x.id !== o.id && fileBehind(x) === f.id && keysIn(x, f, is).has(key)), scene = linkedByScene(link, f, world);
      // Its own Set goes; what follows from its scene cannot.
      if (scene && !again && linkedItself(link, f, world)) edit(link, f.id, false);
      const kept = again ? { why: "place" as const } : scene ? { why: "scene" as const, by: scene } : link.kind === "content" ? stays(link, f, now) : null;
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
    for (const [key, link] of now) if (!left.has(key) && wants(link, f, left, !old)) edit(link, f.id, true);
    if (now.size || along.has(o.id)) continue;
    const old_ = new Set(old ? was.areasOf(old).map((a) => a.id) : []);
    const no = is.areasOf(o).find((a) => !old_.has(a.id) && a.link && !areaProblem(a.link, world));
    if (no) plan.misfits.push({ link: no.link!, file: f.id, why: misfitOf(no.link!, f, world)! });
  }
  // Out of one area and into another that does the same, by another place of the file: nothing happened to it.
  plan.edits = plan.edits.filter((e) => e.on || !plan.edits.some((x) => x.on && x.file === e.file && linkKey(x.link) === linkKey(e.link)));
  return plan;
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

/**
 * What a link holds that can stand on a board, in the order of the content, or of the project: of a content also its
 * folders, each of which stands there as an area, with what is in it.
 */
export function linkedFiles(l: AreaLink, world: LinkWorld): string[] {
  const can = (f: LinkFile | undefined): f is LinkFile => !!f && PLACEABLE.includes(f.type) && !misfitOf(l, f, world);
  if (l.kind === "content") return contentList(world.files.get(l.file ?? "")).filter((id) => { const f = world.files.get(id); return isContentFolder(f) ? f!.internal_of === l.file : can(f); });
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
      if (inside.has(`${key} ${f.id}`) || !(set.has(f.id) || (f.internal_of && !isContentFolder(f) && (link.kind === "content" ? isListed(link.file, f.id, world.files) : isLinked(link, f, world)) && !misfitOf(link, f, world)))) continue;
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

/**
 * An area made larger, to the right and downwards, without lying over what stood beside it: that moves on, to the right or
 * down, with what lies in it, and so does what it would lie over then; the areas around grow for all of it. What overlapped
 * before is left alone.
 */
export function growArea<T extends AreaObject>(objects: readonly T[], id: string, to: { w: number; h: number }): T[] {
  const { areasOf } = placesIn(objects), now = new Map(objects.map((o) => [o.id, o])), gap = GAP / BOARD_UNIT, home = new Map<string, string | null>();
  const parentOf = (o: T) => { let p = home.get(o.id); if (p === undefined) home.set(o.id, p = areasOf(o)[0]?.id ?? null); return p; };
  const over = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const grow = (area: T, size: { w: number; h: number }) => {
    const first = now.get(area.id)!, w = Math.max(first.w, size.w), h = Math.max(first.h, size.h), parent = parentOf(area);
    if (w === first.w && h === first.h) return;
    now.set(area.id, { ...first, w, h });
    const beside = objects.filter((o) => o.id !== area.id && o.kind !== "group" && !o.group && parentOf(o) === parent), done = new Set([area.id]);
    /** What one of them lies over now, and did not where it was, makes room for it. */
    const push = (was: Rect, is: Rect) => {
      for (const o of beside) {
        const at = now.get(o.id)!;
        if (done.has(o.id) || over(was, at) || !over(is, at)) continue;
        done.add(o.id);
        const right = at.x >= was.x + was.w - 1e-9, dx = right ? is.x + is.w + gap - at.x : 0, dy = right ? 0 : is.y + is.h + gap - at.y;
        for (const x of [o.id, ...(o.kind === "area" ? carriedBy(objects, [o.id]) : [])]) { const y = now.get(x)!; now.set(x, { ...y, x: y.x + dx, y: y.y + dy }); }
        push(at, now.get(o.id)!);
      }
    };
    push(first, now.get(area.id)!);
    const around = parent && now.get(parent);
    if (around) { const all = [...done].map((x) => now.get(x)!); grow(objects.find((o) => o.id === parent)!, { w: Math.max(...all.map((o) => o.x + o.w)) + gap - around.x, h: Math.max(...all.map((o) => o.y + o.h)) + gap - around.y }); }
  };
  const area = objects.find((o) => o.id === id);
  if (area) grow(area, to);
  return objects.map((o) => now.get(o.id)!);
}
