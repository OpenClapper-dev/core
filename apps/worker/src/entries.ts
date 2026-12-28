/**
 * Entry values on the server (packages/model, entries.ts; docs/features/shot-list.md): what a shot carries in one shot
 * list. Two clients work on the same list at once, one marking shots on set, one planning, so the values of an entry are
 * written where they are, by their key, in one statement; and a save of the whole list never brings an old value back.
 */
import { assertUuid, HttpError, json, readJson, type Router } from "@openclapper/service-kit";
import { entryValuesError, fileType, MAX_ENTRY_CHANGES, MAX_REFS, storedEntryValues, type EntryList, type EntryValues, type Ref } from "@openclapper/model";
import { accessFile, changedOnly, fileOut } from "./files.ts";
import { assertNotLocked } from "./sketches.ts";
import type { Ctx, Env } from "./index.ts";

/** The type's own entries in a body bound as `param`, each with the values the stored one has (a new one keeps what was sent). SQL over the row of `files` that is updated. */
export function keptOwn(param: string, list: EntryList): string {
  if (!list.own) return param;
  const at = `'$.${list.own.list}'`, had = list.fields.map((f) => `'${f.id}', json_extract(o.value, '$.${f.id}')`).join(", ");
  return `CASE WHEN json_type(${param}, ${at}) = 'array' THEN json_set(${param}, ${at}, json((
    SELECT json_group_array(json(CASE WHEN o.value IS NULL THEN n.value ELSE json_patch(n.value, json_object(${had})) END) ORDER BY n.key)
    FROM json_each(${param}, ${at}) n LEFT JOIN json_each(files.body, ${at}) o ON json_extract(o.value, '$.id') = json_extract(n.value, '$.id')))) ELSE ${param} END`;
}

/** The statements that replace a list's references, where an entry that was there keeps its values whatever was sent for it. */
export function writeEntryRefs(env: Env, id: string, refs: readonly Ref[], list: EntryList): D1PreparedStatement[] {
  return [
    // The stored entries step aside (places below zero) until the new ones have taken their values over.
    env.DB.prepare("UPDATE refs SET position = -1 - position WHERE from_file = ?1 AND kind = ?2").bind(id, list.ref),
    env.DB.prepare("DELETE FROM refs WHERE from_file = ?1 AND kind != 'property' AND position >= 0").bind(id),
    env.DB.prepare(
      `INSERT INTO refs (from_file, kind, position, to_file, data)
       SELECT ?1, json_extract(n.value, '$.kind'), n.key, json_extract(n.value, '$.to'), CASE WHEN o.to_file IS NULL THEN json_extract(n.value, '$.data') ELSE o.data END
       FROM json_each(?2) n LEFT JOIN refs o ON o.from_file = ?1 AND o.kind = ?3 AND o.position < 0 AND o.kind = json_extract(n.value, '$.kind') AND o.to_file = json_extract(n.value, '$.to')`,
    ).bind(id, JSON.stringify(refs), list.ref),
    env.DB.prepare("DELETE FROM refs WHERE from_file = ?1 AND position < 0").bind(id),
  ];
}

/** One change of a request, checked: the files and the own entries it is about, by id. */
interface Change { files: string[]; own: string[]; values: EntryValues }

function readChanges(list: EntryList, v: unknown): Change[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_ENTRY_CHANGES) throw new HttpError(400, `changes is a list of 1 to ${MAX_ENTRY_CHANGES}`);
  return v.map((c: unknown) => {
    const x = c as { entries?: unknown; values?: unknown };
    if (typeof c !== "object" || c === null || !Array.isArray(x.entries) || !x.entries.length || x.entries.length > MAX_REFS || typeof x.values !== "object" || x.values === null || Array.isArray(x.values)) throw new HttpError(400, "a change has entries and values");
    const files: string[] = [], own: string[] = [];
    for (const key of x.entries as unknown[]) {
      if (typeof key !== "string") throw new HttpError(400, "an entry is named by its key");
      if (list.own && key.startsWith(list.own.prefix)) own.push(key.slice(list.own.prefix.length)); else files.push(assertUuid(key, "entries"));
    }
    const values = x.values as Record<string, unknown>, wrong = entryValuesError(list, values) ?? (own.length ? entryValuesError(list, values, true) : null);
    if (wrong) throw new HttpError(400, wrong);
    return { files, own, values: storedEntryValues(list, values) };
  });
}

export function registerEntryRoutes(r: Router<Ctx>) {
  /**
   * Set values of entries of a list: JSON { changes: [{ entries: [key], values }] }, in their order. An entry that is no
   * longer in the list is passed over and named in `missing`: a mark made offline must not be stuck for it.
   */
  r.on("POST", "/api/files/:id/entries", async (ctx, { id }) => {
    const { env, request } = ctx;
    const f = await accessFile(ctx, assertUuid(id, "id"), "editor");
    const list = fileType(f.type)?.entries;
    if (!list) throw new HttpError(400, `a ${(fileType(f.type)?.label ?? f.type).toLowerCase()} has no entries with values`);
    if (f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
    await assertNotLocked(ctx, f.id, f.type);
    const changes = readChanges(list, (await readJson<{ changes?: unknown } | null>(request))?.changes);
    const at = new Date().toISOString(), own = list.own && `'$.${list.own.list}'`;
    // json_patch drops what is null in the patch, so a value that is not kept leaves no trace.
    await env.DB.batch([
      ...changes.flatMap((c) => [
        ...(c.files.length ? [env.DB.prepare("UPDATE refs SET data = nullif(json_patch(coalesce(data, '{}'), ?3), '{}') WHERE from_file = ?1 AND kind = ?2 AND to_file IN (SELECT value FROM json_each(?4))").bind(f.id, list.ref, JSON.stringify(c.values), JSON.stringify(c.files))] : []),
        ...(c.own.length ? [env.DB.prepare(
          `UPDATE files SET body = json_set(body, ${own}, json((
             SELECT json_group_array(json(CASE WHEN json_extract(e.value, '$.id') IN (SELECT value FROM json_each(?2)) THEN json_patch(e.value, ?3) ELSE e.value END) ORDER BY e.key) FROM json_each(files.body, ${own}) e)))
           WHERE id = ?1 AND json_type(body, ${own}) = 'array'`,
        ).bind(f.id, JSON.stringify(c.own), JSON.stringify(c.values))] : []),
      ]),
      env.DB.prepare("UPDATE files SET updated_at = ?2 WHERE id = ?1").bind(f.id, at),
    ]);
    changedOnly(ctx, f.id);
    const file = await fileOut(env, f.id);
    const there = new Set([...file.refs.filter((x) => x.kind === list.ref).map((x) => x.to), ...(list.own ? ((file.body?.[list.own.list] ?? []) as { id: string }[]).map((x) => list.own!.prefix + x.id) : [])]);
    const asked = changes.flatMap((c) => [...c.files, ...c.own.map((x) => list.own!.prefix + x)]);
    return json({ file, missing: [...new Set(asked)].filter((k) => !there.has(k)) });
  });
}
