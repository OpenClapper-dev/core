// Bake reference quadrilaterals into local, metadata-free texture maps.
// Coordinates refer to the 600 × 450 contact previews, in clockwise order.
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const root = process.argv[2];
if (!root) throw Error("Pass the original Bunkerschanze directory.");
const refs = {
  silver: ["12-14-42 (2)", [44, 140, 383, 145, 383, 276, 44, 352], 1024, 396],
  figure: ["12-14-42", [0, 129, 224, 127, 224, 343, 0, 339], 512, 512],
  pink: ["12-14-42 (3)/02", [185, 136, 596, 105, 596, 302, 185, 253], 768, 300],
  red: ["12-19-50", [139, 142, 350, 151, 350, 290, 139, 308], 512, 330],
  script: ["12-21-58 (4)", [67, 160, 346, 160, 346, 305, 69, 323], 640, 368],
  arches: ["12-19-50", [405, 141, 599, 89, 599, 415, 405, 325], 512, 320],
  rust: ["12-14-42 (3)/03", [370, 134, 552, 74, 552, 442, 370, 350], 512, 440],
  corridor: ["12-01-50/01", [370, 83, 452, 6, 452, 410, 370, 337], 384, 448],
};
const maps = {};
for (const [id, [file, quad, width, height]] of Object.entries(refs)) {
  const { data, info } = await sharp(join(root, "2026-10-04 " + file + ".jpg"))
    .rotate()
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(width * height * 4);
  const [a, b, c, d, e, f, g, h] = quad;
  const dx = c - e,
    dy = d - f,
    ex = g - e,
    ey = h - f,
    sx = a - c + e - g,
    sy = b - d + f - h;
  const det = dx * ey - ex * dy;
  const p = (sx * ey - ex * sy) / det,
    q = (dx * sy - sx * dy) / det;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width,
        v = (y + 0.5) / height,
        t = 1 + p * u + q * v;
      const i = Math.floor(
        (((a + (c * (1 + p) - a) * u + (g * (1 + q) - a) * v) / t) *
          info.width) /
          600,
      );
      const j = Math.floor(
        (((b + (d * (1 + p) - b) * u + (h * (1 + q) - b) * v) / t) *
          info.height) /
          450,
      );
      const offset = (y * width + x) * 4;
      for (let k = 0; k < 3; k++)
        out[offset + k] = data[(j * info.width + i) * 3 + k];
      const edge = Math.min(u, v, 1 - u, 1 - v);
      // Keep paint and oxide while fading the photographed wall into the
      // procedural substrate. Silver lettering also needs its neutral fill.
      const r = out[offset],
        g0 = out[offset + 1],
        b0 = out[offset + 2];
      const chroma = Math.max(r, g0, b0) - Math.min(r, g0, b0);
      const ink = Math.min(
        1,
        Math.max(0, (chroma - 8) / 28, (140 - (r + g0 + b0) / 3) / 75),
      );
      const base = ["silver", "figure", "arches"].includes(id) ? 0.87 : 0.15;
      out[offset + 3] =
        255 * Math.min(1, edge * 14) * (base + (1 - base) * ink);
    }
  maps[id] = (
    await sharp(out, { raw: { width, height, channels: 4 } })
      .webp({ quality: 90 })
      .toBuffer()
  ).toString("base64");
}
const dest = new URL("./references/", import.meta.url);
await mkdir(dest, { recursive: true });
await writeFile(new URL("bunker.json", dest), JSON.stringify(maps));
console.log(Object.keys(maps).length + " local maps baked");
