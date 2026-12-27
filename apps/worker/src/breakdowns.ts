/**
 * Breaking a checkpoint of a script down (docs/features/script.md, "The breakdown"; #619). What it changes is worked out
 * and reviewed in the client (packages/model, breakdownReview.ts); here the reviewed plan is checked against the project as it is
 * now and applied in one batch: all of it or nothing. What does not fit any more is named, file by file, and the client
 * compares again. Each breakdown keeps what it settled and what it changed, so the last one can be undone.
 */
import { assertUuid, HttpError, json, readJson, type Router } from "@openclapper/service-kit";
import {
  attachedTo, fileType, filesNamed, isBreakdownType, isEmptyValue, planError, valueError,
  type BreakdownPlan, type BreakdownState,
} from "@openclapper/model";
import { findCheckpoint, scriptOf } from "./checkpoints.ts";
import { inBin, outOfBin } from "./files.ts";
import type { Ctx, Env } from "./index.ts";
import { definitions, propertyRefs, valuesOf, writeValues } from "./properties.ts";
import { systemStatements } from "./system.ts";

interface Row { id: string; checkpoint_id: string | null; at: string; by: string | null; state: string; undo?: string }
/** What a breakdown changed, to go back: values as [before, after] by scene and definition. */
interface Undo { made: string[]; folder: string | null; renamed: BreakdownPlan["rename"]; binned: string[]; restored: string[]; values: Record<string, Record<string, [unknown, unknown]>> }
interface Problem { file: string; name: string; reason: string }
/** How many breakdowns of a script are kept. */
const KEEP = 20;

const toApi = (r: Row) => ({ id: r.id, checkpoint: r.checkpoint_id, at: r.at, by: r.by, state: JSON.parse(r.state) as BreakdownState });
/** A script's last breakdown. */
const lastOf = (env: Env, fileId: string) => env.DB.prepare("SELECT id, checkpoint_id, at, by, state, undo FROM breakdowns WHERE file_id = ?1 ORDER BY at DESC, rowid DESC LIMIT 1").bind(fileId).first<Row>();
const list = (v: readonly unknown[]) => JSON.stringify(v);
const equal = (a: unknown, b: unknown) => (isEmptyValue(a) && isEmptyValue(b)) || JSON.stringify(a) === JSON.stringify(b);
/** What a breakdown makes, renames and links. */
const ofBreakdown = (type: string) => type === "set" || isBreakdownType(type);

interface Known { id: string; type: string; name: string; project_id: string | null; deleted_at: string | null; deleted_with: string | null }
async function filesById(env: Env, ids: Iterable<string>): Promise<Map<string, Known>> {
  const all = [...new Set(ids)], out = new Map<string, Known>();
  for (let i = 0; i < all.length; i += 2000) for (const f of (await env.DB.prepare("SELECT id, type, name, project_id, deleted_at, deleted_with FROM files WHERE id IN (SELECT value FROM json_each(?1))").bind(list(all.slice(i, i + 2000))).all<Known>()).results) out.set(f.id, f);
  return out;
}

