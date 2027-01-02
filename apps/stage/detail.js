import { wallParts } from "./walls.js";

// Recipes are evaluated in object space. Only the recipe ID is persisted.
// A repeatable seed keeps chips and wear still across edits and camera cuts.
export const recipes = [
  "door",
  "rack",
  "vault",
  "beam",
  "brick",
  "bank",
  "floor",
  "ceiling",
  "rubble",
  "portal",
  "letters",
  "figure",
  "tag",
];
export function detailedParts(o) {
  let seed = 217;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const parts = [];
  const add = (shape, color, x, y, z, w, h, d, rotation) =>
    parts.push({
      shape,
      color,
      position: [x, y, z],
      size: [w, h, d],
      rotation,
    });
  const box = (...args) => add("box", ...args);
  const steel = "#413735",
    rust = "#935238",
    bolt = "#ad9180",
    dark = "#44362f";
  if (o.kind === "wall") {
    const t = o.thickness / 2;
    for (const p of wallParts(o)) {
      parts.push({ ...p, shape: "edge" });
      const [w, h] = p.size,
        [x, y] = p.position;
      // Formwork seams, tie holes, eroded plaster and exposed aggregate.
      for (const side of [-1, 1]) {
        const z = side * (t + 0.002);
        if (h > 1 && w > 0.25) {
          for (let j = 1; j < w; j += Math.max(1.2, w / 12))
            box("#887d70", x - w / 2 + j, y, z, 0.009, h, 0.004);
          for (let j = 0.48; j < h; j += Math.max(0.91, h / 8)) {
            box("#998f82", x, y - h / 2 + j, z, w, 0.012, 0.004);
            for (let k = 0.22; k < w; k += Math.max(1.2, w / 12))
              add(
                "pin",
                "#695e56",
                x - w / 2 + k,
                y - h / 2 + j + 0.04,
                z,
                0.028,
                0.009,
                0.028,
                [90, 0, 0],
              );
          }
        }
        if (y - h / 2 < 0.01) {
          for (let j = 0; j < Math.min(48, w * 10); j++) {
            const height = Math.min(h, 0.045 + rand() ** 3 * 0.25);
            const width = Math.min(w, 0.07 + rand() * 0.16);
            add(
              "rock",
              j % 3 ? "#928674" : "#a59987",
              x + (rand() - 0.5) * (w - width),
              height / 2,
              z,
              width,
              height,
              0.022,
              [0, 0, rand() * 25 - 12],
            );
          }
        }
      }
    }
    for (const p of o.openings) {
      const x = p.offset - o.length / 2,
        top = p.height + p.sill;
      for (const s of [-1, 1]) {
        const edge = x + (s === 1 ? p.width : 0);
        for (let j = 0; j < 14; j++) {
          add(
            "rock",
            j % 2 ? "#9e8a70" : "#746454",
            edge + s * 0.014,
            p.sill + rand() * p.height,
            (rand() - 0.5) * o.thickness,
            0.035,
            0.04 + rand() * 0.07,
            0.055,
            [0, 0, rand() * 45],
          );
        }
      }
      if (p.type === "door" && top + 0.06 < o.height) {
        box(
          steel,
          x + p.width / 2,
          top + 0.035,
          0,
          p.width + 0.18,
          0.07,
          o.thickness + 0.035,
        );
        for (const s of [-1, 1])
          for (const k of [0.05, p.width - 0.05])
            add(
              "pin",
              bolt,
              x + k,
              top + 0.035,
              s * (t + 0.023),
              0.035,
              0.016,
              0.035,
              [90, 0, 0],
            );
      }
    }
    return parts;
  }
  const first = o.parts[0];
  const [w, h, d] = first.size;
  for (const p of o.parts) {
    if (o.detail === "brick") {
      const [x, y, z] = p.position;
      add(
        "bevel",
        p.color,
        x + rand() * 0.013,
        y + rand() * 0.008,
        z,
        p.size[0],
        p.size[1] * (0.94 + rand() * 0.12),
        p.size[2] * (0.92 + rand() * 0.08),
        [rand() * 3 - 1.5, 0, 0],
      );
      for (let i = 0; i < 2; i++)
        add(
          "rock",
          i ? "#816451" : "#c8af97",
          x + 0.028,
          y + rand() * 0.064 - 0.032,
          z + rand() * 0.26 - 0.13,
          0.015,
          0.022,
          0.035,
        );
    } else if (o.detail === "rubble") {
      const [x, , z] = p.position;
      for (let i = 0; i < 4; i++) {
        const size = i ? 0.025 + rand() * 0.045 : 0.08 + rand() * 0.15;
        add(
          "rock",
          i === 0 ? p.color : i === 1 ? "#554438" : "#a08d74",
          x + rand() * 0.22 - 0.11,
          size * 0.18,
          z + rand() * 0.21 - 0.105,
          size,
          size * 0.59,
          size * 0.8,
          [rand() * 35, rand() * 180, rand() * 30],
        );
      }
    } else if (o.detail === "vault" && p.size[2] < 0.11) {
      // A round bead replaces each flat corrugation, aligned along its chord.
      const [x, y, z] = p.position;
      add("rib", p.color, x, y, z, 0.11, p.size[0], 0.11, [
        0,
        0,
        90 + (p.rotation?.[2] ?? 0),
      ]);
    } else if (o.detail === "door" && p.shape === "box" && p.size[2] > 0.02)
      parts.push({ ...p, shape: "edge" });
    else parts.push(p);
  }
  switch (o.detail) {
    case "door":
      for (const s of [-1, 1]) {
        const z = s * 0.052;
        for (const y of [h * 0.29, h * 0.7]) {
          box(steel, w / 2, y, z, w * 0.94, 0.048, 0.025);
          for (let j = 1; j < 8; j++)
            add(
              "pin",
              bolt,
              (w * j) / 8,
              y,
              z + s * 0.018,
              0.023,
              0.02,
              0.023,
              [90, 0, 0],
            );
        }
        box(steel, w * 0.81, h * 0.48, z, 0.135, 0.29, 0.03);
        for (const y of [0.44, 0.52])
          add(
            "pin",
            bolt,
            w * 0.81,
            h * y,
            z + s * 0.039,
            0.038,
            0.06,
            0.038,
            [90, 0, 0],
          );
        box(dark, w * 0.81, h * 0.48, z + s * 0.07, 0.026, h * 0.09, 0.03);
        for (const y of [0.13, 0.5, 0.87]) {
          add("pin", rust, 0.018, y * h, z, 0.08, 0.19, 0.08);
          box(steel, w * 0.15, y * h, z, w * 0.26, 0.08, 0.023);
        }
        for (let i = 0; i < 30; i++)
          add(
            "rock",
            i % 2 ? rust : "#6b4935",
            rand() * w,
            rand() * h,
            s * 0.035,
            0.02 + rand() * 0.05,
            rand() * 0.14 + 0.01,
            0.008,
          );
      }
      break;
    case "rack":
      for (const x of [first.position[0], -first.position[0]]) {
        box(steel, x, 0.025, 0, 0.2, 0.05, 0.22);
        for (const y of [0.4, h - 0.08]) {
          box(rust, x, y, 0, 0.115, 0.15, 0.084);
          for (const s of [-1, 1])
            add(
              "pin",
              bolt,
              x,
              y + s * 0.045,
              0,
              0.028,
              0.115,
              0.028,
              [90, 0, 0],
            );
        }
        for (let i = 0; i < 15; i++)
          box("#211f20", x, (h * (i + 1)) / 17, 0, 0.018, 0.024, 0.059);
      }
      break;
    case "beam":
      for (const p of o.parts)
        if (p.size[1] > 0.1) {
          const [x, y, z] = p.position;
          for (const s of [-1, 1])
            box(
              steel,
              x,
              y + (s * p.size[1]) / 2,
              z,
              Math.max(0.16, p.size[0]),
              0.024,
              Math.max(0.16, p.size[2]),
            );
          for (let i = -1; i <= 1; i++)
            for (const sign of [-1, 1])
              add(
                "pin",
                bolt,
                x + sign * 0.05,
                y - p.size[1] / 2 - 0.014,
                z + i * p.size[2] * 0.38,
                0.032,
                0.025,
                0.032,
              );
        }
      break;
    case "vault": {
      const beam = o.parts.at(-1),
        x = beam.position[0];
      box(steel, x, -0.16, 0, 0.21, 0.03, d);
      for (let j = 0; j < 16; j++)
        for (const s of [-1, 1])
          add(
            "pin",
            rust,
            x + s * 0.068,
            -0.184,
            d * (j / 16 - 0.47),
            0.034,
            0.024,
            0.034,
          );
      for (let i = 0; i < o.parts.length; i++) {
        const p = o.parts[i];
        if (p.size[2] === d && p.rotation)
          box(
            steel,
            p.position[0],
            p.position[1] - 0.14,
            0,
            p.size[0],
            0.045,
            0.066,
            p.rotation,
          );
      }
      break;
    }
    case "floor":
      for (let j = 0; j < 85; j++) {
        const size = 0.02 + rand() * 0.15;
        add(
          "rock",
          j % 2 ? "#534538" : "#93816c",
          (rand() - 0.5) * w,
          h / 2,
          (rand() - 0.5) * d,
          size,
          0.015 + rand() * 0.016,
          size * 0.66,
          [0, rand() * 180, 0],
        );
      }
      for (let j = 0; j < 6; j++) {
        let x = (rand() - 0.5) * w * 0.68,
          z = (rand() - 0.5) * d * 0.68;
        for (let i = 0; i < 5; i++) {
          const a = rand() * 2 - 1;
          box("#40382f", x, h / 2 + 0.002, z, 0.13, 0.004, 0.008, [
            0,
            a * 57,
            0,
          ]);
          x += 0.1 * Math.cos(a);
          z -= 0.1 * Math.sin(a);
        }
      }
      break;
    case "ceiling":
      for (let i = 1; i < w; i += 1.05)
        box("#645847", i - w / 2, -h / 2, 0, 0.016, 0.01, d);
      for (let i = 1; i < d; i += 1.3)
        box("#645847", 0, -h / 2, i - d / 2, w, 0.01, 0.016);
      break;
    case "bank":
      for (let i = 0; i < 650; i++) {
        const z = rand() * 3.04 - 1.29;
        const x = (rand() - 0.5) * 6.55;
        const y =
          0.57 +
          0.21 / Math.cos((26 * Math.PI) / 180) -
          (z - 0.17) * Math.tan((26 * Math.PI) / 180);
        if (i % 5 === 0)
          add(
            "rock",
            i % 3 ? "#646735" : "#938754",
            x,
            y,
            z,
            0.25 + rand() * 0.44,
            0.16,
            0.34,
          );
        else
          add(
            "blade",
            ["#999444", "#b2a35b", "#65672a", "#7f853b"][i % 4],
            x,
            y + 0.05,
            z,
            0.038,
            0.13 + rand() * 0.23,
            0.041,
            [rand() * 38, rand() * 180, rand() * 38 - 19],
          );
      }
      break;
    case "portal":
      for (const p of o.parts)
        for (let i = 0; i < 60; i++)
          add(
            "rock",
            i % 2 ? "#636036" : "#a39880",
            p.position[0] + (rand() - 0.5) * p.size[0],
            p.position[1] + 0.07,
            rand() * 0.23,
            0.14,
            0.075,
            0.11,
          );
      break;
    case "letters":
      for (let i = 0; i < 66; i++) {
        const x = rand() * 5.32 - 2.66;
        const y = 0.7 + rand() * 0.85;
        add(
          "sphere",
          i % 3 ? "#373238" : "#867e89",
          x,
          y,
          0.047,
          0.03 + rand() * 0.082,
          0.055,
          0.01,
        );
        if (i % 4 === 0)
          box("#30282f", x, 0.55, 0.047, 0.009, rand() * 0.6 + 0.15, 0.009);
      }
      break;
    case "figure":
      for (const s of [-1, 1]) {
        add("sphere", "#fff0e2", s * 0.14, 0.215, 0.076, 0.039, 0.045, 0.009);
        for (let j = 0; j < 5; j++)
          box(
            "#382535",
            s * (0.07 + j * 0.049),
            -0.119 + j * j * 0.008,
            0.063,
            0.07,
            0.029,
            0.012,
            [0, 0, s * j * 8],
          );
      }
      break;
    case "tag":
      for (const p of o.parts.slice(0, 30))
        box(
          p.color,
          p.position[0],
          p.position[1] - 0.23,
          0.001,
          0.012,
          0.1 + rand() * 0.27,
          0.009,
        );
  }
  return parts;
}
