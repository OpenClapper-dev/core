// Reads the data of the root seed (seeds/<name>, docs/development.md, "The seed Ruinenlust") and works out the files it stands
// for, as the server takes them. Pure apart from reading the folder: no server, no pictures, so the tests check all of it.
//
// The data is short on purpose. A file has a key, "<type>:<slug>", which gives its id; "@<key>" anywhere stands for that
// file. What can be worked out is left out: references, ids of objects, clips and keyframes, the height of a placed file.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { flowRefs } from "../../packages/ext-flows/src/index.ts";
import {
  boardRefs, canTag, checkFile, contentTakes, compare, compositionRefs, defaultFolders, defaultKeyOf, drawings, entryValuesError, fileLayout, fileType, middleOf, paperSize, placedAt, planStarters, readFountain, reviewOf, SHOT_ENTRIES, sketchRefs, STAGE_SQUARE, startersFor,
  SYSTEM_PROPERTIES, textHeight, tracksRefs, valueError, photoFramesError,
} from "../../packages/model/src/index.ts";
import { SeedError, uuid } from "./client.mjs";

const json = (path) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch (e) { throw new SeedError(`${path}: ${e.message}`); } };
const KEY = /^[a-z-]+:[a-z0-9-]+$/, NAMED = /^(p:)?@([a-z-]+:[a-z0-9-]+)$/;
/** The order files are made in: what a file needs to be there comes first. */
const ORDER = ["folder", "collection", "preset", "property", "naming", "set", "location", "person", "composition", "shot", "sketch", "progression", "board", "flow", "timeline", "shotlist", "filter", "shortcut"];
const NAMES = { rect: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow", pen: "Pen", text: "Text" };
/** The pictures of the seed are 4:3; the editor of a board corrects the height of a file that is not. */
const PHOTO = 4 / 3;

let icons = null;
/** A stencil's drawing by its name in the set (packages/draw). */
function stencil(name) {
  icons ??= new Map(json(new URL("../../packages/draw/src/stencil-set.json", import.meta.url).pathname).stencils.map((r) => [r[0], { path: r[2], ...(r[3] ? { solid: r[3] } : {}) }]));
  if (!icons.has(name)) throw new SeedError(`no stencil "${name}" in packages/draw/src/stencil-set.json`);
  return icons.get(name);
}
/** "@today", "@today+7", "@today-3": a day counted from the one the seed runs on. */
function dayOf(text, today) {
  const m = /^@today([+-]\d+)?$/.exec(text);
  if (!m) return text;
  const d = new Date(today); d.setDate(d.getDate() + Number(m[1] ?? 0));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function readSeed(dir, { today = new Date() } = {}) {
  const project = json(join(dir, "project.json")), album = json(join(dir, "photos.json"));
  const entries = readdirSync(join(dir, "files")).filter((f) => f.endsWith(".json")).sort().flatMap((f) => json(join(dir, "files", f)));
  // The properties offered for these file types (packages/model, people.ts), as the Team app adds them: "property:team-<starter>".
  for (const type of project.starters ?? []) {
    const have = entries.filter((e) => e.body?.starter).map((e) => ({ id: `@${e.key}`, name: e.name, def: e.body })), keyed = (k) => `property:team-${k}`, wanted = startersFor(type, have);
    const plan = planStarters(type, wanted, have, (() => { let n = 0; const made = wanted.filter((k) => !have.some((d) => d.def.starter === k)); return () => `@${keyed(made[n++])}`; })());
    for (const m of plan.make) entries.push({ key: m.id.slice(1), name: m.name, in: "settings", body: { ...m.def, order: 100 + entries.length } });
    for (const a of plan.attach) entries.find((e) => `@${e.key}` === a.id).body = a.def;
  }
  const idOf = (key) => uuid(`${project.key}:${key}`), keys = new Set(), typeOf = (key) => key.slice(0, key.indexOf(":"));
  for (const { key } of [...album.photos, ...entries]) {
    if (!KEY.test(key ?? "")) throw new SeedError(`a file's key is "<type>:<slug>", not "${key}"`);
    if (keys.has(key)) throw new SeedError(`"${key}" is there twice`);
    keys.add(key);
  }
  const wrong = (key, why) => { throw new SeedError(`${key}: ${why}`); };
  /** The id a key stands for; keys that name nothing are found here. */
  const ref = (key, by) => (keys.has(key) ? idOf(key) : wrong(by, `there is no "${key}"`));
  const resolved = (v, by) => {
    if (typeof v === "string") { const m = NAMED.exec(v); return m ? `${m[1] ?? ""}${ref(m[2], by)}` : v; }
    if (Array.isArray(v)) return v.map((x) => resolved(x, by));
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolved(x, by)])) : v;
  };

  // ---------- The script, and what its breakdown makes: scenes, characters, props … have keys too ----------
  const script = project.script && readScript(project.script, readFileSync(join(dir, project.script.fountain), "utf8"), idOf);
  if (script) {
    keys.add(script.key);
    const files = [...album.photos, ...entries].map((e) => ({ id: idOf(e.key), type: typeOf(e.key), name: e.name, values: {} })), numbers = new Map(script.body.elements.filter((e) => e.type === "scene").map((e, i) => [e.id, e.number ?? String(i + 1)]));
    const cmp = compare({ script: { id: script.id, name: script.name }, now: script.body, was: null, state: null, files });
    const { plan } = reviewOf(cmp, {}, (k) => { const [type, ...rest] = k.split(":"), what = rest.join(":"), key = `${type}:${(numbers.get(what) ?? what).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`; keys.add(key); return idOf(key); }, { id: idOf(`breakdown:${script.checkpoint}`), after: null });
    script.plan = plan;
  }

  // The contents of what the breakdown makes, with the folders in them, which have keys like any file; as changes of a content, holder by holder.
  const contents = [];
  const fill = (holder, type, list) => {
    const ops = [], later = [];
    for (const x of list) {
      if (typeof x === "object") { if (!/^content-folder:[a-z0-9-]+$/.test(x.key ?? "") || keys.has(x.key) || !x.name) wrong(holder, `a folder has a key "content-folder:<slug>" of its own and a name`); keys.add(x.key); ops.push({ op: "folder", to: idOf(holder), id: idOf(x.key), name: x.name }); later.push(x); continue; }
      const id = ref(x, holder);
      if (!contentTakes(type).includes(typeOf(x))) wrong(holder, `its content takes no ${typeOf(x)}`);
      ops.push({ op: "add", to: idOf(holder), files: [id] });
    }
    if (ops.length) contents.push({ key: holder, at: idOf(holder), ops });
    for (const x of later) fill(x.key, type, x.content ?? []);
  };
  for (const [k, list] of Object.entries(project.script?.content ?? {})) { ref(k, "project.json"); fill(k, typeOf(k), list); }

  // ---------- Drawings ----------
  const drawn = new Map(), boxOf = (id) => drawings(drawn).of(id)?.box ?? null;
  /** Objects with what the data leaves out. `wide`: the surface's width in px, for a composition placed at its own size ("at": its middle). */
  const objects = (list, key, { aspect, wide, stroke = 0, board }) => (list ?? []).map((given, i) => {
    const { at, ...o } = { id: `o${i + 1}`, name: NAMES[given.kind] ?? "", stroke, width: given.kind === "text" || given.kind === "file" || given.kind === "area" ? 0 : 3, opacity: 1, visible: true, locked: false, ...given };
    if (o.kind === "stencil") { if (!given.name) o.name = `Stencil: ${o.icon}`; Object.assign(o, stencil(o.icon)); }
    if (o.kind === "text") {
      const lines = o.lines ?? o.text.split("\n"), size = o.size ?? 25;
      o.w ??= (Math.max(...lines.map((l) => l.length)) * 0.58 + 0.5) * size / 1000;
      o.h ??= (textHeight(lines.length, size) / 1000) * aspect;
    }
    if (o.kind === "file" && board) o.h ??= fileLayout(o.w, aspectOf(o.file)).h;
    else if (o.kind === "file") { const box = boxOf(o.file); if (!box) wrong(key, `object ${i + 1} is no composition that was made before it`); if (at) Object.assign(o, placedAt(box, at, wide, aspect)); }
    return o;
  });
  const aspects = new Map(), aspectOf = (id) => { const box = boxOf(id); return box ? box[2] / box[3] : aspects.get(id) ?? PHOTO; };

  // ---------- One builder per type that is more than its body ----------
  const build = {
    sketch(e) {
      const { photo, look, ...paper } = e.paper, aspect = photo ? PHOTO : paper.aspect;
      aspects.set(idOf(e.key), aspect);
      const body = { surface: photo ? { kind: "photo", ...(look ? { look } : {}) } : { kind: "blank", color: null, ...paper }, objects: objects(e.objects, e.key, { aspect, wide: photo ? 1920 : paperSize(paper)[0] }), comments: e.comments ?? [] };
      return { body, refs: sketchRefs(photo ?? null, body.objects) };
    },
    composition(e) {
      const lights = e.lights ? { ext: { flows: { lights: e.lights, ...(e.groups ? { groups: e.groups } : {}) } } } : {};
      const body = e.of ? { of: e.of, values: e.set ?? {} } : { objects: objects(e.objects, e.key, { aspect: 1, wide: 1000 }), ...(e.exposed ? { exposed: e.exposed } : {}), ...lights };
      const refs = compositionRefs(body);
      drawn.set(idOf(e.key), { type: typeOf(e.key), body, refs });
      return { body, refs };
    },
    board(e) { const body = { surface: { color: null, ...e.surface }, objects: objects(e.objects, e.key, { aspect: 1, wide: 1000, board: true }) }; return { body, refs: boardRefs(body) }; },
    progression(e) {
      let n = 0;
      const tracks = e.tracks.map((t, i) => {
        let end = 0;
        return { id: `t${i + 1}`, name: `Track ${i + 1}`, ...t, clips: t.clips.map((given) => {
          const c = { id: `c${++n}`, kind: given.drawn ? "drawn" : given.file ? "file" : "placeholder", at: end, ms: 2000, x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 1, ...given };
          if (c.drawn?.kind === "text") { const d = { width: 0, stroke: "#ffffff", size: 40, ...c.drawn }, lines = d.text.split("\n"); d.w ??= (Math.max(...lines.map((l) => l.length)) * 0.58 + 0.5) * d.size / 1000; d.h ??= (textHeight(lines.length, d.size) / 1000) * e.stage.aspect; c.drawn = d; }
          if (c.file && boxOf(c.file)) c.mid ??= middleOf(boxOf(c.file));
          end = c.at + c.ms;
          return c;
        }) };
      });
      const body = { stage: { color: "#000000", ...e.stage }, tracks };
      return { body, refs: tracksRefs(body) };
    },
    flow(e) {
      const b = e.body, tracks = b.tracks.map((t) => ({ device: null, ...t, keyframes: t.keyframes.map((k, i) => ({ id: k.at === 0 ? "start" : `k${i}`, ...k })) }));
      const stages = b.stages.map((s) => ({ ...s, objects: objects(s.objects, e.key, { aspect: s.aspect, wide: (s.cols ?? 25) * STAGE_SQUARE, stroke: "#ececea" }) }));
      const body = { loop: false, markers: [], ...b, tracks, stages };
      return { body, refs: flowRefs(body) };
    },
    /** Rows in shooting order: [shot, minutes?, state?], or a block { block, minutes?, state? }. What an entry carries is sent after the list (`entries`). */
    shotlist(e) {
      const blocks = [], items = [], changes = [];
      for (const r of e.rows) {
        const [entry, minutes, state] = Array.isArray(r) ? r : [`block:b${blocks.length + 1}`, r.minutes, r.state], values = { minutes: minutes ?? null, state: state ?? "left" };
        if (Array.isArray(r)) items.push({ kind: "item", to: entry }); else blocks.push({ id: entry.slice(6), name: r.block, at: items.length });
        changes.push({ entries: [entry], values });
        const no = entryValuesError(SHOT_ENTRIES, values, !Array.isArray(r)); if (no) wrong(e.key, no);
      }
      return { body: { date: dayOf(e.date, today), ...(e.call ? { call: e.call } : {}), ...(e.notes ? { notes: e.notes } : {}), blocks }, refs: [...items, ...(e.location ? [{ kind: "target", to: e.location }] : [])], entries: changes };
    },
    shortcut: (e) => ({ body: { app: e.app ?? null }, refs: e.to ? [{ kind: "target", to: e.to }] : [] }),
  };
  build.template = build.composition;
  build.timeline = build.progression;

  /** The keys of the project's fixed folders: the server makes those, `in` names them by their key. Without `in` a file lies in its type's default folder. */
  const fixed = new Set(["desktop", "settings", ...defaultFolders().map((d) => d.key)]);
  const place = (e) => (e.inside ? { internal_of: ref(e.inside, e.key) } : { container: !e.in ? defaultKeyOf(typeOf(e.key)) : fixed.has(e.in) ? e.in : ref(e.in, e.key) });
  const at = (e) => { const type = typeOf(e.key), i = ORDER.indexOf(type === "template" ? "composition" : type); return i < 0 ? wrong(e.key, `the seed makes no file of the type "${type}"`) : i; };
  const defs = new Map(entries.filter((e) => typeOf(e.key) === "property").map((e) => [e.key, resolved(e.body, e.key)]));
  for (const p of SYSTEM_PROPERTIES) defs.set(p.key, { ...p.def, order: 0 });
  /** Values by property: "property:light", or the key of one the app brings ("shot.scene"). */
  const valuesOf = (e) => {
    const values = resolved(e.values ?? {}, e.key), keyOf = (id) => [...defs.keys()].find((k) => idOf(k) === id);
    for (const [k, v] of Object.entries(values)) if (defs.get(k)?.field === "periods") values[k] = v.map((x) => ({ ...x, from: dayOf(x.from, today), to: dayOf(x.to, today) }));
    for (const [k, v] of Object.entries(values)) { const def = defs.get(k), no = def ? valueError(def, v, def.dependsOn ? values[keyOf(def.dependsOn.property)] : undefined) : "there is no such property"; if (no) wrong(e.key, `${k}: ${no}`); }
    return values;
  };
  const files = entries.map((e, i) => [e, i]).sort(([a, i], [b, j]) => at(a) - at(b) || i - j).map(([raw]) => {
    const type = typeOf(raw.key), { content, ...rest } = raw, e = { ...resolved(rest, raw.key), key: raw.key, in: raw.in, inside: raw.inside }, t = fileType(type);
    const made = build[type]?.(e) ?? { body: e.body ?? t.empty(), refs: (content ?? []).map((k) => ({ kind: "content", to: ref(k, raw.key) })) };
    const checked = checkFile(t, made.body, undefined, made.refs);
    if (!checked.ok) wrong(raw.key, checked.error);
    return { key: raw.key, id: idOf(raw.key), type, name: raw.name ?? wrong(raw.key, "a file has a name"), ...place(raw), ...made, values: valuesOf(raw) };
  });
  // What stands in compositions was needed in the order of the list; the photos are made after their folders and presets.
  const photos = album.photos.map((p) => {
    const frames = (resolved(p.frames ?? [], p.key)).map((f) => ({ cx: 0.5, cy: 0.5, visible: true, portrait: false, ...f })), no = photoFramesError(frames), { camera: c } = album;
    if (no) wrong(p.key, no);
    if (!/^\d\d:\d\d:\d\d$/.test(p.taken)) wrong(p.key, "taken is a time of day, HH:MM:SS");
    return { key: p.key, id: idOf(p.key), picture: p.key.slice(6), name: p.name, ...place(p), taken_at: `${p.date ?? album.date}T${p.taken}.000Z`, exif: { Make: c.make, Model: c.model, FocalLength: c.focal, FocalLengthIn35mmFilm: c.focal35 }, readout: { make: c.make, model: c.model }, frames, values: valuesOf(p) };
  });
  // Values of what the breakdown makes, by its keys.
  if (script) script.made = Object.entries(project.script.values ?? {}).map(([k, values]) => ({ key: k, id: ref(k, "project.json"), values: valuesOf({ key: k, values }) }));
  const { key, name, description = "", extensions = [], live, picture, master = [] } = project;
  return { project: { id: uuid(`project:${key}`), name, description, extensions, ...(live ? { live } : {}), master: master.map((k) => ref(k, "project.json")), picture: picture && (ref(picture, "project.json"), picture.slice(6)) }, photos, files, script, contents };
}

