/**
 * One's own optics presets in a project (#748; docs/features/optics.md): a frame on a photo of a project names a preset of
 * that project, so that it means something to everyone there. Used with a preset of the caller's home, the project gets a
 * copy of it, once: its id follows from both, and from then on it is the project's own. Only the caller's own presets are
 * ever looked at; any other id a frame names stays as it was sent.
 */
import { offers, type Lenses, type PresetBody } from "@openclapper/model";
import { idFrom } from "./ids.ts";
import type { Ctx } from "./index.ts";

interface Framed { kind: string; preset?: string | null; focal?: number }
/** Lenses with one more focal length: a prime, or a zoom that reaches it. */
const withFocal = (l: Lenses, f: number): Lenses => (offers(l, f) ? l : l.kind === "primes" ? { ...l, primes: [...l.primes, f] } : { ...l, from: Math.min(l.from, f), to: Math.max(l.to, f) });

/** What the frames need in the project: statements for their own batch, the presets those change, and each frame as the project has it. `from`: the project their presets are another one's of, where a photo is copied from it (copyto.ts); null: the caller's home. */
export async function ownPresets(ctx: Ctx, projectId: string | null, frames: readonly Framed[], at: string, from: { projectId: string } | null = null): Promise<{ stmts: D1PreparedStatement[]; changed: string[]; of: <F extends Framed>(f: F) => F }> {
  const { env, tenant } = ctx, to = new Map<string, string>(), stmts: D1PreparedStatement[] = [], changed: string[] = [];
  const of = <F extends Framed>(f: F): F => { const id = f.kind === "preset" && f.preset ? to.get(f.preset.toLowerCase()) : undefined; return id ? { ...f, preset: id } : f; };
  const named = projectId ? [...new Set(frames.flatMap((f) => (f.kind === "preset" && f.preset ? [f.preset.toLowerCase()] : [])))] : [];
  if (!named.length) return { stmts, changed, of };
  const { results } = await env.DB.prepare(`SELECT id, name, body FROM files WHERE id IN (SELECT value FROM json_each(?1)) AND ${from ? "project_id" : "home_of"} = ?2 AND type = 'preset' AND deleted_at IS NULL`)
    .bind(JSON.stringify(named), from?.projectId ?? tenant.userId).all<{ id: string; name: string; body: string }>();
  for (const own of results) {
    const id = await idFrom(`openclapper:preset:${projectId}:${own.id}`);
    const there = await env.DB.prepare("SELECT project_id, type, body, deleted_at FROM files WHERE id = ?1").bind(id).first<{ project_id: string | null; type: string; body: string; deleted_at: string | null }>();
    if (there && (there.project_id !== projectId || there.type !== "preset")) continue;
    to.set(own.id, id);
    const focals = frames.flatMap((f) => (f.kind === "preset" && f.preset?.toLowerCase() === own.id && f.focal ? [f.focal] : []));
    if (!there) {
      stmts.push(env.DB.prepare("INSERT OR IGNORE INTO files (id, project_id, type, name, created_by, created_at, body, body_version) SELECT ?1, ?2, 'preset', name, ?3, ?4, json_set(body, '$.archived', json('false')), body_version FROM files WHERE id = ?5").bind(id, projectId, tenant.userId, at, own.id));
      changed.push(id);
      continue;
    }
    // The copy is the project's: it follows the original in one thing only, a lens that is used and it lacks (lenses may always be added).
    const body = JSON.parse(there.body) as PresetBody, mine = (JSON.parse(own.body) as PresetBody).lenses, lenses = focals.filter((f) => offers(mine, f)).reduce(withFocal, body.lenses);
    if (lenses !== body.lenses || there.deleted_at) {
      stmts.push(env.DB.prepare("UPDATE files SET body = json_set(body, '$.lenses', json(?2)), deleted_at = NULL, deleted_with = NULL, updated_at = ?3 WHERE id = ?1").bind(id, JSON.stringify(lenses), at));
      changed.push(id);
    }
  }
  return { stmts, changed, of };
}
