/**
 * Properties on the server (docs/rewrite/07-organisation.md; rules in @openclapper/model
 * properties.ts): the values of files, names from naming patterns, search over names and values,
 * and what a changed definition does to the values it has.
 *
 * Values are rows of `property_values`. A reference value also keeps `refs` rows of kind "property"
 * (data: the definition), so "where is this file used" counts it; those rows are rewritten from the
 * values whenever a file's values change.
 */
import { assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";
import {
  attachedTo, composedProblems, defaultPattern, fileType, filesNamed, fitValue, isEmptyValue, MAX_BULK, partReads, patternParts, patternProblems, planChange, propertyReader, renderName, shownAsAmong, shownAsProblem, valueError,
  type HeldValue, type PropertyDef, type PropertyFile, type ShownAs,
} from "@openclapper/model";
import { accessFile, changedOnly } from "./files.ts";
import { hidden, hiddenAmong } from "./gate.ts";
import type { Ctx, Env } from "./index.ts";

interface Def { id: string; name: string; def: PropertyDef; deleted: boolean }

/** The definitions of a project, binned ones too (their values are kept, not shown). */
export async function definitions(env: Env, projectId: string): Promise<Def[]> {
  const { results } = await env.DB.prepare("SELECT id, name, body, deleted_at FROM files WHERE project_id = ?1 AND type = 'property' ORDER BY id")
    .bind(projectId).all<{ id: string; name: string; body: string; deleted_at: string | null }>();
  return results.map((r) => ({ id: r.id, name: r.name, def: JSON.parse(r.body) as PropertyDef, deleted: r.deleted_at !== null }));
}

/** What the project's file types are shown as instead of their names (#609). */
async function shownAsOf(env: Env, projectId: string): Promise<ShownAs> {
  const { results } = await env.DB.prepare("SELECT id, type, created_at, body FROM files WHERE project_id = ?1 AND type = 'naming' AND deleted_at IS NULL")
    .bind(projectId).all<{ id: string; type: string; created_at: string; body: string }>();
  return shownAsAmong(results.map((r) => ({ ...r, body: JSON.parse(r.body) as Record<string, unknown> })));
}

/** The values of these files, by file and definition. */
export async function valuesOf(env: Env, ids: readonly string[]): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < ids.length; i += 500) {
    const { results } = await env.DB.prepare("SELECT file_id, definition_id, value FROM property_values WHERE file_id IN (SELECT value FROM json_each(?1))")
      .bind(JSON.stringify(ids.slice(i, i + 500))).all<{ file_id: string; definition_id: string; value: string }>();
    for (const r of results) out.set(r.file_id, { ...out.get(r.file_id), [r.definition_id]: JSON.parse(r.value) });
  }
  return out;
}

const listed = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
/** Which files named in these values are not there for the caller (gate.ts). */
const unseenIn = async ({ env, tenant }: Pick<Ctx, "env" | "tenant">, values: Iterable<unknown>): Promise<Set<string>> => new Set(tenant.shut ? await hiddenAmong(env, [...new Set([...values].flatMap(listed))], tenant.shut) : []);
const without = (v: unknown, unseen: ReadonlySet<string>): unknown => (listed(v).some((x) => unseen.has(x)) ? (v as string[]).filter((x) => !unseen.has(x)) : v);
/** Values as the caller gets them: a reference to a file that is not there for them is left out, and a value with nothing else. What they set keeps it (setValues). */
export async function seenValues(ctx: Pick<Ctx, "env" | "tenant">, values: Map<string, Record<string, unknown>>): Promise<Map<string, Record<string, unknown>>> {
  const unseen = await unseenIn(ctx, [...values.values()].flatMap((v) => Object.values(v)));
  if (!unseen.size) return values;
  return new Map([...values].map(([file, v]) => [file, Object.fromEntries(Object.entries(v).map(([d, x]) => [d, without(x, unseen)] as const).filter(([, x]) => !isEmptyValue(x)))]));
}