/** The Fountain text as a script's body: ids that follow from the words, so they stay when another line changes, and the tags of the words listed for each category. */
function readScript({ key, name, checkpoint, tags = {} }, source, idOf) {
  const { title, elements: read } = readFountain(source), seen = new Map(), used = new Set();
  const words = Object.entries(tags).flatMap(([as, list]) => list.map((w) => ({ as, w }))).sort((a, b) => b.w.length - a.w.length);
  const elements = read.map((e) => {
    const what = `${e.type}:${e.text}`, n = (seen.get(what) ?? 0) + 1, found = [];
    seen.set(what, n);
    if (canTag(e.type)) for (const { as, w } of words) for (const m of e.text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu"))) {
      const from = m.index, to = from + w.length;
      if (found.some((t) => from < t.to && to > t.from)) continue;
      found.push({ from, to, as, file: null }); used.add(w);
    }
    return { ...e, id: idOf(`element:${what}:${n}`).replaceAll("-", "").slice(0, 12), ...(found.length ? { tags: found.sort((a, b) => a.from - b.from) } : {}) };
  });
  const idle = words.filter(({ w }) => !used.has(w)).map(({ w }) => w);
  if (idle.length) throw new SeedError(`${key}: tagged words that are not in the script: ${idle.join(", ")}`);
  const body = { title, elements }, checked = checkFile(fileType("script"), body, undefined, []);
  if (!checked.ok) throw new SeedError(`${key}: ${checked.error}`);
  return { key, id: idOf(key), name, checkpoint, checkpointId: idOf(`checkpoint:${checkpoint}`), body };
}
