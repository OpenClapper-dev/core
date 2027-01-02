import type { Body } from "./files.ts";
import { offers, presetError, type PresetBody } from "./optics.ts";

// Wire format of the Stage editor. The Worker needs bounds and structure,
// without loading WebGL, the renderer or procedural geometry.
export const emptyStage = (): Body => ({
  type: "scene",
  version: 1,
  active: 0,
  items: [
    { name: "Camera A", kind: "camera", position: [0, 1.5, 3], rotation: [0, 0, 0], scale: [1, 1, 1], lens: 35, width: 36, aspect: 2.39 },
  ],
});

const record = (v: unknown): v is Body => !!v && typeof v === "object" && !Array.isArray(v);
const range = (v: unknown, min: number, max: number): v is number => typeof v === "number" && v >= min && v <= max;
const vec = (v: unknown, min = -1000): v is number[] => Array.isArray(v) && v.length === 3 && v.every((n) => range(n, min, 1000));
const colour = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
const name = (v: unknown) => typeof v === "string" && v.trim().length > 0 && v.length <= 80;
const pose = (v: Body) =>
  typeof v.pose === "string" && ["Standing", "Sitting", "Walking", "Lying"].includes(v.pose) && range(v.gaze, -85, 85);
const transform = (v: Body) => vec(v.position) && vec(v.rotation) && vec(v.scale, 0.001);

export function stageCamera(v: unknown): boolean {
  if (!record(v) || v.kind !== "camera" || !name(v.name) || !transform(v) || !range(v.lens, 1, 2000) || !range(v.aspect, 0.2, 5))
    return false;
  if (v.daylight !== undefined && !range(v.daylight, 0, 2)) return false;
  let multiplier = 1;
  if (v.preset !== undefined) {
    if (!record(v.preset) || !record(v.preset.body) || presetError(v.preset.body)) return false;
    const b = v.preset.body as unknown as PresetBody;
    const aspect = b.delivery ?? (b.format[0] * b.squeeze) / b.format[1];
    if (!range(aspect, 0.2, 5) || !Number.isInteger(v.lens) || !offers(b.lenses, v.lens)) return false;
    multiplier = b.multiplier;
  } else if (!range(v.width, 0.1, 300)) return false;
  return (
    (v.focus === undefined && v.aperture === undefined) ||
    (range(v.focus, 0.03, 2000) && v.focus * 1000 > v.lens * multiplier && range(v.aperture, 0.5, 64))
  );
}

function wall(v: Body) {
  const { length, height, thickness, openings } = v;
  if (
    !range(length, 0.2, 200) ||
    !range(height, 0.3, 30) ||
    !range(thickness, 0.03, 1) ||
    !colour(v.color) ||
    !Array.isArray(openings) ||
    openings.length > 30
  )
    return false;
  if (!vec(v.rotation) || v.rotation[0] || v.rotation[2] || !vec(v.scale) || v.scale.some((n) => n !== 1)) return false;
  const spans: [number, number][] = [];
  for (const p of openings) {
    if (
      !record(p) ||
      (p.type !== "door" && p.type !== "window") ||
      !range(p.width, 0.1, length) ||
      !range(p.height, 0.1, height) ||
      !range(p.offset, 0, length - p.width + 1e-8) ||
      !range(p.sill, 0, height - p.height + 1e-8) ||
      (p.type === "door" && p.sill !== 0)
    )
      return false;
    spans.push([p.offset, p.offset + p.width]);
  }
  return spans.sort((a, b) => a[0] - b[0]).every(([x], i) => !i || x >= spans[i - 1][1] - 1e-8);
}

export function stageError(body: Body): string | null {
  if (body.type !== "scene" || body.version !== 1 || !Array.isArray(body.items) || body.items.length > 300 || !body.items.some(stageCamera))
    return "a Stage needs a camera and up to 300 items";
  const { lighting, shots = [], sources = {} } = body;
  if (!record(sources) || !Array.isArray(shots) || shots.length > 200) return "invalid Stage sources or shot drafts";
  if (lighting !== undefined) {
    if (
      !record(lighting) ||
      typeof lighting.preset !== "string" ||
      !["Late sun", "Overcast", "Work lights", "Moonlight"].includes(lighting.preset)
    )
      return "invalid lighting preset";
    for (const [k, min, max] of [
      ["sun", 0, 12],
      ["fill", 0, 1.5],
      ["haze", 0, 1],
      ["elevation", 3, 80],
      ["azimuth", -180, 180],
      ["exposure", -3, 3],
      ["fixtures", 0, 3],
    ] as const) {
      if (lighting[k] !== undefined && !range(lighting[k], min, max)) return "invalid Stage lighting";
    }
  }
  const ids = new Set<string>();
  for (const s of shots) {
    if (!record(s) || typeof s.id !== "string" || !name(s.id) || ids.has(s.id) || !name(s.name) || !stageCamera(s.camera))
      return "invalid shot draft";
    ids.add(s.id);
  }
  let lights = 0,
    haze = 0,
    count = 0,
    parts = 0;
  const used = new Set<string>();
  const valid = (v: unknown, child = false): boolean => {
    if (++count > 300 || !record(v) || !name(v.name) || !transform(v)) return false;
    if (v.kind === "prop") {
      if (!Array.isArray(v.parts) || !v.parts.length || (parts += v.parts.length) > 3000) return false;
      if (v.actor !== undefined) {
        const a = v.actor;
        if (
          !record(a) ||
          !pose(a) ||
          !range(a.height, 0.5, 2.5) ||
          ![a.skin, a.shirt, a.trousers].every(colour) ||
          !Array.isArray(a.marks) ||
          a.marks.length > 32 ||
          !a.marks.every((m) => record(m) && pose(m) && vec(m.position) && vec(m.rotation))
        )
          return false;
      }
      return v.parts.every(
        (p) =>
          record(p) &&
          typeof p.shape === "string" &&
          ["box", "sphere", "cylinder"].includes(p.shape) &&
          vec(p.position) &&
          vec(p.size, 0.001) &&
          colour(p.color) &&
          (p.rotation === undefined || vec(p.rotation)),
      );
    }
    if (v.kind === "wall") return wall(v) && Array.isArray(v.openings) && (parts += 1 + 4 * v.openings.length) <= 3000;
    if (child) return false;
    if (v.kind === "camera") return stageCamera(v);
    if (v.kind === "haze") return ++haze <= 6 && range(v.density, 0, 1) && range(v.edge, 0, 0.5);
    if (v.kind === "light") {
      if (++lights > 12 || !range(v.power, 0, 250) || !colour(v.color)) return false;
      if (v.fixture === "spot") return !v.spill && range(v.beam, 5, 150) && range(v.softness, 0, 1);
      if (v.fixture === "mc")
        return (
          !v.spill &&
          typeof v.diffuser === "boolean" &&
          (v.effect === "steady" || v.effect === "faulty_bulb") &&
          [v.speed, v.frequency].every((n) => Number.isInteger(n) && range(n, 1, 11))
        );
      return v.fixture === undefined;
    }
    if (
      v.kind !== "instance" ||
      typeof v.sourceId !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(v.sourceId) ||
      !Object.hasOwn(sources, v.sourceId)
    )
      return false;
    const source = sources[v.sourceId];
    used.add(v.sourceId);
    return Array.isArray(source) && source.length > 0 && source.every((o) => valid(o, true));
  };
  return body.items.every((o) => valid(o)) && used.size === Object.keys(sources).length
    ? null
    : "invalid Stage item or geometry budget exceeded";
}
