/**
 * "Copy to a project…" (#748, #743; docs/features/files.md): a file of one's own home, or a person of a project, copied into
 * a project one may change, with what it needs to be whole there: what lies inside it, its internal files, what is placed in
 * it, the photo under it, the template it is made from, a script's checkpoints, the optics presets its photos' frames name.
 * With a person go the pictures of them and their property values, as far as the other project has the same properties; the
 * starters for people it lacks are made there. The copy is detached: nothing in it points back, and nothing of where it
 * came from changes.
 */
import { assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";
import { attachedTo, CONTENT_FOLDER, copyName, defaultKeyOf, fileType, isEmptyValue, MAX_BULK, nameError, placementError, startersFor, valueError, type Body, type CaptureFrame, type PhotoFrame, type PropertyDef } from "@openclapper/model";
import { accessFile, assertPlace, fileOut, fixedOf, inRoot, namesBeside, type Root } from "./files.ts";
import { hidden } from "./gate.ts";
import type { Ctx } from "./index.ts";
import { copyPhotosAcross } from "./photos.ts";
import { ownPresets } from "./presets.ts";
import { definitions, propertyRefs, seenValues, valuesOf } from "./properties.ts";
import { copyRenders, frameStatements } from "./sketches.ts";
import { assertProjectRef } from "./tenancy.ts";

interface Row { id: string; type: string; name: string; container: string | null; internal_of: string | null; fixed: string | null }
const list = (v: readonly unknown[]) => JSON.stringify(v);
/** What a project can hold of a home: no device, layout, remote or settings page, no fixed folder. */
const goes = (f: Row) => !f.fixed && f.type !== "settings" && !!fileType(f.type)?.roots.includes("project");
/** What goes with a person: the folders of their content and pictures, with what is placed in those. Not the locations, scripts and boards their content may name. */
const WITH_PERSON: readonly string[] = [CONTENT_FOLDER, "photo", "sketch", "composition", "template"];

/** The file, checked: the caller's own at home and of a type a project has, or a person of a project they reach; live. */
async function source(ctx: Ctx, id: string) {
  const f = await accessFile(ctx, assertUuid(id, "id"), "viewer"), t = fileType(f.type)!;
  if (!f.home_of && f.type !== "person") throw new HttpError(400, "only a file of your home or a person is copied to a project");
  if (f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
  const wrong = f.fixed ? `the ${f.name} folder cannot be copied` : t.made === "system" ? `the ${f.name} settings page cannot be copied` : t.type === "shortcut" ? "a shortcut is not copied; copy what it opens" : placementError(t, null, "project");
  if (wrong) throw new HttpError(400, wrong);
  return f;
}

/** The file and everything that goes along, each once. What is binned, or not there for the caller, does not. */
async function belongings({ env, tenant }: Ctx, { id, project_id, home_of }: { id: string; project_id: string | null; home_of: string | null }): Promise<Map<string, Row>> {
  const out = new Map<string, Row>(), asked = new Set([id]), fits = (f: Row) => goes(f) && (!project_id || f.id === id || WITH_PERSON.includes(f.type));
  for (let wave = [id]; wave.length;) {
    const rows = (await env.DB.prepare(`SELECT f.id, f.type, f.name, f.container, f.internal_of, f.fixed FROM files f WHERE ${inRoot("f", 2)} AND f.deleted_at IS NULL AND NOT ${hidden("f", tenant.shut)} AND f.id IN (SELECT value FROM json_each(?1))`)
      .bind(list(wave), project_id, home_of).all<Row>()).results.filter(fits);
    for (const f of rows) out.set(f.id, f);
    if (out.size > MAX_BULK) throw new HttpError(400, `at most ${MAX_BULK} files in one copy`);
    // A shortcut in a folder opens what goes along anyway, or is left out below.
    const from = list(rows.filter((f) => f.type !== "shortcut").map((f) => f.id));
    const next = (await env.DB.prepare(
      `SELECT id FROM files WHERE deleted_at IS NULL AND (container IN (SELECT value FROM json_each(?1)) OR internal_of IN (SELECT value FROM json_each(?1)))
       UNION SELECT to_file FROM refs WHERE kind != 'property' AND from_file IN (SELECT value FROM json_each(?1))`,
    ).bind(from).all<{ id: string }>()).results;
    wave = next.map((r) => r.id).filter((x) => !asked.has(x));
    for (const x of wave) asked.add(x);
  }
  const links = (await env.DB.prepare("SELECT from_file, to_file FROM refs WHERE from_file IN (SELECT value FROM json_each(?1))").bind(list([...out.values()].filter((f) => f.type === "shortcut").map((f) => f.id))).all<{ from_file: string; to_file: string }>()).results;
  for (const l of links) if (!out.has(l.to_file)) out.delete(l.from_file);
  return out;
}
const along = (files: ReadonlyMap<string, Row>, id: string) => [...files.values()].filter((f) => f.id !== id).map(({ id: x, type, name }) => ({ id: x, type, name }));
/**
 * Property values of copied files in another project, by what is the same property there: made from the same starter or
 * brought by the app, else of the same name and field type. What a value names goes only as far as it was copied along; a
 * choice by its option's id, else its label. `left`: the properties of the person whose values stay behind, by name.
 */
async function valuesAcross(ctx: Ctx, from: string, to: string, ids: ReadonlyMap<string, string>, types: ReadonlyMap<string, string>, at: string): Promise<{ stmts: D1PreparedStatement[]; left: string[] }> {
  const { env, tenant } = ctx, values = await seenValues(ctx, await valuesOf(env, [...ids.keys()])), stmts: D1PreparedStatement[] = [], left = new Set<string>();
  const used = new Set([...values.values()].flatMap((v) => Object.keys(v)));
  const live = async (project: string) => (await definitions(env, project)).filter((d) => !d.deleted);
  const all = await live(from), here = await live(to);
  // A choice somebody has goes with the one it depends on.
  for (const d of [...all].reverse().concat(all)) if (used.has(d.id) && d.def.dependsOn) used.add(d.def.dependsOn.property);
  const theirs = all.filter((d) => used.has(d.id));
  // The starters for people the project lacks; each after the one it depends on, as the catalogue has them.
  const lacks: string[] = startersFor("person", here).filter((k) => !here.some((d) => d.def.starter === k)), same = new Map<string, { id: string; name: string; def: PropertyDef }>();
  const settings = (await fixedOf(env, { projectId: to, userId: null })).get("settings") ?? null;
  let order = Math.floor(here.reduce((m, d) => Math.max(m, d.def.order), -1));
  for (const d of theirs.sort((a, b) => lacks.indexOf(a.def.starter ?? "") - lacks.indexOf(b.def.starter ?? ""))) {
    const key = d.def.starter ?? d.def.system, name = d.name.trim().toLowerCase();
    const twin = here.find((x) => x.def.field === d.def.field && !!key && (x.def.starter ?? x.def.system) === key) ?? here.find((x) => x.def.field === d.def.field && x.name.trim().toLowerCase() === name);
    if (twin) { same.set(d.id, twin); continue; }
    if (!d.def.starter || !lacks.includes(d.def.starter)) continue;
    const parent = d.def.dependsOn && same.get(d.def.dependsOn.property), def: PropertyDef = { ...d.def, attached: [{ type: "person" }], order: ++order };
    if (parent) def.dependsOn = { property: parent.id, map: d.def.dependsOn!.map }; else delete def.dependsOn;
    const made = { id: crypto.randomUUID(), name: d.name, def };
    same.set(d.id, made);
    stmts.push(env.DB.prepare("INSERT INTO files (id, project_id, type, name, container, created_by, created_at, body, body_version) VALUES (?1, ?2, 'property', ?3, ?4, ?5, ?6, ?7, 1)").bind(made.id, to, made.name, settings, tenant.userId, at, JSON.stringify(def)));
  }
  const fitted = (was: PropertyDef, def: PropertyDef, v: unknown): unknown => {
    if (def.field === "reference") return (v as string[]).flatMap((x) => ids.get(x) ?? []);
    if (def.field !== "choice" && def.field !== "multi") return v;
    const option = (id: string) => def.options?.find((o) => o.id === id)?.id ?? def.options?.find((o) => o.label === was.options?.find((x) => x.id === id)?.label)?.id;
    return Array.isArray(v) ? v.flatMap((x) => option(String(x)) ?? []) : option(String(v));
  };
  const rows: [string, string, string][] = [];
  for (const [file, set] of values) {
    const next: Record<string, unknown> = {};
    for (const d of theirs) if (set[d.id] !== undefined) { const t = same.get(d.id), v = t && attachedTo(t.def, types.get(file) ?? "") ? fitted(d.def, t.def, set[d.id]) : null; if (!isEmptyValue(v)) next[t!.id] = v; }
    for (const d of theirs) {
      if (set[d.id] === undefined) continue;
      const t = same.get(d.id), v = t && next[t.id];
      if (t && v !== undefined && !valueError(t.def, v, t.def.dependsOn ? next[t.def.dependsOn.property] : undefined)) rows.push([ids.get(file)!, t.id, JSON.stringify(v)]); else { if (t) delete next[t.id]; if (types.get(file) === "person") left.add(d.name); }
    }
  }
  if (rows.length) stmts.push(env.DB.prepare("INSERT INTO property_values (file_id, definition_id, value) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), json_extract(value, '$[2]') FROM json_each(?1)").bind(JSON.stringify(rows)), ...propertyRefs(env, [...new Set(rows.map((r) => r[0]))]));
  return { stmts, left: [...left] };
}
/** What of a person is no value and stays behind too, named like the section it stands in: their account may be nobody in the other project. */
const accountLeft = async ({ env }: Ctx, id: string): Promise<string[]> => ((await env.DB.prepare("SELECT 1 FROM files WHERE id = ?1 AND json_extract(body, '$.account') IS NOT NULL").bind(id).first()) ? ["Account"] : []);
const checkpointsOf = async (ctx: Ctx, ids: readonly string[]) => (await ctx.env.DB.prepare("SELECT id FROM checkpoints WHERE file_id IN (SELECT value FROM json_each(?1))").bind(list(ids)).all<{ id: string }>()).results.map((c) => c.id);

const typesOf = (files: ReadonlyMap<string, Row>) => new Map([...files].map(([id, f]) => [id, f.type]));

export function registerCopyRoutes(r: Router<Ctx>) {
  /** What a copy would take along, to say before it is made: { along: [{ id, type, name }], checkpoints, left }; `left`: the properties whose values `?project_id=` has no place for, and "Account" when the person is linked to one. */
  r.on("GET", "/api/files/:id/copy-to", async (ctx, { id }) => {
    const f = await source(ctx, id), files = await belongings(ctx, f), to = ctx.url.searchParams.get("project_id");
    const left = f.project_id && to ? (await valuesAcross(ctx, f.project_id, (await assertProjectRef(ctx, assertUuid(to, "project_id"))).id, new Map([...files.keys()].map((x) => [x, x])), typesOf(files), "")).left.concat(await accountLeft(ctx, f.id)) : [];
    return json({ along: along(files, f.id), checkpoints: (await checkpointsOf(ctx, [...files.keys()])).length, left });
  });

  /**
   * JSON { id (the copy's), project_id, container?, name? } → { file, along } (201). Without a `container` it goes to its
   * type's default folder there, as what goes along always does. Sent again with the same id it answers with the copy.
   */
  r.on("POST", "/api/files/:id/copy-to", async (ctx, { id }) => {
    const { env, tenant } = ctx, b = await readObject(ctx.request);
    const src = await source(ctx, id), copyId = assertUuid(b.id, "id"), project = (await assertProjectRef(ctx, assertUuid(b.project_id, "project_id"))).id;
    if (src.project_id === project) throw new HttpError(400, "the file is in this project already; duplicate it there");
    if (await env.DB.prepare("SELECT 1 FROM files WHERE id = ?1").bind(copyId).first()) {
      if ((await accessFile(ctx, copyId, "editor")).project_id !== project) throw new HttpError(409, "id is taken");
      return json({ file: await fileOut(ctx, copyId), along: [], left: [] });
    }
    const root: Root = { kind: "project", projectId: project, userId: null }, t = fileType(src.type)!;
    const wrongName = b.name === undefined ? null : nameError(b.name);
    if (wrongName) throw new HttpError(400, wrongName);
    const folders = await fixedOf(env, root), placeOf = (type: string) => folders.get(defaultKeyOf(type) ?? "") ?? null;
    const container = b.container === undefined ? placeOf(src.type) : b.container === null ? null : assertUuid(b.container, "container");
    await assertPlace(ctx, root, container, [{ id: src.id, type: t }]);
    const wanted = b.name === undefined ? src.name : (b.name as string).trim(), beside = await namesBeside(env, { name: wanted, type: src.type, internal_of: null }, root, container);
    const name = b.name === undefined && beside.some((n) => n.trim().toLowerCase() === wanted.toLowerCase()) ? copyName(wanted, beside) : wanted;

    const files = await belongings(ctx, src), ids = new Map([...files.keys()].map((x) => [x, x === src.id ? copyId : crypto.randomUUID()])), at = new Date().toISOString();
    const to = (x: string | null) => (x ? ids.get(x) ?? null : null);
    // Each where it was among what is copied; what comes along from elsewhere starts in its type's folder, as a file made in the project.
    const rows = [...files.values()].map((f) => (f.id === src.id ? [f.id, copyId, name, container, null] : [f.id, ids.get(f.id)!, f.name, to(f.container) ?? (to(f.internal_of) ? null : placeOf(f.type)), to(f.internal_of)]));
    const map = JSON.stringify(Object.fromEntries(ids)), all = list([...ids.keys()]);
    const stmts: D1PreparedStatement[] = [
      env.DB.prepare(
        `INSERT INTO files (id, project_id, type, name, container, internal_of, created_by, created_at, body, body_version)
         SELECT json_extract(j.value, '$[1]'), ?2, f.type, json_extract(j.value, '$[2]'), json_extract(j.value, '$[3]'), json_extract(j.value, '$[4]'), ?3, ?4, f.body, f.body_version
         FROM json_each(?1) j JOIN files f ON f.id = json_extract(j.value, '$[0]')`,
      ).bind(list(rows), project, tenant.userId, at),
      // References among the copies. One to something that stays behind goes, and the body says so below; the photo a sketch is drawn on has no other word for it and shows as missing.
      env.DB.prepare(
        `INSERT INTO refs (from_file, kind, position, to_file, data) SELECT m.value, r.kind, r.position, coalesce(t.value, r.to_file), r.data
         FROM refs r JOIN json_each(?1) m ON m.key = r.from_file LEFT JOIN json_each(?1) t ON t.key = r.to_file WHERE r.kind != 'property' AND (t.value IS NOT NULL OR r.kind = 'base')`,
      ).bind(map),
      env.DB.prepare(
        `INSERT INTO checkpoints (id, file_id, name, auto, created_at, created_by, body, body_version)
         SELECT json_extract(c.value, '$[1]'), m.value, k.name, k.auto, k.created_at, k.created_by, k.body, k.body_version FROM json_each(?2) c JOIN checkpoints k ON k.id = json_extract(c.value, '$[0]') JOIN json_each(?1) m ON m.key = k.file_id`,
      ).bind(map, list((await checkpointsOf(ctx, [...files.keys()])).map((x) => [x, crypto.randomUUID()]))),
    ];
    // Bodies that name files: those copied along are the copies, those left behind are gone for it.
    const gone = (await env.DB.prepare(`SELECT DISTINCT r.from_file, r.to_file FROM refs r WHERE r.kind NOT IN ('property', 'base') AND r.from_file IN (SELECT value FROM json_each(?1)) AND r.to_file NOT IN (SELECT value FROM json_each(?1))`)
      .bind(all).all<{ from_file: string; to_file: string }>()).results;
    for (const f of files.values()) {
      const ft = fileType(f.type)!;
      if (!ft.remap && !ft.forget) continue;
      const was = await env.DB.prepare("SELECT body FROM files WHERE id = ?1").bind(f.id).first<{ body: string }>(), left = new Set(gone.filter((g) => g.from_file === f.id).map((g) => g.to_file));
      let body = JSON.parse(was!.body) as Body;
      if (left.size && ft.forget) body = ft.forget(body, left);
      if (ft.remap) body = ft.remap(body, ids);
      stmts.push(env.DB.prepare("UPDATE files SET body = ?2 WHERE id = ?1").bind(ids.get(f.id), JSON.stringify(body)));
    }
    let left: string[] = [];
    if (src.project_id) {
      // A person's account may be nobody in the other project; the link is offered again there.
      stmts.push(env.DB.prepare("UPDATE files SET body = '{}' WHERE id = ?1").bind(copyId));
      const values = await valuesAcross(ctx, src.project_id, project, ids, typesOf(files), at);
      stmts.push(...values.stmts);
      left = values.left.concat(await accountLeft(ctx, src.id));
    }
    // Photos, with the presets their frames name: those that go along are the copies, one's others get into the project as with a photo taken there.
    const photos = [...files.values()].filter((f) => f.type === "photo");
    if (photos.length) {
      stmts.push(...(await copyPhotosAcross(env, new Map(photos.map((f) => [f.id, ids.get(f.id)!])))));
      const framed = (await env.DB.prepare("SELECT f.id, json_extract(f.body, '$.frames') AS frames, ph.frame FROM files f JOIN photos ph ON ph.file_id = f.id WHERE f.id IN (SELECT value FROM json_each(?1)) AND (ph.frame IS NOT NULL OR json_type(f.body, '$.frames') IS NOT NULL)")
        .bind(list(photos.map((f) => f.id))).all<{ id: string; frames: string | null; frame: string | null }>()).results
        .map((f) => ({ id: f.id, frames: f.frames ? (JSON.parse(f.frames) as PhotoFrame[]) : null, frame: f.frame ? (JSON.parse(f.frame) as CaptureFrame) : null }));
      const copied = <F extends { preset?: string | null }>(f: F): F => (f.preset && ids.has(f.preset.toLowerCase()) ? { ...f, preset: ids.get(f.preset.toLowerCase())! } : f);
      const every = framed.flatMap((f) => [...(f.frames ?? []), ...(f.frame ? [f.frame] : [])]).filter((f) => copied(f) === f), own = await ownPresets(ctx, project, every, at, src.project_id ? { projectId: src.project_id } : null);
      stmts.push(...own.stmts);
      for (const f of framed) {
        const copy = ids.get(f.id)!;
        if (f.frame) stmts.push(env.DB.prepare("UPDATE photos SET frame = ?2 WHERE file_id = ?1").bind(copy, JSON.stringify(own.of(copied(f.frame)))));
        if (!f.frames) continue;
        const frames = f.frames.map((x) => own.of(copied(x)));
        stmts.push(env.DB.prepare("UPDATE files SET body = json_set(body, '$.frames', json(?2)) WHERE id = ?1").bind(copy, JSON.stringify(frames)), ...frameStatements(env, copy, frames));
      }
    }
    await env.DB.batch(stmts);
    await copyRenders(env, new Map([...files.values()].filter((f) => fileType(f.type)?.rendered).map((f) => [f.id, ids.get(f.id)!])));
    return json({ file: await fileOut(ctx, copyId), along: along(files, src.id).map((f) => ({ ...f, id: ids.get(f.id)! })), left }, 201);
  });
}
