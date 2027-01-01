// What the board's frames list: the default folders of a new project (#746), one per makeable file type, and a few
// files of a project that has been worked in. Glyphs are the shared table's; the colours are the Studio's (`COLOR` in
// `fileKinds.ts`, which reaches the store and cannot be imported here).
import { TYPE_GLYPHS, type IconName } from "@openclapper/design";

export interface Def { id: string; type: string; name: string; glyph: IconName; color: number; in?: string; says?: string }
const d = (type: string, name: string, color: number, more: Partial<Def> = {}): Def => ({ id: `d-${type}`, type, name, glyph: (TYPE_GLYPHS as Record<string, IconName>)[type] ?? "file", color, ...more });
const SCRIPT = 14;

/** The default folders at the top of a project, in the order the apps have in the launcher. */
export const TOP: Def[] = [
  d("photo", "Photos", 4, { says: "Photos and their collections" }), d("shot", "Shots", 1), d("set", "Sets", 2), d("location", "Locations", 3),
  d("sketch", "Sketches", 7), d("composition", "Compositions", 7), d("template", "Templates", 7), d("board", "Boards", 13),
  d("shotlist", "Shot lists", 11), d("timeline", "Timelines", 6), d("script", "Scripts", SCRIPT),
  { id: "d-breakdown", type: "breakdown", name: "Breakdown", glyph: "files", color: SCRIPT, says: "What a script's breakdown makes" },
];
/** Breakdown › one folder per breakdown type. */
export const BREAKDOWN: Def[] = ([["scene", "Scenes"], ["character", "Characters"], ["extra", "Extras"], ["prop", "Props"], ["vehicle", "Vehicles"], ["costume", "Costumes"], ["makeup", "Make-up"], ["animal", "Animals"], ["sound", "Sounds"], ["effect", "Special effects"], ["dressing", "Set dressing"]] as const)
  .map(([type, name]) => d(type, name, SCRIPT, { in: "d-breakdown" }));
/** An extension brings its own while it is on. */
export const FLOWS: Def = d("flow", "Flows", 11, { says: "With the Flows extension" });
/** The fixed folders there are today. */
export const DESKTOP: Def = { id: "d-desktop", type: "desktop", name: "Desktop", glyph: "desktop", color: 0 };
export const SETTINGS: Def = { id: "d-settings", type: "settings", name: "Settings", glyph: "settings", color: 0 };
export const DEFAULTS: Def[] = [...TOP, FLOWS, ...BREAKDOWN];
export const FIXED: Def[] = [DESKTOP, SETTINGS];
export const defOf = (id: string): Def | undefined => [...DEFAULTS, ...FIXED].find((x) => x.id === id);
/** The default folder a new file of a type starts in. */
export const homeOf = (type: string): Def | undefined => DEFAULTS.find((x) => x.type === (type === "collection" ? "photo" : type));

/** A file of the fake project: `kind` "folder" is a folder the person made. */
export interface Item { id: string; name: string; type: string; in: string | null; meta?: string }
const f = (id: string, name: string, type: string, inside: string | null = null, meta?: string): Item => ({ id, name, type, in: inside, meta });
/** What a person has made after a few days: two folders of their own, files in the default folders, two that were moved out. */
export const WORKED: Item[] = [
  f("o-scout", "Scouting, May", "folder"), f("o-day1", "Day 1", "folder"), f("o-refs", "References", "folder", "d-photo"),
  f("s1", "12A · Courtyard, wide", "shot", "d-shot", "3 photos"), f("s2", "13 · The gate closes", "shot", "d-shot", "1 photo"), f("s3", "14 · Harbour, night", "shot", "o-day1", "No photo yet"),
  f("p1", "Gate, backlit", "photo", "d-photo", "4080 × 3072"), f("p2", "Quay wall", "photo", "d-photo", "4080 × 3072"), f("p3", "Crane", "photo", "o-scout", "4080 × 3072"),
  f("l1", "Old harbour", "location", "d-location", "2 sets"), f("k1", "Floor plan", "sketch", "d-sketch"), f("t1", "First cut", "timeline", "d-timeline", "2:40"),
  f("n1", "Ruinenlust, draft 3", "script", "d-script", "38 scenes"), f("c1", "Mara", "character", "d-character", "12 scenes"), f("c2", "The harbour master", "character", "d-character", "3 scenes"),
];
export const TYPE_NAMES: Record<string, string> = { folder: "Folder", shot: "Shot", photo: "Photo", location: "Location", sketch: "Sketch", timeline: "Timeline", script: "Script", character: "Character", shotlist: "Shot list", board: "Board", set: "Set" };
