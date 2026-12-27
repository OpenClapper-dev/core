/**
 * What a script's breakdown makes (docs/features/script.md, #619): eleven file types with properties only, and the
 * properties the app itself brings for them. Those are entries of the project's catalogue like any other, so columns,
 * filters, lanes and areas read them the same way; `system` in a definition names which one it is, and what the
 * breakdown relies on in it cannot be changed. The Worker makes them with the project's first file that needs them.
 */
import type { ChoiceOption, PropertyDef } from "./properties.ts";

/** What a scene needs, by category; each a file type of its own. */
export const ELEMENT_TYPES = ["character", "extra", "prop", "vehicle", "costume", "makeup", "animal", "sound", "effect", "dressing"] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];
/** Every type a breakdown makes that did not exist before it (sets did). */
export const BREAKDOWN_TYPES = ["scene", ...ELEMENT_TYPES] as const;
export type BreakdownType = (typeof BREAKDOWN_TYPES)[number];
export const isBreakdownType = (t: string): t is BreakdownType => (BREAKDOWN_TYPES as readonly string[]).includes(t);
export const isElementType = (t: unknown): t is ElementType => (ELEMENT_TYPES as readonly unknown[]).includes(t);
/** Their names: one, several. */
export const BREAKDOWN_LABELS: Record<BreakdownType, [string, string]> = {
  scene: ["Scene", "Scenes"], character: ["Character", "Characters"], extra: ["Extra", "Extras"], prop: ["Prop", "Props"], vehicle: ["Vehicle", "Vehicles"], costume: ["Costume", "Costumes"],
  makeup: ["Make-up", "Make-up"], animal: ["Animal", "Animals"], sound: ["Sound", "Sounds"], effect: ["Special effect", "Special effects"], dressing: ["Set dressing", "Set dressing"],
};

/** INT or EXT, as a scene's property holds it; the ids a heading is read to (heading.ts). */
export const SIDES = ["int", "ext", "intext"] as const;
export type Side = (typeof SIDES)[number];
/** The times of day a scene's property holds; the ids a heading is read to. */
export const SCENE_TIMES = ["dawn", "morning", "day", "afternoon", "evening", "dusk", "night", "continuous", "later", "same"] as const;
export type SceneTime = (typeof SCENE_TIMES)[number];

type Def = Omit<PropertyDef, "order" | "system">;
export interface SystemProperty { key: string; name: string; def: Def }
const opt = (id: string, label: string, color: number): ChoiceOption => ({ id, label, color });
const onScene = (def: Omit<Def, "attached" | "section">, section = "Scene"): Def => ({ ...def, section, attached: [{ type: "scene" }] });

/** The key of a scene's property for a category. */
export const elementKey = (t: ElementType) => `scene.${t}`;
/** The properties the app brings, in the order the catalogue shows them. */
export const SYSTEM_PROPERTIES: readonly SystemProperty[] = [
  { key: "scene.number", name: "Scene number", def: onScene({ field: "text" }) },
  { key: "scene.side", name: "INT/EXT", def: onScene({ field: "choice", options: [opt("int", "INT", 6), opt("ext", "EXT", 3), opt("intext", "INT/EXT", 4)] }) },
  { key: "scene.time", name: "Time of day", def: onScene({ field: "choice", options: [
    opt("dawn", "Dawn", 8), opt("morning", "Morning", 2), opt("day", "Day", 2), opt("afternoon", "Afternoon", 1), opt("evening", "Evening", 7), opt("dusk", "Dusk", 7), opt("night", "Night", 6),
    opt("continuous", "Continuous", 0), opt("later", "Later", 0), opt("same", "Same time", 0)] }) },
  { key: "scene.set", name: "Plays in", def: onScene({ field: "reference", targets: ["set"], many: false }) },
  { key: "scene.synopsis", name: "Synopsis", def: onScene({ field: "text" }) },
  { key: "scene.script", name: "Script", def: onScene({ field: "reference", targets: ["script"], many: false }) },
  // Cut from the script and kept in the project: the word a breakdown has for it.
  { key: "scene.omitted", name: "Omitted", def: onScene({ field: "yesno" }) },
  ...ELEMENT_TYPES.map((t): SystemProperty => ({ key: elementKey(t), name: BREAKDOWN_LABELS[t][1], def: onScene({ field: "reference", targets: [t], many: true }, "Breakdown") })),
  { key: "shot.scene", name: "Scene", def: { field: "reference", targets: ["scene"], many: false, section: "Script", attached: [{ type: "shot" }] } },
];
export const systemProperty = (key: unknown): SystemProperty | undefined => SYSTEM_PROPERTIES.find((p) => p.key === key);
/** Whether making a file of this type brings the properties above into its project. */
export const bringsSystem = (type: string): boolean => type === "script" || isBreakdownType(type);

/**
 * Null when a definition is still the app's property it says it is: its field type, what it refers to, its own options and
 * the types it belongs on. Its name, section, place, colours, labels, more options, more types and hiding it are the project's.
 */
export function systemError(body: Record<string, unknown>): string | null {
  const p = systemProperty(body.system);
  if (!p) return "system names a property the app brings";
  const d = body as unknown as PropertyDef, is = p.def;
  if (d.field !== is.field) return "the field type of this property is fixed";
  if (is.field === "reference" && ((d.targets ?? []).join() !== (is.targets ?? []).join() || !!d.many !== !!is.many)) return "what this property refers to is fixed";
  if (d.dependsOn != null) return "this property depends on no other";
  if (is.options?.some((o) => !d.options?.some((x) => x.id === o.id))) return "the app's own options of this property cannot be deleted";
  if (is.attached.some((a) => !d.attached.some((x) => x.type === a.type))) return "this property cannot be removed from the file type it belongs on; it can be hidden there";
  return null;
}
/** The definition of an app's property among a project's, by its key. */
export const systemDef = <D extends { def: PropertyDef }>(defs: readonly D[], key: string): D | undefined => defs.find((d) => d.def.system === key);
/** Whether an option is the app's own: it can be renamed and coloured, not deleted. */
export const isSystemOption = (def: Pick<PropertyDef, "system">, option: string): boolean => !!def.system && !!systemProperty(def.system)?.def.options?.some((o) => o.id === option);
