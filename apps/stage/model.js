import { maxVolumes } from "./haze.js";
import { poses, actorDefaults, mannequin } from "./blocking.js";
import { framing, readPreset, focusModel } from "./optics.js";
import { finishes, decals } from "./surfaces.js";
import { recipes } from "./detail.js";
import { wall, readWall } from "./walls.js";
const vector = (v, min = -1000) =>
  Array.isArray(v) &&
  v.length === 3 &&
  v.every((n) => Number.isFinite(n) && n >= min && n <= 1000);
const color = (value) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const range = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;

// Only copy known data into the editor. Each part uses full dimensions in metres.
export function readDocument(doc, embedded = false) {
  const cache = new Map();
  let count = 0;
  function check(condition) {
    if (!condition)
      throw Error(
        "Invalid Stage file. Check version, dimensions, colors and camera settings.",
      );
  }
  check(doc?.version === 1 && ["object", "scene"].includes(doc.type));
  const items = doc.type === "scene" ? doc.items : [doc.item];
  check(Array.isArray(items) && items.length <= 300);
  let budget = 3000;
  let lights = 0,
    volumes = 0;
  const result = items.map((o) => {
    check(typeof o?.name === "string" && o.name.trim() && o.name.length <= 80);
    check(vector(o.position) && vector(o.rotation) && vector(o.scale, 0.001));
    const item = {
      name: o.name,
      position: o.position,
      rotation: o.rotation,
      scale: o.scale,
      kind: o.kind,
    };
    check(++count <= 300);
    if (o.kind === "instance") {
      if (embedded)
        throw Error("Nested Stage placements are not supported yet.");
      const id = o.sourceId;
      check(typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id));
      if (!cache.has(id)) {
        const raw =
          doc.sources && Object.hasOwn(doc.sources, id)
            ? doc.sources[id]
            : o.source;
        check(Array.isArray(raw) && raw.length > 0 && raw.length <= 300);
        const source = raw.map(
          (item) => readDocument({ version: 1, type: "object", item }, true)[0],
        );
        check(source.every((m) => m.kind === "prop" || m.kind === "wall"));
        cache.set(id, source);
      }
      const source = cache.get(id);
      count += source.length;
      for (const m of source)
        budget -=
          m.kind === "wall" ? 1 + 4 * m.openings.length : m.parts.length;
      check(count <= 300 && budget >= 0);
      return { ...item, sourceId: id, source };
    }
    if (o.finish !== undefined) {
      check(finishes.includes(o.finish));
      item.finish = o.finish;
    }
    if (o.kind === "haze") {
      check(
        ++volumes <= maxVolumes &&
          range(o.density, 0, 1) &&
          range(o.edge, 0, 0.5),
      );
      return { ...item, density: o.density, edge: o.edge };
    }
    if (o.kind === "wall") {
      const w = readWall(item, o);
      check((budget -= 1 + w.openings.length * 4) >= 0);
      if (["front", "back", "left", "right"].includes(o.cutaway))
        w.cutaway = o.cutaway;
      return w;
    }
    if (o.kind === "camera") {
      if (o.daylight !== undefined) {
        check(range(o.daylight, 0, 2));
        item.daylight = o.daylight;
      }
      if (o.preset) Object.assign(item, framing(readPreset(o.preset), o.lens));
      else {
        check(
          range(o.lens, 1, 2000) &&
            range(o.width, 0.1, 300) &&
            range(o.aspect, 0.2, 5),
        );
        Object.assign(item, { lens: o.lens, width: o.width, aspect: o.aspect });
      }
      if (o.focus !== undefined || o.aperture !== undefined) {
        check(range(o.focus, 0.03, 2000) && range(o.aperture, 0.5, 64));
        Object.assign(item, {
          focus: o.focus,
          aperture: o.aperture,
          dof: o.dof === true,
        });
        focusModel(item);
      }
      return item;
    }
    if (o.kind === "light") {
      if (o.fixture === "spot") {
        check(!o.spill && range(o.beam, 5, 150) && range(o.softness, 0, 1));
        Object.assign(item, {
          fixture: "spot",
          beam: o.beam,
          softness: o.softness,
        });
      }
      if (o.fixture === "mc") {
        check(
          !o.spill &&
            typeof o.diffuser === "boolean" &&
            ["steady", "faulty_bulb"].includes(o.effect),
        );
        for (const n of [o.frequency, o.speed])
          check(Number.isInteger(n) && range(n, 1, 11));
        Object.assign(item, {
          fixture: o.fixture,
          diffuser: o.diffuser,
          effect: o.effect,
          frequency: o.frequency,
          speed: o.speed,
        });
      }
      check(++lights <= 12 && color(o.color) && range(o.power, 0, 250));
      return {
        ...item,
        color: o.color,
        power: o.power,
        ...(o.spill === true ? { spill: true } : {}),
      };
    }
    if (o.kind === "prop" && o.actor) {
      const { pose, height, shirt, trousers, skin, gaze, marks } = o.actor;
      check(
        o.scale.every((n) => n === 1) &&
          poses.includes(pose) &&
          range(height, 0.5, 2.5) &&
          range(gaze, -85, 85) &&
          [shirt, trousers, skin].every(color),
      );
      check(Array.isArray(marks) && marks.length <= 32);
      item.actor = {
        pose,
        height,
        shirt,
        trousers,
        skin,
        gaze,
        marks: marks.map((m) => {
          check(
            vector(m?.position) &&
              vector(m.rotation) &&
              poses.includes(m.pose) &&
              range(m.gaze, -85, 85),
          );
          return {
            position: m.position,
            rotation: m.rotation,
            pose: m.pose,
            gaze: m.gaze,
          };
        }),
      };
      item.parts = mannequin(item.actor).parts;
      check((budget -= item.parts.length) >= 0);
      return item;
    }
    check(
      o.kind === "prop" &&
        Array.isArray(o.parts) &&
        o.parts.length &&
        (budget -= o.parts.length) >= 0,
    );
    if (o.cutaway) {
      check(["roof", "front", "back", "left", "right"].includes(o.cutaway));
      item.cutaway = o.cutaway;
    }
    if (o.detail !== undefined) {
      check(recipes.includes(o.detail));
      item.detail = o.detail;
    }
    if (o.decal !== undefined) {
      check(typeof o.decal === "string" && Object.hasOwn(decals, o.decal));
      item.decal = o.decal;
    }
    if (o.label !== undefined) {
      check(typeof o.label === "string" && o.label.length <= 48);
      item.label = o.label;
    }
    item.parts = o.parts.map((p) => {
      if (p?.rotation !== undefined) check(vector(p.rotation));
      check(
        ["box", "cylinder", "sphere"].includes(p?.shape) &&
          vector(p.size, 0.001) &&
          vector(p.position) &&
          color(p.color),
      );
      return {
        shape: p.shape,
        size: p.size,
        position: p.position,
        color: p.color,
        ...(p.rotation !== undefined ? { rotation: p.rotation } : {}),
      };
    });
    return item;
  });
  check(doc.type === "object" || result.some((o) => o.kind === "camera"));
  return result;
}

