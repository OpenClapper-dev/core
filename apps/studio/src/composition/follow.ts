// Which stored pictures show a composition as it was (docs/features/compositions.md, "Pictures"). Pure.
import { isCompositionType } from "@openclapper/model";

/** What the rules read of a file. */
export interface Followed { id: string; type: string; updated_at: string | null; deleted_at: string | null; rendered_at?: string; refs?: readonly { kind: string; to: string }[] }
type Files<F> = ReadonlyMap<string, F>;
/** The references that make one file part of another's picture. */
const shows = (r: { kind: string }) => r.kind === "placed" || r.kind === "target" || r.kind === "clip";

/** The files that show this one, however deep, each after those it shows: instances, what it is placed in, and so on up. `drawn`: the types that are drawn anew. */
export function followers<F extends Followed>(id: string, files: Files<F>, drawn: (type: string) => boolean): F[] {
  const up = new Map<string, F[]>();
  for (const f of files.values()) if (!f.deleted_at && drawn(f.type)) for (const r of f.refs ?? []) if (shows(r)) up.set(r.to, [...(up.get(r.to) ?? []), f]);
  const out: F[] = [], seen = new Set<string>([id]);
  const visit = (at: string) => { for (const f of up.get(at) ?? []) { if (seen.has(f.id)) continue; seen.add(f.id); visit(f.id); out.push(f); } };
  visit(id);
  return out.reverse();
}

/** Pictures from before this had the lights of compositions in them, which not everybody is to see (#748): they are drawn once more. */
export const WITHOUT_LIGHTS = "2027-01-01T18:00:00.000Z";
/** Whether a stored picture is missing, or older than the file or a composition it shows, however deep: what is placed, a template, and what those hold. */
export function isBehind<F extends Followed>(f: Omit<F, "type">, files: Files<F>): boolean {
  if (!f.rendered_at || (f.updated_at ?? "") > f.rendered_at) return true;
  const seen = new Set<string>([f.id]), open: { kind: string; to: string }[] = [...(f.refs ?? [])];
  for (let r = open.pop(); r; r = open.pop()) {
    if (seen.has(r.to) || !shows(r)) continue;
    seen.add(r.to);
    const x = files.get(r.to);
    if (!x || !isCompositionType(x.type)) continue;
    if ((x.updated_at ?? "") > f.rendered_at || (x.deleted_at ?? "") > f.rendered_at) return true;
    open.push(...(x.refs ?? []));
  }
  return false;
}

/** Every composition, and every file that shows one, whose picture was left behind, each after the compositions it shows. */
export function leftBehind<F extends Followed>(files: Files<F>, drawn: (type: string) => boolean): F[] {
  const list = [...files.values()].filter((f) => drawn(f.type) && !f.deleted_at && (isCompositionType(f.type) || (f.refs ?? []).some((r) => isCompositionType(files.get(r.to)?.type)))), behind = new Set(list.filter((f) => isBehind(f, files) || f.rendered_at! < WITHOUT_LIGHTS));
  const out: F[] = [], met = new Set<F>();
  const visit = (f: F) => { if (met.has(f) || !behind.has(f)) return; met.add(f); for (const r of f.refs ?? []) { const x = files.get(r.to); if (x) visit(x); } out.push(f); };
  for (const f of list) visit(f);
  return out;
}
