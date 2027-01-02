import {
  BIN_RETENTION_DAYS, canBeInternal, defaultFolders, defaultKeyOf, checkFile, containerTypes, copyName, copyStem, matchesSearch, FIXED_FOLDERS, fileType, SETTINGS_PAGE_NAMES, SETTINGS_PAGES, type SettingsPage, fileTypes, isCompositionType, MAX_BULK, MAX_CONTAINER_DEPTH,
  insideError, CONTENT_FOLDER, isContentFolder, nameError, placementError, siblingNames, type Body, type FileType, type PresetBody, type PropertyDef, type Ref, type RootKind, type Shut, accountOf, keepGuarded, keepShut, withoutShut, isInstance } from "@openclapper/model";
import { changeContent, copyInto, listedAgain, sinceThen, unchanged, untilApplied, wholeList } from "./content.ts";
import { keptOwn, writeEntryRefs } from "./entries.ts";
import { hidden, hiddenId, notForThisAccount, shutFolders } from "./gate.ts";
import { tellRoom } from "./live.ts";
import { assertAccount } from "./members.ts";
import { assertUuid, HttpError, json, readObject, type Router } from "@openclapper/service-kit";
import type { Ctx, Env } from "./index.ts";
import { assertNobodyEdits, assertNotLocked, lockAbove, assertPresetChange, assertPresetsFree, copyFrames, copyRenders, removeRenders, renderKeys } from "./sketches.ts";
import { copyPhotos, objectsOf, removeOrphans } from "./photos.ts";
import { assertComposed, assertShownAs, changeDefinition, nextName, searchTexts, seenValues, valuesOf } from "./properties.ts";
import { systemStatements } from "./system.ts";
import { assertProject, assertProjectRef, assertRole, touch, type Access, type Role } from "./tenancy.ts";

/**
 * Files (docs/rewrite/07-organisation.md, 10-conclusion.md): one set of routes for every type. A
 * file is one row with the same columns whatever it is, plus its body, which `@openclapper/model`
 * checks on every save. A file belongs to a project (access by the caller's role there, tenancy.ts)
 * or to the caller's account home (only theirs). What of a root is not there for an account without a feature is in
 * gate.ts: every list leaves it out (`hidden`), every check answers as if it did not exist.
 *
 * The recycle bin: binning marks a file and takes along everything inside it and its internal
 * files (`deleted_with`); restoring brings them back together. References are left alone, so a
 * binned file shows as missing where it was used and is back everywhere once restored.
 */

interface FileRow {
  id: string; project_id: string | null; home_of: string | null; type: string; name: string; container: string | null; internal_of: string | null;
  fixed: string | null; created_at: string; updated_at: string | null; created_by: string | null; deleted_at: string | null; deleted_with: string | null;
  /** Not there for the caller (gate.ts). */ shut?: number;
  lock_by: string | null; lock_until: string | null; body_version: number; body?: string; ws?: string | null; binned_with?: number; /** When its picture was stored, '' before; null for a type without one. */ rendered?: string | null; /** A script's last breakdown. */ breakdown?: string | null;
  // A photo's facts (LEFT JOIN photos); all null for any other file.
  ph_origin?: string | null; ph_media_type?: string | null; ph_taken_at?: string | null; ph_width?: number | null; ph_height?: number | null;
  ph_original?: number | null; ph_preview?: number | null; ph_thumbnail?: number | null; ph_aov_h?: number | null; ph_aov_v?: number | null; ph_aov_source?: string | null; ph_device?: string | null; ph_frame?: string | null; ph_frames?: string | null; ph_taken_hidden?: number | null; ph_readout?: string | null;
}
/** Everything but the body: a list never carries bodies unless asked. */
const COLS = "f.id, f.project_id, f.home_of, f.type, f.name, f.container, f.internal_of, f.fixed, f.created_at, f.updated_at, f.created_by, f.deleted_at, f.deleted_with, f.lock_by, f.lock_until, f.body_version, CASE WHEN f.type IN ('sketch', 'board', 'composition', 'template', 'progression', 'timeline') THEN coalesce((SELECT re.at FROM renders re WHERE re.file_id = f.id AND re.part = 'thumbnail'), '') END AS rendered, CASE WHEN f.type = 'script' THEN (SELECT b.id FROM breakdowns b WHERE b.file_id = f.id ORDER BY b.at DESC, b.rowid DESC LIMIT 1) END AS breakdown";
/** A photo's facts next to its file: joined into every list and single read, so Media needs one request. */
const PHOTO_COLS = "ph.origin AS ph_origin, ph.media_type AS ph_media_type, ph.taken_at AS ph_taken_at, ph.width AS ph_width, ph.height AS ph_height, ph.original_bytes AS ph_original, ph.preview_bytes AS ph_preview, ph.thumbnail_bytes AS ph_thumbnail, ph.aov_horizontal AS ph_aov_h, ph.aov_vertical AS ph_aov_v, ph.aov_source AS ph_aov_source, ph.device_id AS ph_device, ph.frame AS ph_frame, CASE WHEN ph.file_id IS NOT NULL THEN json_extract(f.body, '$.frames') END AS ph_frames, CASE WHEN ph.file_id IS NOT NULL THEN json_extract(f.body, '$.takenHidden') END AS ph_taken_hidden, CASE WHEN ph.file_id IS NOT NULL THEN json_extract(f.body, '$.readout') END AS ph_readout";
const PHOTO_JOIN = "LEFT JOIN photos ph ON ph.file_id = f.id";

export interface Root { kind: RootKind; projectId: string | null; userId: string | null }
const rootOf = (f: FileRow): Root => ({ kind: f.home_of ? "home" : "project", projectId: f.project_id, userId: f.home_of });
const sameRoot = (a: Root, b: Root) => a.projectId === b.projectId && a.userId === b.userId;
/** SQL: the row is of the root bound at ?n and ?n+1 (`IS` also matches the NULL of the other kind). */
export const inRoot = (alias: string, n: number) => `${alias}.project_id IS ?${n} AND ${alias}.home_of IS ?${n + 1}`;

/** The names a copy of a file must differ from, in the place it goes to: those that begin like it are read, the shared rule says which of them count. */
export async function namesBeside(env: Env, f: Pick<FileRow, "name" | "type" | "internal_of">, root: Root, container: string | null): Promise<string[]> {
  const stem = copyStem(f.name).slice(0, 100);
  const { results } = await env.DB.prepare(`SELECT f.name, f.type, f.container, f.internal_of FROM files f WHERE ${inRoot("f", 1)} AND f.deleted_at IS NULL AND substr(f.name, 1, ?4) = ?3 COLLATE NOCASE`)
    .bind(root.projectId, root.userId, stem, stem.length).all<{ name: string; type: string; container: string | null; internal_of: string | null }>();
  return siblingNames(results, { type: f.type, container, internal_of: f.internal_of });
}

/** The most files one page of a list holds. */
const MAX_PAGE = 2000;
const now = () => new Date().toISOString();
const list = (ids: readonly string[]) => JSON.stringify(ids);
const parseBody = (f: FileRow): Body => JSON.parse(f.body ?? "{}") as Body;

/** A file as the caller gets it; `folders`: those that are not there for them (`shutFolders`), a file in one is shown at the top. */
function toApi(a: Access, f: FileRow, withBody: boolean, folders: ReadonlySet<string>) {
  const locked = f.lock_until !== null && f.lock_until > now();
  return {
    id: f.id, project_id: f.project_id, home: f.home_of !== null, type: f.type, name: f.name, container: f.container && folders.has(f.container) ? null : f.container, internal_of: f.internal_of, fixed: f.fixed,
    created_at: f.created_at, updated_at: f.updated_at, created_by: f.created_by, deleted_at: f.deleted_at,
    lock: locked ? { by: f.lock_by, until: f.lock_until } : null,
    body_version: f.body_version,
    ...(withBody ? { body: withoutShut(f.type, parseBody(f), a.tenant.shut) } : {}),
    // A sketch, a board, a composition, a template, a progression or a timeline: whether an editor stored its picture and thumbnail, and when they were made.
    ...(f.rendered != null ? { rendered: !!f.rendered } : {}), ...(f.rendered ? { rendered_at: f.rendered } : {}),
    // A script: its last breakdown, so whoever shows it knows when there is another.
    ...(f.type === "script" ? { breakdown: f.breakdown ?? null } : {}),
    ...(f.binned_with !== undefined ? { binned_with: f.binned_with } : {}),
    ...(f.ph_origin ? {
      photo: {
        origin: f.ph_origin, media_type: f.ph_media_type, taken_at: f.ph_taken_at, width: f.ph_width, height: f.ph_height,
        // Which images are stored, with their sizes in bytes; one that has not arrived yet is null.
        stored: { thumbnail: f.ph_thumbnail ?? null, preview: f.ph_preview ?? null, original: f.ph_original ?? null },
        angle_of_view: f.ph_aov_source ? { horizontal: f.ph_aov_h, vertical: f.ph_aov_v, source: f.ph_aov_source } : null,
        device_id: f.ph_device ?? null,
        // The frame it was taken with, if the camera showed one.
        frame: f.ph_frame ? (JSON.parse(f.ph_frame) as Record<string, unknown>) : null,
        // The frames people put on it, in their order (kept in its body), and whether the one it was taken with is hidden among them.
        frames: f.ph_frames ? (JSON.parse(f.ph_frames) as Record<string, unknown>[]) : [],
        taken_hidden: !!f.ph_taken_hidden,
        // The camera and the lens, as the photo reports them.
        readout: f.ph_readout ? (JSON.parse(f.ph_readout) as Record<string, string>) : null,
      },
    } : {}),
  };
}

