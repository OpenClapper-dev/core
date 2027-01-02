#!/usr/bin/env node
// Reads one project of an installation into a local folder: the source of the maintained seed (#709). Read-only: apart
// from the sign-in it sends nothing but GET requests, and anything else is refused here before it leaves.
//
//   EXPORT_URL=https://staging.example.org EXPORT_EMAIL=you@example.org EXPORT_PASSWORD=… \
//     node scripts/export-project.mjs "Name of the project" [folder]        (default folder: seed-export)
//
// Written for the API of release v0.24.0 (git show v0.24.0:docs/api.md), where drawings are canvases; a later server's
// files come along as they are, their pictures from the later route. Address, e-mail and password come from the
// environment only and are never written or printed; the code of a second factor is asked for. What the folder then holds: docs/development.md, "Export of a project".
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

const LOGIN = "/api/auth/login", STEP = "/api/auth/step";
/** The most files one page of a list holds (the server's own limit). */
const PAGE = 2000;
/** Images fetched at a time. */
const AT_ONCE = 4;
const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };

export class ExportError extends Error {}
/** The one way out: a GET, or the sign-in with its second factor. */
export function assertReadOnly(method, path) {
  if (method !== "GET" && !(method === "POST" && (path === LOGIN || path === STEP))) throw new ExportError(`refused: ${method} ${path} would write`);
}

/** The address of an installation: https, or http on this machine; the password goes there. */
export function originOf(url) {
  let u;
  try { u = new URL(url); } catch { throw new ExportError("EXPORT_URL is no address"); }
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) throw new ExportError("EXPORT_URL must be https (http only for localhost)");
  return u.origin;
}

