// Stage approximation of the MC's Sidus faulty_bulb controls. The device
// generates its own waveform. Seed each fixture independently for repeatable dips.
export function bulbLevel(o, seconds, index) {
  if (o.effect !== "faulty_bulb") return 1;
  const random = (k) => {
    const x = Math.sin(93.7 * index + k * 17.73) * 43758.5453;
    return x - Math.floor(x);
  };
  const period = o.frequency === 11 ? 2.4 : 5.4 - 0.39 * o.frequency;
  const t = seconds + random(1) * period;
  const cycle = Math.floor(t / period);
  const offset = random(cycle * 4 + 2) * (period - 1);
  if (o.frequency === 11 && random(cycle * 4 + 5) < 0.3) return 1;
  const speed = o.speed === 11 ? 1 + 9 * random(cycle * 4 + 3) : o.speed;
  const phase = ((t % period) - offset) / (0.26 - 0.016 * speed);
  if (phase < 0 || phase >= 3.3) return 1;
  if (phase < 1) return 0.08;
  if (phase < 1.6) return 0.76;
  if (phase < 2.6) return 0.16 + 0.22 * random(cycle * 4 + 4);
  return 0.68;
}

// The pivot is just in front of the emitter. Local +Z points into the set.
export function buildPanel(group, o, mesh) {
  const box = (color, size, at) => mesh(group, "box", color, size, at);
  box("#24262a", [0.093, 0.061, 0.017], [0, 0, -0.0215]);
  box("#111215", [0.089, 0.057, 0.002], [0, 0, -0.013]);
  box("#b44027", [0.004, 0.012, 0.008], [0.047, 0.012, -0.022]);
  box("#374353", [0.029, 0.014, 0.001], [0.019, 0.009, -0.0305]);
  for (const x of [-0.03, 0.03])
    box("#16171a", [0.019, 0.011, 0.001], [x, -0.016, -0.0305]);
  if (o.diffuser) box("#eeeae1", [0.097, 0.065, 0.016], [0, 0, -0.012]);
  const face = box(
    "#fff9eb",
    o.diffuser ? [0.095, 0.063, 0.002] : [0.084, 0.052, 0.002],
    [0, 0, o.diffuser ? -0.004 : -0.011],
  );
  return face;
}

export function coneLimits(beam, softness) {
  const angle = (beam * Math.PI) / 360;
  return [Math.cos(angle), Math.cos(angle * (1 - Math.max(0.001, softness)))];
}
export function coneGain([outer, inner], facing) {
  const t = Math.min(1, Math.max(0, (facing - outer) / (inner - outer)));
  return t * t * (3 - 2 * t);
}
export function aimAt(position, target) {
  const [x, y, z] = target.map((n, i) => n - position[i]);
  if (Math.hypot(x, y, z) < 0.001)
    throw Error("Light and target are in the same position");
  return [-Math.atan2(y, Math.hypot(x, z)), Math.atan2(x, z), 0].map(
    (v) => +((v * 180) / Math.PI).toFixed(2),
  );
}