/** Rewrites the "property" references of files from their reference values. */
export const propertyRefs = (env: Env, fileIds: readonly string[]): D1PreparedStatement[] => [
  env.DB.prepare("DELETE FROM refs WHERE from_file IN (SELECT value FROM json_each(?1)) AND kind = 'property'").bind(JSON.stringify(fileIds)),
  env.DB.prepare(
    `INSERT INTO refs (from_file, kind, position, to_file, data)
     SELECT v.file_id, 'property', row_number() OVER (PARTITION BY v.file_id ORDER BY v.definition_id, j.key) - 1, j.value, json_object('property', v.definition_id)
     FROM property_values v JOIN files d ON d.id = v.definition_id JOIN json_each(v.value) j
     WHERE v.file_id IN (SELECT value FROM json_each(?1)) AND json_extract(d.body, '$.field') = 'reference'`,
  ).bind(JSON.stringify(fileIds)),
];

// ---------- Names ----------

/**
 * The name of a new file from its type's naming pattern (04-shots.md, "Names"): the project's pattern file for the type,
 * else the default, which a home always uses (#748); a pattern with a problem is not used. The counter, one per type and
 * root, is raised in the same statement that reads it.
 */
export async function nextName(env: Env, root: NamedRoot, type: string, facts: { device?: string | null; focal?: number | null } = {}): Promise<string> {
  const p = await patternOf(env, root.projectId, type);
  const counter = (await env.DB.prepare(`INSERT INTO ${root.projectId ? "name_counters (project_id" : "home_name_counters (user_id"}, type, next) VALUES (?1, ?2, 1) ON CONFLICT DO UPDATE SET next = next + 1 RETURNING next`)
    .bind(root.projectId ?? root.userId, type).first<{ next: number }>())!.next;
  return renderName(p.pattern, p.digits, { type, label: fileType(type)?.label ?? type, counter, at: new Date(), ...facts });
}

/**
 * The name the next file of the type would get, without raising the counter: a prompt shows it, and a
 * cancelled prompt uses up no number. Another file made meanwhile can take it; the file then gets the next one.
 */
export async function peekName(env: Env, root: NamedRoot, type: string): Promise<string> {
  const p = await patternOf(env, root.projectId, type);
  const row = await env.DB.prepare(`SELECT next FROM ${root.projectId ? "name_counters WHERE project_id" : "home_name_counters WHERE user_id"} = ?1 AND type = ?2`).bind(root.projectId ?? root.userId, type).first<{ next: number }>();
  return renderName(p.pattern, p.digits, { type, label: fileType(type)?.label ?? type, counter: (row?.next ?? 0) + 1, at: new Date() });
}

/** A project, or the home of an account: what names are counted in. */
type NamedRoot = { projectId: string | null; userId: string | null };
/** The project's pattern for the type, else the default; a pattern with a problem is not used. */
async function patternOf(env: Env, projectId: string | null, type: string): Promise<{ pattern: string; digits: number }> {
  const row = projectId && await env.DB.prepare("SELECT body FROM files WHERE project_id = ?1 AND type = 'naming' AND deleted_at IS NULL AND json_extract(body, '$.for') = ?2 ORDER BY created_at, id LIMIT 1")
    .bind(projectId, type).first<{ body: string }>();
  if (row) { const b = JSON.parse(row.body) as { pattern: string; digits: number }; if (!patternProblems(b.pattern, type).length) return b; }
  return defaultPattern(type);
}

// ---------- Search ----------

/**
 * What search looks at for each file: its name and its values as text, read as the clients read them. A composed
 * value can depend on any file of the project (its siblings, the files it refers to), so a project that has one is
 * read whole; else the files that references name are enough (with their values, when files are shown as a property).
 * A file that is not there for the caller (gate.ts) is not read: nothing is found by its name.
 */
