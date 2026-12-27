// The stack of the drawing module: the order of objects (#583), copies and their names (#588), groups. Pure, to be
// lifted into `packages/draw`. The stack is one list from the bottom to the top; a group's members stand right
// before their group, as the canvas stores them today.

export interface Stacked { id: string; kind: string; name: string; group?: string | null }
export type Order = "front" | "forward" | "backward" | "back";

/** The objects that are not inside a group, bottom to top. */
export const topsOf = <T extends Stacked>(objs: readonly T[]): T[] => objs.filter((o) => !o.group);
export const kidsOf = <T extends Stacked>(objs: readonly T[], group: string): T[] => objs.filter((o) => o.group === group);

function moved<T extends Stacked>(list: T[], ids: ReadonlySet<string>, how: Order): T[] {
  const on = (o: T) => ids.has(o.id);
  if (how === "front") return [...list.filter((o) => !on(o)), ...list.filter(on)];
  if (how === "back") return [...list.filter(on), ...list.filter((o) => !on(o))];
  const out = [...list];
  // One step: each selected object changes places with its neighbour, unless that is selected too.
  if (how === "forward") { for (let i = out.length - 2; i >= 0; i--) if (on(out[i]) && !on(out[i + 1])) [out[i], out[i + 1]] = [out[i + 1], out[i]]; }
  else for (let i = 1; i < out.length; i++) if (on(out[i]) && !on(out[i - 1])) [out[i], out[i - 1]] = [out[i - 1], out[i]];
  return out;
}

/**
 * The stack with the selected objects brought forward or sent back. Several keep their order among themselves.
 * A member of a group changes its place inside the group; the group moves as one object among the others.
 */
export function reorder<T extends Stacked>(objs: readonly T[], ids: readonly string[], how: Order): T[] {
  const set = new Set(ids);
  return moved(topsOf(objs), set, how).flatMap((t) => (t.kind === "group" ? [...moved(kidsOf(objs, t.id), set, how), t] : [t]));
}

/** Whether the order would change at all (else the menu's entry is off). */
export const canReorder = <T extends Stacked>(objs: readonly T[], ids: readonly string[], how: Order) => reorder(objs, ids, how).some((o, i) => o.id !== objs[i].id);

/** The name of a copy: the next free number after the name, never "copy copy". "Rectangle" gives "Rectangle 2", "Rectangle 2" gives "Rectangle 3". */
export function nextName(name: string, taken: readonly string[]): string {
  const m = /^(.*\S) (\d+)$/.exec(name), base = m ? m[1] : name;
  for (let n = m ? Number(m[2]) + 1 : 2; ; n++) if (!taken.includes(`${base} ${n}`)) return `${base} ${n}`;
}

/**
 * Copies of the selected objects on top of the stack, a group with its members. A copy is named by `nextName`;
 * a text has no name, and the members of a copied group keep theirs.
 */
export function duplicate<T extends Stacked>(objs: readonly T[], ids: readonly string[], newId: () => string, change: (o: T) => Partial<T> = () => ({})): { objs: T[]; copies: T[] } {
  const names = objs.map((o) => o.name), copies: T[] = [];
  for (const t of topsOf(objs)) {
    if (!ids.includes(t.id)) continue;
    const name = t.kind === "text" ? "" : nextName(t.name, names);
    names.push(name);
    const id = newId();
    if (t.kind === "group") for (const k of kidsOf(objs, t.id)) copies.push({ ...k, ...change(k), id: newId(), group: id });
    copies.push({ ...t, ...change(t), id, name });
  }
  return { objs: [...objs, ...copies], copies };
}

/** The selected objects as one group, standing where the topmost of them stood. Groups are not put into groups. */
export function group<T extends Stacked>(objs: readonly T[], ids: readonly string[], make: (members: T[]) => T): { objs: T[]; id: string } | null {
  const tops = topsOf(objs), members = tops.filter((t) => ids.includes(t.id) && t.kind !== "group");
  if (members.length < 2) return null;
  const g = make(members), last = members[members.length - 1].id;
  return { id: g.id, objs: tops.flatMap((t) => (t.id === last ? [...members.map((m) => ({ ...m, group: g.id })), g] : members.includes(t) ? [] : t.kind === "group" ? [...kidsOf(objs, t.id), t] : [t])) };
}

/** A group taken apart: its members stand where it stood. */
export const ungroup = <T extends Stacked>(objs: readonly T[], id: string): T[] => objs.filter((o) => o.id !== id).map((o) => (o.group === id ? { ...o, group: null } : o));