/** A file's row when the caller may see it with at least `min`; another root's file answers like a missing one. */
function checkAccess(a: Access, f: FileRow | null, min: Role): FileRow {
  if (!f || f.shut) throw new HttpError(404, "file not found");
  if (f.home_of) {
    if (f.home_of !== a.tenant.userId) throw new HttpError(404, "file not found");
  } else assertRole(a.tenant, f.ws ? { id: f.project_id!, workspace_id: f.ws } : null, min, "file not found");
  touch(a, f.project_id ?? `home:${f.home_of}`, min);
  return f;
}

const one = (shut: Shut | null) => `SELECT ${COLS}, ${hidden("f", shut)} AS shut, f.body, p.workspace_id AS ws, ${PHOTO_COLS} FROM files f LEFT JOIN projects p ON p.id = f.project_id ${PHOTO_JOIN} WHERE f.id = ?1`;

/** A file's row for the routes of one type (photos): as loadFile. */
export const accessFile = (a: Access, id: string, min: Role): Promise<FileRow> => loadFile(a, id, min);

async function loadFile(a: Access, id: string, min: Role): Promise<FileRow> {
  return checkAccess(a, await a.env.DB.prepare(one(a.tenant.shut)).bind(id).first<FileRow>(), min);
}

/** For upserts: null when there is no such file yet, else as loadFile (a PUT never takes over another root's file). */
async function findFile(a: Access, id: string, min: Role): Promise<FileRow | null> {
  const row = await a.env.DB.prepare(one(a.tenant.shut)).bind(id).first<FileRow>();
  return row ? checkAccess(a, row, min) : null;
}

/** The rows of a bulk request: every id must exist, be the caller's to change, and all be of one root. */
async function loadFiles(a: Access, ids: string[]): Promise<{ rows: FileRow[]; root: Root }> {
  const { results } = await a.env.DB.prepare(
    `SELECT ${COLS}, ${hidden("f", a.tenant.shut)} AS shut, p.workspace_id AS ws FROM files f LEFT JOIN projects p ON p.id = f.project_id WHERE f.id IN (SELECT value FROM json_each(?1))`,
  ).bind(list(ids)).all<FileRow>();
  const byId = new Map(results.map((r) => [r.id, r]));
  const rows = ids.map((id) => checkAccess(a, byId.get(id) ?? null, "editor"));
  const root = rootOf(rows[0]);
  if (rows.some((r) => !sameRoot(rootOf(r), root))) throw new HttpError(400, "the files belong to more than one project");
  return { rows, root };
}


function assertIds(v: unknown): string[] {
  if (!Array.isArray(v) || v.length === 0) throw new HttpError(400, "ids must be a non-empty array");
  if (v.length > MAX_BULK) throw new HttpError(400, `at most ${MAX_BULK} files at once`);
  return [...new Set(v.map((id, i) => assertUuid(id, `ids[${i}]`)))];
}

/** The root a list or a new file names: `project_id`, or `home` for the caller's account home. */
export async function rootFrom(ctx: Ctx, projectId: unknown, home: unknown, min: Role, inBody: boolean): Promise<Root> {
  const wantsHome = home === true || home === "1" || home === "true";
  if ((projectId == null) === !wantsHome) throw new HttpError(400, "name a root: project_id, or home");
  if (wantsHome) { touch(ctx, `home:${ctx.tenant.userId}`, min); return { kind: "home", projectId: null, userId: ctx.tenant.userId }; }
  const pid = assertUuid(projectId, "project_id");
  if (inBody) await assertProjectRef(ctx, pid, min);
  else await assertProject(ctx, pid, min);
  return { kind: "project", projectId: pid, userId: null };
}

const typeOf = (name: unknown): FileType => {
  const t = fileType(name);
  if (!t) throw new HttpError(400, `type must be one of: ${fileTypes().map((x) => x.type).join(", ")}`);
  return t;
};

/**
 * Whether `files` may sit in `containerId` (null: the top level): the model's placement rules, and
 * for containers the tree's own: nothing goes inside itself, and containers nest at most
 * MAX_CONTAINER_DEPTH deep. Three queries however many files.
 */
export async function assertPlace({ env, tenant }: Ctx, root: Root, containerId: string | null, files: { id: string; type: FileType; isNew?: boolean; /** How many folders deep a new one is made. */ height?: number }[]): Promise<void> {
  let facts: { type: string; fixed: string | null } | null = null;
  if (containerId) {
    const c = await env.DB.prepare(`SELECT f.type, f.fixed, f.project_id, f.home_of, f.deleted_at, f.internal_of, ${hidden("f", tenant.shut)} AS shut FROM files f WHERE f.id = ?1`).bind(containerId).first<FileRow>();
    if (!c || c.shut || c.deleted_at || c.internal_of || !sameRoot(rootOf(c), root)) throw new HttpError(400, "container: no such folder or collection here");
    facts = { type: c.type, fixed: c.fixed };
  }
  for (const f of files) {
    const wrong = placementError(f.type, facts, root.kind);
    if (wrong) throw new HttpError(400, wrong);
  }
  const holders = files.filter((f) => f.type.holds);
  if (!containerId || !holders.length) return;
  const up = (await env.DB.prepare(
    `WITH RECURSIVE up(id, container, n) AS (
       SELECT id, container, 1 FROM files WHERE id = ?1
       UNION ALL SELECT f.id, f.container, up.n + 1 FROM files f JOIN up ON f.id = up.container WHERE up.n < 64)
     SELECT id FROM up`,
  ).bind(containerId).all<{ id: string }>()).results.map((r) => r.id);
  if (holders.some((f) => up.includes(f.id))) throw new HttpError(400, "a folder cannot go inside itself");
  const stored = holders.filter((f) => !f.isNew).map((f) => f.id);
  const height = stored.length
    ? (await env.DB.prepare(
        `WITH RECURSIVE down(id, n) AS (
           SELECT value, 1 FROM json_each(?1)
           UNION ALL SELECT f.id, down.n + 1 FROM files f JOIN down ON f.container = down.id
             WHERE f.deleted_at IS NULL AND f.type IN (SELECT value FROM json_each(?2)) AND down.n < 64)
         SELECT max(n) AS h FROM down`,
      ).bind(list(stored), list(containerTypes())).first<{ h: number }>())?.h ?? 1
    : Math.max(1, ...holders.map((f) => f.height ?? 1));
  if (up.length + height > MAX_CONTAINER_DEPTH) throw new HttpError(400, `folders nest at most ${MAX_CONTAINER_DEPTH} deep`);
}

/** Refuses references of a kind that points only at certain types, where the file pointed at is here and of another type. */
async function assertRefTargets({ env, tenant }: Ctx, root: { projectId: string | null; userId: string | null }, t: FileType, refs: readonly Ref[]): Promise<void> {
  const want = refs.filter((r) => t.refTargets?.[r.kind]);
  if (!want.length) return;
  const { results } = await env.DB.prepare(`SELECT t.id, t.type FROM files t WHERE t.id IN (SELECT value FROM json_each(?1)) AND t.deleted_at IS NULL AND ${inRoot("t", 2)} AND NOT ${hidden("t", tenant.shut)}`)
    .bind(JSON.stringify([...new Set(want.map((r) => r.to))]), root.projectId, root.userId).all<{ id: string; type: string }>();
  const types = new Map(results.map((r) => [r.id, r.type]));
  for (const r of want) {
    const ty = types.get(r.to), ok = t.refTargets![r.kind]!;
    if (ty && !ok.includes(ty)) throw new HttpError(400, `a ${r.kind} of a ${t.label.toLowerCase()} is a ${ok.map((x) => fileType(x)?.label.toLowerCase() ?? x).join(" or ")}, not a ${fileType(ty)?.label.toLowerCase() ?? ty}`);
  }
}

/**
 * No circles (#616): a composition or a template that comes to itself by what is placed in it, the template it is made
 * from or what it swaps in is refused. Files in the recycle bin count, since they may come back.
 */
async function assertNoCircle(env: Env, id: string, t: FileType, refs: readonly Ref[]): Promise<void> {
  if (!isCompositionType(t.type) || !refs.length) return;
  const by = await env.DB.prepare(
    `WITH RECURSIVE holds(start, id) AS (
       SELECT value, value FROM json_each(?1)
       UNION SELECT h.start, r.to_file FROM holds h JOIN files f ON f.id = h.id AND f.type IN ('composition', 'template') JOIN refs r ON r.from_file = h.id AND r.kind IN ('placed', 'target'))
     SELECT h.start, f.name FROM holds h LEFT JOIN files f ON f.id = h.start WHERE h.id = ?2 LIMIT 1`,
  ).bind(JSON.stringify([...new Set(refs.map((r) => r.to))]), id).first<{ start: string; name: string | null }>();
  if (by) throw new HttpError(400, by.start === id ? `a ${t.label.toLowerCase()} cannot be placed in itself` : `"${by.name ?? "a file"}" holds this ${t.label.toLowerCase()}, so it cannot be used in it`);
}