export async function searchTexts({ env, tenant }: Ctx, projectId: string | null, files: readonly { id: string; name: string; type: string; created_at: string; ph_taken_at?: string | null }[]): Promise<Map<string, string[]>> {
  if (!projectId || !files.length) return new Map(files.map((f) => [f.id, [f.name]]));
  const shownAs = await shownAsOf(env, projectId), defs = (await definitions(env, projectId)).filter((d) => !d.deleted), byId = new Map(defs.map((d) => [d.id, d.def]));
  type Row = { id: string; name: string; type: string; created_at: string; taken_at: string | null };
  const read = (where: string, bind: string) => env.DB.prepare(`SELECT f.id, f.name, f.type, f.created_at, ph.taken_at FROM files f LEFT JOIN photos ph ON ph.file_id = f.id WHERE f.deleted_at IS NULL AND NOT ${hidden("f", tenant.shut)} AND ${where}`).bind(bind).all<Row>().then((r) => r.results);
  const whole = defs.some((d) => d.def.field === "composed") ? await read("f.project_id = ?1", projectId) : null;
  const found = files.map((f): Row => ({ id: f.id, name: f.name, type: f.type, created_at: f.created_at, taken_at: f.ph_taken_at ?? null }));
  const values = await valuesOf(env, [...new Set([...(whole ?? []), ...found].map((f) => f.id))]);
  const others = whole ?? await read("f.id IN (SELECT value FROM json_each(?1))", JSON.stringify([...new Set([...values.values()].flatMap((v) => Object.entries(v).flatMap(([d, x]) => (byId.has(d) ? filesNamed(byId.get(d)!, x) : []))))]));
  // What labels a file named by a reference: the property its type is shown as, a scene's number.
  if (!whole && (Object.keys(shownAs).length || others.some((f) => f.type === "scene"))) for (const [id, v] of await valuesOf(env, others.map((f) => f.id))) values.set(id, v);
  const asFile = (f: Row): PropertyFile => ({ id: f.id, name: f.name, type: f.type, created_at: f.created_at, values: values.get(f.id), photo: f.taken_at ? { taken_at: f.taken_at } : null });
  const reader = propertyReader(defs, others.map(asFile), shownAs);
  return new Map(found.map((f) => [f.id, [f.name, ...reader.texts(asFile(f)).map((x) => x.text)]]));
}

// ---------- What a definition or a label is made from ----------

/**
 * Refuses a definition that would be made from itself (a reference can be too: it reads as what its files are shown
 * as), and a composed one that names a property this project does not have. One it named before (`was`) and that is purged since may stay: it reads as nothing, and the rest can still change.
 */
export async function assertComposed(env: Env, projectId: string, self: { id: string; name: string }, def: PropertyDef, was: PropertyDef | null) {
  if (def.field !== "composed" && def.field !== "reference") return;
  const { unknown, cycle } = composedProblems(self, def, await definitions(env, projectId), await shownAsOf(env, projectId));
  if (cycle) throw new HttpError(400, `"${self.name}" would be made from itself: ${cycle.join(" → ")}`);
  const had = new Set(patternParts(was?.pattern).flatMap(partReads));
  if (unknown.some((id) => !had.has(id))) throw new HttpError(400, `"${self.name}": its pattern names a property that is not in this project`);
}

/** Refuses a naming file that shows its type as a property that cannot label it. One set before (`was`) may stay when its property is gone since: the name is shown then, and the pattern can still change. */
export async function assertShownAs(env: Env, projectId: string, body: Record<string, unknown>, was: Record<string, unknown> | null) {
  const { for: type, shownAs: id } = body as { for: string; shownAs?: string };
  if (id === undefined || (was?.shownAs === id && was.for === type)) return;
  const problem = shownAsProblem(type, id, (await definitions(env, projectId)).filter((d) => !d.deleted), await shownAsOf(env, projectId));
  if (problem) throw new HttpError(400, `shownAs: ${problem}`);
}

// ---------- A definition changed ----------

/** A value a changed definition cannot keep: the file, and what a client needs to ask for its new value. */
interface Conflict extends HeldValue { name: string; type: string; binned: boolean }

/** A list in parts D1 takes as one bound value each (at most 2 MB). */
function parts<T>(all: readonly T[]): string[] {
  const out: string[] = [];
  let part: string[] = [], size = 0;
  for (const x of all) {
    const s = JSON.stringify(x);
    if (part.length && size + s.length > 500_000) { out.push(`[${part}]`); part = []; size = 0; }
    part.push(s); size += s.length;
  }
  if (part.length) out.push(`[${part}]`);
  return out;
}

