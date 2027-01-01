#!/usr/bin/env node
// The second seed, for checks: a throwaway project beside the root seed (scripts/seed.mjs, "Ruinenlust").
// Fills the LOCAL worker with demo photos: stock pictures from picsum.photos (Unsplash, free to use),
// a project "Stock demo", some of them in collections. The three images of each photo are the same
// picture at 400, 2048 and 4000 px, as a client would make them; EXIF is stated as the camera would
// write it, so each photo gets an angle of view. Then sketches (one on paper, one on a photo) and a shot with an
// internal sketch and a progression (two tracks: photos with a push-in and a fade, over them a sketch, a drawn dimmer and a
// text), in a timeline of shots with chapters and a placeholder, and a set, a location, a board with files placed on it, and a board with
// areas (a set's, in it two shots', and one for a status; the properties Set and Status are made for them), and two scripts (one
// written and tagged, broken down once and then rewritten, with the review of a second breakdown waiting, one read from Fountain), and three
// shot lists: one for today with shots in every state, a block with a time and one without, one of three days ago, one of next week; a sketch and
// a board get their picture when they are first saved in the editor. And compositions: a floor plan, a car as a template with three
// instances, a set that holds the plan and two of the cars, and one car on the board, in a sketch and in a progression of the shot
// "Playback check". Six people of the crew and the cast. A folder "Scouting archive" with 24 days of two units each and a sketch per day, so the folder trees scroll. The car carries three lights, slots in the template; the instances name the account's own Aputure MCs (none:
// they stay without a device), Car 1 and Car 2 one of them both. Two flows: "Quay night" with that set on its stage, lights of its
// own, one of them soloed, one muted, one with an intensity offset, and "Rooftop, dusk". Ids come from the seed names, so a re-run adds
// nothing twice. Needs `pnpm dev:worker` running and a local user (`make init`).
//   pnpm dev:seed:stock [count]        (default 30 photos)
import { flowRefs } from "../packages/ext-flows/src/index.ts";
import { boardRefs, compare, compositionRefs, drawings, fileLayout, middleOf, placedAt, placedSize, planStarters, readFountain, reviewOf, sketchRefs, startersFor } from "../packages/model/src/index.ts";
import { localApi, SeedError, signIn, uuid } from "./seed/client.mjs";

