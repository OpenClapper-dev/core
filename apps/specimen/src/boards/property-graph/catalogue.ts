// The catalogue the graph board shows: the seed "Ruinenlust"'s properties with a few more of every kind, and the app's
// own properties as the model defines them (`SYSTEM_PROPERTIES`). Typed against `@openclapper/model`, so a change of a
// definition's shape breaks the typecheck here. Nothing is saved.
import { typeGlyph, type IconName } from "@openclapper/design";
import { BREAKDOWN_TYPES, FIELD_LABELS, fileType, SYSTEM_PROPERTIES, type FieldType, type PropertyDef } from "@openclapper/model";

export interface Def { id: string; name: string; def: PropertyDef }

/** As `PROPERTY_TYPES` of the Studio's `props.ts`, which reaches the store: the file types a property can be on, in the catalogue's order. */
export const TYPES: string[] = ["shot", "photo", "collection", "sketch", "board", "set", "location", "timeline", "script", ...BREAKDOWN_TYPES, "folder"];
/** Stands for "any file" where a reference names no type. */
export const ANY = "*";

/** As `fileKinds.ts`' colours, which cannot be imported without the store. */
const COLOR: Record<string, number> = { folder: 5, photo: 4, collection: 4, shot: 1, sketch: 7, board: 13, set: 2, location: 3, timeline: 6, script: 14 };
for (const t of BREAKDOWN_TYPES) COLOR[t] = 14;
export interface Kind { label: string; plural: string; glyph: IconName; color: number }
export function kindOf(type: string): Kind {
  if (type === ANY) return { label: "Any file", plural: "Any file", glyph: "files", color: 0 };
  const t = fileType(type);
  return { label: t?.label ?? type, plural: t?.plural ?? type, glyph: typeGlyph(type), color: COLOR[type] ?? 0 };
}

/** As `FIELD_ICON` of the Studio's `apps/project/parts.tsx`. */
export const FIELD_ICON: Record<FieldType, IconName> = { text: "note", long: "notes", number: "ruler", yesno: "check", choice: "tag", multi: "tag", date: "calendar", reference: "link", position: "pin", light: "sun", composed: "stencil" };
export const fieldLabel = (f: FieldType) => FIELD_LABELS[f];
/** What the list says after a property's name. */
export function typeText(d: PropertyDef): string {
  return `${fieldLabel(d.field)}${d.field === "reference" ? ` → ${d.targets?.length ? d.targets.map((t) => kindOf(t).plural).join(", ") : "any file"}` : ""}${d.options ? ` · ${d.options.length}` : ""}${d.dependsOn ? " · depends" : ""}`;
}

const on = (...types: string[]) => types.map((type) => ({ type }));
const opt = (id: string, label: string, color: number, short?: string) => ({ id, label, color, ...(short ? { short } : {}) });
const sys = (key: string) => `sys:${key}`;

/** The app's own properties, made with the project's first script. */
const OWN: Def[] = SYSTEM_PROPERTIES.map((p, i) => ({ id: sys(p.key), name: p.name, def: { ...p.def, system: p.key, order: 100 + i } }));

const PROJECT: Def[] = [
  { id: "set", name: "Set", def: { field: "reference", targets: ["set"], many: false, section: "Places", attached: on("shot", "photo"), order: 0 } },
  { id: "locations", name: "Locations", def: { field: "reference", targets: ["location"], many: true, section: "Places", attached: on("set"), order: 1 } },
  { id: "position", name: "Position", def: { field: "position", section: "Places", attached: on("location"), order: 2 } },
  { id: "access", name: "Access", def: { field: "text", section: "Places", attached: on("location"), order: 3 } },
  { id: "power", name: "Power on site", def: { field: "yesno", section: "Places", attached: on("location"), order: 4 } },
  { id: "permit", name: "Permit until", def: { field: "date", section: "Places", attached: on("location"), order: 5 } },
  { id: "shot-no", name: "Shot no.", def: { field: "text", attached: on("shot"), order: 6 } },
  { id: "id", name: "ID", def: { field: "composed", pattern: [{ property: sys("shot.scene"), of: sys("scene.number") }, ".", { property: "shot-no" }], unique: true, attached: on("shot"), order: 7 } },
  { id: "light", name: "Light", def: { field: "light", attached: on("shot"), order: 8 } },
  { id: "size", name: "Shot size", def: { field: "choice", section: "Camera", options: [opt("wide", "Wide", 1, "WS"), opt("medium", "Medium", 2, "MS"), opt("close", "Close-up", 3, "CU"), opt("detail", "Detail", 4, "ECU")], attached: on("shot"), order: 9 } },
  { id: "lens-set", name: "Lens set", def: { field: "choice", section: "Camera", options: [opt("zoom", "Sigma 18–35", 5), opt("primes", "Primes", 6)], attached: on("shot"), order: 10 } },
  { id: "lens", name: "Lens", def: { field: "choice", section: "Camera", options: [opt("18", "18 mm", 0), opt("24", "24 mm", 0), opt("35", "35 mm", 0), opt("50", "50 mm", 0), opt("85", "85 mm", 0)], dependsOn: { property: "lens-set", map: { zoom: ["18", "24", "35"], primes: ["24", "35", "50", "85"] } }, attached: on("shot"), order: 11 } },
  { id: "status", name: "Status", def: { field: "choice", options: [opt("idea", "Idea", 0), opt("approved", "Approved", 3), opt("archived", "Archived", 1)], attached: [{ type: "shot" }, { type: "photo" }, { type: "sketch", hidden: true }], order: 12 } },
  { id: "notes", name: "Notes", def: { field: "long", attached: on("shot", "set", "location"), order: 13 } },
];