/** Writes a definition's changed values; null removes one. A few statements whatever the count, so they fit one batch. */
export function writeValues(env: Env, defId: string, changed: ReadonlyMap<string, unknown>): D1PreparedStatement[] {
  const gone = [...changed].filter(([, v]) => v === null).map(([id]) => id), set = [...changed].filter(([, v]) => v !== null).map(([id, v]) => [id, JSON.stringify(v)]);
  return [
    ...parts(gone).map((p) => env.DB.prepare("DELETE FROM property_values WHERE definition_id = ?1 AND file_id IN (SELECT value FROM json_each(?2))").bind(defId, p)),
    ...parts(set).map((p) => env.DB.prepare(
      `INSERT INTO property_values (file_id, definition_id, value) SELECT json_extract(value, '$[0]'), ?1, json_extract(value, '$[1]') FROM json_each(?2) WHERE true
       ON CONFLICT (file_id, definition_id) DO UPDATE SET value = excluded.value`,
    ).bind(defId, p)),
  ];
}

/**
 * What saving a changed definition does to the values it has, as statements for the save's own batch (#598): a value
 * that converts without a loss is converted, one the caller settled (`resolved`: file id to value, null clears it)
 * is written as given, strictly checked. Any other is a conflict: then nothing may be saved, so no value is ever
 * cleared unasked, not even one the client does not see (a file in the recycle bin, a value set meanwhile).
 * Choices that depend on this one keep what the parent's new value allows, as when a parent is changed on a file.
 */
export async function changeDefinition({ env, tenant }: Ctx, projectId: string, d: { id: string; name: string }, was: PropertyDef, to: PropertyDef, resolved: unknown): Promise<{ conflicts: Conflict[]; stmts: D1PreparedStatement[] }> {
  if (resolved !== undefined && (typeof resolved !== "object" || resolved === null || Array.isArray(resolved))) throw new HttpError(400, "values must be an object of file ids to values");
  const given = new Map(Object.entries((resolved ?? {}) as Record<string, unknown>).map(([k, v]) => [assertUuid(k, "a file id"), isEmptyValue(v) ? null : v]));
  if (given.size) {
    const { n } = (await env.DB.prepare("SELECT count(*) AS n FROM files WHERE project_id = ?1 AND id IN (SELECT value FROM json_each(?2))").bind(projectId, JSON.stringify([...given.keys()])).first<{ n: number }>())!;
    if (n !== given.size) throw new HttpError(400, `"${d.name}": a file with a new value is not in this project`);
  }
  // A file that is not there for the caller is not named in a conflict, and keeps its value: the change is refused.
  const unseen = new Set<string>();
  const held = async (defId: string, parentId: string | undefined) => (await env.DB.prepare(
    `SELECT v.file_id, v.value, p.value AS parent, f.name, f.type, f.deleted_at, ${hidden("f", tenant.shut)} AS shut FROM property_values v JOIN files f ON f.id = v.file_id
     LEFT JOIN property_values p ON p.file_id = v.file_id AND p.definition_id = ?2 WHERE v.definition_id = ?1 ORDER BY f.name COLLATE NOCASE, f.id`,
  ).bind(defId, parentId ?? "").all<{ file_id: string; value: string; parent: string | null; name: string; type: string; deleted_at: string | null; shut: number }>()).results
    .map((r) => { if (r.shut) unseen.add(r.file_id); return r; }).map((r): Conflict => ({ id: r.file_id, name: r.name, type: r.type, binned: r.deleted_at !== null, value: JSON.parse(r.value) as unknown, ...(r.parent === null ? {} : { parent: JSON.parse(r.parent) as unknown }) }));

  const own = await held(d.id, to.dependsOn?.property), names = await unseenIn({ env, tenant }, was.field === "reference" ? own.map((h) => h.value) : []);
  const refuse = () => { throw new HttpError(409, `"${d.name}": something this account does not see has a value that does not fit the change`); };
  const { values, conflicts } = planChange(was, to, own.filter((h) => !given.has(h.id)));
  const shown = conflicts.filter((c) => !unseen.has(c.id) && !listed(c.value).some((x) => names.has(x)));
  if (shown.length) return { conflicts: shown, stmts: [] };
  if (conflicts.length || [...given.keys()].some((id) => unseen.has(id))) refuse();
  const next = new Map<string, unknown>(values);
  // A file that lost its value meanwhile needs no new one.
  for (const h of own) if (given.has(h.id)) {
    const v = given.get(h.id);
    const wrong = v === null ? null : valueError(to, v, h.parent);
    if (wrong) throw new HttpError(400, `"${d.name}" on "${h.name}": ${wrong}`);
    next.set(h.id, v);
  }
  if (to.field === "reference") await assertNamed({ env, tenant }, projectId, d.name, to, own.filter((h) => given.has(h.id)).flatMap((h) => filesNamed(to, next.get(h.id))));

  const changed = new Map(own.map((h) => [h.id, next.get(h.id) ?? null, h.value] as const).filter(([, v, old]) => JSON.stringify(v) !== JSON.stringify(old)).map(([id, v]) => [id, v]));
  for (const h of own) if (changed.has(h.id) && listed(h.value).some((x) => names.has(x) && !listed(changed.get(h.id)).includes(x))) refuse();
  const stmts = writeValues(env, d.id, changed);
  if (was.field === "reference" || to.field === "reference") stmts.push(...parts([...changed.keys()]).flatMap((p) => propertyRefs(env, JSON.parse(p) as string[])));
  const all = await definitions(env, projectId), done = new Set([d.id]);
  // Down the chain: what a choice lost changes what depends on that one.
  for (const wave = [{ id: d.id, to: next }]; wave.length;) {
    const parent = wave.pop()!;
    for (const x of all) {
      if (x.def.dependsOn?.property !== parent.id || done.has(x.id)) continue;
      done.add(x.id);
      const lost = new Map<string, unknown>();
      for (const h of await held(x.id, parent.id)) {
        const fit = fitValue(x.def, h.value, parent.to.has(h.id) ? parent.to.get(h.id) : h.parent);
        if (JSON.stringify(fit) !== JSON.stringify(h.value)) lost.set(h.id, fit);
      }
      stmts.push(...writeValues(env, x.id, lost));
      if (lost.size) wave.push({ id: x.id, to: lost });
    }
  }
  return { conflicts, stmts };
}