export function base(name, x = 0, y = 0, z = 0) {
  return {
    name,
    position: [x, y, z],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    kind: "prop",
    parts: [],
  };
}
const part =
  (shape) =>
  (color, x, y, z, w, h, d = w) => ({
    shape,
    color,
    position: [x, y, z],
    size: [w, h, d],
  });
const box = part("box"),
  cyl = part("cylinder"),
  ball = part("sphere");
const oak = "#954e31",
  dark = "#3c2525",
  teal = "#245456",
  brass = "#d19a52",
  black = "#24252b",
  red = "#a34332";
export function prop(type) {
  const o = base(type);
  const add = (...parts) => o.parts.push(...parts);
  if (type === "Haze volume")
    return {
      ...o,
      kind: "haze",
      position: [0, 1.25, 0],
      scale: [3, 2.5, 3],
      density: 1,
      edge: 0.06,
    };
  if (type === "Camera")
    return {
      ...o,
      kind: "camera",
      position: [0, 1.5, 3],
      lens: 35,
      width: 36,
      aspect: 2.39,
    };
  if (type === "Spotlight")
    return {
      ...prop("Light"),
      name: "Spotlight",
      fixture: "spot",
      beam: 45,
      softness: 0.3,
      power: 28,
      rotation: [35, 0, 0],
    };
  if (type === "Light")
    return {
      ...o,
      kind: "light",
      position: [0, 2, 0],
      power: 12,
      color: "#ffbb79",
    };
  if (type === "Box") add(box(oak, 0, 0.5, 0, 1, 1, 1));
  if (type === "Wall") return wall([-2, 0], [2, 0]);
  if (type === "Table" || type === "Stool") {
    const table = type === "Table";
    add(
      cyl(black, 0, 0.03, 0, 0.41, 0.06),
      cyl(brass, 0, 0.37, 0, 0.065, 0.69),
      cyl(dark, 0, 0.69, 0, table ? 1 : 0.4, 0.055),
      cyl(table ? oak : red, 0, 0.74, 0, table ? 1 : 0.42, 0.07),
    );
  }
  if (type === "Actor") {
    o.actor = structuredClone(actorDefaults);
    o.parts = mannequin(o.actor).parts;
  }
  return o;
}

