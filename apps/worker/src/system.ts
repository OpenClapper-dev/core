/**
 * The properties the app itself brings (packages/model, breakdown.ts; #619): entries of the project's catalogue, made with
 * its first file that needs them. Their ids follow from the project, so two files made at once make them once.
 */
import { bringsSystem, SYSTEM_PROPERTIES } from "@openclapper/model";
import { idFrom } from "./ids.ts";
import type { Env } from "./index.ts";

const idOf = (projectId: string, key: string) => idFrom(`openclapper:${projectId}:${key}`);

/** What a new file of this type needs made before it: the statements for its own batch, none when all are there. */
export async function systemStatements(env: Env, projectId: string | null, type: string, userId: string, at: string): Promise<D1PreparedStatement[]> {
  if (!projectId || !bringsSystem(type)) return [];
  const have = await env.DB.prepare(
    `SELECT (SELECT id FROM files WHERE project_id = ?1 AND fixed = 'settings') AS settings,
       (SELECT coalesce(max(json_extract(body, '$.order')), -1) FROM files WHERE project_id = ?1 AND type = 'property') AS last,
       (SELECT json_group_array(json_extract(body, '$.system')) FROM files WHERE project_id = ?1 AND type = 'property' AND json_extract(body, '$.system') IS NOT NULL) AS keys`,
  ).bind(projectId).first<{ settings: string | null; last: number; keys: string }>();
  const keys = new Set(JSON.parse(have?.keys ?? "[]") as string[]), missing = SYSTEM_PROPERTIES.filter((p) => !keys.has(p.key));
  return Promise.all(missing.map(async (p, i) => env.DB.prepare("INSERT OR IGNORE INTO files (id, project_id, type, name, container, created_by, created_at, body, body_version) VALUES (?1, ?2, 'property', ?3, ?4, ?5, ?6, ?7, 1)")
    .bind(await idOf(projectId, p.key), projectId, p.name, have!.settings, userId, at, JSON.stringify({ ...p.def, system: p.key, order: Math.floor(have!.last) + 1 + i }))));
}
