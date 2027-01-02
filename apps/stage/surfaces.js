// Named material presets are the only surface data saved with the scene.
export const finishes = [
  "Concrete",
  "Brick",
  "Steel",
  "Earth",
  "Turf",
  "Plain",
];
export const decals = {
  silver: [5.93, 2.1, 1.19],
  figure: [2.38, 2.14, 0.02],
  pink: [3.84, 1.39, 0.24],
  red: [2.93, 1.92, -0.05],
  script: [2.91, 1.84, -0.06],
  arches: [4.92, 2.18, 0.16],
  rust: [3.16, 2.16, 1.2],
  corridor: [1.97, 1.88, -0.03],
};
export function finishFor(o) {
  if (o.finish) return o.finish;
  if (o.kind === "wall") return "Concrete";
  switch (o.detail) {
    case "door":
    case "rack":
    case "beam":
    case "vault":
      return "Steel";
    case "brick":
      return "Brick";
    case "floor":
    case "rubble":
      return "Earth";
    case "bank":
      return "Turf";
    case "ceiling":
    case "portal":
      return "Concrete";
    default:
      return "Plain";
  }
}

// Seamless periodic value noise. Each octave wraps on an integer lattice.
export function tile(kind, size = 512) {
  let seed = 846;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = Float32Array.from({ length: 256 * 256 }, random);
  const fade = (x) => x * x * (3 - 2 * x);
  const mix = (a, b, t) => a + (b - a) * t;
  function sample(x, y, n) {
    const u = x * n,
      v = y * n,
      i = Math.floor(u),
      j = Math.floor(v);
    const l = i % n,
      r = (i + 1) % n,
      t = (j % n) * 256,
      b = ((j + 1) % n) * 256;
    const q = fade(u - i);
    return mix(
      mix(noise[t + l], noise[t + r], q),
      mix(noise[b + l], noise[b + r], q),
      fade(v - j),
    );
  }
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size,
        v = y / size;
      const cloud =
        sample(u, v, 4) * 0.36 +
        sample(u, v, 8) * 0.21 +
        sample(u, v, 16) * 0.16 +
        sample(u, v, 32) * 0.12 +
        sample(u, v, 64) * 0.09 +
        sample(u, v, 128) * 0.06;
      const grit = random() - 0.5;
      const grain = sample(u, v, 256) - 0.5;
      const stain = sample(u * 6, v, 8);
      let tone = 0.84 + (cloud - 0.5) * 1.1 + grain * 0.25 + grit * 0.32;
      let rgb = [tone, tone, tone];
      if (kind === "Concrete") {
        const damp = cloud + 0.13 * grain + 0.08 * grit < 0.375;
        tone += stain * 0.13 - 0.05;
        if (grit < -0.46) tone *= 0.42;
        rgb = damp
          ? [tone * 0.53, tone * 0.57, tone * 0.47]
          : [tone, tone * 0.99, tone * 0.97];
      } else if (kind === "Steel") {
        const rust = cloud + 0.1 * grain + 0.1 * grit + stain * 0.095 > 0.64;
        tone += 0.15 * stain;
        rgb = rust
          ? [tone * 0.96, tone * 0.42, tone * 0.2]
          : [tone, tone, tone];
      } else if (kind === "Brick") {
        const lime = cloud + grit * 0.19 + grain * 0.13 > 0.55;
        rgb = lime
          ? [tone * 1.14, tone * 1.22, tone * 1.29]
          : [tone * 0.9, tone * 0.68, tone * 0.58];
      } else if (kind === "Earth" || kind === "Turf") {
        tone += 0.55 * grit + 0.46 * grain;
        if (grit < -0.37) tone *= 0.35;
        rgb = [tone, tone * 0.95, tone * 0.85];
      }
      const i = 4 * (y * size + x);
      for (let c = 0; c < 3; c++)
        pixels[i + c] = Math.max(0, Math.min(255, 255 * rgb[c]));
      pixels[i + 3] = 255;
    }
  return pixels;
}
