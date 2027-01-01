// What the Team board (#743) draws from: the drafted job list (Group → Department → Position), a fake crew and cast
// of the project "Ruinenlust", its characters, and one shooting day. Nothing here is the model yet: the board is there
// to decide on it.

export type Group = "crew" | "cast" | "extra";
export const GROUPS: Record<Group, string> = { crew: "Crew", cast: "Cast", extra: "Extra" };
/** The plural a list counts with. */
export const GROUPS_MANY: Record<Group, string> = { crew: "Crew", cast: "Cast", extra: "Extras" };

export interface Dept { id: string; name: string; group: Group; positions: string[] }
/**
 * The drafted starter list: a department belongs to a group, a position to a department (two dependent choices, as
 * `dependsOn` has them today). English, as a film set says it. Offered as starters and edited like any choice afterwards.
 */
export const JOBS: Dept[] = [
  { id: "direction", group: "crew", name: "Direction", positions: ["Director", "1st Assistant Director", "2nd Assistant Director", "Script Supervisor", "Casting Director"] },
  { id: "production", group: "crew", name: "Production", positions: ["Producer", "Executive Producer", "Line Producer", "Production Manager", "Production Coordinator", "Production Assistant"] },
  { id: "unit", group: "crew", name: "Locations and Unit", positions: ["Location Manager", "Unit Manager", "Location Scout", "Set Runner"] },
  { id: "camera", group: "crew", name: "Camera", positions: ["Director of Photography", "Camera Operator", "1st Assistant Camera", "2nd Assistant Camera", "Digital Imaging Technician", "Steadicam Operator", "Stills Photographer"] },
  { id: "lighting", group: "crew", name: "Lighting", positions: ["Gaffer", "Best Boy Electric", "Electrician", "Lighting Console Operator"] },
  { id: "grip", group: "crew", name: "Grip", positions: ["Key Grip", "Best Boy Grip", "Dolly Grip", "Grip"] },
  { id: "sound", group: "crew", name: "Sound", positions: ["Production Sound Mixer", "Boom Operator", "Sound Utility"] },
  { id: "art", group: "crew", name: "Art", positions: ["Production Designer", "Art Director", "Set Decorator", "Set Dresser", "Construction Manager", "Scenic Painter", "Graphic Designer"] },
  { id: "props", group: "crew", name: "Props", positions: ["Prop Master", "Assistant Prop Master", "Standby Props", "Armourer"] },
  { id: "costume", group: "crew", name: "Costume", positions: ["Costume Designer", "Costume Supervisor", "Set Costumer", "Wardrobe Assistant"] },
  { id: "makeup", group: "crew", name: "Make-up and Hair", positions: ["Key Make-up Artist", "Make-up Artist", "Key Hair Stylist", "SFX Make-up Artist"] },
  { id: "sfx", group: "crew", name: "Special Effects and Stunts", positions: ["SFX Supervisor", "SFX Technician", "Stunt Coordinator", "Stunt Performer", "Intimacy Coordinator"] },
  { id: "post", group: "crew", name: "Post-production", positions: ["Editor", "Assistant Editor", "Post-production Supervisor", "Colourist", "VFX Supervisor", "Sound Designer", "Re-recording Mixer", "Composer"] },
  { id: "transport", group: "crew", name: "Transport", positions: ["Transport Captain", "Driver", "Picture Vehicle Coordinator"] },
  { id: "services", group: "crew", name: "Catering and Set Services", positions: ["Caterer", "Craft Service", "Set Medic", "Security"] },
  { id: "cast", group: "cast", name: "Cast", positions: ["Lead", "Supporting", "Day Player", "Voice"] },
  { id: "extras", group: "extra", name: "Extras", positions: ["Featured Extra", "Background", "Stand-in"] },
];
export const dept = (id: string): Dept => JOBS.find((d) => d.id === id)!;
export const POSITIONS = JOBS.reduce((n, d) => n + d.positions.length, 0);

/** One entry of a "periods" value: days, both included; times only where the agency gave them. */
export interface Period { from: string; to: string; start?: string; end?: string; note?: string }

export interface Person {
  id: string; name: string; dept: string; pos: string;
  phone?: string; email?: string;
  /** Cast: who represents them, and that contact's number. */
  agency?: string; agent?: string;
  /** Ids of the characters they play. */
  plays?: string[];
  /** The e-mail of the account they are linked to. */
  account?: string;
  /** Has a content photo: the hue its stand-in portrait is drawn in. */
  hue?: number;
  /** The value of the starter property "Not available". */
  blocked?: Period[];
}
const p = (id: string, name: string, d: string, pos: string, more: Partial<Person> = {}): Person => ({
  id, name, dept: d, pos, phone: `+49 170 55501${String((name.length * 37 + id.charCodeAt(0) * 11 + id.charCodeAt(1)) % 100).padStart(2, "0")}`, email: `${name.split(" ")[0].toLowerCase()}@${d === "cast" ? "mail" : "nordlicht"}.example`, ...more,
});

export interface Character { id: string; name: string; scenes: number }
export const CHARACTERS: Character[] = [
  { id: "elsa", name: "ELSA", scenes: 31 }, { id: "jakob", name: "JAKOB", scenes: 24 }, { id: "warden", name: "THE WARDEN", scenes: 9 },
  { id: "elsa-young", name: "YOUNG ELSA", scenes: 4 }, { id: "ferryman", name: "FERRYMAN", scenes: 2 }, { id: "voice", name: "RADIO VOICE", scenes: 3 },
];
export const character = (id: string): Character => CHARACTERS.find((c) => c.id === id)!;

