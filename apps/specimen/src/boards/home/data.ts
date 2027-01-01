// What the Home board (#748) draws from: the apps and file types with the place they live in, as decided on
// 2027-01-01, a fake account with its workspace, people and projects, and the files of its home. Colours and glyphs
// are the Studio's registry's (`apps/registry.ts`, which reaches the store and cannot be imported here).
import { TYPE_GLYPHS, type IconName } from "@openclapper/design";
import type { Def } from "../folders-tasks/data";

/** Where one is: the account's Home, or a project. */
export type Place = "home" | "project";
/** Where an app or a file type lives. */
export type Where = "home" | "both" | "project";

export interface AppInfo {
  id: string; name: string; glyph: IconName; color: number; where: Where;
  /** What differs between the places, or what it needs. */
  says?: string;
  /** Only for an account with the grant "Flows and hardware". */
  grant?: boolean;
  /** A project offers it too, under "From your Home": its files are the account's. */
  fromHome?: boolean;
  /** Not built yet: named by the decision. */
  later?: boolean;
}
const G = TYPE_GLYPHS;
export const APPS: AppInfo[] = [
  { id: "files", name: "Files", glyph: G.folder, color: 5, where: "both", says: "Shows the place one is in, and Media with it" },
  { id: "photo", name: "Photo", glyph: G.photo, color: 4, where: "both" },
  { id: "shot", name: "Shot", glyph: G.shot, color: 1, where: "project" },
  { id: "set", name: "Set", glyph: G.set, color: 2, where: "project" },
  { id: "location", name: "Location", glyph: G.location, color: 3, where: "project" },
  { id: "sketch", name: "Sketch", glyph: G.sketch, color: 7, where: "both" },
  { id: "composition", name: "Compositions", glyph: G.composition, color: 7, where: "both" },
  { id: "board", name: "Board", glyph: G.board, color: 13, where: "both" },
  { id: "script", name: "Script", glyph: G.script, color: 14, where: "both", says: "At home: writing only, no breakdown" },
  { id: "shotlist", name: "Shot list", glyph: G.shotlist, color: 11, where: "project" },
  { id: "timeline", name: "Timeline", glyph: G.timeline, color: 6, where: "project" },
  { id: "presets", name: "Optics presets", glyph: G.preset, color: 8, where: "both", says: "Yours at home, the project's in a project" },
  { id: "layouts", name: "Camera layouts", glyph: G.layout, color: 10, where: "home", fromHome: true },
  { id: "devices", name: "Devices", glyph: G.device, color: 9, where: "home", fromHome: true, says: "Lights and cameras only with the grant" },
  { id: "remotes", name: "Remotes", glyph: G.remote, color: 9, where: "home", fromHome: true, grant: true },
  { id: "flows", name: "Flows", glyph: G.flow, color: 11, where: "project", grant: true, says: "An extension of the project" },
  { id: "bin", name: "Recycle bin", glyph: "trash", color: 12, where: "both" },
  { id: "settings", name: "Settings", glyph: G.settings, color: 0, where: "both", says: "Yours at home, the project's in a project" },
  { id: "team", name: "Team", glyph: "users", color: 3, where: "project", later: true, says: "#743" },
  { id: "chat", name: "Chat", glyph: "comment", color: 2, where: "both", later: true },
  { id: "meetings", name: "Meetings", glyph: "video", color: 6, where: "both", later: true },
  { id: "tasks", name: "Tasks", glyph: "check", color: 1, where: "both", later: true },
];
export const app = (id: string): AppInfo => APPS.find((a) => a.id === id)!;

export interface TypeInfo { type: string; name: string; glyph: IconName; color: number; where: Where; today: Where; grant?: boolean; says?: string }
const t = (type: string, name: string, color: number, where: Where, today: Where, more: Partial<TypeInfo> = {}): TypeInfo => ({ type, name, glyph: (G as Record<string, IconName>)[type] ?? "file", color, where, today, ...more });
/** Every file type with its place: as decided, and as `roots` has it today (`packages/model/src/types.ts`). */
export const TYPES: TypeInfo[] = [
  t("device", "Device", 9, "home", "home"), t("layout", "Camera layout", 10, "home", "home"), t("remote", "Remote", 9, "home", "home", { grant: true }),
  t("preferences", "Preferences", 0, "home", "home", { says: "Not listed" }),
  t("folder", "Folder", 5, "both", "both"), t("settings", "Settings page", 0, "both", "both"), t("shortcut", "Shortcut", 0, "both", "project"),
  t("photo", "Photo", 4, "both", "project"), t("collection", "Collection", 4, "both", "project"), t("sketch", "Sketch", 7, "both", "project"),
  t("composition", "Composition", 7, "both", "project"), t("template", "Template", 7, "both", "project"), t("board", "Board", 13, "both", "project"),
  t("script", "Script", 14, "both", "project"), t("preset", "Optics preset", 8, "both", "project"), t("filter", "Filter", 5, "both", "project"),
  t("shot", "Shot", 1, "project", "project"), t("progression", "Progression", 1, "project", "project"), t("set", "Set", 2, "project", "project"),
  t("location", "Location", 3, "project", "project"), t("shotlist", "Shot list", 11, "project", "project"), t("timeline", "Timeline", 6, "project", "project"),
  t("scene", "Scene and the breakdown's types", 14, "project", "project"), t("property", "Property", 0, "project", "project"), t("naming", "Naming pattern", 0, "project", "project"),
  t("flow", "Flow", 11, "project", "project", { grant: true }),
];

