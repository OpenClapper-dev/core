import { base, prop } from "./model.js";
import { wall } from "./walls.js";

// Photo study, not surveyed. +Z leads outside. Local origins are at floor level.
const iron = "#47352e",
  rust = "#955a38",
  plaster = "#c5baa5",
  concrete = "#908979";
function part(o, color, x, y, z, w, h, d, rotation, shape = "box") {
  o.parts.push({
    shape,
    color,
    position: [x, y, z],
    size: [w, h, d],
    ...(rotation ? { rotation } : {}),
  });
}
export function steelDoor(width = 1.12, height = 2.08) {
  const o = base("Steel door");
  o.detail = "door";
  const green = "#385b43";
  part(o, green, width / 2, height / 2, 0, width, height, 0.07);
  for (const x of [0.05, width - 0.05])
    part(o, "#304b38", x, height / 2, 0, 0.07, height, 0.1);
  for (const y of [0.11, height - 0.11])
    part(o, iron, width / 2, y, 0, width, 0.05, 0.1);
  for (const y of [0.22, height - 0.22])
    part(o, rust, 0.015, y, 0, 0.1, 0.18, 0.12);
  part(o, iron, width - 0.15, 1, 0.08, 0.2, 0.04, 0.12);
  for (let i = 0; i < 20; i++)
    part(
      o,
      i % 2 ? rust : "#6e5839",
      0.1 + (((i * 13) % 21) / 25) * width,
      0.12 + (((i * 7) % 23) / 28) * height,
      0.036,
      0.03 + (i % 4) * 0.015,
      0.04 + (i % 5) * 0.03,
      0.005,
      [0, 0, i * 17],
    );
  return o;
}

export function vault(width = 3, depth = 5.5, rise = 0.48) {
  const o = base("Corrugated vault");
  o.detail = "vault";
  const sections = 10;
  // Chords of a shallow parabola with the panel normals facing into the room.
  for (let i = 0; i < sections; i++) {
    const a = (2 * i) / sections - 1,
      b = (2 * (i + 1)) / sections - 1;
    const x = ((a + b) * width) / 4,
      y = rise * (1 - (a * a + b * b) / 2);
    const dx = width / sections,
      dy = rise * (a * a - b * b);
    const rot = [0, 0, (Math.atan2(dy, dx) * 180) / Math.PI];
    const span = Math.hypot(dx, dy) + 0.005;
    part(o, "#867b69", x, y + 0.04, 0, span, 0.08, depth, rot);
    const count = Math.ceil(depth / 0.17);
    for (let j = 0; j < count; j++)
      part(
        o,
        plaster,
        x,
        y - 0.02,
        ((j + 0.5) * depth) / count - depth / 2,
        span,
        0.055,
        0.098,
        rot,
      );
  }
  part(o, iron, -width / 2, -0.07, 0, 0.12, 0.17, depth);
  return o;
}

export function scaffold(width = 1.6, height = 2.25) {
  const o = base("Steel support frame");
  o.detail = "rack";
  for (const x of [-width / 2, width / 2])
    part(o, iron, x, height / 2, 0, 0.055, height, 0.055);
  for (const y of [0.4, height - 0.08])
    part(o, iron, 0, y, 0, width, 0.055, 0.055);
  return o;
}

