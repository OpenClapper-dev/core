// The menus of the graph: everything a drag does is in them too, and what the form does to a property on this type.
import type { MenuEntry } from "@openclapper/design";
import { ANY_FILE, attachedTo, FIELD_TYPES, ON_NO_TYPE, systemProperty, type FieldType, type Named } from "@openclapper/model";
import { kindOf } from "../../../fileKinds";
import { PROPERTY_TYPES } from "../../../props";
import { keyFor, keyLabel } from "../../../shortcuts";
import { FIELD_ICON, fieldLabel } from "../parts";
import type { NodeAt } from "./layout";
import { attach, detach, flipHidden, refer, type Edit } from "./rules";

/** A node's name, and the same in the middle of a sentence. */
export const nameOf = (type: string): string => (type === ANY_FILE ? "Any file" : type === ON_NO_TYPE ? "On no file type" : kindOf(type).plural);
export const inWords = (type: string): string => nameOf(type).toLowerCase();

export interface MenuActs {
  save: (id: string, fn: Edit) => void;
  rename: () => void;
  remove: (id: string) => void;
  /** Its place among these, as listed; `to` is an index of them. */
  reorder: (shown: readonly string[], from: number, to: number) => void;
}

/** A row's menu. `shown`: the rows it is one of, in their order. */
export function rowMenu(d: Named, type: string, shown: readonly string[], act: MenuActs): MenuEntry[] {
  const own = systemProperty(d.def.system), none = type === ON_NO_TYPE, at = shown.indexOf(d.id), targets = d.def.targets ?? [], on = inWords(type);
  const free = PROPERTY_TYPES.filter((t) => !attachedTo(d.def, t));
  return [
    { id: "rename", label: "Rename", icon: "edit", kbd: keyFor("properties", "rename"), run: act.rename },
    ...(none ? [] : [hideEntry(d, type, act)]),
    { separator: true },
    { id: "add", label: "Add to", icon: "plus", disabled: !free.length, items: free.map((t) => ({ id: `add-${t}`, label: nameOf(t), run: () => act.save(d.id, attach(t)) })) },
    ...(d.def.field === "reference" ? [{ id: "refer", label: "Refers to", icon: "link" as const, disabled: !!own, items: [
      { id: "refer-any", label: nameOf(ANY_FILE), checked: !targets.length, radio: true, run: () => act.save(d.id, refer(ANY_FILE, true)) }, { separator: true as const },
      ...PROPERTY_TYPES.map((t) => ({ id: `refer-${t}`, label: nameOf(t), checked: targets.includes(t), run: () => act.save(d.id, refer(t, !targets.includes(t))) })),
    ] }] : []),
    ...(none ? [] : [
      { separator: true as const },
      { id: "up", label: "Move up", icon: "arrow-up" as const, kbd: keyLabel("Alt+ArrowUp"), disabled: at <= 0, run: () => act.reorder(shown, at, at - 1) },
      { id: "down", label: "Move down", icon: "arrow-down" as const, kbd: keyLabel("Alt+ArrowDown"), disabled: at < 0 || at >= shown.length - 1, run: () => act.reorder(shown, at, at + 1) },
    ]),
    { separator: true },
    ...(none ? [] : [{ id: "off", label: `Remove from ${on}`, icon: "minus" as const, disabled: !!own?.def.attached.some((a) => a.type === type), run: () => act.save(d.id, detach(type)) }]),
    { id: "delete", label: "Delete", icon: "trash", kbd: keyFor("properties", "remove"), danger: true, disabled: !!own, run: () => act.remove(d.id) },
  ];
}
function hideEntry(d: Named, type: string, act: MenuActs): MenuEntry {
  const hidden = d.def.attached.find((a) => a.type === type)?.hidden;
  return { id: "hide", label: `${hidden ? "Show" : "Hide"} on ${inWords(type)}`, icon: hidden ? "eye" : "eye-off", run: () => act.save(d.id, flipHidden(type)) };
}

/** The field types a new property can have; its menu stands under the + of a node's head too. */
export const newMenu = (add: (field: FieldType) => void): MenuEntry[] => FIELD_TYPES.map((f) => ({ id: `new-${f}`, label: fieldLabel(f), icon: FIELD_ICON[f], run: () => add(f) }));
/** The menu of a file type. */
export const nodeMenu = (n: Pick<NodeAt, "folded" | "rows" | "more">, add: (field: FieldType, to?: string) => void, fold: () => void): MenuEntry[] => [
  { id: "new", label: "New property", icon: "plus", items: newMenu(add) },
  { id: "ref", label: "New reference to", icon: "link", items: [...PROPERTY_TYPES, ANY_FILE].map((t) => ({ id: `ref-${t}`, label: nameOf(t), run: () => add("reference", t) })) },
  { separator: true },
  { id: "fold", label: "Only its references", checked: n.folded, disabled: !n.rows.length && !n.more, run: fold },
];