/** The account the board is seen as, and the people around it. */
export const ME = { name: "Ida Marek", email: "ida@nordlicht.example" };
export const WORKSPACE = "Nordlicht Film";
export type Role = "viewer" | "editor" | "admin" | "owner";
export const ROLE: Record<Role, string> = { owner: "Owner", admin: "Admin", editor: "Editor", viewer: "Viewer" };
export const ROLE_SAYS: Record<Exclude<Role, "owner">, string> = { viewer: "Viewer · looks only", editor: "Editor · changes content", admin: "Admin · also manages members" };
export interface Person {
  id: string; name: string; email: string;
  /** In the workspace: the role everywhere, unless a project says otherwise. Absent: not in the workspace. */
  ws?: Role;
  /** In the project "Ruinenlust": another role, or none at all. Absent: as in the workspace. */
  here?: Role | "none";
  /** How many of the workspace's five projects they reach. */
  reach: number;
}
export const PEOPLE: Person[] = [
  { id: "ida", name: ME.name, email: ME.email, ws: "owner", reach: 5 },
  { id: "anna", name: "Anna Keller", email: "anna@nordlicht.example", ws: "admin", reach: 5 },
  { id: "jonas", name: "Jonas Brandt", email: "jonas@nordlicht.example", ws: "editor", reach: 5 },
  { id: "mira", name: "Mira Sol", email: "mira@nordlicht.example", ws: "editor", here: "viewer", reach: 5 },
  { id: "tom", name: "Tom Weiss", email: "tom@nordlicht.example", ws: "viewer", here: "editor", reach: 5 },
  { id: "lena", name: "Lena Ortiz", email: "lena@nordlicht.example", ws: "editor", here: "none", reach: 2 },
  { id: "priya", name: "Priya Nair", email: "priya@lichtwerk.example", here: "editor", reach: 1 },
];
export interface Proj { id: string; name: string; ws: string; files: number }
export const PROJECTS: Proj[] = [
  { id: "ruin", name: "Ruinenlust", ws: WORKSPACE, files: 412 }, { id: "zug", name: "Nachtzug", ws: WORKSPACE, files: 96 },
  { id: "hafen", name: "Hafenstück", ws: WORKSPACE, files: 1260 }, { id: "solis", name: "Werbefilm Solis", ws: WORKSPACE, files: 58 },
  { id: "ebbe", name: "Kurzfilm Ebbe", ws: WORKSPACE, files: 23 },
];
/** The two of five that Lena Ortiz reaches. */
export const LENAS = ["zug", "solis"];

const d = (type: string, name: string, color: number, glyph?: IconName): Def => ({ id: `h-${type}`, type, name, glyph: glyph ?? (G as Record<string, IconName>)[type] ?? "file", color });
/** The default folders of a Home: one per file type one can make there (#746 for a project; the same rule at home). */
export const HOME_TOP: Def[] = [d("photo", "Photos", 4), d("sketch", "Sketches", 7), d("composition", "Compositions", 7), d("template", "Templates", 7), d("board", "Boards", 13), d("script", "Scripts", 14), d("preset", "Optics presets", 8), d("layout", "Camera layouts", 10)];
export const HOME_REMOTES: Def = d("remote", "Remotes", 9);
export const HOME_FIXED: Def[] = [{ id: "h-desktop", type: "desktop", name: "Desktop", glyph: "desktop", color: 0 }, { id: "h-settings", type: "settings", name: "Settings", glyph: "settings", color: 0 }];
export interface HomeFile { id: string; name: string; type: string; in: string | null; meta?: string }
const f = (id: string, name: string, type: string, inside: string | null, meta?: string): HomeFile => ({ id, name, type, in: inside, meta });
export const HOME_FILES: HomeFile[] = [
  f("o-ideas", "Ideas", "folder", null), f("o-looks", "Looks I keep", "folder", null),
  f("sc1", "Harbour, draft 2", "script", "h-script", "41 pages"), f("sc2", "Ebbe, treatment", "script", "h-script", "6 pages"), f("sc3", "Untitled road film", "script", "h-script", "2 pages"),
  f("b1", "Mood: fog and sodium light", "board", "h-board", "14 files"), f("b2", "Birthday film", "board", "h-board", "5 files"),
  f("k1", "Rig idea", "sketch", "h-sketch"), f("p1", "Pier at dusk", "photo", "h-photo", "4080 × 3072"), f("p2", "Sodium lamp", "photo", "h-photo", "4080 × 3072"),
  f("op1", "Alexa 35 · Signature Primes", "preset", "h-preset", "Super 35 · 6 primes"), f("op2", "FX3 · 24–70", "preset", "h-preset", "Full frame · zoom"),
  f("ly1", "Scouting, one hand", "layout", "h-layout"), f("ly2", "Focus puller", "layout", "h-layout"),
  f("r1", "Camera, exposure", "remote", "h-remote", "1 camera"), f("r2", "Key and fill", "remote", "h-remote", "2 lights"),
];
export const FILE_LOOK: Record<string, [IconName, number, string]> = {
  script: [G.script, 14, "Script"], board: [G.board, 13, "Board"], sketch: [G.sketch, 7, "Sketch"], photo: [G.photo, 4, "Photo"], preset: [G.preset, 8, "Optics preset"],
  layout: [G.layout, 10, "Camera layout"], remote: [G.remote, 9, "Remote"], shot: [G.shot, 1, "Shot"], location: [G.location, 3, "Location"], timeline: [G.timeline, 6, "Timeline"],
  character: [G.character, 14, "Character"], flow: [G.flow, 11, "Flow"], composition: [G.composition, 7, "Composition"],
};
