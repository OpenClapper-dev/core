/**
 * What a file belongs to (#574): the shots, scenes, sets, locations, timelines and boards found by following the project's references upward,
 * however many steps it takes. One rule for the filters of every client, so "belongs to set X" finds the shots that
 * play there and everything those shots hold.
 */
import { isElementType } from "./breakdown.ts";
import { filesNamed, type Named } from "./properties.ts";

/** The types a file can belong to: those of the story from the nearest up, a timeline, which holds what its clips show, and a board, which holds what is placed on it or has an area there. */
export const OWNER_TYPES = ["shot", "scene", "set", "location", "timeline", "board"] as const;
export type OwnerType = (typeof OWNER_TYPES)[number];

/** What the rule needs of a file; the records of both clients are ones, if they were read with references, values and internal files. */
export interface RelatedFile {
  id: string; type: string; internal_of?: string | null; deleted_at?: string | null;
  refs?: readonly { kind: string; to: string }[] | null;
  values?: Readonly<Record<string, unknown>>;
}

/** The kinds of reference that make what they point at part of the file that keeps them. */
const HOLDS: Record<string, readonly string[]> = { shot: ["content"], set: ["content"], location: ["content"], progression: ["clip"], timeline: ["clip"], board: ["placed", "target"] };
/** How far up the story a type stands. A timeline and a board are no part of it: a property that names one makes nothing belong to it. */
const rank = (type: string) => ["shot", "scene", "set", "location"].indexOf(type);
const owns = (type: string) => OWNER_TYPES.includes(type as OwnerType);

/**
 * Answers for a file every shot, scene, set, location, timeline and board it belongs to: what holds it (a content list, a progression that shows
 * it, the file it lives in) and what a reference property of it names higher up (a shot its scene, a scene its set, a set its
 * locations), and so on from there. What a scene names of its breakdown (a prop, a character) belongs to that scene. Never the file itself. Made once per state of the files; each answer is worked out once.
 */
export function belongings(defs: readonly Named[], files: Iterable<RelatedFile>): (id: string) => ReadonlySet<string> {
  const live = new Map<string, RelatedFile>();
  for (const f of files) if (!f.deleted_at) live.set(f.id, f);
  const references = defs.filter((d) => d.def.field === "reference");
  const up = new Map<string, Set<string>>();
  const link = (from: string, to: string) => { if (!live.has(to)) return; const s = up.get(from); if (s) s.add(to); else up.set(from, new Set([to])); };
  for (const f of live.values()) {
    if (f.internal_of) link(f.id, f.internal_of);
    const holds = HOLDS[f.type];
    if (holds) for (const r of f.refs ?? []) if (holds.includes(r.kind)) link(r.to, f.id);
    // Only upward: a shot that names another shot ("follows") is not part of it.
    for (const d of references) for (const to of filesNamed(d.def, f.values?.[d.id])) {
      const type = live.get(to)?.type ?? "";
      if (rank(type) > rank(f.type)) link(f.id, to); else if (f.type === "scene" && isElementType(type)) link(to, f.id);
    }
  }
  const known = new Map<string, ReadonlySet<string>>();
  return (id) => {
    const had = known.get(id);
    if (had) return had;
    const seen = new Set([id]), out = new Set<string>();
    for (const at of seen) for (const to of up.get(at) ?? []) { if (!seen.has(to) && owns(live.get(to)!.type)) out.add(to); seen.add(to); }
    known.set(id, out);
    return out;
  };
}