/** The project "Ruinenlust" once it has a script: its own properties and the app's. */
export const CATALOGUE: Def[] = [...PROJECT, ...OWN];

/** More of the same, for the frames that ask how a reference to several types, to any type and to its own type is drawn. */
export const SPECIAL: Def[] = [
  { id: "follows", name: "Follows", def: { field: "reference", targets: ["shot"], many: false, attached: on("shot"), order: 0 } },
  { id: "set", name: "Set", def: { field: "reference", targets: ["set"], many: false, attached: on("shot"), order: 1 } },
  { id: "plays-at", name: "Plays at", def: { field: "reference", targets: ["set", "location"], many: false, attached: on("shot"), order: 2 } },
  { id: "see-also", name: "See also", def: { field: "reference", targets: [], many: true, attached: on("shot"), order: 3 } },
  { id: "shot-no", name: "Shot no.", def: { field: "text", attached: on("shot"), order: 4 } },
  { id: "locations", name: "Locations", def: { field: "reference", targets: ["location"], many: true, attached: on("set"), order: 5 } },
  { id: "notes", name: "Notes", def: { field: "long", attached: on("set", "location"), order: 6 } },
  { id: "position", name: "Position", def: { field: "position", attached: on("location"), order: 7 } },
];

/** A few shots' worth of rows, for the frames about a node's look and the two lighter edges. */
export const SMALL: Def[] = CATALOGUE.filter((d) => ["set", "shot-no", "id", "light", "size", "lens-set", "lens", "status", "notes", "locations", "position", sys("shot.scene"), sys("scene.number"), sys("scene.side"), sys("scene.set")].includes(d.id));

const more = (id: string, name: string, field: FieldType, section: string, types: string[], extra: Partial<PropertyDef> = {}): Def => ({ id, name, def: { field, section, attached: on(...types), order: 50, ...(field === "choice" || field === "multi" ? { options: [opt("a", "A", 1), opt("b", "B", 2)] } : {}), ...extra } });
/** A catalogue that has grown: every department added its own. */
export const LARGE: Def[] = [
  ...CATALOGUE,
  more("rig", "Rig", "choice", "Camera", ["shot"]), more("movement", "Movement", "multi", "Camera", ["shot"]), more("fps", "Frame rate", "number", "Camera", ["shot"], { unit: "fps" }), more("filter", "Filtration", "text", "Camera", ["shot"]),
  more("key", "Key light", "choice", "Lighting", ["shot"]), more("gel", "Gels", "multi", "Lighting", ["shot"]), more("haze", "Haze", "yesno", "Lighting", ["shot", "set"]), more("rigging", "Rigging time", "number", "Lighting", ["set"], { unit: "min" }),
  more("moodboard", "Mood board", "reference", "Art", ["set"], { targets: ["board"], many: false }), more("palette", "Palette", "multi", "Art", ["set", "board"]), more("built", "Built", "yesno", "Art", ["set"]),
  more("owner", "Owner", "text", "Production", ["location"]), more("fee", "Fee", "number", "Production", ["location"], { unit: "€" }), more("parking", "Parking", "long", "Production", ["location"]), more("contact", "Contact", "text", "Production", ["location"]),
  more("played-by", "Played by", "text", "Production", ["character"]), more("wears", "Wears", "reference", "Art", ["character"], { targets: ["costume"], many: true }), more("fitting", "Fitting", "date", "Production", ["costume"]),
  more("rental", "Rental", "text", "Production", ["prop", "vehicle"]), more("returned", "Returned", "yesno", "Production", ["prop", "vehicle", "costume"]),
  more("reference-of", "Reference for", "reference", "Art", ["photo"], { targets: ["set", "costume", "prop"], many: true }), more("selected", "Selected", "yesno", "Art", ["photo"]),
];

export const sectionsOf = (defs: readonly Def[]): string[] => [...new Set(defs.map((d) => d.def.section).filter((s): s is string => !!s))];
export const byOrder = (defs: readonly Def[]): Def[] => [...defs].sort((a, b) => a.def.order - b.def.order);
export const isOn = (d: Def, type: string) => d.def.attached.some((a) => a.type === type);
/** The file types a system property belongs on, which it cannot be taken off. */
export const homeOf = (d: Def): string[] => (d.def.system ? SYSTEM_PROPERTIES.find((p) => p.key === d.def.system)?.def.attached.map((a) => a.type) ?? [] : []);