/**
 * Bodies that name files (a board's placed ones, a timeline's clips) let go of those that are gone for good, or were never of this root: the
 * reference is dropped and the body says so, so a stale save goes through. One in the recycle bin stays: it may come back. So does the photo a sketch is drawn on: its body has no other word for it.
 */
export async function letGo(env: Env, root: { projectId: string | null; userId: string | null }, t: FileType, save: { body: Body; refs: Ref[] | null }): Promise<void> {
  if (!t.forget || !save.refs?.length) return;
  const { results } = await env.DB.prepare(`SELECT t.id FROM files t WHERE t.id IN (SELECT value FROM json_each(?1)) AND ${inRoot("t", 2)}`)
    .bind(JSON.stringify(save.refs.map((r) => r.to)), root.projectId, root.userId).all<{ id: string }>();
  const there = new Set(results.map((r) => r.id)), gone = new Set(save.refs.filter((r) => r.kind !== "base" && !there.has(r.to)).map((r) => r.to));
  if (gone.size) { save.body = t.forget(save.body, gone); save.refs = save.refs.filter((r) => !gone.has(r.to)); }
}

/**
 * SQL: the id is a content folder in the recycle bin. It keeps its place in the content it lay in, for the restore, but nobody
 * is told of it: it is no file to miss there (#774).
 */
const binnedFolder = (id: string) => `EXISTS (SELECT 1 FROM files bf WHERE bf.id = ${id} AND bf.type = '${CONTENT_FOLDER}' AND bf.deleted_at IS NOT NULL)`;
/** A file's own references in their order; `missing` when what one points at is gone, binned or not of this root, `unseen` when it is not there for the caller, or a content folder in the recycle bin. */
async function storedRefs({ env, tenant }: Access, f: FileRow): Promise<(Ref & { missing: boolean; unseen: boolean })[]> {
  const { results } = await env.DB.prepare(
    `SELECT r.kind, r.to_file, r.data, NOT EXISTS (SELECT 1 FROM files t WHERE t.id = r.to_file AND t.deleted_at IS NULL AND ${inRoot("t", 2)}) AS missing, (${hiddenId("r.to_file", tenant.shut)} OR ${binnedFolder("r.to_file")}) AS unseen
     FROM refs r WHERE r.from_file = ?1 AND r.kind != 'property' ORDER BY r.position`,
  ).bind(f.id, f.project_id, f.home_of).all<{ kind: Ref["kind"]; to_file: string; data: string | null; missing: number; unseen: number }>();
  return results.map((r) => ({ kind: r.kind, to: r.to_file, data: r.data ? (JSON.parse(r.data) as Record<string, unknown>) : null, missing: r.missing === 1, unseen: r.unseen === 1 }));
}
/** Those the caller gets: one to what is not there for them is left out, a save keeps it (`withUnseen`). */
const refsOf = async (a: Access, f: FileRow): Promise<(Ref & { missing: boolean })[]> => (await storedRefs(a, f)).filter((r) => !r.unseen).map(({ unseen: _u, ...r }) => r);
/**
 * References as they were sent by somebody who was not given all of them, with the unseen ones back, each behind the one it
 * stood behind. Where the body names its files, one it does not name any more is gone with its place.
 */
function withUnseen(stored: readonly (Ref & { unseen: boolean })[], sent: unknown, t: FileType, body: unknown): unknown {
  if (!Array.isArray(sent) || !stored.some((r) => r.unseen)) return sent;
  const out = [...(sent as Ref[])], text = t.forget ? JSON.stringify(body).toLowerCase() : null, at = (r: Ref) => out.findIndex((x) => x?.kind === r.kind && String(x.to).toLowerCase() === r.to);
  for (const [i, r] of stored.entries()) {
    if (!r.unseen || at(r) >= 0 || (text !== null && r.kind !== "base" && !text.includes(r.to))) continue;
    const before = stored.slice(0, i).map(at).filter((n) => n >= 0);
    out.splice(before.length ? before[before.length - 1] + 1 : 0, 0, { kind: r.kind, to: r.to, data: r.data });
  }
  return out;
}

/** A file as the caller gets it after a write: with its body and references, without what is not there for them. */
export async function fileOut(a: Access, id: string) {
  const f = (await a.env.DB.prepare(one(a.tenant.shut)).bind(id).first<FileRow>())!;
  return { ...toApi(a, f, true, await shutFolders(a, [f.container])), refs: await refsOf(a, f) };
}

/**
 * Says a write changed nothing but these files' own records, so a root's watchers read those files instead of the
 * whole root (#599). Not for a write that changes what other files show: their place, their values, a reference of
 * theirs that is missing or back.
 */
export const changedOnly = (ctx: Ctx, ...ids: string[]) => { for (const id of ids) ctx.only?.add(id); };

/** Whether a file points at this id: making a file others already point at changes them too (their reference is no longer missing). */
export const pointedAt = async (env: Env, id: string) => !!(await env.DB.prepare("SELECT 1 FROM refs WHERE to_file = ?1 LIMIT 1").bind(id).first());

/** The statements that replace a file's own references (everything but what property values keep). */
export function writeRefs(env: Env, id: string, refs: Ref[]): D1PreparedStatement[] {
  const stmts = [env.DB.prepare("DELETE FROM refs WHERE from_file = ?1 AND kind != 'property'").bind(id)];
  if (refs.length) {
    stmts.push(env.DB.prepare(
      `INSERT INTO refs (from_file, kind, position, to_file, data)
       SELECT ?1, json_extract(value, '$.kind'), key, json_extract(value, '$.to'), json_extract(value, '$.data') FROM json_each(?2)`,
    ).bind(id, JSON.stringify(refs)));
  }
  return stmts;
}

/** The settings pages of one kind of root (#426). */
const pagesOf = (root: "project" | "home") => (Object.keys(SETTINGS_PAGES) as SettingsPage[]).filter((p) => SETTINGS_PAGES[p] === root);

/** A root's fixed folders by their keys. */
export const fixedOf = async (env: Env, root: Pick<Root, "projectId" | "userId">): Promise<Map<string, string>> =>
  new Map((await env.DB.prepare(`SELECT f.fixed, f.id FROM files f WHERE ${inRoot("f", 1)} AND f.fixed IS NOT NULL`).bind(root.projectId, root.userId).all<{ fixed: string; id: string }>()).results.map((f) => [f.fixed, f.id]));
/** Where a new file starts that names no place (#746): in its type's default folder; null, the top, where the type has none. */
export async function defaultPlace(ctx: Ctx, root: Root, type: string): Promise<string | null> {
  const key = defaultKeyOf(type, root.kind);
  if (!key) return null;
  if (root.kind === "home") await ensureHome(ctx);
  return (await fixedOf(ctx.env, root)).get(key) ?? null;
}
/** Makes the default folders a project does not have: all of them with the project, an extension's when it is switched on. */
export const makeDefaultFolders = (env: Env, projectId: string, userId: string, extensions: readonly string[]): D1PreparedStatement[] =>
  // The folder another one lies in is looked up in the statement: it may be made in this very batch.
  defaultFolders().filter((d) => !d.extension || extensions.includes(d.extension)).map((d) => env.DB.prepare(
    "INSERT OR IGNORE INTO files (id, project_id, type, name, container, fixed, created_by) VALUES (?1, ?2, 'folder', ?3, (SELECT f.id FROM files f WHERE f.project_id = ?2 AND f.fixed = ?4), ?5, ?6)",
  ).bind(crypto.randomUUID(), projectId, d.name, d.in, d.key, userId));

/** The fixed folders of a new project, and its settings pages, in the batch that creates it. */
export function fixedFolders(env: Env, projectId: string, userId: string, extensions: readonly string[]): D1PreparedStatement[] {
  const ids = Object.fromEntries(Object.keys(FIXED_FOLDERS).map((k) => [k, crypto.randomUUID()]));
  return [
    ...Object.entries(FIXED_FOLDERS).map(([fixed, name]) =>
      env.DB.prepare("INSERT INTO files (id, project_id, type, name, fixed, created_by) VALUES (?1, ?2, 'folder', ?3, ?4, ?5)").bind(ids[fixed], projectId, name, fixed, userId)),
    ...makeDefaultFolders(env, projectId, userId, extensions),
    ...pagesOf("project").map((page) =>
      env.DB.prepare("INSERT INTO files (id, project_id, type, name, container, created_by, body, body_version) VALUES (?1, ?2, 'settings', ?3, ?4, ?5, ?6, 1)")
        .bind(crypto.randomUUID(), projectId, SETTINGS_PAGE_NAMES[page], ids.settings, userId, JSON.stringify({ page }))),
  ];
}

/**
 * The caller's home has a Desktop, a default folder per type one makes there (#748; an extension's with its feature) and
 * a Settings folder with their settings pages (#426). Made when the home is first listed or something goes into it, so it
 * needs no hook where accounts are made (the admin board, scripts, the seed). Two requests at once make each of them once.
 */