const fail = (e) => { if (!(e instanceof SeedError)) throw e; console.error(e.message); process.exit(1); };
let API, go;
try { API = localApi(); go = await signIn(API); } catch (e) { fail(e); }
const COUNT = Number(process.argv[2] ?? 30);
// Small seeded PRNG so every run makes the same choices.
let state = 1234567;
const rnd = () => ((state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (list) => list[Math.floor(rnd() * list.length)];

async function api(method, path, body) {
  const res = await go(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok && res.status !== 409) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}
async function image(seed, w, h) {
  const res = await fetch(`https://picsum.photos/seed/${seed}/${w}/${h}.jpg`);
  if (!res.ok) throw new Error(`picsum ${seed}: ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

const project = uuid("project:stock");
await api("PUT", `/api/projects/${project}`, { name: "Stock demo", extensions: ["hardware", "flows"] });
const collections = ["Harbour at dawn", "Old brewery", "Rooftops"].map((name, i) => ({ id: uuid(`collection:${name}`), name, color: i * 3 + 1 }));
for (const c of collections) await api("PUT", `/api/files/${c.id}`, { type: "collection", project_id: project, name: c.name, body: { color: c.color, order: "time" } });

// Enough folders for the trees in Files and in the docked Files panel to scroll: a scouting archive by day, each with its two units.
const archive = uuid("folder:archive"), DAYS = 24;
const units = [];
await api("PUT", `/api/files/${archive}`, { type: "folder", project_id: project, name: "Scouting archive" });
for (let d = 1; d <= DAYS; d++) {
  const day = uuid(`folder:day-${d}`);
  await api("PUT", `/api/files/${day}`, { type: "folder", project_id: project, name: `Day ${String(d).padStart(2, "0")}`, container: archive });
  for (const u of ["A", "B"]) { const id = uuid(`folder:day-${d}-${u}`); units.push(id); await api("PUT", `/api/files/${id}`, { type: "folder", project_id: project, name: `Unit ${u}`, container: day }); }
}

const preset = uuid("preset:s35");
await api("PUT", `/api/files/${preset}`, { type: "preset", project_id: project, name: "Super 35 primes", body: { format: [24.89, 18.66], formatName: "Super 35, 4-perf", multiplier: 1, squeeze: 1, delivery: 2.39, lenses: { kind: "primes", primes: [18, 25, 35, 50, 85] }, archived: false } });

const CAMERAS = [{ make: "FUJIFILM", model: "X-T5", f: [23, 33, 56] , crop: 1.5 }, { make: "Google", model: "Pixel 9", f: [6.9], crop: 3.5 }, { make: "Canon", model: "EOS R5", f: [24, 35, 50, 85], crop: 1 }];
console.log(`Seeding ${COUNT} photos into ${API}`);
let made = 0;
for (let n = 0; n < COUNT; n++) {
  const id = uuid(`photo:${n}`), seed = `oc-${n}`;
  const upright = n % 5 === 2;
  const [w, h] = upright ? [3000, 4000] : [4000, 3000];
  const cam = pick(CAMERAS), focal = pick(cam.f);
  const when = new Date(Date.UTC(2026, 10, 1 + Math.floor(n / 6), 7 + (n % 6) * 2, n * 7 % 60));
  const container = n % 8 === 0 ? units[(n * 5) % units.length] : n % 4 === 0 ? undefined : collections[n % collections.length].id;
  const res = await go(`/api/photos/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({
    project_id: project, origin: n % 3 ? "import" : "capture", media_type: "image/jpeg", width: w, height: h, name: `IMG_${String(1000 + n)}`, container,
    taken_at: when.toISOString(), exif: { Make: cam.make, Model: cam.model, FocalLength: focal, FocalLengthIn35mmFilm: Math.round(focal * cam.crop) }, readout: { make: cam.make, model: cam.model },
    ...(n % 3 ? {} : { frame: { kind: "preset", preset, presetName: "Super 35 primes", focal: 50, portrait: upright, format: [24.89, 18.66], multiplier: 1, squeeze: 1, delivery: 2.39 } }),
  }) });
  if (!res.ok) throw new Error(`photo ${n}: ${res.status} ${await res.text()}`);
  if (res.status === 201) made++;
  for (const [part, edge] of [["thumbnail", 400], ["preview", 2048], ["original", 4000]]) {
    const k = edge / Math.max(w, h);
    const up = await go(`/api/photos/${id}/${part}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: await image(seed, Math.round(w * k), Math.round(h * k)) });
    if (!up.ok) throw new Error(`photo ${n} ${part}: ${up.status} ${await up.text()}`);
  }
  process.stdout.write(".");
}
console.log(`\n${made} new photo(s) in "Stock demo" (the others were there already).`);

const box = (id, kind, name, x, y, w, h, more = {}) => ({ id, kind, name, x, y, w, h, stroke: 1, width: 4, opacity: 1, visible: true, locked: false, ...more });
// Compositions (#616): 1 is 1000 px, as on a board. The car is a template, seen from above with its front to the right.
const shape = (id, kind, name, x, y, w, h, more = {}) => ({ id, kind, name, x, y, w, h, stroke: 0, width: 2, opacity: 1, visible: true, locked: false, ...more });
const label = (id, text, x, y, w, size, more = {}) => shape(id, "text", "", x, y, w, (size * 1.75) / 1000, { text, size, width: 0, ...more });
const drawn = new Map();
const composition = async (id, name, body, type = "composition") => { const refs = compositionRefs(body), fid = uuid(id); await api("PUT", `/api/files/${fid}`, { type, project_id: project, name, body, refs }); drawn.set(fid, { type, body, refs }); return fid; };
const at = (id, file, x, y, rot = 0) => { const p = placedAt(drawings(drawn).of(file).box, [x, y], 1000, 1); return shape(id, "file", "", p.x, p.y, p.w, p.h, { file, view: p.view, width: 0, ...(rot ? { rot } : {}) }); };
const barShort = await composition("composition:bar-short", "Light bar, short", { objects: [shape("bar", "rect", "Bar", 0, 0, 0.022, 0.1, { fill: "#2c2f36" }), shape("a", "rect", "Lamp", 0.004, 0.008, 0.014, 0.036, { fill: 5, width: 1 }), shape("b", "rect", "Lamp", 0.004, 0.056, 0.014, 0.036, { fill: 8, width: 1 })] });
const barLong = await composition("composition:bar-long", "Light bar, long", { objects: [shape("bar", "rect", "Bar", 0, 0, 0.026, 0.15, { fill: "#2c2f36" }), ...[0, 1, 2, 3].map((i) => shape(`l${i}`, "rect", "Lamp", 0.005, 0.008 + i * 0.0345, 0.016, 0.03, { fill: i % 2 ? 8 : 5, width: 1 }))] });
const plan = await composition("composition:plan", "Harbour office, floor plan", { objects: [
  shape("room", "rect", "Walls", -0.5, -0.3, 1, 0.6, { width: 8 }), shape("wall", "line", "Wall", 0.1, -0.3, 0.001, 0.36, { pts: [0, 0, 0, 1], width: 8 }), shape("door", "line", "Door", 0.1, 0.06, 0.09, 0.1, { pts: [0, 0, 1, 1], width: 3 }),
  shape("desk", "rect", "Desk", -0.4, -0.2, 0.22, 0.1, { stroke: 2, fill: "#d9c7a3" }), shape("chair", "ellipse", "Chair", -0.33, -0.07, 0.08, 0.08, { stroke: 2 }), shape("table", "ellipse", "Table", 0.24, -0.12, 0.16, 0.16, { stroke: 3 }),
  label("office", "Office", -0.44, 0.16, 0.15, 36), label("store", "Store", 0.2, 0.16, 0.13, 36),
] });
// Its lights (the Flows extension): slots in the template, a device each in the instances. The devices are the account's own.
const mcs = (await (await go(`/api/files?home=1&type=device&body=1`)).json()).files.filter((f) => f.body?.model === "aputure-mc").sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })).map((f) => f.id);
const mc = (n) => mcs[n - 1] ?? null, CAR_LIGHTS = [["hl", "Headlight left", 1, 0.36, 0.04, 0], ["hr", "Headlight right", 1, 0.36, 0.13, 0], ["tail", "Tail", 7, 0, 0.085, 180]];
const car = await composition("template:car", "Car", {
  ext: { flows: { lights: CAR_LIGHTS.map(([id, name, color, x, y, rot]) => ({ id, name, model: "aputure-mc", color, x, y, rot })), groups: [{ id: "head", name: "Headlights", lights: ["hl", "hr"] }] } },
  objects: [
    shape("body", "rect", "Body", 0, 0.01, 0.36, 0.15, { fill: 1, width: 3 }), shape("screen", "rect", "Windscreen", 0.235, 0.028, 0.04, 0.114, { fill: "#9fc4e8", width: 1.5 }), shape("rear", "rect", "Rear window", 0.062, 0.034, 0.03, 0.102, { fill: "#9fc4e8", width: 1.5 }),
    shape("mirror-l", "line", "Mirror", 0.25, -0.008, 0.02, 0.018, { pts: [0, 1, 1, 0], width: 3 }), shape("mirror-r", "line", "Mirror", 0.25, 0.16, 0.02, 0.018, { pts: [0, 0, 1, 1], width: 3 }),
    shape("sign", "rect", "Taxi sign", 0.196, 0.052, 0.022, 0.066, { fill: 2, width: 1.5 }), label("number", "1", 0.105, 0.043, 0.055, 48, { stroke: "#ffffff" }), at("lamps", barShort, 0.17, 0.085),
  ],
  exposed: [{ id: "number", name: "Number", object: "number", what: "text" }, { id: "paint", name: "Paint", object: "body", what: "colour" }, { id: "sign", name: "Taxi sign", object: "sign", what: "shown" }, { id: "lamps", name: "Light bar", object: "lamps", what: "swap" }],
}, "template");
const cars = [];
for (const [n, devices, values] of [[1, [1, 2, 3], { sign: { shown: false } }], [2, [4, 5, 3], { number: { text: "2" }, paint: { colour: 5 }, sign: { shown: false }, lamps: { file: barLong } }], [3, [6, 7, 8], { number: { text: "3" }, paint: { colour: "#3f7d58" } }]]) cars.push(await composition(`composition:car-${n}`, `Car ${n}`, { of: car, values, ext: { flows: { devices: Object.fromEntries(CAR_LIGHTS.flatMap(([id], i) => (mc(devices[i]) ? [[id, mc(devices[i])]] : []))) } } }));
const set = await composition("composition:set", "Pier 4 at night", { objects: [at("plan", plan, 0, 0), shape("kerb", "line", "Kerb", -0.6, 0.42, 1.3, 0.001, { pts: [0, 0, 1, 0], width: 6, stroke: 2 }), at("car1", cars[0], -0.3, 0.6), at("car2", cars[1], 0.3, 0.6, -12), label("note", "Cars arrive from the left", -0.58, 0.74, 0.44, 32)] });

// Two flows. A track of a composition's light names the light, with the placed car it is on; its device is the car's.
const start = (intensity, more = {}) => ({ id: "start", at: 0, power: true, intensity, kelvin: 4900, gm: 0, ...more });
const track = (id, name, color, keys, more = {}) => ({ id, name, model: "aputure-mc", device: null, color, keyframes: keys.map(([at, intensity, k = {}], i) => (at === 0 ? start(intensity, k) : { id: `k${i}`, at: at * 1000, intensity, ...k })), ...more });
const ofCar = (n, light, keys, more = {}) => { const [, name, color] = CAR_LIGHTS.find(([id]) => id === light); return track(`car${n}-${light}`, name, color, keys, { from: { composition: set, light: `car${n}.${light}` }, ...more }); };
const flow = async (id, name, body) => api("PUT", `/api/files/${uuid(id)}`, { type: "flow", project_id: project, name, body, refs: flowRefs(body) });
const pier = placedAt(drawings(drawn).of(set).box, [0.4, 0.5], 2000, 1.5);
await flow("flow:quay", "Quay night", {
  durationMs: 30_000, loop: true, markers: [{ id: "arrive", at: 6000, end: 14_000, name: "Cars arrive" }, { id: "stop", at: 18_000, name: "Engines off" }],
  tracks: [
    track("key", "Key on Anna", 4, [[0, 0.6], [16, 0.35, { fadeIn: "s" }]], { device: mc(9), solo: true }),
    track("lantern", "Lantern", 1, [[0, 0.4, { kelvin: 3200 }], [10, 0.7, { fadeIn: "linear" }]], { device: mc(10), muted: true }),
    ofCar(1, "hl", [[0, 0], [6, 1, { fadeIn: "linear" }], [18, 0]], { offset: -20 }), ofCar(1, "hr", [[0, 0], [6, 1, { fadeIn: "linear" }], [18, 0]]), ofCar(1, "tail", [[0, 0, { hue: 0, sat: 1, kelvin: undefined, gm: undefined }], [12, 0.8], [18, 0]]),
    ofCar(2, "hl", [[0, 0], [9, 1, { fadeIn: "linear" }], [18, 0]]), ofCar(2, "hr", [[0, 0], [9, 1, { fadeIn: "linear" }], [18, 0]]), ofCar(2, "tail", [[0, 0, { hue: 0, sat: 1, kelvin: undefined, gm: undefined }], [14, 0.8], [18, 0]]),
  ],
  stages: [{ id: "plan", name: "Pier 4", aspect: 1.5, cols: 50, objects: [shape("set", "file", "", pier.x, pier.y, pier.w, pier.h, { file: set, view: pier.view, width: 0 })], lights: [{ track: "key", x: 0.86, y: 0.3, rot: 180 }, { track: "lantern", x: 0.86, y: 0.72, rot: 0, mount: "ceiling" }] }],
});
await flow("flow:roof", "Rooftop, dusk", {
  durationMs: 20_000, loop: false, markers: [], tracks: [track("sky", "Sky", 5, [[0, 0.8, { kelvin: 7500 }], [15, 0.2, { fadeIn: "s", kelvin: 9000 }]], { device: mc(11) })],
  stages: [{ id: "roof", name: "Roof", aspect: 16 / 9, objects: [box("parapet", "rect", "Parapet", 0.1, 0.2, 0.8, 0.6, { stroke: "#ececea" })], lights: [{ track: "sky", x: 0.2, y: 0.5, rot: 0 }] }],
});

const paper = { surface: { kind: "blank", aspect: 16 / 9, color: null }, comments: [] }, onPhoto = { surface: { kind: "photo" }, comments: [] };
const photo = (n) => uuid(`photo:${n}`), file = (id, type, name, more = {}) => api("PUT", `/api/files/${uuid(id)}`, { type, project_id: project, name, ...more });
// Each day of the archive has a sketch: a panel that takes some types shows only the folders that hold one.
for (let d = 1; d <= DAYS; d++) await file(`sketch:day-${d}`, "sketch", `Way there, day ${d}`, { container: units[2 * d - 1], body: { ...paper, objects: [box("way", "arrow", "Way", 0.2, 0.6, 0.5, 0.1, { pts: [0, 0, 1, 1], stroke: 2 })] } });
await file("sketch:plan", "sketch", "Floor plan", { body: { ...paper, objects: [box("room", "rect", "Room", 0.2, 0.2, 0.6, 0.6), box("table", "ellipse", "Table", 0.42, 0.42, 0.16, 0.18, { stroke: 3 }), box("cam", "text", "Camera", 0.25, 0.7, 0.1, 0.06, { text: "Camera", width: 1 })] } });
if (COUNT > 1) {
  await file("sketch:marks", "sketch", "Marks on the quay", { body: { ...onPhoto, objects: [box("mark", "ellipse", "Mark", 0.4, 0.5, 0.2, 0.2, { stroke: 1 })] }, refs: [{ kind: "base", to: photo(0) }] });
  await file("shot:seed", "shot", "Opening, on the quay");
  const inside = { internal_of: uuid("shot:seed") };
  await file("sketch:inside", "sketch", "Blocking", { ...inside, body: { ...onPhoto, objects: [box("path", "arrow", "Path", 0.2, 0.6, 0.5, 0.1, { pts: [0, 0, 1, 1], stroke: 2 })] }, refs: [{ kind: "base", to: photo(1) }] });
  // Progressions and timelines (packages/model, tracks.ts): a clip's x, y are its middle, size 1 fits the stage whole.
  const clip = (id, at, ms, more = {}) => ({ id, kind: more.drawn ? "drawn" : "file", at, ms, x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 1, ...more });
  const tracks = (aspect, ...list) => { const all = list.flatMap((t) => t.clips), once = (k) => [...new Set(all.flatMap((c) => c[k] ?? []))]; return { body: { stage: { aspect, color: "#000000" }, tracks: list }, refs: [...once("file").map((to) => ({ kind: "clip", to })), ...once("progression").map((to) => ({ kind: "target", to }))] }; };
  const push = { size: [{ at: 0, v: 1 }, { at: 3000, v: 1.5 }], place: [{ at: 0, v: [0.5, 0.5] }, { at: 3000, v: [0.6, 0.45] }] }, fade = { opacity: [{ at: 0, v: 1 }, { at: 1500, v: 1 }, { at: 2500, v: 0 }] };
  await file("progression:seed", "progression", "Progression 1", { ...inside, ...tracks(4 / 3,
    { id: "t1", name: "Pictures", clips: [clip("a", 0, 3000, { file: photo(0), keys: push }), clip("b", 3000, 2500, { file: photo(1), keys: fade })] },
    { id: "t2", name: "Marks", clips: [clip("c", 1000, 1500, { drawn: { kind: "rect", w: 1.02, h: 0.24, stroke: "#000000", fill: "#000000", width: 0 }, name: "Dimmer", y: 0.9, opacity: 0.55 }), clip("d", 3000, 2000, { file: uuid("sketch:inside"), size: 0.4, x: 0.78, y: 0.24, rot: 6 })] },
    { id: "t3", name: "Words", clips: [clip("e", 1000, 1500, { drawn: { kind: "text", w: 0.36, h: 0.0933, stroke: "#ffffff", width: 0, size: 40, text: "The quay, at dawn" }, x: 0.25, y: 0.9 })] }) });
  await file("progression:second", "progression", "Progression 2", { ...inside, ...tracks(4 / 3, { id: "t1", name: "Track 1", clips: [clip("a", 0, 2000, { file: photo(1) }), clip("b", 2000, 2000, { file: photo(0) })] }) });
  await file("shot:seed", "shot", "Opening, on the quay", { refs: [photo(0), uuid("progression:seed"), uuid("sketch:inside"), uuid("progression:second")].map((to) => ({ kind: "content", to })) });
  await file("timeline:seed", "timeline", "First cut", tracks(4 / 3,
    { id: "t1", name: "Track 1", clips: [clip("a", 0, 5500, { file: uuid("shot:seed"), chapter: { title: "Arrival", color: 6 } }), clip("b", 5500, 2000, { file: uuid("sketch:marks") }), { ...clip("c", 7500, 1500), kind: "placeholder", name: "Insert: the ticket", chapter: { title: "The ticket", color: 3 } }, clip("d", 9000, 2000, { file: uuid("shot:seed"), progression: uuid("progression:second"), from: 1000 })] },
    { id: "t2", name: "Track 2", clips: [clip("e", 5800, 1200, { file: photo(0), size: 0.3, x: 0.82, y: 0.2 })] }));
}
if (COUNT > 5) {
  await file("location:seed", "location", "Old harbour", { refs: [photo(3), photo(4)].map((to) => ({ kind: "content", to })) });
  await file("set:seed", "set", "The quay", { refs: [{ kind: "content", to: photo(4) }] });
  // On a board 1 is 1000 px. A placed file's height follows its picture when the board is opened.
  const placed = (id, to, x, y, w, more = {}) => box(id, "file", "", x, y, w, 0.27, { file: to, stroke: 0, width: 0, ...more });
  const objects = [
    box("title", "text", "", -0.62, -0.62, 0.6, 0.08, { text: "The quay, first look", size: 56, width: 0, stroke: 0 }),
    placed("set", uuid("set:seed"), -0.62, -0.46, 0.32), placed("place", uuid("location:seed"), -0.26, -0.46, 0.32), placed("shot", uuid("shot:seed"), 0.1, -0.46, 0.32),
    placed("p0", photo(0), -0.62, -0.1, 0.32, { through: { frame: "taken", as: "outline" } }), placed("p3", photo(3), -0.26, -0.1, 0.32, { through: { frame: "taken", as: "crop" } }), placed("p1", photo(1), 0.1, -0.1, 0.32), placed("p0b", photo(0), 0.6, -0.46, 0.32),
    placed("marks", uuid("sketch:marks"), 0.6, -0.1, 0.32),
    box("arrow", "arrow", "Arrow", 0.44, -0.33, 0.14, 0.001, { pts: [0, 0, 1, 0], stroke: 2 }),
  ];
  const one = drawings(drawn).of(cars[0]).box, size = placedSize(one[2] / one[3]);
  objects.push(placed("car", cars[0], 0.96, -0.1, size.w, { h: fileLayout(size.w, one[2] / one[3]).h }));
  const placedRefs = (list) => [...new Set(list.flatMap((o) => (o.file ? [o.file] : [])))].map((to) => ({ kind: "placed", to }));
  await file("board:seed", "board", "Quay board", { body: { surface: { color: null, grid: 50 }, objects }, refs: boardRefs({ objects }) });

  // The same car in a sketch, and moving across the stage of a shot's progression.
  const there = placedAt(one, [0.4, 0.6], 1920, 16 / 9), inSketch = [box("lane", "line", "Lane", 0.1, 0.75, 0.8, 0.001, { pts: [0, 0, 1, 0], stroke: 2 }), box("car", "file", "", there.x, there.y, there.w, there.h, { file: cars[0], view: there.view, width: 0 })];
  await file("sketch:arrival", "sketch", "Arrival, blocking", { body: { ...paper, objects: inSketch }, refs: sketchRefs(null, inSketch) });
  const { files: shots } = await (await go(`/api/files?project_id=${project}&type=shot&refs=1`)).json(), check = shots.find((f) => f.name === "Playback check"), shot = check?.id ?? uuid("shot:playback"), drive = uuid("progression:drive");
  if (!check) await file("shot:playback", "shot", "Playback check");
  await file("progression:drive", "progression", "Car across the stage", { internal_of: shot, body: { stage: { aspect: 16 / 9, color: "#000000" }, tracks: [
    { id: "t1", name: "Plan", clips: [{ id: "a", kind: "file", file: photo(4), at: 0, ms: 5000, x: 0.5, y: 0.5, size: 1, rot: 0, opacity: 0.6 }] },
    { id: "t2", name: "Car", clips: [{ id: "b", kind: "file", file: cars[0], mid: middleOf(one), at: 0, ms: 5000, x: 0.15, y: 0.7, size: 1.4, rot: 0, opacity: 1, keys: { place: [{ at: 500, v: [0.15, 0.7] }, { at: 4000, v: [0.8, 0.45] }], rot: [{ at: 500, v: 0 }, { at: 4000, v: -30 }] } }] },
  ] }, refs: [photo(4), cars[0]].map((to) => ({ kind: "clip", to })) });
  const holds = check?.refs.map((r) => r.to) ?? [];
  if (!holds.includes(drive)) await api("PUT", `/api/files/${shot}`, { refs: [...holds, drive].map((to) => ({ kind: "content", to })) });

  // Areas: the set's holds the areas of two shots, and those hold photos of their content. One photo of the first shot is
  // not placed, one in the second is not linked, one is linked but lies outside.
  const { files: settings } = await (await go(`/api/files?project_id=${project}&type=folder`)).json(), into = settings.find((f) => f.fixed === "settings").id;
  const property = (id, name, order, body) => file(id, "property", name, { container: into, body: { ...body, order } });
  await property("property:set", "Set", 0, { field: "reference", targets: ["set"], many: false, section: "Script", attached: [{ type: "shot" }] });
  await property("property:status", "Status", 1, { field: "choice", options: [{ id: "approved", label: "Approved", color: 3 }, { id: "archived", label: "Archived", color: 1 }], attached: [{ type: "photo" }, { type: "shot" }] });
  const content = (...ns) => ns.map((n) => ({ kind: "content", to: photo(n) })), value = (id, name, v) => api("PUT", `/api/files/${uuid(id)}/properties`, { values: { [uuid(name)]: v } });
  await file("shot:wide", "shot", "Wide, from the pier", { refs: content(6, 7, 8, 9) });
  await file("shot:close", "shot", "Close, the rope", { refs: content(10, 11) });
  for (const s of ["shot:wide", "shot:close"]) await value(s, "property:set", [uuid("set:seed")]);
  if (COUNT > 12) await value("photo:12", "property:status", "approved");
  const area = (id, x, y, w, h, link, more = {}) => box(id, "area", "", x, y, w, h, { stroke: 0, width: 0, link, ...more });
  const areas = [
    area("quay", -0.9, -0.6, 1.72, 0.86, { kind: "file", property: uuid("property:set"), file: uuid("set:seed") }),
    area("wide", -0.86, -0.52, 0.8, 0.74, { kind: "content", file: uuid("shot:wide") }), area("close", -0.02, -0.52, 0.8, 0.74, { kind: "content", file: uuid("shot:close") }),
    placed("w1", photo(6), -0.83, -0.45, 0.32), placed("w2", photo(7), -0.47, -0.45, 0.24), placed("w3", photo(8), -0.83, -0.12, 0.32),
    placed("c1", photo(10), 0.01, -0.45, 0.32), placed("c2", photo(13), 0.37, -0.45, 0.32), placed("out", photo(11), 0.95, 0.1, 0.32),
    area("ok", 0.95, -0.6, 0.7, 0.5, { kind: "value", property: uuid("property:status"), value: "approved" }), placed("a1", photo(12), 0.99, -0.5, 0.24),
    area("notes", -0.9, 0.36, 0.8, 0.3, undefined, { name: "To be sorted", stroke: 8 }),
  ];
  if (COUNT > 13) await file("board:areas", "board", "Shots by set", { body: { surface: { color: null }, objects: areas }, refs: [...placedRefs(areas), ...["set:seed", "shot:wide", "shot:close"].map((x) => ({ kind: "target", to: uuid(x) }))] });
}

// ---------- Shot lists (#633) ----------
if (COUNT > 13) {
  const { files: folders } = await (await go(`/api/files?project_id=${project}&type=folder`)).json(), settings = folders.find((f) => f.fixed === "settings").id;
  const property = (id, name, order, body) => file(id, "property", name, { container: settings, body: { ...body, order } }), onShots = { attached: [{ type: "shot" }] };
  await property("property:light", "Light", 2, { field: "light", ...onShots });
  await property("property:intext", "INT / EXT", 3, { field: "choice", options: [{ id: "int", label: "INT", color: 2 }, { id: "ext", label: "EXT", color: 5 }], ...onShots });
  await property("property:lens", "Lens", 4, { field: "number", unit: "mm", ...onShots });
  await property("property:code", "Shot no.", 5, { field: "text", ...onShots });
  await property("property:id", "ID", 6, { field: "composed", pattern: ["H-", { property: uuid("property:code") }], unique: true, ...onShots });
  await property("property:position", "Position", 7, { field: "position", section: "Places", attached: [{ type: "location" }] });
  const set = (id, values) => api("PUT", `/api/files/${uuid(id)}/properties`, { values: Object.fromEntries(Object.entries(values).map(([k, v]) => [uuid(`property:${k}`), v])) });
  await set("location:seed", { position: { lat: 53.5436, lng: 9.9665 } });
  // [seed id, name, photo, light, INT/EXT, lens, minutes, state] in shooting order; a string: a block, with its minutes after "|".
  const day = [
    "Morning, on the quay", ["shot:wide", "Wide, from the pier", null, "dawn", "ext", 24, 20, "done"], ["shot:close", "Close, the rope", null, "golden", "ext", 85, 15, "done"], ["shot:gulls", "Gulls lift off", 12, "golden", "ext", 100, 25, "skipped"],
    ["shot:gate", "The gate opens, a van backs in past the crates", 13, "day", "ext", 35, 30, "left"], "Company move|30", "Inside the brewery",
    ["shot:kettles", "Kettles, tracking", 1, "day", "int", 35, 40, "left"], ["shot:keys", "Keys on the crate", 2, null, "int", 100, null, "left"], "Meal|45",
    ["shot:seed", "Opening, on the quay", null, "golden", "ext", 50, 35, "left"], ["shot:lamp", "The lamp flickers", 4, "dusk", "ext", 85, 20, "left"], ["shot:rain", "Rain on the ramp", 5, "night", "ext", 35, 30, "skipped"], ["shot:ladder", "Ladder, from above", 9, "day", "ext", 24, 15, "left"],
  ];
  const shots = day.filter(Array.isArray), many = [...shots, ["shot:boat", "The empty boat", 10, "night", "ext", 50], ["shot:stairs", "Stairs, handheld", 11, "day", "int", 24]];
  for (const [n, [id, name, pic, light, intext, lens]] of many.entries()) {
    if (pic !== null) await file(id, "shot", name, { refs: [{ kind: "content", to: photo(pic) }] });
    await set(id, { light, intext, lens, code: String(n + 1).padStart(2, "0"), set: [uuid("set:seed")] });
  }
  const local = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  /** `rows`: [shot, minutes, state], or a block as above. */
  const list = async (id, name, days, rows, call) => {
    let at = 0;
    const blocks = [];
    for (const r of rows) { if (Array.isArray(r)) at++; else { const [label, min] = r.split("|"); blocks.push({ id: `b${blocks.length}`, name: label, at, ...(min ? { minutes: Number(min) } : {}) }); } }
    await file(id, "shotlist", name, { body: { date: local(days), call, blocks }, refs: [...rows.filter(Array.isArray).map((r) => ({ kind: "item", to: uuid(r[0]) })), { kind: "target", to: uuid("location:seed") }] });
    // What the entries carry goes by a route of its own; a save of the list keeps what they have.
    if (blocks.length) await api("POST", `/api/files/${uuid(id)}/entries`, { changes: blocks.map((b) => ({ entries: [`block:${b.id}`], values: { state: "left", minutes: b.minutes ?? null } })) });
    await api("POST", `/api/files/${uuid(id)}/entries`, { changes: rows.filter(Array.isArray).map(([sid, minutes, state]) => ({ entries: [uuid(sid)], values: { minutes: minutes ?? null, state: state ?? "left" } })) });
  };
  await list("shotlist:today", "Harbour day 1", 0, day.map((r) => (Array.isArray(r) ? [r[0], r[6], r[7]] : r)), "07:45");
  await list("shotlist:before", "Night pier", -3, [["shot:boat", 40, "skipped"], ["shot:lamp", 20, "done"], ["shot:stairs", 15, "done"]], "16:00");
  await list("shotlist:next", "Pickups", 7, [["shot:stairs", 20], ["shot:keys"]], "09:00");
}

// ---------- People (#743), invented, with addresses nobody can have ----------
{
  const { files: folders } = await (await go(`/api/files?project_id=${project}&type=folder`)).json(), settings = folders.find((f) => f.fixed === "settings").id, made = startersFor("person", []), id = (k) => uuid(`property:team-${k}`);
  let n = 0;
  for (const m of planStarters("person", made, [], () => id(made[n++])).make) await api("PUT", `/api/files/${m.id}`, { type: "property", project_id: project, name: m.name, container: settings, body: { ...m.def, order: 20 + made.findIndex((k) => id(k) === m.id) } });
  const people = [["ida", "Ida Marek", "crew", "direction", "director"], ["jonas", "Jonas Brandt", "crew", "camera", "director-of-photography"], ["priya", "Priya Nair", "crew", "lighting", "gaffer"], ["nora", "Nora Lind", "crew", "sound", "production-sound-mixer"], ["mara", "Mara Lindqvist", "cast", "cast", "lead"], ["david", "David Acheampong", "cast", "cast", "supporting"]];
  for (const [i, [key, name, group, department, position]] of people.entries()) {
    await file(`person:${key}`, "person", name);
    await api("PUT", `/api/files/${uuid(`person:${key}`)}/properties`, { values: Object.fromEntries(Object.entries({ group, department, position, phone: `+49 170 555010${i}`, email: `${key}@harbour.example` }).map(([k, v]) => [id(k), v])) });
  }
}

// ---------- Scripts (#619) ----------
/** Ids that are the same on every run, as everything here. */
const numbered = (name, list) => list.map((e, i) => ({ ...e, id: uuid(`${name}:${i}`).replace(/-/g, "").slice(0, 12) }));
/** An element with its tags: [the words, as what]. */
const written = ([type, text, ...tags]) => ({ type, text, ...(tags.length ? { tags: tags.map(([w, as]) => ({ from: text.indexOf(w), to: text.indexOf(w) + w.length, as, file: null })).sort((a, b) => a.from - b.from) } : {}) });
const quay = numbered("script:quay:2", [
  ["scene", "EXT. QUAY - DAWN"], ["synopsis", "Anna waits for someone who does not come."], ["action", "Rain. ANNA (30) waits under a broken lamp, a rope over her shoulder. A gull screams.", ["lamp", "dressing"], ["rope", "prop"], ["Rain", "effect"], ["gull", "animal"]], ["character", "Anna"], ["dialogue", "It said six."],
  ["scene", "INT. OLD BREWERY - HALL - DAY"], ["action", "Copper kettles, dust. BEN (50) in a torn coat counts coins on a crate. Workers pass.", ["kettles", "dressing"], ["torn coat", "costume"], ["coins", "prop"], ["Workers", "extra"]], ["character", "Ben"], ["parenthetical", "(not looking up)"], ["dialogue", "It always says six."], ["character", "Anna"], ["dialogue", "Then why do you never come?"], ["transition", "CUT TO:"],
  ["scene", "EXT. HARBOUR ROAD - DAY"], ["action", "A van without plates. Its horn, twice.", ["van", "vehicle"], ["horn", "sound"]],
  ["scene", "EXT. QUAY - NIGHT"], ["note", "Shoot this at high tide."], ["action", "The boat is there. Nobody is on it.", ["boat", "vehicle"]],
  ["scene", "INT. OLD BREWERY - HALL - NIGHT"], ["action", "The crate is empty. The rope hangs from a beam.", ["rope", "prop"]], ["character", "Anna"], ["dialogue", "Ben?"],
].map(written));
const SCRIPT = uuid("script:quay"), script = (elements) => file("script:quay", "script", "The quay", { body: { title: { title: "The quay", credit: "Written by", author: "Dev" }, elements }, refs: [] }), point = (id, name) => api("PUT", `/api/files/${SCRIPT}/checkpoints/${uuid(id)}`, { name });
const fetched = async (path) => (await go(path)).json(), broken = async () => (await fetched(`/api/files/${SCRIPT}/breakdown`)).breakdown;
const brokenBefore = await broken().catch(() => null);
// Broken down once already (by an earlier run, or by hand): the script is left as it is.
if (!brokenBefore) { await script(quay); await point("checkpoint:tagged", "First draft"); }
const FOUNTAIN = `Title: Dachgeschoss
Credit: Buch
Author: A. Autorin
Draft date: 1.12.2026

# Erster Akt

= Karl findet den Schlüssel.

INNEN. TREPPENHAUS – TAG

KARL (60) steigt die letzten *Stufen* hinauf. [[Knarren nicht vergessen.]]

KARL
(außer Atem)
Fünf Stockwerke.

LENA (O.S.) ^
Sechs!

INNEN/AUSSEN. DACH – ABENDDÄMMERUNG

Die Stadt. Eine Taube auf der Antenne.

> SCHNITT AUF:

/* INNEN. KELLER – NACHT
Gestrichen. */

>ENDE<
`;
const read = readFountain(FOUNTAIN);
await file("script:attic", "script", "Dachgeschoss", { body: { title: read.title, elements: numbered("script:attic", read.elements) }, refs: [] });
// What was made by hand before the breakdown: two of its scenes, a character and a prop, and a shot in one of them.
await file("scene:quay-dawn", "scene", "Quay, dawn");
await file("scene:brewery", "scene", "Brewery");
await file("character:anna", "character", "Anna");
await file("prop:rope", "prop", "Rope");
const own = new Map((await (await go(`/api/files?project_id=${project}&type=property&body=1`)).json()).files.map((f) => [f.body.system, f.id]));
const values = (id, v) => api("PUT", `/api/files/${uuid(id)}/properties`, { values: Object.fromEntries(Object.entries(v).map(([k, x]) => [own.get(k), x])) });
if (!brokenBefore) {
const cast = { "scene.script": [uuid("script:quay")], "scene.character": [uuid("character:anna")] };
await values("scene:quay-dawn", { ...cast, "scene.number": "1", "scene.side": "ext", "scene.time": "dawn", "scene.prop": [uuid("prop:rope")], ...(COUNT > 5 ? { "scene.set": [uuid("set:seed")] } : {}) });
await values("scene:brewery", { ...cast, "scene.number": "2", "scene.side": "int", "scene.time": "day" });
if (COUNT > 1) await values("shot:seed", { "shot.scene": [uuid("scene:quay-dawn")] });
// The first breakdown, as the review does it: the scenes made by hand are linked, the quay is the set that is there.
const keyOf = new Map([...own].map(([k, id]) => [id, k])), { files: all } = await fetched(`/api/files?project_id=${project}&values=1`);
const cmp = compare({ script: { id: SCRIPT, name: "The quay" }, now: { elements: quay }, was: null, state: null, files: all.map((f) => ({ id: f.id, type: f.type, name: f.name, values: Object.fromEntries(Object.entries(f.values).flatMap(([k, v]) => (keyOf.get(k) ? [[keyOf.get(k), v]] : []))) })) });
const heads = quay.filter((e) => e.type === "scene"), { plan } = reviewOf(cmp, { [`scene:${heads[0].id}`]: `file:${uuid("scene:quay-dawn")}`, [`scene:${heads[1].id}`]: `file:${uuid("scene:brewery")}`, "set:quay": `file:${uuid("set:seed")}` }, (k) => uuid(`breakdown:${k}`), { id: uuid("breakdown:first"), after: null });
await api("POST", `/api/files/${SCRIPT}/checkpoints/${uuid("checkpoint:tagged")}/breakdown`, plan);
// Then rewritten: Ben is Benno, the road is cut, a scene comes between, the brewery is retitled, a lantern is tagged; and
// a person changed the time of day of a scene in the project. "Second draft" waits for its breakdown.
const at = quay.findIndex((e) => e.id === heads[2].id), more = numbered("script:quay:3", [["scene", "INT. HARBOUR OFFICE - DAY"], ["action", "A clerk, a lantern on the desk.", ["clerk", "extra"], ["lantern", "prop"]], ["character", "Clerk"], ["dialogue", "The six o'clock does not exist."]].map(written));
const rewritten = [...quay.slice(0, at), ...more, ...quay.slice(at + 2)].map((e) => (e.type === "character" && e.text === "Ben" ? { ...e, text: "Benno" } : e.type === "scene" ? { ...e, text: e.text.replace("OLD BREWERY - HALL", "BREWERY - HALL") } : e));
await script(rewritten);
await point("checkpoint:second", "Second draft");
await values("scene:brewery", { "scene.time": "evening" });
}
console.log("Sketches, shots, a timeline, boards and scripts are in it.");