function client(origin) {
  let token = null;
  async function request(method, path, body) {
    assertReadOnly(method, path);
    const res = await fetch(origin + path, {
      method, redirect: "manual", body: body && JSON.stringify(body),
      headers: { accept: "*/*", ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    // A login page in front of the server (Cloudflare Access, a Wi-Fi): not the server's own answer.
    if (res.status >= 300 && res.status < 400) throw new ExportError(`${path}: sent on to another page; something stands in front of the server`);
    return res;
  }
  async function json(method, path, body) {
    const res = await request(method, path, body), type = res.headers.get("content-type") ?? "";
    if (!type.includes("json")) throw new ExportError(`${path}: no answer of an OpenClapper server (${res.status}, ${type || "no type"})`);
    const got = await res.json();
    if (!res.ok) throw new ExportError(`${path}: ${res.status} ${got?.error ?? ""}`.trim());
    return got;
  }
  return {
    get: (path) => json("GET", path),
    raw: (path) => request("GET", path),
    /** `askCode`: answers the code of the account's second factor; `by` says where it comes from ("mail" or "app"). */
    async signIn(email, password, askCode) {
      let got = await json("POST", LOGIN, { email, password, client: "mobile" });
      const step = got.step;
      if (step && ["mail", "app"].includes(step.ask) && askCode) got = await json("POST", STEP, { step: step.token, code: await askCode(step.ask, step.to) });
      token = got.token;
      if (!token) throw new ExportError(step ? "this account cannot sign in with a password and a code: take another one" : "the sign-in gave no session");
    },
  };
}

/** The project of that name (any case) or id; more than one of the name: their ids are said. */
export function pickProject(projects, asked) {
  const byId = projects.find((p) => p.id === asked.toLowerCase());
  const named = projects.filter((p) => p.name.trim().toLowerCase() === asked.trim().toLowerCase());
  if (byId ?? named.length === 1) return byId ?? named[0];
  if (named.length) throw new ExportError(`${named.length} projects are called “${asked}”; ask by id: ${named.map((p) => p.id).join(", ")}`);
  throw new ExportError(`no project “${asked}” for this account; it has: ${projects.map((p) => p.name).join(", ") || "none"}`);
}

/** Every file with where it is, as the names of the folders on the way: `path`, and for a file inside another one `inside`, that file's path. */
export function withPaths(files) {
  const by = new Map(files.map((f) => [f.id, f]));
  const pathOf = (f, seen = new Set()) => {
    if (seen.has(f.id)) return [f.name];
    seen.add(f.id);
    const up = by.get(f.internal_of ?? f.container ?? "");
    return [...(up ? pathOf(up, seen) : []), f.name];
  };
  return files.map((f) => ({ ...f, path: pathOf(f).slice(0, -1) }));
}

const write = (path, v) => writeFileSync(path, `${JSON.stringify(v, null, 2)}\n`);

/** Fetches one image to `<base>.<type's ending>`, whole or not at all. `bytes`: what the server says it has; one that is here with that size is not fetched again. */
async function image(api, path, dir, name, bytes) {
  for (const ext of Object.values(EXT)) { const p = join(dir, `${name}.${ext}`); if (bytes && existsSync(p) && statSync(p).size === bytes) return { file: `${name}.${ext}`, had: true }; }
  const res = await api.raw(path);
  if (!res.ok || !res.body) throw new ExportError(`${res.status}`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim(), ext = EXT[type];
  if (!ext) throw new ExportError(`not an image (${type || "no type"})`);
  mkdirSync(dir, { recursive: true });
  const to = join(dir, `${name}.${ext}`), part = `${to}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body), createWriteStream(part));
    const got = statSync(part).size;
    if (bytes && got !== bytes) throw new ExportError(`${got} of ${bytes} bytes`);
    renameSync(part, to);
  } catch (e) { rmSync(part, { force: true }); throw e; }
  return { file: `${name}.${ext}`, had: false };
}

/** Reads the project into the folder. Answers with what it wrote and what could not be fetched. */
export async function exportProject({ url, email, password, askCode, project: asked, out, say = () => {} }) {
  const origin = originOf(url), api = client(origin);
  const server = await api.get("/api/ping");
  if (server.ok !== true) throw new ExportError("this is no OpenClapper server");
  say(`${origin}: release ${server.version}`);
  await api.signIn(email, password, askCode);
  const project = pickProject((await api.get("/api/projects")).projects, asked);
  say(`Project “${project.name}”`);

  const files = [];
  for (let more = true; more;) {
    const page = await api.get(`/api/files?project_id=${project.id}&internal=1&body=1&refs=1&values=1&limit=${PAGE}&offset=${files.length}`);
    files.push(...page.files);
    more = page.more && page.files.length > 0;
  }
  // A list leaves some bodies out (a script's text, on later releases): those are read one by one.
  for (const [i, f] of files.entries()) if (!f.body || f.type === "script") files[i] = { ...f, ...(await api.get(`/api/files/${f.id}`)).file };

  mkdirSync(out, { recursive: true });
  const missing = [], images = {};
  const wanted = [
    ...(project.picture_at ? [{ id: "project", part: "picture", path: `/api/projects/${project.id}/picture`, dir: ".", name: "picture" }] : []),
    ...files.flatMap((f) => {
      if (f.photo) return ["thumbnail", "preview", "original"].flatMap((part) => (f.photo.stored[part] == null ? [] : [{ id: f.id, part, path: `/api/photos/${f.id}/image?size=${part}`, dir: join("photos", f.id), name: part, bytes: f.photo.stored[part] }]));
      const from = f.type === "canvas" ? `/api/canvases/${f.id}/image` : f.rendered ? `/api/files/${f.id}/render` : null;
      return from ? ["render", "thumbnail"].map((part) => ({ id: f.id, part, path: `${from}?size=${part}`, dir: join("renders", f.id), name: part, drawn: true })) : [];
    }),
  ];
  let done = 0, had = 0;
  const next = wanted[Symbol.iterator]();
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (const w of next) {
      try {
        const got = await image(api, w.path, join(out, w.dir), w.name, w.bytes);
        (images[w.id] ??= {})[w.part] = join(w.dir, got.file).replaceAll("\\", "/");
        if (got.had) had++;
      } catch (e) {
        // A drawing that was never saved in an editor has no picture: that is no fault.
        if (!(w.drawn && e.message === "404")) missing.push({ id: w.id, name: files.find((f) => f.id === w.id)?.name ?? project.name, part: w.part, error: e.message });
      }
      if (++done % 100 === 0) say(`${done} of ${wanted.length} images`);
    }
  }));

  const listed = withPaths(files).map(({ lock: _lock, ...f }) => ({ ...f, ...(images[f.id] ? { images: images[f.id] } : {}) }));
  const types = Object.fromEntries([...new Set(listed.map((f) => f.type))].sort().map((t) => [t, listed.filter((f) => f.type === t).length]));
  write(join(out, "files.json"), listed);
  write(join(out, "project.json"), { exported_at: new Date().toISOString(), from: origin, version: server.version, commit: server.commit, project: { ...project, ...(images.project ? { picture: images.project.picture } : {}) }, types, missing });
  return { project, files: listed, types, images: wanted.length, had, missing };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { EXPORT_URL: url, EXPORT_EMAIL: email, EXPORT_PASSWORD: password } = process.env, [project, folder = "seed-export"] = process.argv.slice(2);
  if (!url || !email || !password || !project) {
    console.error('usage: EXPORT_URL=https://… EXPORT_EMAIL=… EXPORT_PASSWORD=… node scripts/export-project.mjs "Name of the project" [folder]');
    process.exit(2);
  }
  // The account's second factor is asked for here, never taken from the environment: a code works once.
  const askCode = async (by, to) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try { return (await rl.question(by === "mail" ? `The code sent to ${to}: ` : "The code of your authenticator app: ")).trim(); } finally { rl.close(); }
  };
  try {
    const out = resolve(folder), r = await exportProject({ url, email, password, askCode, project, out, say: (s) => console.log(s) });
    console.log(`${r.files.length} files (${Object.entries(r.types).map(([t, n]) => `${n} ${t}`).join(", ")}), ${r.images} images${r.had ? `, ${r.had} of them here already` : ""} → ${out}`);
    if (r.missing.length) { console.error(`${r.missing.length} images could not be fetched (project.json, "missing"); run it again.`); process.exit(1); }
  } catch (e) { console.error(e instanceof ExportError ? e.message : `Failed: ${e?.cause?.message ?? e?.message ?? e}`); process.exit(1); }
}
