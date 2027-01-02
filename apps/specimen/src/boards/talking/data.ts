// What the board "talking" (#744) draws from: the accounts of a fake project, a few of its files as a text refers to
// them, its conversations and the threads on one shot. Nothing here is the model yet: the board is there to decide on it.
import type { IconName } from "@openclapper/design";

export const PROJECT = "Harbour film", WORKSPACE = "Nordlicht Film", OTHER_PROJECT = "Ruinenlust";
export const TODAY = "2 Jan 2027";

/** What somebody may do in the project: `none` is a member of the workspace who does not reach this project. */
export type Role = "admin" | "editor" | "viewer" | "none";
export interface Account { id: string; name: string; job: string; role: Role; hue: number; /** Left the project, or was removed from it. */ left?: boolean }
export const ACCOUNTS: Account[] = [
  { id: "ida", name: "Ida Marek", job: "Director", role: "admin", hue: 28 },
  { id: "anna", name: "Anna Keller", job: "Line Producer", role: "admin", hue: 200 },
  { id: "tom", name: "Tom Weiss", job: "1st Assistant Director", role: "editor", hue: 95 },
  { id: "jonas", name: "Jonas Brandt", job: "Director of Photography", role: "editor", hue: 260 },
  { id: "lena", name: "Lena Ortiz", job: "Location Manager", role: "editor", hue: 150 },
  { id: "mira", name: "Mira Sol", job: "1st Assistant Camera", role: "editor", hue: 330 },
  { id: "priya", name: "Priya Nair", job: "Gaffer", role: "viewer", hue: 12 },
  { id: "emre", name: "Emre Demir", job: "Key Grip", role: "editor", hue: 230, left: true },
  { id: "clara", name: "Clara Nowak", job: "Costume Designer", role: "none", hue: 180 },
  { id: "yusuf", name: "Yusuf Kaya", job: "Prop Master", role: "none", hue: 60 },
];
export const account = (id: string): Account => ACCOUNTS.find((a) => a.id === id)!;
/** Who looks at the frames, unless a frame says otherwise. */
export const ME = "ida";
export const first = (id: string) => account(id).name.split(" ")[0];