export async function ensureHome({ env, tenant }: Ctx): Promise<void> {
  const userId = tenant.userId, have = await env.DB.prepare(
    "SELECT (SELECT json_group_array(fixed) FROM files WHERE home_of = ?1 AND fixed IS NOT NULL) AS folders, (SELECT json_group_array(json_extract(body, '$.page')) FROM files WHERE home_of = ?1 AND type = 'settings' AND deleted_at IS NULL) AS pages",
  ).bind(userId).first<{ folders: string; pages: string }>();
  const folders = new Set(JSON.parse(have?.folders ?? "[]") as string[]), pages = new Set(JSON.parse(have?.pages ?? "[]") as string[]);
  const wanted = [...defaultFolders("home").filter((d) => !d.extension || !tenant.shut?.extensions.includes(d.extension)).map((d): [string, string] => [d.key, d.name]), ...Object.entries(FIXED_FOLDERS)];
  const stmts = [
    ...wanted.filter(([key]) => !folders.has(key)).map(([key, name]) => env.DB.prepare("INSERT OR IGNORE INTO files (id, home_of, type, name, fixed, created_by) VALUES (?1, ?2, 'folder', ?3, ?4, ?2)").bind(crypto.randomUUID(), userId, name, key)),
    ...pagesOf("home").filter((p) => !pages.has(p)).map((page) => env.DB.prepare(
      `INSERT INTO files (id, home_of, type, name, container, created_by, body, body_version)
       SELECT ?1, ?2, 'settings', ?3, s.id, ?2, ?4, 1 FROM files s WHERE s.home_of = ?2 AND s.fixed = 'settings' AND NOT EXISTS (SELECT 1 FROM files p WHERE p.home_of = ?2 AND p.type = 'settings' AND p.deleted_at IS NULL AND json_extract(p.body, '$.page') = ?5)`,
    ).bind(crypto.randomUUID(), userId, SETTINGS_PAGE_NAMES[page], JSON.stringify({ page }), page)),
  ];
  if (stmts.length) await env.DB.batch(stmts);
}

/** A fixed folder or a settings page: made by the server, never renamed, moved, copied or deleted. */
const kept = (f: { fixed: string | null; type: string }) => !!f.fixed || f.type === "settings";
/** The properties the app brings (system.ts) stay in Settings, once each. */
async function assertNoSystem(env: Env, ids: readonly string[], what: string) {
  const f = await env.DB.prepare("SELECT name FROM files WHERE type = 'property' AND json_extract(body, '$.system') IS NOT NULL AND id IN (SELECT value FROM json_each(?1)) LIMIT 1").bind(list(ids)).first<{ name: string }>();
  if (f) throw new HttpError(400, `the property "${f.name}" belongs to the app and cannot be ${what}; it can be hidden on a file type`);
}
const keptName = (f: { fixed: string | null; name: string }) => (f.fixed ? `the ${f.name} folder` : `the ${f.name} settings page`);

/**
 * Many files of a breakdown to the recycle bin at once, or back out of it, in a statement or two however many (breakdowns.ts).
 * They hold no files of their own but internal ones, which go along; one whose folder is gone comes back at the top level.
 */
export const inBin = (env: Env, ids: readonly string[], at: string): D1PreparedStatement => env.DB.prepare(
  `WITH RECURSIVE down(root, id) AS (SELECT value, value FROM json_each(?1) UNION SELECT down.root, f.id FROM files f JOIN down ON f.internal_of = down.id WHERE f.deleted_at IS NULL)
   UPDATE files SET deleted_at = ?2, deleted_with = nullif(d.root, d.id) FROM down d WHERE d.id = files.id AND files.deleted_at IS NULL`,
).bind(list(ids), at);
export const outOfBin = (env: Env, ids: readonly string[], at: string): D1PreparedStatement[] => [
  env.DB.prepare("UPDATE files SET deleted_at = NULL, deleted_with = NULL WHERE deleted_with IN (SELECT value FROM json_each(?1))").bind(list(ids)),
  env.DB.prepare(`UPDATE files SET deleted_at = NULL, deleted_with = NULL, updated_at = ?2, container = (SELECT c.id FROM files c WHERE c.id = files.container AND c.deleted_at IS NULL)
    WHERE deleted_with IS NULL AND id IN (SELECT value FROM json_each(?1))`).bind(list(ids), at),
];

/** Live ids, the given ones first, with everything inside them and their internal files. */
const DOWN = `WITH RECURSIVE down(id) AS (
    SELECT value FROM json_each(?1)
    UNION SELECT f.id FROM files f JOIN down ON f.container = down.id WHERE f.deleted_at IS NULL
    UNION SELECT f.id FROM files f JOIN down ON f.internal_of = down.id WHERE f.deleted_at IS NULL)`;

/**
 * Deletes binned rows for good. `where` selects them (alias `f`); everything that went to the bin
 * with a selected file goes too. The one place rows leave the table, so what a type keeps outside
 * the database is removed here as well: a photo's stored images, once no other photo shares them.
 */
async function purge(env: Env, where: string, binds: unknown[]): Promise<number> {
  const { results } = await env.DB.prepare(`SELECT f.id FROM files f WHERE f.deleted_at IS NOT NULL AND (${where})`).bind(...binds).all<{ id: string }>();
  for (let i = 0; i < results.length; i += 500) {
    const ids = list(results.slice(i, i + 500).map((r) => r.id));
    const photos = await objectsOf(env, ids);
    const renders = await renderKeys(env, JSON.stringify((await env.DB.prepare("SELECT id FROM files WHERE deleted_at IS NOT NULL AND (id IN (SELECT value FROM json_each(?1)) OR deleted_with IN (SELECT value FROM json_each(?1)))").bind(ids).all<{ id: string }>()).results.map((r) => r.id)));
    // A content folder that is gone for good is no file to miss in the content it lay in.
    await env.DB.prepare(
      `DELETE FROM refs WHERE kind = 'content' AND to_file IN
         (SELECT id FROM files WHERE type = '${CONTENT_FOLDER}' AND deleted_at IS NOT NULL AND (id IN (SELECT value FROM json_each(?1)) OR deleted_with IN (SELECT value FROM json_each(?1))))`,
    ).bind(ids).run();
    // The "property" references that a purged definition's values kept go with the values.
    await env.DB.prepare(
      `DELETE FROM refs WHERE kind = 'property' AND json_extract(data, '$.property') IN
         (SELECT id FROM files WHERE type = 'property' AND deleted_at IS NOT NULL AND (id IN (SELECT value FROM json_each(?1)) OR deleted_with IN (SELECT value FROM json_each(?1))))`,
    ).bind(ids).run();
    await env.DB.prepare("DELETE FROM files WHERE deleted_at IS NOT NULL AND (id IN (SELECT value FROM json_each(?1)) OR deleted_with IN (SELECT value FROM json_each(?1)))").bind(ids).run();
    await removeOrphans(env, photos);
    await removeRenders(env, renders);
  }
  return results.length;
}

/** The cron: purge what has been in the bin longer than BIN_RETENTION_DAYS. Returns the entries purged. */
export async function purgeExpired(env: Env, at = Date.now()): Promise<number> {
  return purge(env, "f.deleted_with IS NULL AND f.deleted_at < ?1", [new Date(at - BIN_RETENTION_DAYS * 86_400_000).toISOString()]);
}

/** Not in the project's Settings folder: its definitions and patterns are not files a person counts. */
export const NOT_SETTINGS = (alias: string) => `(${alias}.container IS NULL OR ${alias}.container NOT IN (SELECT s.id FROM files s WHERE s.project_id = ${alias}.project_id AND s.fixed = 'settings'))`;

/** Before a project is deleted: how many live files the caller sees in it besides its fixed folders and their settings. */
export async function liveFiles({ env, tenant }: Access, projectId: string): Promise<number> {
  return (await env.DB.prepare(`SELECT count(*) AS n FROM files f WHERE f.project_id = ?1 AND f.deleted_at IS NULL AND f.fixed IS NULL AND ${NOT_SETTINGS("f")} AND NOT ${hidden("f", tenant.shut)}`).bind(projectId).first<{ n: number }>())?.n ?? 0;
}
/** Whether it holds any, in the recycle bin too, that are not there for the caller. */
export async function unseenFiles({ env, tenant }: Access, projectId: string): Promise<boolean> {
  return !!tenant.shut && !!(await env.DB.prepare(`SELECT 1 FROM files f WHERE f.project_id = ?1 AND f.fixed IS NULL AND f.type != 'settings' AND ${hidden("f", tenant.shut)} LIMIT 1`).bind(projectId).first());
}

/**
 * Before somebody bins what holds files that are not there for them (gate.ts): those stay, in their type's default folder
 * (none: the top). One that is internal to a binned file goes with that, and is spared when it is purged.
 */
const spareLive = (env: Env, shut: Shut, ids: readonly string[]): D1PreparedStatement =>
  env.DB.prepare(`${DOWN} UPDATE files SET container = (SELECT d.id FROM files d WHERE d.project_id IS files.project_id AND d.home_of IS files.home_of AND d.fixed = files.type)
      WHERE deleted_at IS NULL AND container IS NOT NULL AND id IN (SELECT f.id FROM files f JOIN down ON down.id = f.id WHERE ${hidden("f", shut)})`).bind(list(ids));