export function bunker() {
  const items = [];
  function put(o, x = 0, y = 0, z = 0, yaw = 0) {
    o.position = [x, y, z];
    o.rotation[1] = yaw;
    items.push(o);
    return o;
  }
  function group(name, ...pos) {
    return put(base(name), ...pos);
  }
  function camera(name, x, y, z, yaw, tilt, lens, daylight) {
    const c = put(
      { ...prop("Camera"), name, lens, aspect: 1.6, daylight },
      x,
      y,
      z,
      yaw,
    );
    c.rotation[0] = tilt;
  }
  // Atlas page 1. Preserve the plan ratios using a provisional 40 drawing
  // units per metre. The H/B threshold is the origin and inward is -Z.
  camera("P1 · Approach", 0, 1.52, 10.6, 0, -1, 24, 1);
  camera("P2 · Covered porch", -0.88, 1.52, 6.45, -16, -4, 18, 0.84);
  camera("P3 · Through slit", -3.2, 2.1, 4.27, -16, -13, 16, 0.55);
  camera("P4 · H → B", 0, 1.52, 2.93, 0, -5, 18, 0.28);
  camera("P5 · H → A", -0.54, 1.45, 1.7, 90, -9, 16, 0.34);
  camera("P6 · A → slit", -3.25, 1.48, 0.61, 180, 4, 16, 0.35);
  camera("P7 · B threshold", 0, 1.46, 0.86, 0, 2, 18, 0.29);
  camera("P8 · B silver wall", -1.65, 1.44, -1.69, -31, 2, 16, 0.27);
  camera("P9 · C racks", 2.08, 1.45, -1.28, -30, 1, 16, 0.2);
  camera("P10 · C → D", 4.55, 1.46, -3.93, 152, -4, 19, 0.21);
  camera("P11 · C reverse", 3.7, 1.4, -0.54, -4, 2, 17, 0.24);
  camera("P12 · D red wall", 2.29, 1.46, 1.58, -93, -3, 18, 0.24);
  camera("P4 · H → exit", 0, 1.46, 0.38, 180, -2, 19, 0.33);
  camera("P6 · A → H", -4.37, 1.16, 1.72, -90, 0, 18, 0.34);
  camera("P8 · B → C", -1.56, 1.4, -2.03, -90, 0, 19, 0.28);
  camera("P9 · C pink tag", 2.1, 1.48, -1.27, -76, 0, 21, 0.21);
  camera("P9 · C → D", 2.28, 1.48, -1.48, -175, -3, 18, 0.22);
  camera("P12 · D lettering", 5.92, 1.46, 2.27, 77, -3, 19, 0.28);

  const west = -5.15,
    gap = -1.35,
    split = 1.35,
    east = 6.75,
    rear = -4.6,
    front = 3.55;
  function side(name, a, b, cutaway, opening, height = 2.38) {
    const w = { ...wall(a, b, height, 0.28), name, color: plaster };
    if (cutaway) w.cutaway = cutaway;
    if (opening) {
      const [offset, width, sill = 0, h = 2.1] = opening;
      w.openings.push({
        type: sill ? "window" : "door",
        offset,
        width,
        sill,
        height: h,
      });
    }
    items.push(w);
  }
  side(
    "A · Exterior slit",
    [west, front],
    [gap, front],
    "front",
    [0.52, 2.68, 1.75, 0.52],
  );
  side("A · West", [west, 0], [west, front], "left");
  side("A ↔ H · Raised sill", [gap, 0], [gap, front], null, [1.16, 1.05]);
  side(
    "H · Green entrance",
    [gap, front],
    [split, front],
    "front",
    [0.77, 1.16],
  );
  side("H ↔ B · Lintel", [west, 0], [split, 0], null, [4.58, 1.14], 3.02);
  side("B · Silver wall", [west, rear], [split, rear], "back", null, 3.02);
  side("B · West", [west, rear], [west, 0], "left");
  side(
    "B ↔ C · Inferred doorway",
    [split, rear],
    [split, 0],
    null,
    [2.82, 1.04],
  );
  side("C · Rack end", [split, rear], [east, rear], "back", null, 3.02);
  side("C · Pink wall", [east, rear], [east, 0], "right");
  side("C ↔ D · Green door", [split, 0], [east, 0], null, [0.46, 1.04], 3.02);
  side("D · Inferred west", [split, 0], [split, front]);
  side("D · Inferred east", [east, 0], [east, front], "right");
  side("D · Inferred front", [split, front], [east, front], "front");
  for (const x of [gap, split])
    side(
      "E · Porch cheek",
      [x, front],
      [x, 4.95],
      x < 0 ? "left" : "right",
      null,
      2.65,
    );

  const slab = (name, x, z, w, d, y, color) => {
    const g = group(name, x, y, z);
    if (y > 0) g.detail = "ceiling";
    part(g, color, 0, 0, 0, w, 0.16, d);
    return g;
  };
  for (const [name, x, z, w, d, color] of [
    ["A · Gap room", -3.25, 1.775, 3.8, 3.55, "#847668"],
    ["H · Corridor", 0, 1.775, 2.7, 3.55, "#96897b"],
    ["B · Main room", -1.9, -2.3, 6.5, 4.6, "#67584e"],
    ["C · Rack room", 4.05, -2.3, 5.4, 4.6, "#716255"],
    ["D · Green door", 4.05, 1.775, 5.4, 3.55, "#785d4a"],
    ["E · Porch", 0, 4.25, 2.7, 1.4, concrete],
  ]) {
    const floor = slab(name, x, z, w, d, -0.08, color);
    floor.label = name;
    floor.detail = "floor";
    if (z > 0)
      slab(
        name + " ceiling",
        x,
        z,
        w + 0.02,
        d + 0.02,
        2.45,
        concrete,
      ).cutaway = "roof";
    else
      for (const sign of [-1, 1]) {
        const v = put(vault(w / 2, d, 0.52), x + (sign * w) / 4, 2.38, z);
        v.name = name[0] + " · Ribbed vault";
        v.cutaway = "roof";
      }
  }
  const sill = group("A · Raised step", gap, 0, 1.685);
  sill.finish = "Concrete";
  part(sill, concrete, 0, 0.065, 0, 0.32, 0.13, 1.05);
  const beams = group("D · Exposed steel", 4.05, 2.29, 1.775);
  beams.detail = "beam";
  beams.cutaway = "roof";
  for (const x of [-2, -0.68, 0.68, 2]) {
    part(beams, iron, x, 0, 0, 0.055, 0.18, 3.55);
    part(beams, rust, x, -0.095, 0, 0.16, 0.025, 3.55);
  }
  part(beams, iron, 0, -0.04, 0, 5.4, 0.15, 0.13);
  const lintels = group("H · Steel lintels", 0, 2.21, 0);
  lintels.detail = "beam";
  lintels.cutaway = "roof";
  for (const z of [0.19, 3.35]) part(lintels, iron, 0, 0, z, 2.44, 0.17, 0.13);
  const entrance = put(steelDoor(), 0.57, 0, 3.39, 94);
  entrance.name = "H · Entrance leaf";
  const inner = put(steelDoor(1.02), 2.84, 0, 0.16, -90);
  inner.name = "D · Green leaf";
  for (const z of [-3.67, -2.38]) put(scaffold(2.35, 2.31), 4.4, 0, z);
  const rails = group("C · Rack rails", 4.4, 0, -3.025);
  rails.finish = "Steel";
  for (const x of [-1.175, 1.175])
    for (const y of [0.4, 2.23]) part(rails, iron, x, y, 0, 0.045, 0.045, 1.34);

  const brick = group("H · Exposed brick", gap + 0.151);
  brick.detail = "brick";
  for (let r = 0; r < 20; r++)
    for (let j = 0; j < 10; j++) {
      const z = 0.2 + j * 0.326 + (r % 2) * 0.16;
      if (z > 1 && z < 2.38 && r < 18) continue;
      part(
        brick,
        ["#9c7d68", "#a9947d", "#aa8a72", "#b79e87"][
          (r * 7 + j * j + j * r) % 4
        ],
        0,
        r * 0.115 + 0.057,
        z,
        0.04,
        0.1,
        0.31,
      );
    }
  const ground = slab("E · Clearing", 0, 3, 23, 23, -0.27, "#777544");
  ground.finish = "Turf";
  part(ground, "#948366", 0, 0.17, 6.65, 1.75, 0.06, 9.4);
  for (const sign of [-1, 1]) {
    const bank = group("E · Turf bank", sign * 4.85, 0, 5.09);
    bank.detail = "bank";
    part(bank, "#788044", 0, 0.57, 0.17, 6.65, 0.42, 3.52, [26, 0, 0]);
    for (let i = 0; i < 20; i++) {
      const h = 1.44 - i * 0.073;
      part(bank, "#656938", 0, h / 2 - 0.2, i * 0.15 - 1.42, 6.64, h, 0.152);
    }
    part(bank, "#535d30", 0, 1.54, -1.28, 6.65, 0.1, 0.31);
  }
  const lip = group("E · Slab edges", 0, 2.39, front + 0.16);
  lip.detail = "portal";
  for (const x of [-3.25, 4.05])
    part(lip, "#777465", x, 0, 0, x < 0 ? 3.9 : 5.48, 0.19, 0.32);

  // Simplified wall landmarks for matching the opposing shots in the atlas.
  const art = group("B · Silver letters", -1.9, 0, rear + 0.16);
  art.detail = "letters";
  art.decal = "silver";
  art.cutaway = "back";
  for (let i = 0; i < 6; i++) {
    const x = -2.38 + i * 0.91;
    for (const [z, color, pad] of [
      [0, "#222128", 0.105],
      [0.02, "#bcbac2", 0],
    ]) {
      part(art, color, x, 1.13, z, 0.59 + pad, 1.23 + pad, 0.014, [
        0,
        0,
        13 * ((i % 3) - 1),
      ]);
      part(
        art,
        color,
        x + 0.15,
        0.66,
        z + 0.01,
        0.78 + pad,
        0.46 + pad,
        0.014,
        [0, 0, -16],
      );
    }
    part(art, "#242028", x, 1.28, 0.05, 0.13, 0.13, 0.015, null, "sphere");
  }
  const pink = group("B · Pink figure", split - 0.16, 1.16, -3.15, -90);
  pink.detail = "figure";
  pink.decal = "figure";
  for (const [x, y, w, h] of [
    [0, 0, 0.95, 0.8],
    [-0.52, 0.25, 0.62, 0.75],
    [0.49, 0.22, 0.71, 0.64],
    [0, 0.54, 0.67, 0.56],
    [-0.51, -0.49, 0.35, 0.48],
    [0.5, -0.51, 0.35, 0.43],
  ]) {
    part(pink, "#282125", x, y, 0, w + 0.08, h + 0.08, 0.025, null, "sphere");
    part(pink, "#cd8e9a", x, y, 0.025, w, h, 0.025, null, "sphere");
  }
  for (const x of [-0.14, 0.14])
    part(pink, iron, x, 0.18, 0.06, 0.085, 0.15, 0.02, null, "sphere");
  part(pink, "#211d20", 0, 0.91, 0, 0.51, 0.23, 0.02);
  function tag(name, x, z, yaw, color, n) {
    const g = group(name, x, 1.32, z, yaw);
    g.detail = "tag";
    if (name === "C · Long pink tag") g.decal = "pink";
    if (name === "D · Red end") g.decal = "red";
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 3; j++)
        part(
          g,
          color,
          (i - (n - 1) / 2) * 0.33 + j * 0.084,
          0.16 * Math.sin(i + j),
          0,
          0.041,
          0.46 + 0.16 * Math.cos(j + i),
          0.012,
          [0, 0, j * 54 + i * 27],
        );
    return g;
  }
  tag("A · Pink paint", gap - 0.16, 2.83, -90, "#b2446e", 2);
  tag("A · Ochre paint", -3.32, 0.16, 0, "#a04c37", 4);
  tag("H · Corridor writing", split - 0.16, 1.58, -90, "#b46c72", 6).decal =
    "corridor";
  tag("C · Long pink tag", east - 0.16, -2.2, -90, "#c6447e", 7).cutaway =
    "right";
  tag("D · Red end", east - 0.16, 1.8, -90, "#b12d35", 6).cutaway = "right";
  tag("D · Red long wall", 4.05, front - 0.16, 180, "#9b2c31", 12).cutaway =
    "front";
  tag("D · Lettered end", split + 0.16, 2, 90, "#a26343", 6).decal = "script";
  const k = group("A · Silver K", west + 0.16, 1.2, 1.68, 90);
  k.cutaway = "left";
  for (const [x, y, angle] of [
    [-0.42, 0, 0],
    [0.04, 0.4, -44],
    [0.04, -0.4, 44],
  ]) {
    for (const [z, color, pad] of [
      [0, "#262327", 0.12],
      [0.02, "#c7c5c6", 0],
    ])
      part(k, color, x, y, z, 0.32 + pad, (angle ? 1.19 : 1.75) + pad, 0.014, [
        0,
        0,
        angle,
      ]);
  }
  const paint = group("D · Arches", 4.05, 1.02, front - 0.18, 180);
  paint.decal = "arches";
  paint.cutaway = "front";
  for (let n = 0; n < 4; n++)
    for (let j = 0; j < 20; j++) {
      const a = (j * Math.PI) / 10;
      part(
        paint,
        "#a72f3c",
        (n - 1.5) * 1.1 + 0.53 * Math.cos(a),
        0.83 * Math.sin(a),
        0,
        0.085,
        0.29,
        0.012,
        [
          0,
          0,
          (Math.atan2(0.53 * Math.sin(a), 0.83 * Math.cos(a)) * 180) / Math.PI,
        ],
      );
    }
  const drips = group("C · Rust streaks", 4.83, 0, -0.16, 180);
  drips.decal = "rust";
  for (let i = 0; i < 23; i++) {
    const h = 1 + Math.sin(i * 9) * 0.74;
    part(
      drips,
      rust,
      Math.sin(i * 2) * 1.51,
      2.19 - h / 2,
      0,
      0.009 + 0.019 * (i % 3),
      h,
      0.01,
    );
  }
  const rubble = group("Scattered rubble");
  rubble.detail = "rubble";
  for (let i = 0; i < 145; i++)
    part(
      rubble,
      i % 2 ? concrete : iron,
      0.74 + 5.4 * Math.sin(i * 17),
      0.025,
      -0.54 + 3.46 * Math.cos(i * 23),
      0.08 + (i % 4) * 0.023,
      0.055,
      0.11,
      [0, i * 6, 7],
    );
  function light(name, x, y, z, power, color, spill = false) {
    put({ ...prop("Light"), name, power, color, spill }, x, y, z);
  }
  light("E · Porch daylight", 0, 1.94, 4.65, 1.6, "#fff5de", true);
  light("A · Slit daylight", -3.2, 2.07, 3.21, 3.1, "#e1efff", true);
  light("H · Corridor spill", -0.78, 1.87, 1.74, 1.35, "#ffdebc", true);
  light("B · Chamber pool", -0.65, 2.17, -2.97, 5, "#ebf2ff");
  light("C · Rack light", 4.1, 2.25, -2.52, 5, "#ffedcd");
  light("D · Work light", 4.65, 2.05, 1.91, 4, "#ffedcd");
  items.push({
    ...prop("Haze volume"),
    name: "Interior haze",
    position: [0.8, 1.5, -0.525],
    scale: [11.62, 3, 7.87],
    edge: 0.022,
  });
  return items;
}

// Separate lighting study so the atlas scene stays unchanged.
export function nightBunker() {
  const items = bunker().filter((o) => o.kind !== "light" || o.spill);
  function panel(name, position, yaw, power, color, diffuser, frequency) {
    items.push({
      ...prop("Light"),
      name,
      position,
      rotation: [8, yaw, 0],
      power,
      color,
      fixture: "mc",
      diffuser,
      effect: frequency ? "faulty_bulb" : "steady",
      frequency: frequency || 5,
      speed: 5,
    });
  }
  panel(
    "B · MC 01 · Faulty bulb",
    [1.174, 1.92, -3.61],
    -90,
    4.4,
    "#ffb068",
    false,
    6,
  );
  panel(
    "B · MC 02 · Cool fill",
    [-3.65, 1.68, -0.18],
    180,
    1.85,
    "#83adff",
    true,
  );
  panel("C · MC 03 · Faulty bulb", [4.65, 2, -4.42], 0, 4, "#ffcb89", true, 4);
  panel(
    "D · MC 04 · Faulty bulb",
    [6.57, 1.86, 1.67],
    -90,
    3.8,
    "#ff9b55",
    true,
    7,
  );
  return items;
}