// ---------- Setting values ----------

type Change = Record<string, unknown>;

function readChange(v: unknown): Change {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new HttpError(400, "values must be an object of property ids to values");
  const out: Change = {};
  for (const [k, x] of Object.entries(v)) out[assertUuid(k, "a property id")] = x;
  if (Object.keys(out).length > 200) throw new HttpError(400, "at most 200 properties at once");
  return out;
}

/** Refuses a reference to anything but live files of the project that are there for the caller, of a type the property allows. */
async function assertNamed({ env, tenant }: Pick<Ctx, "env" | "tenant">, projectId: string, name: string, def: PropertyDef, ids: readonly string[]) {
  const named = [...new Set(ids)];
  if (!named.length) return;
  const { results } = await env.DB.prepare(`SELECT f.id, f.type FROM files f WHERE f.project_id = ?2 AND f.deleted_at IS NULL AND f.id IN (SELECT value FROM json_each(?1)) AND NOT ${hidden("f", tenant.shut)}`).bind(JSON.stringify(named), projectId).all<{ id: string; type: string }>();
  if (results.length !== named.length) throw new HttpError(400, `"${name}": a file it names is not in this project`);
  const targets = def.targets ?? [];
  if (targets.length && results.some((r) => !targets.includes(r.type))) throw new HttpError(400, `"${name}" points at ${targets.join(" or ")} only`);
}

/**
 * Sets values on files of one project: each property must be live, of this project and attached to
 * the file's type; each value must fit (strictly: an interactive edit). null removes a value. A
 * dependent choice whose parent changed loses a value that no longer fits. A reference must name
 * live files of the project of a type it allows. What a value names that is not there for the caller stays in it: they
 * were not given it (`seenValues`); where only one file fits, such a value is not changed (409).
 */