/** A stand-in for a person's picture: a head and shoulders on a ground of their hue. */
export function portrait(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="hsl(${hue} 32% 34%)"/><circle cx="60" cy="48" r="21" fill="hsl(${hue} 38% 74%)"/><path d="M18 120c2-27 19-40 42-40s40 13 42 40z" fill="hsl(${hue} 30% 20%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
/** A stand-in for a photo: water, a pier and a lamp at the hour its hue says. */
export function picture(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 45% 22%)"/><stop offset=".55" stop-color="hsl(${hue + 30} 55% 48%)"/><stop offset="1" stop-color="hsl(${hue} 40% 14%)"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><path d="M0 78h160v42H0z" fill="hsl(${hue} 42% 12%)" opacity=".8"/><path d="M20 84h96v5H20zM30 89v31M60 89v31M90 89v31" stroke="hsl(${hue} 20% 6%)" stroke-width="4" fill="hsl(${hue} 20% 6%)"/><path d="M112 84V40" stroke="hsl(${hue} 20% 6%)" stroke-width="3"/><circle cx="112" cy="38" r="6" fill="hsl(48 95% 78%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * A file as a text refers to it. `state`: what its type shows beside the label (a shot's ID, how far a shot list is);
 * `hue`: it has a picture; `facts`: its main properties, as the hover card lists them; `was`: the label it had when the
 * text was written; `gone`: in the recycle bin, or deleted for good; `hidden`: the reader may not open it.
 */
export interface Thing {
  id: string; type: string; label: string; own?: string; state?: string; hue?: number; where: string;
  facts?: [string, string][]; was?: string; gone?: "bin" | "forever"; hidden?: boolean; threads?: number; unread?: boolean;
}
export const THINGS: Thing[] = [
  { id: "s12a", type: "shot", label: "Arrival at the pier", state: "12A", hue: 215, where: "Shots", facts: [["Scene", "12 · EXT. PIER – NIGHT"], ["Set", "Night pier"], ["Light", "Night · artificial"], ["Review", "To shoot"]], threads: 3, unread: true },
  { id: "s12b", type: "shot", label: "Jakob at the gate", state: "12B", hue: 250, where: "Shots", facts: [["Scene", "12 · EXT. PIER – NIGHT"], ["Set", "Night pier"], ["Light", "Night · artificial"], ["Review", "To shoot"]], threads: 1 },
  { id: "s14", type: "shot", label: "Elsa finds the key", state: "14", hue: 30, where: "Shots", facts: [["Scene", "14 · INT. CHAPEL – DAY"], ["Set", "Chapel"], ["Light", "Day"], ["Review", "Approved"]] },
  { id: "lamp", type: "photo", label: "Pier, lamp", hue: 215, where: "Photos › Pier at night", facts: [["Taken", "10 Nov 2026, 21:06"], ["Lens", "1× · 24 mm"], ["By", "Lena Ortiz"]], threads: 2 },
  { id: "wide", type: "photo", label: "Pier, wide", hue: 200, where: "Photos › Pier at night", facts: [["Taken", "10 Nov 2026, 21:04"], ["Lens", "0.5× · 13 mm"], ["By", "Lena Ortiz"]] },
  { id: "ramp", type: "photo", label: "Ferry ramp", hue: 180, where: "Photos › Pier at night", gone: "bin", facts: [["Deleted", "28 Dec 2026 by Anna Keller"], ["Kept until", "27 Jan 2027"]] },
  { id: "plan", type: "sketch", label: "Lighting plan, pier", hue: 48, where: "Sketches", facts: [["On", "Paper, 16:9"], ["Changed", "30 Dec 2026 by Jonas Brandt"]], threads: 4, unread: true },
  { id: "pier4", type: "location", label: "Old harbour, pier 4", hue: 190, where: "Locations", facts: [["Address", "Hafenstraße 4, Hamburg"], ["Sets", "Night pier, Ferry ramp"], ["Permit", "Asked for"]], threads: 1 },
  { id: "shed", type: "location", label: "Old harbour, pier 4, east side behind the customs shed, upper level with the crane", where: "Locations", facts: [["Address", "Hafenstraße 4, Hamburg"]] },
  { id: "mara", type: "person", label: "Mara Lindqvist", state: "ELSA", hue: 350, where: "Team", facts: [["Group", "Cast"], ["Position", "Lead"], ["Plays", "ELSA"]] },
  { id: "look", type: "board", label: "Night look", hue: 280, where: "Boards", facts: [["Placed files", "23"], ["Areas", "3"]], threads: 6 },
  { id: "recce", type: "folder", label: "Recce 10 Nov", where: "Photos", facts: [["Files", "41"], ["Changed", "10 Nov 2026"]] },
  { id: "day2", type: "shotlist", label: "Day 2 · 18 Mar", where: "Shot lists", facts: [["Shots", "12"], ["Plan", "14:00 to 23:30"]] },
  { id: "sc14", type: "scene", label: "INT. CHAPEL – DAY", state: "14", where: "Breakdown › Scenes", facts: [["Characters", "ELSA"], ["Props", "Key, lantern"]] },
  { id: "dusk", type: "shot", label: "Ferry at dusk", state: "21", was: "Ferry, evening", hue: 20, where: "Shots", facts: [["Scene", "21 · EXT. RIVER – DUSK"], ["Light", "Dusk"]] },
  { id: "old", type: "photo", label: "Missing file", where: "", gone: "forever" },
  { id: "secret", type: "file", label: "A file you cannot open", where: "", hidden: true },
];
export const thing = (id: string): Thing => THINGS.find((t) => t.id === id)!;
/** The files one used last, newest first: what the file picker starts with. */
export const RECENT = ["s12a", "plan", "lamp", "day2", "pier4", "look", "mara", "s14"];
export const TYPE_NAMES: Record<string, string> = { shot: "Shot", photo: "Photo", sketch: "Sketch", location: "Location", person: "Person", board: "Board", folder: "Folder", shotlist: "Shot list", scene: "Scene" };
/** The types the file picker can be narrowed to. */
export const TYPE_FILTERS: [string, string][] = [["all", "All"], ["shot", "Shots"], ["photo", "Photos"], ["sketch", "Sketches"], ["location", "Locations"], ["person", "People"]];

export type Kind = "project" | "group" | "direct";
/** What one is told about a conversation. */
export type Notify = "all" | "mentions" | "none";
export interface Conversation {
  id: string; kind: Kind; name: string; members: string[]; unread?: number; mention?: boolean; notify?: Notify;
  last: { by?: string; text: string; at: string }; icon?: IconName; /** The project a project's conversation belongs to, when that is not the one in front. */ of?: string;
}
export const CONVERSATIONS: Conversation[] = [
  { id: "harbour", kind: "project", name: PROJECT, members: ["ida", "anna", "tom", "jonas", "lena", "mira", "priya"], unread: 3, mention: true, last: { by: "jonas", text: "Can we move 12A to the blue hour?", at: "14:12" } },
  { id: "camera", kind: "group", name: "Camera", members: ["ida", "jonas", "mira", "priya"], unread: 1, last: { by: "mira", text: "The 35 is back from service.", at: "13:40" } },
  { id: "production", kind: "group", name: "Production office", members: ["ida", "anna", "tom", "lena", "clara"], notify: "none", last: { by: "anna", text: "Call sheets go out at six.", at: "Yesterday" } },
  { id: "dm-jonas", kind: "direct", name: "Jonas Brandt", members: ["ida", "jonas"], unread: 2, last: { by: "jonas", text: "Look at the lamp in this one", at: "14:20" } },
  { id: "dm-lena", kind: "direct", name: "Lena Ortiz", members: ["ida", "lena"], last: { by: "ida", text: "Thanks, the permit is what we needed.", at: "Yesterday" } },
  { id: "dm-clara", kind: "direct", name: "Clara Nowak", members: ["ida", "clara"], last: { by: "clara", text: "Fittings are on the 8th.", at: "28 Dec" } },
  { id: "dm-emre", kind: "direct", name: "Emre Demir", members: ["ida", "emre"], last: { by: "emre", text: "The dolly track is booked.", at: "19 Dec" } },
];
export const conversation = (id: string): Conversation => CONVERSATIONS.find((c) => c.id === id)!;
/** The other projects' conversations, as Home lists them. */
export const ELSEWHERE: Conversation[] = [
  { id: "ruinenlust", kind: "project", name: OTHER_PROJECT, of: OTHER_PROJECT, members: ["ida", "anna", "clara", "yusuf"], unread: 5, last: { by: "clara", text: "Costume list for week 2 is in.", at: "12:05" } },
];

export const EMOJI = ["👍", "❤️", "😂", "🎬", "👀", "✅"];
