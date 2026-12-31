// What one can do to a property's definition in the catalogue (docs/features/properties.md, "The graph"): the form, the
// graph's drags and its menus make their changes here, so they all do the same. Pure; saving is `changes.tsx`'.
import { ANY_FILE, attachedTo, ON_NO_TYPE, type Named, type PropertyDef } from "@openclapper/model";

export type Edit = (now: PropertyDef) => PropertyDef;

export const attach = (type: string): Edit => (now) => (attachedTo(now, type) ? now : { ...now, attached: [...now.attached, { type }] });
export const detach = (type: string): Edit => (now) => ({ ...now, attached: now.attached.filter((a) => a.type !== type) });
/** Hides it on a type, or shows it there again. */
export const flipHidden = (type: string): Edit => (now) => ({ ...now, attached: now.attached.map((a) => (a.type !== type ? a : a.hidden ? { type } : { type, hidden: true })) });
/** A reference refers to a type too, or no more; to `ANY_FILE`: to any file. Without a type left it is any file as well. */
export const refer = (type: string, on: boolean): Edit => (now) => ({ ...now, targets: type === ANY_FILE ? [] : on ? [...new Set([...(now.targets ?? []), type])] : (now.targets ?? []).filter((t) => t !== type) });
/** One of the types a reference refers to becomes another. */
export const referInstead = (was: string, to: string): Edit => (now) => ({ ...now, targets: to === ANY_FILE ? [] : was === ANY_FILE ? [to] : [...new Set((now.targets ?? []).map((t) => (t === was ? to : t)))] });

/** `base`, or with the first number that is free. */
export function freeName(base: string, taken: Iterable<string>): string {
  const names = new Set(taken);
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
  return name;
}

/**
 * The catalogue with one property in another place among some of its properties (`shown`: those of a node, as listed):
 * right beside the last one it passed, so it passes as few of the others as it can. Answers the new `order` of what
 * changes, mostly of that one alone: it takes a number between its neighbours. `defs` in the catalogue's order.
 */
export function reorder(defs: readonly Named[], shown: readonly string[], from: number, to: number): { id: string; order: number }[] {
  const mine = defs.find((d) => d.id === shown[from]), rest = defs.filter((d) => d !== mine), passed = rest.findIndex((d) => d.id === shown[to]);
  if (!mine || passed < 0) return [];
  const at = to > from ? passed + 1 : passed, before = rest[at - 1]?.def.order, after = rest[at]?.def.order;
  const order = before === undefined ? after! - 1 : after === undefined ? before + 1 : (before + after) / 2;
  if ((before === undefined || order > before) && (after === undefined || order < after)) return [{ id: mine.id, order }];
  // No number left between the two: all are numbered afresh.
  return [...rest.slice(0, at), mine, ...rest.slice(at)].flatMap((d, i) => (d.def.order === i ? [] : [{ id: d.id, order: i }]));
}

/** What is dragged in the graph: a property's row, a new reference from a type's port, the end of a reference. */
export type Dragging = { kind: "row"; id: string; from: string } | { kind: "new"; from: string } | { kind: "end"; id: string; was: string };
export interface Drop {
  /** For the drag's label. */
  says: string;
  /** Changes this property … */
  id?: string; edit?: Edit;
  /** … or makes a reference from one type to another. */
  make?: { from: string; to: string };
}

/** What a drop on a node does; null: it does not take this. `named`: a type in the middle of a sentence ("shots", "any file"). */
export function dropOn(d: Dragging, onto: string, defs: readonly Named[], named: (type: string) => string): Drop | null {
  if (onto === ON_NO_TYPE) return null;
  if (d.kind === "new") return { says: `New reference to ${named(onto)}`, make: { from: d.from, to: onto } };
  const def = defs.find((x) => x.id === d.id)?.def;
  if (!def) return null;
  if (d.kind === "row") return onto === ANY_FILE || attachedTo(def, onto) ? null : { says: `Add to ${named(onto)}`, id: d.id, edit: attach(onto) };
  return d.was === onto || def.system || def.targets?.includes(onto) ? null : { says: `Refer to ${named(onto)} instead`, id: d.id, edit: referInstead(d.was, onto) };
}