async function setValues(ctx: Ctx, ids: string[], change: Change) {
  const { env } = ctx;
  const files = await Promise.all(ids.map((id) => accessFile(ctx, id, "editor")));
  const projectId = files[0].project_id;
  if (!projectId || files.some((f) => f.project_id !== projectId)) throw new HttpError(400, "properties are set on files of one project");
  const binned = files.find((f) => f.deleted_at);
  if (binned) throw new HttpError(409, `"${binned.name}" is in the recycle bin; restore it first`);
  const defs = new Map((await definitions(env, projectId)).filter((d) => !d.deleted).map((d) => [d.id, d])), current = await valuesOf(env, ids);
  for (const [id, v] of Object.entries(change)) {
    const d = defs.get(id);
    if (!d) throw new HttpError(400, `no property ${id} in this project`);
    for (const f of files) if (!attachedTo(d.def, f.type)) throw new HttpError(400, `"${d.name}" is not a property of ${fileType(f.type)?.plural.toLowerCase() ?? f.type}`);
    if (v !== null) await assertNamed(ctx, projectId, d.name, d.def, filesNamed(d.def, v));
  }
  const unseen = await unseenIn(ctx, [...current.values()].flatMap((v) => Object.keys(change).map((id) => v[id])));
  const stmts: D1PreparedStatement[] = [];
  const at = new Date().toISOString();
  for (const f of files) {
    const now: Record<string, unknown> = { ...current.get(f.id), ...change };
    for (const id of Object.keys(change)) {
      const d = defs.get(id)!, stays = filesNamed(d.def, current.get(f.id)?.[id]).filter((x) => unseen.has(x));
      if (stays.length && !d.def.many && !isEmptyValue(now[id])) throw new HttpError(409, `"${d.name}": its value names something this account does not see and cannot be changed`);
      if (stays.length) now[id] = [...filesNamed(d.def, now[id]), ...stays];
      const v = now[id];
      if (v !== null && !isEmptyValue(v)) {
        const parent = d.def.dependsOn ? now[d.def.dependsOn.property] : undefined;
        const wrong = valueError(d.def, v, parent);
        if (wrong) throw new HttpError(400, `"${d.name}": ${wrong}`);
      }
    }
    // Dependent choices whose parent was changed keep only what still fits, and so on down the chain (group, department, position).
    for (const moved = new Set(Object.keys(change)), at = [...moved]; at.length;) {
      const parent = at.pop()!;
      for (const d of defs.values()) {
        if (d.def.dependsOn?.property !== parent || moved.has(d.id) || now[d.id] === undefined) continue;
        const fit = fitValue(d.def, now[d.id], now[parent]);
        if (JSON.stringify(fit) !== JSON.stringify(now[d.id])) { now[d.id] = fit; moved.add(d.id); at.push(d.id); }
      }
    }
    for (const [id, v] of Object.entries(now)) {
      if (!(id in change) && v === current.get(f.id)?.[id]) continue;
      stmts.push(v === null || isEmptyValue(v)
        ? env.DB.prepare("DELETE FROM property_values WHERE file_id = ?1 AND definition_id = ?2").bind(f.id, id)
        : env.DB.prepare("INSERT INTO property_values (file_id, definition_id, value) VALUES (?1, ?2, ?3) ON CONFLICT (file_id, definition_id) DO UPDATE SET value = excluded.value").bind(f.id, id, JSON.stringify(v)));
    }
    stmts.push(...propertyRefs(env, [f.id]), env.DB.prepare("UPDATE files SET updated_at = ?2 WHERE id = ?1").bind(f.id, at));
  }
  await env.DB.batch(stmts);
  // Values are the file's own: its watchers read the files that got them.
  changedOnly(ctx, ...ids);
  const after = await seenValues(ctx, await valuesOf(env, ids));
  return { at, values: Object.fromEntries(ids.map((id) => [id, after.get(id) ?? {}])) };
}

export function registerPropertyRoutes(r: Router<Ctx>) {
  /** Values of one file: JSON { values: { <property id>: value | null } } → { values, updated_at } (all of the file's values after, and its new version). */
  r.on("PUT", "/api/files/:id/properties", async (ctx, { id }) => {
    const b = await readObject(ctx.request);
    const fid = assertUuid(id, "id");
    const out = await setValues(ctx, [fid], readChange(b.values));
    return json({ values: out.values[fid], updated_at: out.at });
  });

  /** The same values on many files at once (bulk edit): JSON { ids, values } → { values: { <file id>: values } }. All or none. */
  r.on("POST", "/api/properties/set", async (ctx) => {
    const b = await readObject(ctx.request);
    if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > MAX_BULK) throw new HttpError(400, `ids must be a list of 1 to ${MAX_BULK} file ids`);
    const ids = [...new Set(b.ids.map((x) => assertUuid(x, "ids")))];
    return json({ values: (await setValues(ctx, ids, readChange(b.values))).values });
  });
}
