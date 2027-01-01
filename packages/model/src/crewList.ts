/**
 * The crew list as a document (#743; docs/features/team.md, "The crew list"): who is on it, in which tables and sections,
 * and where its pages break. What is chosen for it is kept in the body of the project's settings page "General", so
 * everybody prints the same list. How it looks is the client's.
 */
import { starterDef, TEAM_GROUPS, type Team, type TeamFile, type TeamStarter } from "./people.ts";
import type { PropertyReader } from "./values.ts";

/** The columns one picks; the name is always there, and for the cast the role. */
export const CREW_COLUMNS = { position: "Position", phone: "Phone", email: "E-mail", agency: "Agency" } as const;
export type CrewColumn = keyof typeof CREW_COLUMNS;
export interface CrewListOptions {
  /** The groups on it, by their option's id. */
  groups: string[];
  columns: CrewColumn[];
  portraits: boolean;
  title: string;
  paper: "a4" | "letter";
  order: "department" | "name";
}
export const CREW_LIST: CrewListOptions = { groups: ["crew", "cast"], columns: ["position", "phone", "email", "agency"], portraits: false, title: "Crew list", paper: "a4", order: "department" };
export const MAX_CREW_TITLE = 80;

const RULES: Record<keyof CrewListOptions, (v: unknown) => boolean> = {
  groups: (v) => Array.isArray(v) && v.length <= 200 && new Set(v).size === v.length && v.every((x) => typeof x === "string" && /^[a-z0-9][a-z0-9_-]{0,39}$/i.test(x)),
  columns: (v) => Array.isArray(v) && new Set(v).size === v.length && v.every((x) => typeof x === "string" && Object.hasOwn(CREW_COLUMNS, x)),
  portraits: (v) => typeof v === "boolean",
  title: (v) => typeof v === "string" && v.trim() !== "" && v.length <= MAX_CREW_TITLE,
  paper: (v) => v === "a4" || v === "letter",
  order: (v) => v === "department" || v === "name",
};
/** Null when these are options of the list, else what is wrong; what is left out is as at first. */
export function crewListError(v: unknown): string | null {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return "crewList holds the options of the crew list";
  const bad = Object.entries(v).find(([k, x]) => !Object.hasOwn(RULES, k) || !RULES[k as keyof CrewListOptions](x));
  return bad ? `crewList.${bad[0]} is not valid` : null;
}
/** The options as kept, over those a list starts with. */
export const crewListOptions = (kept: unknown): CrewListOptions => ({ ...CREW_LIST, ...(crewListError(kept) === null ? (kept as Partial<CrewListOptions>) : {}) });

/** A cell: its lines. */
export interface CrewRow<F> { person: F; cells: Record<string, string[]> }
export interface CrewSection<F> { id: string; label: string; rows: CrewRow<F>[] }
/** A table of the list: everybody by department, or the cast and the extras by role. */
export interface CrewTable<F> { id: "crew" | "cast"; columns: { key: string; label: string }[]; sections: CrewSection<F>[] }
export interface CrewList<F> { tables: CrewTable<F>[]; /** People in no group: on no list until they have one. */ ungrouped: number }