/**
 * Before somebody purges binned files: what is not there for them and would go too, because it was binned along or is
 * internal to one of them, becomes an entry of its own in the bin, with its internal files. The purge is not refused: that
 * would tell them there is something.
 */
async function spareBinned(env: Env, shut: Shut, ids: readonly string[]): Promise<void> {
  const rows = (await env.DB.prepare(
    `WITH RECURSIVE goes(id) AS (SELECT value FROM json_each(?1) UNION SELECT w.id FROM files w WHERE w.deleted_with IN (SELECT value FROM json_each(?1))
       UNION SELECT i.id FROM files i JOIN goes ON i.internal_of = goes.id)
     SELECT f.id, f.internal_of FROM files f JOIN goes ON goes.id = f.id WHERE ${hidden("f", shut)}`,
  ).bind(list(ids)).all<{ id: string; internal_of: string | null }>()).results;
  const unseen = new Map(rows.map((r) => [r.id, r.internal_of])), top = (id: string): string => { const up = unseen.get(id); return up && unseen.has(up) ? top(up) : id; };
  if (!rows.length) return;
  await env.DB.prepare(
    `UPDATE files SET deleted_with = nullif(json_extract(j.value, '$[1]'), files.id), internal_of = CASE WHEN json_extract(j.value, '$[1]') = files.id THEN NULL ELSE files.internal_of END,
       deleted_at = coalesce(files.deleted_at, ?2) FROM json_each(?1) j WHERE files.id = json_extract(j.value, '$[0]')`,
  ).bind(JSON.stringify(rows.map((r) => [r.id, top(r.id)])), now()).run();
}

/** Empties a project's bin and removes its fixed folders: what is left of an empty project before its row goes. */
export async function clearProject(env: Env, projectId: string): Promise<void> {
  await purge(env, "f.project_id = ?1", [projectId]);
  await env.DB.prepare("DELETE FROM files WHERE project_id = ?1").bind(projectId).run();
}

