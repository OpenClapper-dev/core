/**
 * What is not there for an account without a feature (#748; the rule is in packages/model, features.ts): which files of a
 * root those are, as SQL for every list and check. A file of a shut extension (a flow, a remote), a device of its kinds,
 * its default folder with the folders inside it, a shortcut to any of these or to its app, and the page where extensions
 * are switched; and whatever is internal to one of them, at any depth. An ordinary file that lies in such a folder is
 * there, at the top of its root.
 */
import type { Shut } from "@openclapper/model";
import { HttpError } from "@openclapper/service-kit";
import type { Access } from "./tenancy.ts";

/** Ids of the registry as an SQL list: letters, digits and hyphens only, so they need no binding. */
function names(ids: readonly string[]): string {
  for (const id of ids) if (!/^[a-zA-Z0-9-]+$/.test(id)) throw new Error(`"${id}" is no id`);
  return `(${ids.map((id) => `'${id}'`).join(", ")})`;
}
/** SQL: the folder `id` is a shut extension's default folder or lies in one. */
const inShutFolder = (id: string, shut: Shut) => `EXISTS (WITH RECURSIVE up(fixed, container) AS (
  SELECT u.fixed, u.container FROM files u WHERE u.id = ${id} UNION SELECT u.fixed, u.container FROM files u JOIN up ON u.id = up.container) SELECT 1 FROM up WHERE coalesce(up.fixed, '') IN ${names(shut.types)})`;
const own = (f: string, shut: Shut) => `(${f}.type IN ${names(shut.types)}
  OR (${f}.type = 'device' AND coalesce(json_extract(${f}.body, '$.kind'), '') IN ${names(shut.kinds)})
  OR (${f}.type = 'folder' AND (${f}.fixed IS NOT NULL OR ${f}.container IS NOT NULL) AND ${inShutFolder(`${f}.id`, shut)}))`;
/** SQL: `is` holds for the file of the alias `f`, or for one it is internal to, however many steps up. */
const orInside = (f: string, is: (f: string) => string) => `(${is(f)} OR (${f}.internal_of IS NOT NULL AND EXISTS (
  WITH RECURSIVE inside(id) AS (SELECT ${f}.internal_of UNION SELECT iu.internal_of FROM files iu JOIN inside ON iu.id = inside.id WHERE iu.internal_of IS NOT NULL)
  SELECT 1 FROM files ih JOIN inside ON ih.id = inside.id WHERE ${is("ih")})))`;
const alone = (f: string, shut: Shut) => `(${own(f, shut)}
  OR (${f}.type = 'settings' AND coalesce(json_extract(${f}.body, '$.page'), '') IN ${names(shut.pages)})
  OR (${f}.type = 'shortcut' AND (coalesce(json_extract(${f}.body, '$.app'), '') IN ${names(shut.apps)}
    OR EXISTS (SELECT 1 FROM refs sr JOIN files st ON st.id = sr.to_file WHERE sr.from_file = ${f}.id AND sr.kind = 'target' AND ${orInside("st", (x) => own(x, shut))}))))`;
/** SQL condition, never null: the file of the alias `f` is not there for the caller. */
export const hidden = (f: string, shut: Shut | null): string => (!shut ? "0" : orInside(f, (x) => alone(x, shut)));
/** SQL condition: the id `to` is a file that is not there for the caller (one that does not exist is not). */
export const hiddenId = (to: string, shut: Shut | null): string => (!shut ? "0" : `EXISTS (SELECT 1 FROM files hx WHERE hx.id = ${to} AND ${hidden("hx", shut)})`);

/** The shut folders among these, so that a file lying in one can be shown at the top. */
export async function shutFolders(a: Access, ids: Iterable<string | null>): Promise<Set<string>> {
  const shut = a.tenant.shut, at = [...new Set([...ids].filter((x) => x !== null))];
  if (!shut || !at.length) return new Set();
  const { results } = await a.env.DB.prepare(`SELECT c.id FROM files c WHERE c.id IN (SELECT value FROM json_each(?1)) AND ${hidden("c", shut)}`).bind(JSON.stringify(at)).all<{ id: string }>();
  return new Set(results.map((r) => r.id));
}
/** Which of these files are not there for an account without any feature: what a room leaves out for such a listener. */
export async function hiddenAmong(env: Access["env"], ids: readonly string[], shut: Shut | null): Promise<string[]> {
  if (!shut || !ids.length) return [];
  return (await env.DB.prepare(`SELECT f.id FROM files f WHERE f.id IN (SELECT value FROM json_each(?1)) AND ${hidden("f", shut)}`).bind(JSON.stringify(ids)).all<{ id: string }>()).results.map((r) => r.id);
}

/** Refuses to make something of a shut extension. */
export const notForThisAccount = () => new HttpError(403, "this is not available for this account");
/** An extension's own routes: for an account it is shut for they answer like any address nobody registered. */
export function assertOpen(a: Access, extension: string): void {
  if (a.tenant.shut?.extensions.includes(extension)) throw new HttpError(404, "not found");
}
