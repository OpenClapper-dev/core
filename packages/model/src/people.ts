/**
 * The people of a project (#743; docs/features/team.md): what a person is in the team (the starter properties and the
 * list of jobs they come with), who plays whom, and whom a shot, a scene or a shooting day needs. Everything is read from
 * property values, so nothing is stored twice; the properties are found by the starter they were made from (`starter` in
 * a definition), whatever they are called now, and a project can do without any of them. Periods ("Not available") are
 * never looked at here: nothing plans with them.
 */
import { elementKey, systemDef } from "./breakdown.ts";
import { attachedTo, filesNamed, optionId, shownOn, type Attachment, type ChoiceOption, type Named, type PropertyDef, type Starter } from "./properties.ts";
import type { PropertyFile, PropertyReader } from "./values.ts";

// ---------- Jobs ----------

/** The groups of a team, by their option's id. */
export const TEAM_GROUPS = { crew: "Crew", cast: "Cast", extra: "Extra" } as const;
export type TeamGroup = keyof typeof TEAM_GROUPS;
export interface Department { id: string; group: TeamGroup; name: string; positions: readonly string[] }
/** The jobs the starters begin with: a department belongs to a group, a position to a department. In English, as a film set says it; a project edits its own copy. */
export const JOBS: readonly Department[] = [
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
/** The colour of a department, and of its positions: the eight in turn. */
const colourAt = (i: number) => (i % 8) + 1;
const taken: string[] = [];
/** Every position with its option's id, which no two share whatever department they are in. */
const POSITIONS: readonly { dept: string; option: ChoiceOption }[] = JOBS.flatMap((d, i) => d.positions.map((label) => { const id = optionId(label, taken); taken.push(id); return { dept: d.id, option: { id, label, color: colourAt(i) } }; }));
const mapOf = <T>(list: readonly T[], from: (x: T) => string, to: (x: T) => string) => { const out: Record<string, string[]> = {}; for (const x of list) (out[from(x)] ??= []).push(to(x)); return out; };

// ---------- The starters ----------

const on = (...types: string[]): Attachment[] => types.map((type) => ({ type }));
/**
 * The properties offered for people, in the catalogue's order, and what an extra and a location get with them. Each is added with a click and edited
 * afterwards like one's own. One that belongs on several types is one property: offered on the second, it is attached there.
 */
export const TEAM_STARTERS = {
  group: { name: "Group", def: { field: "choice", options: [{ id: "crew", label: "Crew", color: 6 }, { id: "cast", label: "Cast", color: 1 }, { id: "extra", label: "Extra", color: 2 }], section: "Team", attached: on("person") } },
  department: { name: "Department", def: { field: "choice", options: JOBS.map((d, i) => ({ id: d.id, label: d.name, color: colourAt(i) })), section: "Team", attached: on("person") }, dependsOn: { starter: "group", map: mapOf(JOBS, (d) => d.group, (d) => d.id) } },
  position: { name: "Position", def: { field: "choice", options: POSITIONS.map((p) => p.option), section: "Team", attached: on("person") }, dependsOn: { starter: "department", map: mapOf(POSITIONS, (p) => p.dept, (p) => p.option.id) } },
  phone: { name: "Phone", def: { field: "phone", section: "Contact", attached: on("person") } },
  email: { name: "E-mail", def: { field: "email", section: "Contact", attached: on("person") } },
  agency: { name: "Agency", def: { field: "text", section: "Contact", attached: on("person") } },
  agencyphone: { name: "Agency's phone", def: { field: "phone", section: "Contact", attached: on("person") } },
  plays: { name: "Plays", def: { field: "reference", targets: ["character"], many: true, section: "Cast", attached: on("person") } },
  unavailable: { name: "Not available", def: { field: "periods", means: "out", times: true, section: "Availability", attached: on("person", "location") } },
  headcount: { name: "Head count", def: { field: "number", section: "Cast", attached: on("extra") } },
  people: { name: "People", def: { field: "reference", targets: ["person"], many: true, section: "Cast", attached: on("extra") } },
} as const satisfies Record<string, Starter>;
export type TeamStarter = keyof typeof TEAM_STARTERS;
const starterOf = (key: string): Starter => TEAM_STARTERS[key as TeamStarter];
/** The definition made from a starter; one that became another kind of property since is no longer it. */
export const starterDef = <D extends Named>(defs: readonly D[], key: TeamStarter): D | undefined => defs.find((d) => d.def.starter === key && d.def.field === starterOf(key).def.field);

/** What a file type is not offered yet of its starters: those without a definition on that type. */
export const startersFor = (type: string, defs: readonly Named[]): TeamStarter[] =>
  (Object.keys(TEAM_STARTERS) as TeamStarter[]).filter((k) => starterOf(k).def.attached.some((a) => a.type === type) && !defs.some((d) => d.def.starter === k && attachedTo(d.def, type)));

/** What adding starters to a file type does to the catalogue: definitions to make, in this order, and ones to attach to the type too. */
export interface StarterPlan { make: { id: string; name: string; def: Omit<PropertyDef, "order"> }[]; attach: { id: string; def: PropertyDef }[] }
/** `newId` makes the ids, so one that depends on another new one names it. One whose parent is not there offers all its options. */
export function planStarters(type: string, keys: readonly TeamStarter[], defs: readonly Named[], newId: () => string): StarterPlan {
  const out: StarterPlan = { make: [], attach: [] }, ids = new Map<string, string>(defs.flatMap((d) => (d.def.starter ? [[d.def.starter, d.id] as const] : [])));
  for (const key of Object.keys(TEAM_STARTERS).filter((k) => keys.includes(k as TeamStarter))) {
    const s = starterOf(key), had = defs.find((d) => d.def.starter === key);
    if (had) { if (!attachedTo(had.def, type)) out.attach.push({ id: had.id, def: { ...had.def, attached: [...had.def.attached, { type }] } }); continue; }
    const id = newId(), parent = s.dependsOn && ids.get(s.dependsOn.starter);
    ids.set(key, id);
    out.make.push({ id, name: s.name, def: { ...s.def, starter: key, attached: [{ type }], ...(parent ? { dependsOn: { property: parent, map: s.dependsOn!.map } } : {}) } });
  }
  return out;
}

// ---------- Who is who ----------

/** A file of the project, as both clients have it. */
export type TeamFile = PropertyFile & { internal_of?: string | null; refs?: readonly { kind: string; to: string; data?: Record<string, unknown> | null }[] | null };
/** A character with who plays it, and the shots asked about that need it. */
export interface CastNeed<F> { character: F; people: F[]; shots: F[] }
/** An extra of the breakdown with its head count (null: not said), the people it names and the shots that need it. */
export interface ExtraNeed<F> { extra: F; count: number | null; people: F[]; shots: F[] }
export interface Needs<F> { cast: CastNeed<F>[]; extras: ExtraNeed<F>[] }

export interface Team<F extends TeamFile> {
  /** Everyone, by name. */
  readonly people: readonly F[];
  /** The option of Group, also when only the department says it; null: neither does. */
  groupOf(person: F): string | null;
  position(person: F): string;
  /** The roles somebody plays, as their files are called. */
  roles(person: F): string[];
  /** What somebody is, in a line: their roles for the cast, their position for everybody else; empty when nothing says. */
  roleOf(person: F): string;
  /** Who plays a character: read from the people's "Plays", the one place it is kept. */
  playedBy(character: string): F[];
  /** Whom a shot, a scene or a shot list needs, in the order its scenes name them; a shot that is skipped that day needs nobody. Nothing for other files. */
  needs(file: F): Needs<F>;
  /** The crew of a shooting day: who a property of the shot list's own that refers to people names, else everyone of the group Crew. */
  crewOf(list: F): F[];
  /** How many extras a list of needs comes to: the head counts, and the named people where there is none or more of them. */
  heads(extras: readonly Pick<ExtraNeed<F>, "count" | "people">[]): number;
}

/** Reads a project's team. Made once per state of the files, like its `read`; what it works out it keeps. */
export function teamOf<F extends TeamFile>(read: PropertyReader, files: Iterable<F>): Team<F> {
  const live = new Map<string, F>();
  for (const f of files) if (!f.deleted_at) live.set(f.id, f);
  const defs = read.defs, d = (k: TeamStarter) => starterDef(defs, k);
  const group = d("group"), department = d("department"), position = d("position"), plays = d("plays"), headcount = d("headcount"), named = d("people");
  const people = [...live.values()].filter((f) => f.type === "person" && !f.internal_of).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true }));
  const filesIn = (f: F, def: Named | undefined): F[] => (def ? filesNamed(def.def, read.value(f, def)).flatMap((id) => live.get(id) ?? []) : []);
  let by: Map<string, F[]> | null = null;
  const playedBy = (character: string): F[] => {
    if (!by) { by = new Map(); for (const p of people) for (const c of filesIn(p, plays)) by.set(c.id, [...(by.get(c.id) ?? []), p]); }
    return by.get(character) ?? [];
  };
  const groupOf = (p: F): string | null => {
    const own = group && read.value(p, group);
    if (typeof own === "string") return own;
    const dept = department && read.value(p, department);
    return (typeof dept === "string" && Object.entries(department!.def.dependsOn?.map ?? {}).find(([, list]) => list.includes(dept))?.[0]) || null;
  };
  const positionOf = (p: F) => (position ? read.text(p, position) : "");
  const rolesOf = (p: F) => filesIn(p, plays).map((c) => read.label(c));

  const sceneOf = systemDef(defs, "shot.scene");
  /** What a scene or a shot names of one kind: a shot by a property of its own for it where that has a value, else by its scene. */
  const namedIn = (f: F, type: "character" | "extra"): F[] => {
    if (f.type === "scene") return filesIn(f, systemDef(defs, elementKey(type)));
    const own = defs.filter((x) => x.def.field === "reference" && x.def.targets?.length === 1 && x.def.targets[0] === type && shownOn(x.def, "shot")).flatMap((x) => filesIn(f, x));
    return [...new Set(own.length ? own : filesIn(f, sceneOf).flatMap((s) => namedIn(s, type)))];
  };
  const shotsOf = (f: F): F[] => (f.type !== "shotlist" ? [f] : (f.refs ?? []).filter((r) => r.kind === "item" && r.data?.state !== "skipped").flatMap((r) => live.get(r.to) ?? []));
  return {
    people, groupOf, position: positionOf, roles: rolesOf, playedBy,
    roleOf: (p) => (groupOf(p) === "crew" ? "" : rolesOf(p).join(", ")) || positionOf(p),
    needs(file) {
      const cast = new Map<string, CastNeed<F>>(), extras = new Map<string, ExtraNeed<F>>();
      if (!["shot", "scene", "shotlist"].includes(file.type)) return { cast: [], extras: [] };
      for (const s of shotsOf(live.get(file.id) ?? file)) {
        for (const c of namedIn(s, "character")) { const had = cast.get(c.id); if (had) had.shots.push(s); else cast.set(c.id, { character: c, people: playedBy(c.id), shots: [s] }); }
        for (const x of namedIn(s, "extra")) { const had = extras.get(x.id), n = headcount && read.value(x, headcount); if (had) had.shots.push(s); else extras.set(x.id, { extra: x, count: typeof n === "number" ? n : null, people: filesIn(x, named), shots: [s] }); }
      }
      return { cast: [...cast.values()], extras: [...extras.values()] };
    },
    crewOf(list) {
      const own = defs.filter((x) => x.def.field === "reference" && x.def.targets?.length === 1 && x.def.targets[0] === "person" && shownOn(x.def, "shotlist")).flatMap((x) => filesIn(list, x));
      return own.length ? [...new Set(own)] : people.filter((p) => groupOf(p) === "crew");
    },
    heads: (list) => list.reduce((n, x) => n + Math.max(x.count ?? 0, x.people.length), 0),
  };
}

// ---------- A person's file ----------

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** What a person's file keeps itself: the account of the project it is linked to, which names the same human twice and grants nothing. */
export interface PersonBody { account?: string }
export function personError(b: Record<string, unknown>): string | null {
  const extra = Object.keys(b).find((k) => k !== "account");
  if (extra) return `a person has no "${extra}"`;
  return b.account === undefined || (typeof b.account === "string" && UUID.test(b.account)) ? null : "account names an account by its id";
}
/** The account a person is linked to. */
export const accountOf = (f: { type: string; body?: Record<string, unknown> | null }): string | null => (f.type === "person" && typeof f.body?.account === "string" ? f.body.account : null);
/** The one account whose address a person's e-mail is: what is offered to be linked, never linked by itself. One somebody else is linked to is left out. */
export function accountFor<M extends { user_id: string; email: string }>(emails: readonly string[], members: readonly M[], linked: readonly string[] = []): M | null {
  const own = new Set(emails.map((e) => e.trim().toLowerCase()));
  return members.find((m) => own.has(m.email.trim().toLowerCase()) && !linked.includes(m.user_id)) ?? null;
}