const byRole = (g: string) => g === "cast" || g === "extra";
export function crewListOf<F extends TeamFile>(team: Team<F>, read: PropertyReader, o: CrewListOptions): CrewList<F> {
  const d = (k: TeamStarter) => starterDef(read.defs, k), text = (p: F, k: TeamStarter) => { const x = d(k); return x ? read.text(p, x) : ""; };
  const group = d("group"), department = d("department"), has = (c: CrewColumn) => o.columns.includes(c);
  const lines = (...l: string[]) => l.filter(Boolean);
  const row = (person: F): CrewRow<F> => ({ person, cells: {
    position: lines(text(person, "position")), role: lines(...(team.roles(person).length ? team.roles(person) : [text(person, "position")])), name: [read.label(person)],
    phone: lines(text(person, "phone")), email: lines(text(person, "email")), agency: lines(text(person, "agency"), text(person, "agencyphone")),
  } });
  const contact = [...(has("phone") ? [{ key: "phone", label: CREW_COLUMNS.phone }] : []), ...(has("email") ? [{ key: "email", label: CREW_COLUMNS.email }] : [])], name = { key: "name", label: "Name" };
  const listed = team.people.filter((p) => o.groups.includes(team.groupOf(p) ?? ""));
  const crew = listed.filter((p) => !byRole(team.groupOf(p)!)), tables: CrewTable<F>[] = [];
  if (crew.length) {
    const of = (p: F) => { const v = department && read.value(p, department); return typeof v === "string" ? v : ""; }, options = department?.def.options ?? [];
    const sections = o.order === "name" ? [{ id: "all", label: "", rows: crew.map(row) }]
      : [...options.map((x) => ({ id: x.id, label: x.label })), { id: "", label: options.length ? "No department" : "" }].map((s) => ({ ...s, rows: crew.filter((p) => of(p) === s.id || (!s.id && !options.some((x) => x.id === of(p)))).map(row) }));
    tables.push({ id: "crew", columns: [...(has("position") ? [{ key: "position", label: CREW_COLUMNS.position }] : []), name, ...contact], sections: sections.filter((s) => s.rows.length) });
  }
  const many = (id: string) => (id === "extra" ? "Extras" : group?.def.options?.find((x) => x.id === id)?.label ?? TEAM_GROUPS[id as keyof typeof TEAM_GROUPS]);
  const cast = (["cast", "extra"] as const).map((g) => ({ id: g, label: many(g), rows: listed.filter((p) => team.groupOf(p) === g).map(row) })).filter((s) => s.rows.length);
  if (cast.length) tables.push({ id: "cast", columns: [{ key: "role", label: "Role" }, name, ...contact, ...(has("agency") ? [{ key: "agency", label: CREW_COLUMNS.agency }] : [])], sections: cast });
  return { tables, ungrouped: team.people.filter((p) => team.groupOf(p) === null).length };
}

/** A page: parts of the tables, each with the sections (or the rest of one) that stand on it. */
export type CrewPage<F> = CrewTable<F>[];
/**
 * The tables on pages of a height. `heightOf` says what a part takes: a table's head, a section's heading, a person's row.
 * A table starts on a new page. A section stays whole where a page can hold it, else its heading never stands at the foot
 * of one and the part that goes on says so. Would fewer than `FEW` rows stand alone on a table's last page, the sections
 * before them come along, as long as the page they leave keeps as many.
 */
const FEW = 3;
export function crewPages<F>(tables: readonly CrewTable<F>[], room: number, heightOf: (table: CrewTable<F>, section?: CrewSection<F>, row?: CrewRow<F>) => number): CrewPage<F>[] {
  const pages: CrewPage<F>[] = [], count = (x: CrewTable<F>) => x.sections.reduce((n, s) => n + s.rows.length, 0);
  for (const t of tables) {
    let left = 0, page: CrewTable<F> | null = null;
    const first = pages.length, turn = () => { page = { ...t, sections: [] }; pages.push([page]); left = room - heightOf(t); };
    const whole = (s: CrewSection<F>) => (s.label ? heightOf(t, s) : 0) + s.rows.reduce((h, r) => h + heightOf(t, s, r), 0);
    turn();
    for (const s of t.sections) {
      let part: CrewSection<F> | null = null;
      if (page!.sections.length && whole(s) > left && whole(s) <= room - heightOf(t)) turn();
      for (const r of s.rows) {
        const h = heightOf(t, s, r), head = s.label ? heightOf(t, s) : 0;
        if (h + (part ? 0 : head) > left && page!.sections.length) { turn(); part = null; }
        if (!part) { part = { ...s, label: s.label && r !== s.rows[0] ? `${s.label}, continued` : s.label, rows: [] }; page!.sections.push(part); left -= head; }
        part.rows.push(r);
        left -= h;
      }
    }
    if (pages.length - first < 2) continue;
    const before = pages.at(-2)![0];
    while (count(page!) < FEW && before.sections.length > 1) {
      const s = before.sections.at(-1)!;
      // One section on both pages is as even as it gets.
      if (s.id === page!.sections[0].id || whole(s) > left || count(before) - s.rows.length < FEW) break;
      before.sections.pop();
      page!.sections.unshift(s);
      left -= whole(s);
    }
  }
  return pages;
}