/** The days of the shoot: shot lists exist for them. */
export const SHOOT = ["2027-03-15", "2027-03-16", "2027-03-17", "2027-03-18", "2027-03-19", "2027-03-22", "2027-03-23", "2027-03-24"];
/** The day the board looks at. */
export const DAY = "2027-03-18";

export const PEOPLE: Person[] = [
  p("ida", "Ida Marek", "direction", "Director", { hue: 28, account: "ida@nordlicht.example" }),
  p("tom", "Tom Weiss", "direction", "1st Assistant Director", { account: "tom@nordlicht.example" }),
  p("sofia", "Sofia Albrecht", "direction", "Script Supervisor", { hue: 320 }),
  p("anna", "Anna Keller", "production", "Line Producer", { hue: 200, account: "anna@nordlicht.example" }),
  p("ben", "Ben Okafor", "production", "Production Assistant"),
  p("lena", "Lena Ortiz", "unit", "Location Manager", { hue: 150, account: "lena@nordlicht.example" }),
  p("jonas", "Jonas Brandt", "camera", "Director of Photography", { hue: 260, account: "jonas@nordlicht.example", blocked: [{ from: "2027-03-20", to: "2027-03-21", note: "Commercial in Hamburg" }] }),
  p("mira", "Mira Sol", "camera", "1st Assistant Camera", { hue: 90 }),
  p("felix", "Felix Hartmann-Rosenthal", "camera", "Digital Imaging Technician"),
  p("priya", "Priya Nair", "lighting", "Gaffer", { hue: 12 }),
  p("karl", "Karl Voss", "lighting", "Best Boy Electric"),
  p("emre", "Emre Demir", "grip", "Key Grip", { hue: 230 }),
  p("nora", "Nora Lind", "sound", "Production Sound Mixer", { hue: 60 }),
  p("paul", "Paul Richter", "sound", "Boom Operator"),
  p("greta", "Greta Sommer", "art", "Production Designer", { hue: 340 }),
  p("yusuf", "Yusuf Kaya", "props", "Prop Master"),
  p("clara", "Clara Nowak", "costume", "Costume Designer", { hue: 180 }),
  p("hanna", "Hanna Berg", "makeup", "Key Make-up Artist"),
  p("mara", "Mara Lindqvist", "cast", "Lead", { hue: 350, plays: ["elsa"], agency: "Agentur Nordwind", agent: "+49 30 555 0142", blocked: [
    { from: "2027-03-17", to: "2027-03-19", note: "Theatre in Köln" }, { from: "2027-03-27", to: "2027-03-27", start: "14:00", note: "Fitting for another production" }, { from: "2027-04-01", to: "2027-04-05" },
  ] }),
  p("david", "David Acheampong", "cast", "Lead", { hue: 40, plays: ["jakob"], agency: "Players Berlin", agent: "+49 30 555 0177" }),
  p("ruth", "Ruth Engel", "cast", "Supporting", { hue: 290, plays: ["warden", "voice"], agency: "Agentur Nordwind", agent: "+49 30 555 0142", blocked: [{ from: "2027-03-22", to: "2027-03-22", start: "08:00", end: "13:00", note: "Radio recording" }] }),
  p("lotte", "Lotte Marek", "cast", "Day Player", { hue: 120, plays: ["elsa-young"] }),
  p("henrik", "Henrik Dahl", "extras", "Featured Extra", { hue: 210 }),
  p("olga", "Olga Petrova", "extras", "Stand-in"),
];
export const person = (id: string): Person => PEOPLE.find((x) => x.id === id)!;
export const groupOf = (x: Person): Group => dept(x.dept).group;
/** Who plays a character: read from the people's "Plays", the one place it is stored. */
export const playedBy = (characterId: string): Person[] => PEOPLE.filter((x) => x.plays?.includes(characterId));

/** The shots of the day's list, each with the characters its scene names. */
export interface DayShot { id: string; code: string; name: string; set: string; minutes: number; light: string; characters: string[]; extras?: number }
export const DAY_SHOTS: DayShot[] = [
  { id: "s1", code: "12A", name: "Courtyard, wide", set: "EXT. RUIN, COURTYARD", minutes: 45, light: "Day", characters: ["jakob", "warden"] },
  { id: "s2", code: "12B", name: "Jakob at the gate", set: "EXT. RUIN, COURTYARD", minutes: 30, light: "Day", characters: ["jakob"] },
  { id: "s3", code: "14", name: "Elsa finds the key", set: "INT. RUIN, CHAPEL", minutes: 60, light: "Day", characters: ["elsa"] },
  { id: "s4", code: "15A", name: "The argument", set: "INT. RUIN, CHAPEL", minutes: 75, light: "Day", characters: ["elsa", "jakob"], extras: 6 },
  { id: "s5", code: "21", name: "Ferry at dusk", set: "EXT. RIVER", minutes: 40, light: "Dusk", characters: ["ferryman", "jakob"] },
];

/** A stand-in for a person's first content photo: a head and shoulders on a ground of their hue. */
export function portrait(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="hsl(${hue} 32% 34%)"/><circle cx="60" cy="48" r="21" fill="hsl(${hue} 38% 74%)"/><path d="M18 120c2-27 19-40 42-40s40 13 42 40z" fill="hsl(${hue} 30% 20%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Whether a period covers a day. */
export const covers = (x: Period, day: string) => x.from <= day && day <= x.to;