export function registerBreakdownRoutes(r: Router<Ctx>) {
  /** The last breakdown of a script: what it settled, for the next one's comparison and the editor's links; null before the first. */
  r.on("GET", "/api/files/:id/breakdown", async (ctx, { id }) => {
    const f = await scriptOf(ctx, id, "viewer"), row = await lastOf(ctx.env, f.id);
    return json({ breakdown: row && toApi(row) });
  });

  /**
   * Breaks a checkpoint down: JSON, a `BreakdownPlan`. Refused whole with 409 and `problems` (file, name, reason) when the
   * project is not as the plan saw it, or another breakdown came first. Sent again with its id it answers as before.
   */
  r.on("POST", "/api/files/:id/checkpoints/:checkpoint/breakdown", async (ctx, { id, checkpoint }) => {
    const { env, tenant } = ctx, f = await scriptOf(ctx, id, "editor"), projectId = f.project_id!, point = await findCheckpoint(env, f.id, checkpoint);
    const raw = await readJson<unknown>(ctx.request), wrong = planError(raw);
    if (wrong) throw new HttpError(400, wrong);
    const p = raw as BreakdownPlan;
    const done = await env.DB.prepare("SELECT id, file_id, checkpoint_id, at, by, state FROM breakdowns WHERE id = ?1").bind(p.id).first<Row & { file_id: string }>();
    if (done) { if (done.file_id !== f.id || done.checkpoint_id !== point) throw new HttpError(409, "id is another breakdown already"); return json({ breakdown: toApi(done) }); }
    if (((await lastOf(env, f.id))?.id ?? null) !== p.after) return json({ error: "the script was broken down meanwhile", problems: [] }, 409);

    const at = new Date().toISOString(), system = await systemStatements(env, projectId, "script", tenant.userId, at);
    if (system.length) await env.DB.batch(system);
    const defs = new Map((await definitions(env, projectId)).flatMap((d) => (d.def.system ? [[d.def.system, d] as const] : [])));

    // ---------- Against the project as it is ----------
    const problems: Problem[] = [], made = new Map(p.make.map((m) => [m.id, m])), bin = new Set(p.bin), restore = new Set(p.restore);
    const files = await filesById(env, [...made.keys(), ...p.rename.map((x) => x.id), ...p.bin, ...p.restore, ...(p.folder ? [p.folder.id] : []), ...Object.keys(p.values), ...Object.values(p.values).flatMap((v) => Object.values(v).flatMap((x) => (Array.isArray(x) ? x.filter((y) => typeof y === "string") : [])))]);
    const here = (x: string) => { const k = files.get(x); return k?.project_id === projectId ? k : undefined; };
    const live = (x: string) => { const k = here(x); return k && !k.deleted_at ? k : undefined; };
    const not = (file: string, reason: string) => { if (!problems.some((x) => x.file === file && x.reason === reason)) problems.push({ file, name: made.get(file)?.name ?? here(file)?.name ?? "A file", reason }); };
    for (const m of made.keys()) if (files.has(m)) throw new HttpError(409, "a new file's id is taken");
    if (p.folder && (p.folder.name !== undefined ? files.has(p.folder.id) : live(p.folder.id)?.type !== "folder")) not(p.folder.id, "is no folder of this project");
    for (const x of p.rename) { const k = live(x.id); if (!k || !ofBreakdown(k.type)) not(x.id, "is gone"); else if (k.name !== x.from) not(x.id, "was renamed meanwhile"); }
    for (const x of bin) { const k = live(x); if (!k || !isBreakdownType(k.type)) not(x, "is gone"); }
    for (const x of restore) { const k = here(x); if (!k?.deleted_at || k.deleted_with || !ofBreakdown(k.type)) not(x, "is not in the recycle bin any more"); }
    const changing = Object.keys(p.values), now = await valuesOf(env, changing.filter((x) => !made.has(x)));
    const undo: Undo = { made: [...made.keys()], folder: p.folder?.name !== undefined ? p.folder.id : null, renamed: p.rename, binned: [...bin], restored: [...restore], values: {} };
    const write = new Map<string, Map<string, unknown>>();
    /** The type a file has once the plan is applied; undefined when it is not there then. */
    const typeAfter = (x: string) => made.get(x)?.type ?? (bin.has(x) ? undefined : restore.has(x) ? here(x)?.type : live(x)?.type) ?? (x === f.id ? "script" : undefined);
    for (const [file, values] of Object.entries(p.values)) {
      if (typeAfter(file) !== "scene") { not(file, "is gone"); continue; }
      for (const [key, v] of Object.entries(values)) {
        const d = defs.get(key)!, before = now.get(file)?.[d.id] ?? null;
        if (!attachedTo(d.def, "scene")) throw new HttpError(400, `"${d.name}" is not a property of scenes`);
        if (!made.has(file) && !equal(before, p.saw[file]?.[key])) { not(file, `“${d.name}” was changed meanwhile`); continue; }
        const bad = isEmptyValue(v) ? null : valueError(d.def, v);
        if (bad) throw new HttpError(400, `"${d.name}": ${bad}`);
        // A file the list had already may be in the recycle bin: it comes back there when it is restored.
        const had = new Set(filesNamed(d.def, before));
        for (const to of filesNamed(d.def, v)) if (!had.has(to)) { const type = typeAfter(to); if (!type) not(to, "is gone"); else if (!d.def.targets!.includes(type)) throw new HttpError(400, `"${d.name}" refers to ${d.def.targets!.map((x) => fileType(x)?.plural.toLowerCase() ?? x).join(" or ")} only`); }
        const set = isEmptyValue(v) ? null : v;
        if (!made.has(file)) (undo.values[file] ??= {})[d.id] = [before, set];
        let of = write.get(d.id);
        if (!of) write.set(d.id, of = new Map());
        of.set(file, set);
      }
    }
    if (problems.length) return json({ error: "the project was changed since the review", problems }, 409);

    // ---------- All of it, or nothing ----------
    const inside = p.folder?.id ?? null, stmts: D1PreparedStatement[] = [];
    if (p.folder?.name !== undefined) stmts.push(env.DB.prepare("INSERT INTO files (id, project_id, type, name, created_by, created_at, body, body_version) VALUES (?1, ?2, 'folder', ?3, ?4, ?5, ?6, ?7)").bind(inside, projectId, p.folder.name, tenant.userId, at, JSON.stringify(fileType("folder")!.empty()), fileType("folder")!.version));
    const rows = p.make.map((m) => { const t = fileType(m.type)!; return [m.id, m.type, m.name.trim(), JSON.stringify(t.empty()), t.version]; });
    for (let i = 0; i < rows.length; i += 1000) stmts.push(env.DB.prepare(
      `INSERT INTO files (id, project_id, type, name, container, created_by, created_at, body, body_version)
       SELECT json_extract(value, '$[0]'), ?2, json_extract(value, '$[1]'), json_extract(value, '$[2]'), ?3, ?4, ?5, json_extract(value, '$[3]'), json_extract(value, '$[4]') FROM json_each(?1)`,
    ).bind(list(rows.slice(i, i + 1000)), projectId, inside, tenant.userId, at));
    if (restore.size) stmts.push(...outOfBin(env, [...restore], at));
    stmts.push(...names(env, p.rename.map((x) => [x.id, x.to.trim()]), at));
    for (const [def, of] of write) stmts.push(...writeValues(env, def, of));
    stmts.push(...valued(env, changing, at));
    if (bin.size) stmts.push(inBin(env, [...bin], at));
    stmts.push(
      env.DB.prepare("INSERT INTO breakdowns (id, file_id, checkpoint_id, after, at, by, state, undo) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(p.id, f.id, point, p.after ?? "", at, tenant.userId, JSON.stringify(p.state), JSON.stringify(undo)),
      env.DB.prepare("DELETE FROM breakdowns WHERE file_id = ?1 AND id NOT IN (SELECT id FROM breakdowns WHERE file_id = ?1 ORDER BY at DESC, rowid DESC LIMIT ?2)").bind(f.id, KEEP),
    );
    try { await env.DB.batch(stmts); } catch (e) {
      // Another breakdown between the look above and this: the index lets one through.
      if (((await lastOf(env, f.id))?.id ?? null) !== p.after) return json({ error: "the script was broken down meanwhile", problems: [] }, 409);
      throw e;
    }
    return json({ breakdown: { id: p.id, checkpoint: point, at, by: tenant.userId, state: p.state } }, 201);
  });

  /**
   * Undoes the last breakdown: what it made goes to the recycle bin, what it binned comes back, names and values are as
   * before where they are still what it wrote; what was changed since stays (`left`), and so does what it made that is in use by
   * now (`kept`): a scene a shot names, with what that scene names. What it settled is forgotten, so the one before
   * it is the last again.
   */
  r.on("DELETE", "/api/files/:id/breakdown/:breakdown", async (ctx, { id, breakdown }) => {
    const { env } = ctx, f = await scriptOf(ctx, id, "editor"), row = await lastOf(env, f.id);
    if (!row || row.id !== assertUuid(breakdown, "breakdown")) throw new HttpError(409, "only the last breakdown can be undone");
    const u = JSON.parse(row.undo!) as Undo, at = new Date().toISOString();
    const files = await filesById(env, [...u.made, ...u.renamed.map((x) => x.id), ...u.binned, ...u.restored, ...Object.keys(u.values)]), live = (x: string) => { const k = files.get(x); return !!k && !k.deleted_at; };
    const again = u.binned.filter((x) => { const k = files.get(x); return !!k?.deleted_at && !k.deleted_with; });
    const renamed = u.renamed.filter((x) => files.get(x.id)?.name === x.to.trim()), now = await valuesOf(env, Object.keys(u.values));
    const defs = new Set((await definitions(env, f.project_id!)).map((d) => d.id)), write = new Map<string, Map<string, unknown>>(), back = new Set<string>(renamed.map((x) => x.id)), left = new Set<string>(u.renamed.filter((x) => files.has(x.id) && !renamed.includes(x)).map((x) => x.id));
    for (const [file, of] of Object.entries(u.values)) for (const [def, [before, after]] of Object.entries(of)) {
      if (!files.has(file) || !defs.has(def)) continue;
      if (!equal(now.get(file)?.[def], after)) { left.add(file); continue; }
      back.add(file);
      let v = write.get(def);
      if (!v) write.set(def, v = new Map());
      v.set(file, before);
    }
    const made = [...u.made, ...u.restored].filter(live), kept = await inUse(env, made, (from, def) => !!def && !!write.get(def)?.has(from));
    const toBin = made.filter((x) => !kept.has(x)), stmts: D1PreparedStatement[] = [];
    if (again.length) stmts.push(...outOfBin(env, again, at));
    stmts.push(...names(env, renamed.map((x) => [x.id, x.from]), at));
    for (const [def, of] of write) stmts.push(...writeValues(env, def, of));
    stmts.push(...valued(env, Object.keys(u.values).filter((x) => back.has(x)), at));
    if (toBin.length) stmts.push(inBin(env, toBin, at));
    // Its folder too, unless something else lies in it by now.
    if (u.folder) stmts.push(env.DB.prepare("UPDATE files SET deleted_at = ?2, deleted_with = NULL WHERE id = ?1 AND deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM files x WHERE x.container = ?1 AND x.deleted_at IS NULL)").bind(u.folder, at));
    stmts.push(env.DB.prepare("DELETE FROM breakdowns WHERE id = ?1").bind(row.id));
    await env.DB.batch(stmts);
    const last = await lastOf(env, f.id);
    return json({ breakdown: last && toApi(last), binned: toBin.length, restored: again.length, changed: back.size, left: left.size, kept: kept.size });
  });
}

/**
 * Which of a breakdown's files stay when it is undone: those a file it did not make points at by now (a shot's Scene, a
 * board they lie on), and what these name in turn. `going`: a property's value that the undo itself takes back.
 */
async function inUse(env: Env, ids: readonly string[], going: (from: string, definition: string | null) => boolean): Promise<Set<string>> {
  const own = new Set(ids), named = new Map<string, string[]>(), kept = new Set<string>();
  for (let i = 0; i < ids.length; i += 2000) {
    const { results } = await env.DB.prepare(
      `SELECT r.from_file, r.to_file, json_extract(r.data, '$.property') AS definition FROM refs r JOIN files f ON f.id = r.from_file
       WHERE f.deleted_at IS NULL AND r.to_file IN (SELECT value FROM json_each(?1))`,
    ).bind(list(ids.slice(i, i + 2000))).all<{ from_file: string; to_file: string; definition: string | null }>();
    for (const r of results) { if (own.has(r.from_file)) named.set(r.from_file, [...(named.get(r.from_file) ?? []), r.to_file]); else if (!going(r.from_file, r.definition)) kept.add(r.to_file); }
  }
  // A set grows while it is walked: what a kept one names is looked at too.
  for (const x of kept) for (const to of named.get(x) ?? []) kept.add(to);
  return kept;
}

/** Names many files at once. */
const names = (env: Env, to: [string, string][], at: string): D1PreparedStatement[] => (to.length ? [env.DB.prepare(
  "UPDATE files SET name = json_extract(j.value, '$[1]'), updated_at = ?2 FROM json_each(?1) j WHERE files.id = json_extract(j.value, '$[0]')",
).bind(list(to), at)] : []);
/** After values were written: the references they keep, and when the files changed. */
const valued = (env: Env, ids: string[], at: string): D1PreparedStatement[] => (ids.length ? [...propertyRefs(env, ids), env.DB.prepare("UPDATE files SET updated_at = ?2 WHERE id IN (SELECT value FROM json_each(?1))").bind(list(ids), at)] : []);