export function bar() {
  const items = [];
  function place(o, x, y, z, yaw = 0) {
    o.position = [x, y, z];
    o.rotation[1] = yaw;
    items.push(o);
    return o;
  }
  function build(name, x, y, z, ...parts) {
    return place({ ...base(name), parts }, x, y, z);
  }
  const floor = build("Oak floor", 0, 0, 0);
  for (let i = 0; i < 32; i++)
    floor.parts.push(
      box(
        ["#85533b", "#754632", "#794935"][i % 3],
        0,
        -0.06,
        i * 0.25 - 3.875,
        10,
        0.12,
        0.248,
      ),
    );
  const back = build(
    "Back wall",
    0,
    0,
    -4,
    box(teal, 0, 1.6, 0, 10, 3.2, 0.16),
    box(dark, 0, 0.52, 0.1, 10, 1.04, 0.1),
    box(brass, 0, 1.06, 0.1, 10, 0.04, 0.16),
  );
  const front = build(
    "Entrance wall",
    0,
    0,
    4,
    box(teal, -1, 1.6, 0, 8, 3.2, 0.15),
    box(teal, 4.6, 1.6, 0, 0.8, 3.2, 0.15),
    box(teal, 3.6, 2.75, 0, 1.2, 0.9, 0.15),
  );
  const door = build(
    "Door",
    3.6,
    0,
    4,
    box(oak, 0, 1.14, 0, 1.18, 2.28, 0.07),
    ball(brass, -0.45, 1, -0.06, 0.08, 0.08),
  );
  const roof = build(
    "Ceiling",
    0,
    3.2,
    0,
    box("#634236", 0, 0.06, 0, 10, 0.12, 8),
  );
  back.cutaway = "back";
  front.cutaway = door.cutaway = "front";
  roof.cutaway = "roof";
  for (const s of [-1, 1]) {
    const wall = build(
      "Window wall",
      5 * s,
      0,
      0,
      box(teal, 0, 0.45, 0, 0.15, 0.9, 8),
      box(teal, 0, 3, 0, 0.15, 0.4, 8),
    );
    wall.cutaway = s === 1 ? "right" : "left";
    for (const z of [-3, 3])
      wall.parts.push(box(teal, 0, 1.85, z, 0.15, 1.9, 2));
    for (let i = -2; i <= 2; i++)
      wall.parts.push(box(dark, 0, 1.85, i, 0.2, 1.9, 0.065));
    wall.parts.push(
      box(oak, 0, 0.9, 0, 0.28, 0.09, 4.2),
      box(dark, 0, 2, 0, 0.2, 0.06, 4),
    );
    place(prop("Table"), s * 3.45, 0, 1);
    for (const z of [0.12, 1.88]) place(prop("Stool"), s * 3.45, 0, z);
  }
  const counter = build(
    "Bar counter",
    0,
    0,
    -1.7,
    box(dark, 0, 0.54, 0, 6, 1.08, 0.72),
    box(oak, 0, 1.1, 0, 6.2, 0.1, 0.95),
    box(brass, 0, 1.04, 0, 6.1, 0.035, 0.87),
    box(brass, 0, 0.18, 0.51, 6, 0.05, 0.05),
  );
  for (let i = -14; i <= 14; i++)
    counter.parts.push(box(oak, i * 0.2, 0.55, 0.37, 0.11, 0.92, 0.035));
  for (let i = -2; i <= 2; i++) {
    place(prop("Stool"), i * 1.14, 0, -0.76);
    const shelf = build(
      "Bottle shelf",
      i * 1.19,
      0,
      -3.69,
      box(dark, 0, 1.72, 0, 1.17, 2.34, 0.16),
    );
    for (let j = 0; j < 4; j++) {
      const y = 0.86 + j * 0.52;
      shelf.parts.push(
        box(oak, 0, y, 0, 1.18, 0.065, 0.42),
        box(brass, 0, y, 0.21, 1.18, 0.025, 0.02),
      );
      for (let k = 0; k < 5; k++) {
        const c = ["#368272", "#bd6330", "#782c35", "#b79554", "#507853"][
          (k + j + i + 5) % 5
        ];
        const x = (k - 2) * 0.215,
          h = 0.19 + ((k * j + 2 + i) % 4) * 0.03;
        shelf.parts.push(
          cyl(c, x, y + 0.04 + h / 2, 0.14, 0.125, h),
          cyl(c, x, y + 0.08 + h, 0.14, 0.058, 0.11),
          cyl("#f2ce92", x, y + 0.14, 0.14, 0.127, 0.072),
        );
      }
    }
  }
  for (const x of [-2, 0, 2]) {
    build(
      "Pendant",
      x,
      2.28,
      -1.7,
      cyl(black, 0, 0.53, 0, 0.024, 0.78),
      cyl(brass, 0, 0.17, 0, 0.42, 0.24),
      ball("#fff2ba", 0, 0.05, 0, 0.28, 0.22),
    );
    place({ ...prop("Light"), power: 6 }, x, 2.15, -1.7);
  }
  place({ ...prop("Light"), color: "#86cfff", power: 28 }, -4.25, 2.4, 0.4);
  place({ ...prop("Actor"), name: "Bartender" }, -0.7, 0, -2.62, 24);
  const guest = place(
    { ...prop("Actor"), name: "Guest" },
    0.51,
    0,
    -0.84,
    -125,
  );
  guest.actor.shirt = "#397a84";
  guest.parts = mannequin(guest.actor).parts;
  const a = place(
    { ...prop("Camera"), name: "Camera A" },
    -1.6,
    1.55,
    3.3,
    -17,
  );
  a.rotation[0] = -3;
  place({ ...prop("Camera"), name: "Camera B", lens: 28 }, 3.9, 1.52, -0.1, 66);
  return items;
}

export function room(width, depth, height, thickness) {
  const x = (width + thickness) / 2,
    z = (depth + thickness) / 2;
  const corners = [
    [-x, -z],
    [x, -z],
    [x, z],
    [-x, z],
  ];
  const sides = corners.map((a, i) => ({
    ...wall(a, corners[(i + 1) % 4], height, thickness),
    name: ["North wall", "East wall", "South wall", "West wall"][i],
    cutaway: ["back", "right", "front", "left"][i],
  }));
  const slab = (name, y, color) => ({
    ...base(name, 0, y, 0),
    parts: [
      box(color, 0, 0, 0, width + 2 * thickness, 0.1, depth + 2 * thickness),
    ],
  });
  return [
    {
      ...prop("Camera"),
      position: [0, Math.min(1.5, height * 0.65), depth * 0.35],
    },
    slab("Floor", -0.05, "#987456"),
    { ...slab("Ceiling", height + 0.05, "#ddd3bd"), cutaway: "roof" },
    ...sides,
  ];
}