export function registerFileRoutes(r: Router<Ctx>) {
  /**
   * The files of one root: `project_id`, or `home=1`. Without more, every live file that is not
   * internal (`internal=1`: internal files too). `container` (an id, or `top`), `type` (comma-separated), `q` (in the name) and
   * `internal_of` narrow it; `bin=1` lists the bin's entries instead, newest first, each with how
   * many files went along (`binned_with`); `body=1` adds the bodies (but a script's, whose whole
   * text would be in every read of a project: that one is read by itself), `refs=1` each file's references.
   * A photo comes with its facts (`photo`). `limit` (at most 2000) and `offset` page the list; `more`
   * says whether files follow.
   */
  r.on("GET", "/api/files", async (ctx) => {
    const { env, url } = ctx;
    const q = url.searchParams;
    const root = await rootFrom(ctx, q.get("project_id"), q.get("home"), "viewer", false);
    if (root.kind === "home") await ensureHome(ctx);
    const binds: unknown[] = [root.projectId, root.userId], { shut } = ctx.tenant;
    const where = [inRoot("f", 1), ...(shut ? [`NOT ${hidden("f", shut)}`] : [])];
    const bind = (v: unknown) => `?${binds.push(v)}`;
    const bin = q.get("bin") === "1";
    if (bin) where.push("f.deleted_at IS NOT NULL AND (f.deleted_with IS NULL OR NOT EXISTS (SELECT 1 FROM files t WHERE t.id = f.deleted_with AND t.deleted_at IS NOT NULL))");
    else {
      where.push("f.deleted_at IS NULL");
      const internalOf = q.get("internal_of");
      // `internal=1`: internal files too (a client that keeps the whole root, and shows each inside its parent).
      if (internalOf) where.push(`f.internal_of = ${bind(assertUuid(internalOf, "internal_of"))}`);
      else if (q.get("internal") !== "1") where.push("f.internal_of IS NULL");
      const container = q.get("container");
      if (container === "top") where.push(shut ? `(f.container IS NULL OR EXISTS (SELECT 1 FROM files c WHERE c.id = f.container AND ${hidden("c", shut)}))` : "f.container IS NULL");
      else if (container) where.push(`f.container = ${bind(assertUuid(container, "container"))}`);
    }
    const types = q.get("type");
    if (types) where.push(`f.type IN (SELECT value FROM json_each(${bind(list(types.split(",").map((t) => typeOf(t.trim()).type)))}))`);
    // Search looks at names and property values, with case and accents folded (shared matchesSearch);
    // it filters in the Worker, so the list is read whole and paged afterwards.
    const text = q.get("q")?.trim().slice(0, 200);
    const withBody = q.get("body") === "1";
    const whole = (name: string, min: number, max: number): number | null => {
      const v = q.get(name);
      if (v === null) return null;
      if (!/^\d{1,9}$/.test(v) || Number(v) < min || Number(v) > max) throw new HttpError(400, `${name} must be a whole number from ${min} to ${max}`);
      return Number(v);
    };
    const limit = whole("limit", 1, MAX_PAGE), offset = whole("offset", 0, 999_999_999) ?? 0;
    const page = limit === null || text ? "" : ` LIMIT ${bind(limit + 1)} OFFSET ${bind(offset)}`;
    const { results: all } = await env.DB.prepare(
      `SELECT ${COLS}, ${PHOTO_COLS}${withBody ? ", CASE WHEN f.type = 'script' THEN NULL ELSE f.body END AS body" : ""}${bin ? `, (SELECT count(*) FROM files x WHERE x.deleted_with = f.id AND x.deleted_at IS NOT NULL AND NOT ${hidden("x", shut)}) AS binned_with` : ""}
       FROM files f ${PHOTO_JOIN} WHERE ${where.join(" AND ")} ORDER BY ${bin ? "f.deleted_at DESC, f.id" : "f.name COLLATE NOCASE, f.id"}${page}`,
    ).bind(...binds).all<FileRow>();
    let found = all;
    if (text) {
      const texts = await searchTexts(ctx, root.projectId, all);
      found = all.filter((f) => matchesSearch(text, texts.get(f.id) ?? [f.name]));
      if (limit !== null) found = found.slice(offset, offset + limit + 1);
    }
    const more = limit !== null && found.length > limit;
    const results = more ? found.slice(0, limit) : found;
    const values = q.get("values") === "1" ? await seenValues(ctx, await valuesOf(env, results.map((f) => f.id))) : null;
    const folders = await shutFolders(ctx, results.map((f) => f.container));
    const out = (f: FileRow) => { const x = toApi(ctx, f, withBody && f.type !== "script", folders); return values ? { ...x, values: values.get(f.id) ?? {} } : x; };
    if (q.get("refs") !== "1") return json({ files: results.map(out), more });
    // One query for the references of everything listed, whatever the count.
    const refs = (await env.DB.prepare(
      `SELECT r.from_file, r.kind, r.to_file, r.data, NOT EXISTS (SELECT 1 FROM files t WHERE t.id = r.to_file AND t.deleted_at IS NULL AND ${inRoot("t", 2)}) AS missing
       FROM refs r WHERE r.kind != 'property' AND NOT ${hiddenId("r.to_file", shut)} AND NOT ${binnedFolder("r.to_file")} AND r.from_file IN (SELECT value FROM json_each(?1)) ORDER BY r.from_file, r.position`,
    ).bind(list(results.map((f) => f.id)), root.projectId, root.userId).all<{ from_file: string; kind: Ref["kind"]; to_file: string; data: string | null; missing: number }>()).results;
    const byFile = new Map<string, unknown[]>();
    for (const r of refs) byFile.set(r.from_file, [...(byFile.get(r.from_file) ?? []), { kind: r.kind, to: r.to_file, data: r.data ? JSON.parse(r.data) : null, missing: r.missing === 1 }]);
    return json({ files: results.map((f) => ({ ...out(f), refs: byFile.get(f.id) ?? [] })), more });
  });

  /** One file with its body and its references. A binned file answers too: the bin shows what it holds. */
  r.on("GET", "/api/files/:id", async (ctx, { id }) => {
    const f = await loadFile(ctx, assertUuid(id, "id"), "viewer");
    return json({ file: { ...toApi(ctx, f, true, await shutFolders(ctx, [f.container])), refs: await refsOf(ctx, f), values: (await seenValues(ctx, await valuesOf(ctx.env, [f.id]))).get(f.id) ?? {} } });
  });

  /** Where a file is used: the live files of its root that point at it, and for what. */
  r.on("GET", "/api/files/:id/uses", async (ctx, { id }) => {
    const f = await loadFile(ctx, assertUuid(id, "id"), "viewer");
    const { results } = await ctx.env.DB.prepare(
      `SELECT DISTINCT u.id, u.type, u.name, u.internal_of, r.kind FROM refs r JOIN files u ON u.id = r.from_file
       WHERE r.to_file = ?1 AND u.deleted_at IS NULL AND ${inRoot("u", 2)} AND NOT ${hidden("u", ctx.tenant.shut)} ORDER BY u.name COLLATE NOCASE, u.id`,
    ).bind(f.id, f.project_id, f.home_of).all();
    return json({ uses: results });
  });

  /**
   * Upsert a file: JSON { type, project_id | home (both on create only), name?, container?,
   * internal_of? (create only), body?, body_version?, refs? }. What is absent is kept; a new file
   * gets its type's next name and empty body, and starts in its type's default folder (#746). `container` null is the top level. `refs`, when
   * sent, replaces the file's references; what a list's entries carry stays (entries.ts). A file's type and root never change.
   * Where its content changes between the read and the write, the save is worked out again on the list there is then (#802).
   */
  r.on("PUT", "/api/files/:id", async (ctx, { id }) => {
    const fid = assertUuid(id, "id"), b = await readObject(ctx.request), came: { list?: string[] } = {};
    return untilApplied(() => putFile(ctx, fid, b, came));
  });
  /** One try of it. `came`: the content list the first one found. */
  async function putFile(ctx: Ctx, fid: string, b: Record<string, unknown>, came: { list?: string[] }): Promise<Response> {
    const { env, tenant } = ctx;
    const stored = await findFile(ctx, fid, "editor");
    if (stored?.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
    const t = typeOf(stored?.type ?? b.type), { shut } = tenant;
    if (!stored && shut?.types.includes(t.type)) throw notForThisAccount();
    // A file lying in a folder that is not there for the caller is at the top for them: sent back as such it stays where it is.
    if (b.container === null && stored?.container && (await shutFolders(ctx, [stored.container])).size) delete b.container;
    // A settings page is the server's; only what the page keeps in its body changes (the graph of the properties).
    const page = stored?.type === "settings" && b.body !== undefined && [b.name, b.container, b.refs].every((v) => v === undefined) ? parseBody(stored).page : undefined;
    if (t.made === "system" && page === undefined) throw new HttpError(400, `a ${t.label.toLowerCase()} is made and kept by the server`);
    if (t.made && !stored) throw new HttpError(400, `a ${t.label.toLowerCase()} is made by ${t.made === "upload" ? "uploading it" : "registering itself"}`);
    if (t.made === "upload" && (b.body !== undefined || b.refs !== undefined)) throw new HttpError(400, `what a ${t.label.toLowerCase()} stores about itself cannot be changed`);
    if (stored && b.type !== undefined && b.type !== stored.type) throw new HttpError(400, "a file's type never changes");
    if (stored && ((b.project_id !== undefined && b.project_id !== stored.project_id) || (b.home !== undefined && b.home !== (stored.home_of !== null)))) {
      throw new HttpError(400, "a file never moves to another project or account home");
    }
    const root = stored ? rootOf(stored) : await rootFrom(ctx, b.project_id, b.home, "editor", true);
    const wrongName = b.name === undefined ? null : nameError(b.name);
    if (wrongName) throw new HttpError(400, wrongName);
    // A new file without a name gets one from its type's naming pattern (04-shots.md).
    const name = b.name !== undefined ? (b.name as string).trim() : stored ? stored.name : await nextName(env, root, t.type);
    if (stored && b.internal_of !== undefined && b.internal_of !== stored.internal_of) throw new HttpError(400, "internal_of is set when a file is made; release it to make it a project file");
    const internalOf = stored ? stored.internal_of : b.internal_of == null ? null : assertUuid(b.internal_of, "internal_of");
    const container = b.container === undefined ? (stored ? stored.container : internalOf ? null : await defaultPlace(ctx, root, t.type)) : b.container === null ? null : assertUuid(b.container, "container");
    if (internalOf && container) throw new HttpError(400, "an internal file sits in no container");
    if (stored?.fixed && (name !== stored.name || container !== stored.container)) throw new HttpError(400, `the ${stored.name} folder cannot be renamed or moved`);
    // One editor at a time: a file someone else holds is read-only (sketches.ts). A file without a lock of its
    // own made inside one with a lock (a shot's progression, a folder of its content) is edited under that one's lock.
    if (stored) await assertNotLocked(ctx, fid, t.type);
    const parent = internalOf ? await env.DB.prepare(`SELECT f.id, f.type, f.project_id, f.home_of, f.deleted_at, ${hidden("f", shut)} AS shut FROM files f WHERE f.id = ?1`).bind(internalOf).first<FileRow>() : null;
    const above = parent && !t.lockable ? await lockAbove(env, parent.id) : null;
    if (above) await assertNotLocked(ctx, above.id, above.type);

    if (!stored && internalOf) {
      if (!canBeInternal(t) || !t.roots.includes(root.kind)) throw new HttpError(400, `a ${t.label.toLowerCase()} cannot be an internal file`);
      if (!parent || parent.shut || parent.deleted_at || !sameRoot(rootOf(parent), root)) throw new HttpError(400, "internal_of: no such file here");
      const inside = insideError(t, parent.type);
      if (inside) throw new HttpError(400, inside);
      // A folder of a content is made by the content's own rules, and listed there at once.
      if (t.type === CONTENT_FOLDER) {
        const files = Array.isArray(b.refs) ? b.refs.flatMap((r: Ref) => (typeof r?.to === "string" ? [assertUuid(r.to, "refs")] : [])) : [];
        changedOnly(ctx, ...(await changeContent(ctx, root, [{ op: "folder", to: internalOf, id: fid, name }, ...(files.length ? [{ op: "add" as const, to: fid, files }] : [])])));
        return json({ file: await fileOut(ctx, fid) }, 201);
      }
    } else if (!stored || container !== stored.container) {
      const inside = stored ? null : insideError(t, null);
      if (inside) throw new HttpError(400, inside);
      await assertPlace(ctx, root, container, [{ id: fid, type: t, isNew: !stored }]);
    }

    // The body and the references are checked together, so whichever was not sent is read back.
    let save: { body: Body; version: number; refs: Ref[] | null } | null = null;
    const had = stored && (b.body !== undefined || b.refs !== undefined) ? await storedRefs(ctx, stored) : [];
    // What of a new template's body comes from the composition it was made from, where its maker does not see it (keepShut).
    let slots: { file: string; ext: Record<string, unknown> } | null = null;
    if (!stored || b.body !== undefined || b.refs !== undefined) {
      let body = b.body !== undefined ? b.body : stored ? parseBody(stored) : t.empty();
      // A device keeps its kind, and what only its extension's routes set (08-extensions.md).
      if (t.type === "device" && stored && b.body !== undefined && body && typeof body === "object" && !Array.isArray(body)) body = keepGuarded(parseBody(stored), body as Body);
      if (shut && b.body !== undefined && body && typeof body === "object" && !Array.isArray(body)) {
        const was = stored ? parseBody(stored) : null, from = was && isInstance(was) && was.of ? await env.DB.prepare(`SELECT f.body FROM files f WHERE f.id = ?1 AND ${inRoot("f", 2)}`).bind(was.of, root.projectId, root.userId).first<{ body: string }>() : null;
        const kept = keepShut(t.type, was, body as Body, shut, from && (JSON.parse(from.body) as Body));
        body = kept.body;
        if (kept.template && isInstance(body) && body.of) slots = { file: body.of, ext: kept.template };
      }
      const version = b.body !== undefined ? b.body_version : stored ? stored.body_version : t.version;
      const refs = b.refs !== undefined ? withUnseen(had, b.refs, t, body) : had;
      const checked = checkFile(t, body, version, refs);
      if (!checked.ok) throw new HttpError(400, checked.error);
      save = { body: checked.body, version: checked.version, refs: b.refs !== undefined || !stored ? checked.refs : null };
      if (shut && t.type === "shortcut" && shut.apps.includes(String(save.body.app))) throw notForThisAccount();
    }
    if (page !== undefined && save?.body.page !== page) throw new HttpError(400, "a settings page stays the page it is");
    if (save) await letGo(env, root, t, save);
    // The content: with what changed in it since the save came, and written only where it is still the list that was read here.
    const listed = stored && save?.refs && t.refs?.includes("content") ? had.filter((r) => r.kind === "content").map((r) => r.to) : null;
    if (listed) save!.refs = sinceThen((came.list ??= listed), listed, save!.refs!);
    if (save?.refs && t.refs?.includes("content")) save.refs = await wholeList(env, fid, had, save.refs);
    // Some references point only at certain types (a progression shows pictures only); a missing target is accepted.
    if (save?.refs && t.refTargets) await assertRefTargets(ctx, root, t, save.refs);
    if (save?.refs) await assertNoCircle(env, fid, t, save.refs);
    // An optics preset changes additively only: lenses frames use stay.
    if (t.type === "preset" && stored && save && b.body !== undefined) await assertPresetChange(env, fid, parseBody(stored) as unknown as PresetBody, save.body as unknown as PresetBody);

    if (t.type === "property" && save && (!stored || b.body !== undefined) && root.projectId) await assertComposed(env, root.projectId, { id: fid, name }, save.body as unknown as PropertyDef, stored ? (parseBody(stored) as unknown as PropertyDef) : null);
    if (t.type === "property" && save && (save.body.system ?? null) !== ((stored ? parseBody(stored).system : null) ?? null)) throw new HttpError(400, "a property the app brings is made by the server and stays one");
    const account = save && accountOf({ type: t.type, body: save.body });
    if (account && root.projectId && account !== (stored ? accountOf({ type: t.type, body: parseBody(stored) }) : null)) await assertAccount(ctx, root.projectId, account);
    if (t.type === "naming" && save && root.projectId) await assertShownAs(env, root.projectId, save.body, stored ? parseBody(stored) : null);

    // A changed definition takes the values it has along, in the same batch; one that would lose something stops the save.
    const redefined = t.type === "property" && stored && save && b.body !== undefined && root.projectId;
    if (b.values !== undefined && !redefined) throw new HttpError(400, "values go with the changed body of a property");
    const fitted = redefined ? await changeDefinition(ctx, root.projectId!, { id: fid, name }, parseBody(stored) as unknown as PropertyDef, save!.body as unknown as PropertyDef, b.values) : null;
    if (fitted?.conflicts.length) {
      const n = fitted.conflicts.length;
      return json({ error: `"${name}": ${n === 1 ? "1 file has a value that does" : `${n} files have values that do`} not fit the change`, conflicts: fitted.conflicts }, 409);
    }

    const at = now();
    const system = stored ? [] : await systemStatements(env, root.projectId, t.type, tenant.userId, at);
    const stmts: D1PreparedStatement[] = [...(listed ? [unchanged(env, fid, list(listed))] : []), ...system];
    if (stored) {
      // A list's save leaves what its entries carry alone: that is changed entry by entry (entries.ts).
      stmts.push(env.DB.prepare(`UPDATE files SET name = ?2, container = ?3, updated_at = ?4, body = coalesce(${t.entries ? keptOwn("?5", t.entries) : "?5"}, body), body_version = coalesce(?6, body_version) WHERE id = ?1`)
        .bind(fid, name, container, at, save ? JSON.stringify(save.body) : null, save?.version ?? null));
    } else {
      stmts.push(env.DB.prepare(
        "INSERT INTO files (id, project_id, home_of, type, name, container, internal_of, created_by, created_at, body, body_version) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
      ).bind(fid, root.projectId, root.userId, t.type, name, container, internalOf, tenant.userId, at, JSON.stringify(save!.body), save!.version));
    }
    if (save?.refs) stmts.push(...(stored && t.entries ? writeEntryRefs(env, fid, save.refs, t.entries) : writeRefs(env, fid, save.refs)));
    // What changes inside a file under its parent's lock changes the parent: its watchers read it again.
    if (above) stmts.push(env.DB.prepare("UPDATE files SET updated_at = ?2 WHERE id = ?1").bind(above.id, at));
    if (fitted) stmts.push(...fitted.stmts);
    // The template just made from this composition gets its lights as slots, unless it has some: its maker sent it without them, not seeing any.
    if (slots) stmts.push(env.DB.prepare(`UPDATE files SET body = json_set(body, '$.ext', json(?2)) WHERE id = ?1 AND ${inRoot("files", 3)} AND type = 'template' AND created_by = ?5 AND json_type(body, '$.ext') IS NULL`).bind(slots.file, JSON.stringify(slots.ext), root.projectId, root.userId, tenant.userId));
    await env.DB.batch(stmts);
    // Whoever watches a lockable file hears at once that it was saved (#426: from any client, the device's too).
    if (stored && t.lockable) await tellRoom(env, fid, { type: "saved" });
    if (above) await tellRoom(env, above.id, { type: "saved" });
    // The root's watchers read this file only, unless the write reached others: a definition's values, references to a new file.
    if (!redefined && !system.length && (stored || !(await pointedAt(env, fid)))) changedOnly(ctx, fid, ...(above ? [above.id] : []));
    return json({ file: await fileOut(ctx, fid) }, stored ? 200 : 201);
  }

  /** Move files into a folder or collection of their root, or to its top level: JSON { ids, container: id | null }. All or none; `423` while somebody else edits one of them. */
  r.on("POST", "/api/files/move", async (ctx) => {
    const { env, request } = ctx;
    const b = await readObject(request);
    const ids = assertIds(b.ids);
    const container = b.container === null ? null : assertUuid(b.container, "container");
    const { rows, root } = await loadFiles(ctx, ids);
    for (const f of rows) {
      if (f.deleted_at) throw new HttpError(409, `"${f.name}" is in the recycle bin`);
      if (kept(f)) throw new HttpError(400, `${keptName(f)} cannot be moved`);
      if (f.internal_of) throw new HttpError(400, `"${f.name}" is an internal file; make it a project file first`);
    }
    await assertPlace(ctx, root, container, rows.filter((f) => f.container !== container).map((f) => ({ id: f.id, type: typeOf(f.type) })));
    await assertNobodyEdits(ctx, ids);
    // Moved to the top, a file that only the caller sees there stays in the folder it lies in.
    const unseen = container === null ? await shutFolders(ctx, rows.map((f) => f.container)) : new Set<string>();
    await env.DB.prepare("UPDATE files SET container = ?2, updated_at = ?3 WHERE id IN (SELECT value FROM json_each(?1))").bind(list(rows.filter((f) => !f.container || !unseen.has(f.container)).map((f) => f.id)), container, now()).run();
    return json({ moved: ids, container });
  });

  /**
   * Move files to the recycle bin: JSON { ids }. Each takes along what is inside it and its
   * internal files. A file that is binned already is left as it is, so a repeated request is harmless. Files inside that
   * are not there for the caller stay (`spareLive`). Refused as a whole while somebody else edits one of them (`423`).
   */
  r.on("POST", "/api/files/bin", async (ctx) => {
    const { env, request } = ctx;
    const ids = assertIds((await readObject(request)).ids);
    const { rows } = await loadFiles(ctx, ids);
    const fixed = rows.find(kept);
    if (fixed) throw new HttpError(400, `${keptName(fixed)} cannot be deleted`);
    await assertNoSystem(env, ids, "deleted");
    // An optics preset that frames use is archived instead, also when it would go with a folder.
    const inside = (await env.DB.prepare(`${DOWN} SELECT f.id, f.type, f.name FROM files f WHERE f.type = 'preset' AND f.id IN (SELECT id FROM down)`).bind(list(ids)).all<{ id: string; type: string; name: string }>()).results;
    await assertPresetsFree(env, inside);
    await assertNobodyEdits(ctx, (await env.DB.prepare(`${DOWN} SELECT id FROM down`).bind(list(ids)).all<{ id: string }>()).results.map((f) => f.id));
    // Outermost first: a file binned in the same request as the folder it is in goes with the folder.
    const { results } = await env.DB.prepare(
      `WITH RECURSIVE up(start, id, n) AS (
         SELECT value, value, 0 FROM json_each(?1)
         UNION ALL SELECT up.start, coalesce(f.container, f.internal_of), up.n + 1 FROM files f JOIN up ON f.id = up.id
           WHERE coalesce(f.container, f.internal_of) IS NOT NULL AND up.n < 64)
       SELECT start, max(n) AS depth FROM up GROUP BY start ORDER BY depth`,
    ).bind(list(ids)).all<{ start: string }>();
    const at = now();
    await env.DB.batch([
      ...(ctx.tenant.shut ? [spareLive(env, ctx.tenant.shut, ids)] : []),
      ...results.map((x) => env.DB.prepare(
        `${DOWN} UPDATE files SET deleted_at = ?2, deleted_with = CASE WHEN id = ?3 THEN NULL ELSE ?3 END WHERE deleted_at IS NULL AND id IN (SELECT id FROM down)`,
      ).bind(list([x.start]), at, x.start)),
    ]);
    return json({ binned: ids });
  });

  /**
   * Restore binned files: JSON { ids }. Each comes back where it was with everything that went
   * along; when its folder is gone or still binned it comes back at the top level (`to_top`).
   */
  r.on("POST", "/api/files/restore", async (ctx) => {
    const { env, request } = ctx;
    const ids = assertIds((await readObject(request)).ids);
    const { rows } = await loadFiles(ctx, ids);
    const binned = rows.filter((f) => f.deleted_at);
    const near = [...new Set(binned.flatMap((f) => [f.container, f.internal_of, f.deleted_with]).filter((x): x is string => !!x))];
    const state = new Map((await env.DB.prepare("SELECT id, deleted_at FROM files WHERE id IN (SELECT value FROM json_each(?1))").bind(list(near)).all<{ id: string; deleted_at: string | null }>())
      .results.map((x) => [x.id, x.deleted_at]));
    // Live now, or coming back in this very request (a file and the folder it was in, named together).
    const coming = new Set(binned.map((f) => f.id));
    const live = (id: string | null) => id !== null && (state.get(id) === null || coming.has(id));
    const stmts: D1PreparedStatement[] = [];
    const toTop: string[] = [];
    const at = now();
    for (const f of binned) {
      if (f.deleted_with && coming.has(f.deleted_with)) continue;
      if (f.deleted_with && state.get(f.deleted_with)) throw new HttpError(400, `"${f.name}" went to the recycle bin with another file; restore that one`);
      if (f.internal_of && !live(f.internal_of)) throw new HttpError(409, `"${f.name}" belongs to a file that is in the recycle bin; restore that one`);
      const back = f.container && live(f.container) ? f.container : null;
      if (f.container && !back) toTop.push(f.id);
      stmts.push(
        env.DB.prepare("UPDATE files SET deleted_at = NULL, deleted_with = NULL, container = ?2, updated_at = ?3 WHERE id = ?1").bind(f.id, back, at),
        env.DB.prepare("UPDATE files SET deleted_at = NULL, deleted_with = NULL WHERE deleted_with = ?1").bind(f.id),
        ...(isContentFolder(f) ? listedAgain(env, [f.id]) : []),
      );
    }
    if (stmts.length) await env.DB.batch(stmts);
    return json({ restored: ids, to_top: toTop });
  });

  /** Delete binned files for good: JSON { ids }, each an entry of the bin. */
  r.on("POST", "/api/files/purge", async (ctx) => {
    const { env, request } = ctx;
    const ids = assertIds((await readObject(request)).ids);
    const { rows } = await loadFiles(ctx, ids);
    const liveOne = rows.find((f) => !f.deleted_at);
    if (liveOne) throw new HttpError(400, `"${liveOne.name}" is not in the recycle bin`);
    if (ctx.tenant.shut) await spareBinned(env, ctx.tenant.shut, ids);
    await purge(env, "f.id IN (SELECT value FROM json_each(?1))", [list(ids)]);
    return json({ purged: ids });
  });

  /** Empty the bin of a root (`project_id`, or `home=1`). */
  r.on("DELETE", "/api/bin", async (ctx) => {
    const q = ctx.url.searchParams;
    const root = await rootFrom(ctx, q.get("project_id"), q.get("home"), "editor", false);
    const { shut } = ctx.tenant, seen = `${inRoot("f", 1)} AND NOT ${hidden("f", shut)}`;
    if (shut) {
      const bin = await ctx.env.DB.prepare(`SELECT f.id FROM files f WHERE f.deleted_at IS NOT NULL AND ${seen}`).bind(root.projectId, root.userId).all<{ id: string }>();
      await spareBinned(ctx.env, shut, bin.results.map((f) => f.id));
    }
    const n = await purge(ctx.env, `f.deleted_with IS NULL AND ${seen}`, [root.projectId, root.userId]);
    // What is left went to the bin with a file that is gone already.
    await ctx.env.DB.prepare(`DELETE FROM files WHERE id IN (SELECT f.id FROM files f WHERE f.deleted_at IS NOT NULL AND ${seen})`).bind(root.projectId, root.userId).run();
    return json({ purged: n });
  });

  /**
   * Copy a file: JSON { id (the copy's), name?, container?, into? }. The copy takes along what is inside
   * the file and its internal files, their references and property values; a reference to a file
   * that was copied along points at the copy, any other at the same file as before. Sent again with
   * the same id it answers with the copy already made. A folder of a content is listed in the content it is copied `into`
   * (a file's, or a folder of one), else beside the one it is a copy of.
   */
  r.on("POST", "/api/files/:id/duplicate", async (ctx, { id }) => {
    const fid = assertUuid(id, "id"), b = await readObject(ctx.request), copyId = assertUuid(b.id, "id");
    // From the top when the content it goes into changed meanwhile: its place there and its name are worked out again.
    return untilApplied(async () => {
      const { env, tenant } = ctx;
      const src = await loadFile(ctx, fid, "editor");
      if (await findFile(ctx, copyId, "editor")) return json({ file: await fileOut(ctx, copyId) });
      if (src.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
      if (kept(src)) throw new HttpError(400, `${keptName(src)} cannot be copied`);
      await assertNoSystem(env, [src.id], "copied");
      const wrongName = b.name === undefined ? null : nameError(b.name);
      if (wrongName) throw new HttpError(400, wrongName);
      const container = b.container === undefined ? src.container : b.container === null ? null : assertUuid(b.container, "container");
      if (src.internal_of && container) throw new HttpError(400, "an internal file sits in no container");
      const t = typeOf(src.type);
      const into = isContentFolder(src) ? (b.into === undefined ? src.internal_of! : assertUuid(b.into, "into")) : null, placed = into ? await copyInto(ctx, rootOf(src), src.id, copyId, into) : null;
      if (container !== src.container) await assertPlace(ctx, rootOf(src), container, [{ id: src.id, type: t }]);
      const name = b.name === undefined ? copyName(src.name, await namesBeside(env, into ? { ...src, internal_of: into } : src, rootOf(src), container)) : (b.name as string).trim();

      // What is not there for the caller is not copied.
      const tree = (await env.DB.prepare(`${DOWN} SELECT f.id, f.type FROM files f WHERE f.id IN (SELECT id FROM down) AND NOT ${hidden("f", tenant.shut)}`).bind(list([src.id])).all<{ id: string; type: string }>()).results;
      if (tree.length > MAX_BULK) throw new HttpError(400, `at most ${MAX_BULK} files in one copy; this one has ${tree.length}`);
      const ids = new Map(tree.map((f) => [f.id, f.id === src.id ? copyId : crypto.randomUUID()]));
      const map = JSON.stringify(Object.fromEntries(ids));
      const mapped = (col: string) => `coalesce((SELECT c.value FROM json_each(?1) c WHERE c.key = ${col}), ${col})`;
      const at = now();
      const stmts = [
        env.DB.prepare(
          `INSERT INTO files (id, project_id, home_of, type, name, container, internal_of, created_by, created_at, body, body_version)
           SELECT m.value, f.project_id, f.home_of, f.type, f.name, ${mapped("f.container")}, ${mapped("f.internal_of")}, ?2, ?3, f.body, f.body_version
           FROM files f JOIN json_each(?1) m ON m.key = f.id`,
        ).bind(map, tenant.userId, at),
        env.DB.prepare("UPDATE files SET name = ?2, container = ?3, internal_of = ?4 WHERE id = ?1").bind(copyId, name, container, into ?? src.internal_of),
        env.DB.prepare(
          `INSERT INTO refs (from_file, kind, position, to_file, data)
           SELECT m.value, r.kind, r.position, ${mapped("r.to_file")}, r.data FROM refs r JOIN json_each(?1) m ON m.key = r.from_file`,
        ).bind(map),
        env.DB.prepare("INSERT INTO property_values (file_id, definition_id, value) SELECT m.value, v.definition_id, v.value FROM property_values v JOIN json_each(?1) m ON m.key = v.file_id").bind(map),
        copyPhotos(env, map),
        copyFrames(env, map),
      ];
      // Reference values that name files copied along point at the copies, like references do.
      const { results: refValues } = await env.DB.prepare(
        `SELECT v.file_id, v.definition_id, v.value FROM property_values v JOIN files d ON d.id = v.definition_id
         WHERE v.file_id IN (SELECT value FROM json_each(?1)) AND json_extract(d.body, '$.field') = 'reference'`,
      ).bind(list(tree.map((f) => f.id))).all<{ file_id: string; definition_id: string; value: string }>();
      for (const v of refValues) {
        const next = (JSON.parse(v.value) as string[]).map((x) => ids.get(x) ?? x);
        if (JSON.stringify(next) !== v.value) stmts.push(env.DB.prepare("UPDATE property_values SET value = ?3 WHERE file_id = ?1 AND definition_id = ?2").bind(ids.get(v.file_id), v.definition_id, JSON.stringify(next)));
      }
      // Bodies that name files by id (a timeline's clips) follow the copies.
      const remapping = tree.filter((f) => fileType(f.type)?.remap);
      if (remapping.length) {
        const { results } = await env.DB.prepare("SELECT id, type, body FROM files WHERE id IN (SELECT value FROM json_each(?1))").bind(list(remapping.map((f) => f.id))).all<FileRow>();
        for (const f of results) stmts.push(env.DB.prepare("UPDATE files SET body = ?2 WHERE id = ?1").bind(ids.get(f.id), JSON.stringify(fileType(f.type)!.remap!(parseBody(f), ids))));
      }
      if (placed) stmts.push(...placed.stmts);
      await env.DB.batch(stmts);
      await placed?.told();
      const rendered = tree.filter((f) => fileType(f.type)?.rendered);
      if (rendered.length) await copyRenders(env, new Map(rendered.map((f) => [f.id, ids.get(f.id)!])));
      return json({ file: await fileOut(ctx, copyId) }, 201);
    });
  });

  /**
   * Make an internal file a file of its root: JSON { container? }. One-way; the file it was made in
   * keeps pointing at it and no data moves (docs/rewrite/i1-interjection.md).
   */
  r.on("POST", "/api/files/:id/release", async (ctx, { id }) => {
    const { env, request } = ctx;
    const f = await loadFile(ctx, assertUuid(id, "id"), "editor");
    const b = await readObject(request);
    if (f.deleted_at) throw new HttpError(409, "the file is in the recycle bin; restore it first");
    if (!f.internal_of) throw new HttpError(400, "this is not an internal file");
    const t = typeOf(f.type);
    if (t.insideOf) throw new HttpError(400, `a ${t.label.toLowerCase()} lives inside its ${(fileType(t.insideOf[0])?.label ?? "file").toLowerCase()}`);
    const container = b.container === undefined ? await defaultPlace(ctx, rootOf(f), f.type) : b.container === null ? null : assertUuid(b.container, "container");
    await assertPlace(ctx, rootOf(f), container, [{ id: f.id, type: typeOf(f.type) }]);
    await env.DB.prepare("UPDATE files SET internal_of = NULL, container = ?2, updated_at = ?3 WHERE id = ?1").bind(f.id, container, now()).run();
    return json({ file: await fileOut(ctx, f.id) });
  });
}
