#!/usr/bin/env node
// Fills the LOCAL Worker with the root seed, the project "Ruinenlust" (#709): every part of the app with something in it. The
// data are the readable files in seeds/ruinenlust; how to change them: docs/development.md, "The seed Ruinenlust".
//
//   pnpm dev:seed                 needs the Worker (make all or pnpm dev:worker), the local user (make init) and the pictures (Git LFS)
//   API_URL=http://localhost:9000 pnpm dev:seed      another Worker of this machine
//
// Ids follow from the data's keys, so a second run adds nothing twice: it puts what the seed made back to the data and
// leaves everything else alone. A script that was broken down is left as it is, and so is what
// lies in the recycle bin or is being edited.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { localApi, SeedError, signIn } from "./seed/client.mjs";
import { readSeed } from "./seed/data.mjs";
import { sketchPictures } from "./seed/draw.mjs";
import { imageOf, readPictures, sizeOf } from "./seed/pictures.mjs";

/** The second local account (scripts/dev-init.sh). */
const GUEST = "lena@localhost";
/** Who that is in the team of the project (#743). */
const GUEST_IS = "person:lena-ortiz";

async function run() {
  const dir = fileURLToPath(new URL("../seeds/ruinenlust", import.meta.url)), api = localApi();
  // Data and pictures are read before anything is written, so what is wrong with them leaves no half project.
  const seed = readSeed(dir), pictures = readPictures(join(dir, "photos"), seed.photos.map((p) => p.picture));
  const go = await signIn(api), binned = [], open = [];
  /** One request; `what` it is about, for the message. A file in the recycle bin (409) or open in an editor (423) is passed over: null. */
  async function send(method, path, body, what, type = "application/json") {
    const res = await go(path, { method, headers: { "content-type": type }, body: type === "application/json" ? JSON.stringify(body) : body });
    const answer = await res.json().catch(() => ({}));
    if (res.status === 409 && /bin/i.test(answer.error ?? "")) { binned.push(what); return null; }
    if (res.status === 423) { open.push(what); return null; }
    if (!res.ok) throw new SeedError(`${what}: ${res.status} ${answer.error ?? ""}`);
    return answer;
  }
  const get = async (path) => (await go(path)).json();

  const { project, photos, files, script } = seed, { id: project_id } = project, was = await go(`/api/projects/${project_id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: project.name, description: project.description, extensions: project.extensions, live: project.live }) });
  if (was.status === 409) throw new SeedError(`There is another project "${project.name}" here. Rename it, or start with an empty local database (docs/development.md).`);
  if (!was.ok) throw new SeedError(`the project: ${was.status} ${await was.text()}`);
  const { files: fixed } = await get(`/api/files?project_id=${project_id}&type=folder`), fixedId = new Map(fixed.filter((f) => f.fixed).map((f) => [f.fixed, f.id]));
  const container = (c) => fixedId.get(c) ?? c;
  const put = (f, more) => send("PUT", `/api/files/${f.id}`, { type: f.type, project_id, name: f.name, ...(f.internal_of ? { internal_of: f.internal_of } : { container: container(f.container) }), ...more }, f.key);

  console.log(`Seeding "${project.name}" into ${api}: ${photos.length} photos, ${files.length} files, a script.`);
  // Photos go into folders and collections, their frames name a preset; everything else shows photos.
  const first = new Set(["folder", "collection", "preset", "property"]);
  const make = async (f) => {
    // A shot is made before what is inside it, and gets its content once that is there.
    const saved = await put(f, f.type === "shot" ? {} : { body: f.body, refs: f.refs });
    if (saved && f.type === "sketch") {
      const base = f.refs.find((r) => r.kind === "base"), on = base && photos.find((p) => p.id === base.to), made = await sketchPictures(f.body, on && pictures.get(on.picture));
      for (const [part, image] of Object.entries(made)) await send("PUT", `/api/files/${f.id}/render/${part}`, image, f.key, "application/octet-stream");
    }
  };
  // A collection's own order names its photos, which it may do before they are there.
  for (const f of files.filter((x) => first.has(x.type))) await make(f);
  for (const p of photos) {
    const original = pictures.get(p.picture), { width, height } = await sizeOf(original), place = container(p.container ?? null);
    const got = await send("PUT", `/api/photos/${p.id}`, { project_id, origin: "import", media_type: "image/jpeg", width, height, name: p.name, container: place, taken_at: p.taken_at, exif: p.exif, readout: p.readout }, p.key);
    if (!got) continue;
    for (const part of ["thumbnail", "preview", "original"]) if (got.file.photo.stored[part] == null) await send("PUT", `/api/photos/${p.id}/${part}`, await imageOf(original, part), p.key, "application/octet-stream");
    if (!await send("PUT", `/api/files/${p.id}`, { type: "photo", project_id, name: p.name, container: place }, p.key)) continue;
    await send("PUT", `/api/photos/${p.id}/frames`, { frames: p.frames }, p.key);
  }
  console.log("Photos are there.");
  // Boards last of all: their areas may stand for what the breakdown makes.
  for (const f of files.filter((x) => !first.has(x.type) && x.type !== "board")) await make(f);
  for (const f of files.filter((x) => x.type === "shot")) await put(f, { body: f.body, refs: f.refs });
  for (const f of files.filter((x) => x.entries?.length)) await send("POST", `/api/files/${f.id}/entries`, { changes: f.entries }, f.key);

  if (script) {
    const { file } = await get(`/api/files/${script.id}`), broken = file && (await get(`/api/files/${script.id}/breakdown`)).breakdown;
    if (broken) console.log("The script was broken down before: it is left as it is.");
    else if (await put({ ...script, type: "script", container: "script" }, { body: script.body, refs: [] })) {
      await send("PUT", `/api/files/${script.id}/checkpoints/${script.checkpointId}`, { name: script.checkpoint }, script.key);
      await send("POST", `/api/files/${script.id}/checkpoints/${script.checkpointId}/breakdown`, script.plan, script.key);
    }
  }
  for (const c of seed.contents) await send("POST", `/api/files/${c.at}/content`, { ops: c.ops }, c.key);
  for (const f of files.filter((x) => x.type === "board")) await make(f);
  // The values last: they name properties of the app that the script brought, and scenes its breakdown made.
  const { files: defs } = await get(`/api/files?project_id=${project_id}&type=property&body=1`), own = new Map(defs.map((f) => [f.body.system, f.id])), ids = new Map(files.map((f) => [f.key, f.id]));
  for (const f of [...photos, ...files, ...(script?.made ?? [])]) if (Object.keys(f.values).length) await send("PUT", `/api/files/${f.id}/properties`, { values: Object.fromEntries(Object.entries(f.values).map(([k, v]) => [ids.get(k) ?? own.get(k), v])) }, f.key);
  if (project.picture) await send("PUT", `/api/projects/${project_id}/picture`, pictures.get(project.picture), "the project's picture", "application/octet-stream");
  await send("PUT", `/api/projects/${project_id}`, { name: project.name, master: project.master }, "the master timeline");
  // The second local account (make init) is let into this project alone; one that is in it already keeps its role.
  const { members, can_manage } = await get(`/api/projects/${project_id}/members`);
  if (can_manage && !members.some((m) => m.email === GUEST)) {
    const r = await go(`/api/projects/${project_id}/members`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: GUEST, role: "editor" }) });
    console.log(r.ok ? `${GUEST} is an editor of it.` : `${GUEST} is not let into it (${r.status}): make init makes the account.`);
  }
  const guest = (await get(`/api/projects/${project_id}/members`)).members.find((m) => m.email === GUEST && m.role), person = files.find((f) => f.key === GUEST_IS);
  if (guest && person) await send("PUT", `/api/files/${person.id}`, { type: "person", body: { account: guest.user_id } }, person.key);
  for (const [why, list] of [["In the recycle bin", binned], ["Being edited in the Studio", open]]) if (list.length) console.log(`${why}, left as it is: ${[...new Set(list)].join(", ")}.`);
  console.log(`"${project.name}" is ready. Compositions, boards and what shows a composition get their pictures when the project is opened in the Studio.`);
}

try { await run(); } catch (e) { if (!(e instanceof SeedError)) throw e; console.error(e.message); process.exit(1); }
