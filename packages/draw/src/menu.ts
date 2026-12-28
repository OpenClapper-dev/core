// The right-click menu of the drawing module (#583): its entries for what is selected. Pure; the surface shows them in
// its own menu host. What the keys do is decided by the same `can`, so an entry that is off has no key that works.
import type { MenuItemData } from "@openclapper/design";
import { lockOf } from "./locks.ts";
import { canReorder, type Order } from "./stack.ts";
import type { Obj } from "./units.ts";

/** An entry of the menu, or a line between two. */
export type DrawMenuEntry = (Extract<MenuItemData, { id: string }> & { run: () => void }) | { separator: true };
/** What the menu does and has a key for. */
export type MenuKey = Order | "duplicate" | "group" | "ungroup" | "remove";
/** What the menu does. */
export type MenuAction = MenuKey | "lock" | "unlock" | "hide" | "show";

/** The selected objects a command may change: not the locked ones, nor the members of a locked group. */
export const freeOf = (objs: readonly Obj[], ids: readonly string[]) => objs.filter((o) => ids.includes(o.id) && !lockOf(objs, o));

/** An object that stands once on its surface and by itself (a composition with lights on a flow's stage): there is no copy of it, and it goes into no group. */
export type Once = (o: Obj) => boolean;
/** Whether a command would change something. */
export function can(objs: readonly Obj[], ids: readonly string[], what: MenuKey, once?: Once): boolean {
  const free = freeOf(objs, ids);
  if (once && (what === "duplicate" || what === "group") && objs.some((o) => once(o) && free.some((f) => f.id === o.id || f.id === o.group))) return false;
  // A copy of a group's member would leave the group: the group is copied, or the member taken out first.
  if (what === "duplicate") return free.length > 0 && !free.some((o) => o.group && !free.some((g) => g.id === o.group));
  if (what === "group") return free.filter((o) => !o.group && o.kind !== "group").length > 1;
  if (what === "ungroup") return free.some((o) => o.kind === "group");
  if (what === "remove") return free.length > 0;
  return canReorder(objs, free.map((o) => o.id), what);
}

const ORDERS: readonly (readonly [Order, string])[] = [["front", "Bring to front"], ["forward", "Bring forward"], ["backward", "Send backward"], ["back", "Send to back"]];
/** The names of the order's four steps, for a button too. */
export const orderLabel = (how: Order) => ORDERS.find(([o]) => o === how)![1];

/** The entries for the selection: for locked objects only the way out. `keys`: what the key of a command is called. `tracks`: each object is a clip on a track (`DrawSurface`): no groups, and locking and hiding are the track's. */
export function menuFor(objs: readonly Obj[], ids: readonly string[], keys: (what: MenuKey) => string, run: (what: MenuAction) => void, tracks = false, once?: Once): DrawMenuEntry[] {
  const free = freeOf(objs, ids), held = objs.filter((o) => ids.includes(o.id) && lockOf(objs, o));
  const entry = (id: MenuAction, label: string, more: Partial<Extract<MenuItemData, { id: string }>> = {}): DrawMenuEntry => ({ id, label, ...more, run: () => run(id) });
  if (!free.length) return held.length ? [entry("unlock", tracks ? "Unlock the track" : held.every((o) => lockOf(objs, o) !== o.id) ? "Unlock the group" : "Unlock", { icon: "unlock" })] : [];
  const command = (id: MenuKey, label: string, more: Partial<Extract<MenuItemData, { id: string }>> = {}) => entry(id, label, { kbd: keys(id), disabled: !can(objs, ids, id, once), ...more });
  const hidden = free.every((o) => !o.visible);
  return [
    ...ORDERS.map(([how, label]) => command(how, label)),
    { separator: true },
    command("duplicate", "Duplicate", { icon: "copy" }),
    ...(tracks ? [] : [
      free.length === 1 && free[0].kind === "group" ? command("ungroup", "Ungroup", { icon: "group" }) : command("group", "Group", { icon: "group" }),
      entry("lock", "Lock", { icon: "lock" }),
      hidden ? entry("show", "Show", { icon: "eye" }) : entry("hide", "Hide", { icon: "eye-off" }),
    ]),
    { separator: true },
    command("remove", "Delete", { icon: "trash", danger: true }),
  ];
}
