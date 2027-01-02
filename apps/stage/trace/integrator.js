import { coneGain } from "../practical.js";
import { hazeSampler } from "../haze.js";
import { Vector3, Matrix4 } from "three";
import { geometry } from "./geometry.js";

const pi = Math.PI;
const saturate = (x) => Math.min(1, Math.max(0, x));
const srgb = Float32Array.from({ length: 256 }, (_, i) =>
  i < 11 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
const encode = (x) =>
  255 * (x < 0.0031308 ? 12.92 * x : 1.055 * saturate(x) ** (1 / 2.4) - 0.055);
const fit = (x) =>
  (x * (x + 0.0245786) - 0.000090537) /
  (x * (0.983729 * x + 0.432951) + 0.238081);
// Same ACES color transforms and display exposure convention as Three.js.
export function display(pixels, i, r, g, b) {
  const a = fit(0.59719 * r + 0.35458 * g + 0.04823 * b);
  const c = fit(0.076 * r + 0.90834 * g + 0.01566 * b);
  const d = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  pixels[i] = encode(1.60475 * a - 0.53108 * c - 0.07367 * d);
  pixels[i + 1] = encode(-0.10208 * a + 1.10813 * c - 0.00605 * d);
  pixels[i + 2] = encode(-0.00327 * a - 0.07276 * c + 1.07602 * d);
  pixels[i + 3] = 255;
}
function texel(map, u, v) {
  return (
    (Math.floor((u - Math.floor(u)) * map.width) +
      map.width * Math.floor((v - Math.floor(v)) * map.height)) *
    4
  );
}

export function tracer(scene) {
  const { intersect, surfaces, triangles, bytes } = geometry(scene);
  const density = hazeSampler(scene.volumes);
  const vec = () => new Vector3();
  const origin = vec(),
    dir = vec(),
    normal = vec(),
    edge = vec(),
    local = vec(),
    axis = vec(),
    towards = vec(),
    sample = vec();
  const primary = vec();
  let surfaceId;
  const albedo = vec(),
    throughput = vec(),
    radiance = vec(),
    point = vec(),
    direct = vec(),
    specular = vec();
  const camera = new Matrix4().fromArray(scene.camera);
  const inv = new Matrix4();
  const sunlight = vec().fromArray(scene.sun),
    sunDir = vec().fromArray(scene.direction);
  const sky = vec().fromArray(scene.sky);
  const ambient = vec().fromArray(scene.ambient);
  const lights = scene.lights.map((l) => ({
    ...l,
    position: vec().fromArray(l.position),
    color: vec().fromArray(l.color),
  }));
  let seed = 1;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function sphere() {
    const z = 2 * random() - 1,
      a = 2 * pi * random(),
      r = Math.sqrt(1 - z * z);
    return sample.set(r * Math.cos(a), r * Math.sin(a), z);
  }
  function surface(s) {
    albedo.fromArray(s.color);
    if (s.tex < 0) return true;
    const map = scene.maps[s.tex];
    inv.fromArray(s.inverse);
    local.copy(point).applyMatrix4(inv);
    if (s.photo) {
      const idx = texel(map, local.x + 0.5, 0.5 - local.y);
      if (random() > map.data[idx + 3] / 255) return false;
      albedo.set(
        srgb[map.data[idx]],
        srgb[map.data[idx + 1]],
        srgb[map.data[idx + 2]],
      );
    } else {
      axis.copy(normal).transformDirection(inv);
      const x = Math.abs(axis.x),
        y = Math.abs(axis.y),
        z = Math.abs(axis.z);
      const u = x > Math.max(y, z) ? local.z : local.x,
        v = y > Math.max(x, z) ? local.z : local.y;
      const a = texel(map, u * 0.48, v * 0.48),
        b = texel(map, u * 0.139 + 0.31, v * 0.139 + 0.67);
      for (let k = 0; k < 3; k++) {
        const factor =
          (map.data[a + k] / 255) * (0.77 + (0.47 * map.data[b + k]) / 255);
        albedo.setComponent(k, s.color[k] * (1 + scene.wear * (factor - 1)));
      }
    }
    return true;
  }
  function illuminate(direction, color, distance, scale, metal) {
    const cosine = normal.dot(direction);
    if (
      cosine <= 0 ||
      scale < 0.0005 ||
      intersect(point, direction, distance, true)
    )
      return;
    direct.addScaledVector(color, (cosine * scale) / pi);
    const half = axis.subVectors(direction, dir).normalize();
    const power = metal ? 28 : 9;
    const lobe =
      (Math.max(0, half.dot(normal)) ** power * (power + 2)) / (8 * pi);
    specular.addScaledVector(
      color,
      lobe * scale * cosine * (metal ? 0.19 : 0.035),
    );
  }
  function trace(u, v, id) {
    seed = Math.imul(id + 1, 0x9e3779b1);
    random();
    dir
      .set((2 * u - 1) * scene.aspect * scene.tan, (1 - 2 * v) * scene.tan, -1)
      .transformDirection(camera);
    origin.setFromMatrixPosition(camera);
    radiance.setScalar(0);
    primary.setScalar(0);
    surfaceId = -1;
    throughput.setScalar(1);
    let skip = 0;
    for (let bounce = 0; bounce <= scene.bounces;) {
      const hit = intersect(origin, dir, bounce ? 2000 : scene.far);
      if (!hit) {
        radiance.addScaledVector(
          axis.copy(throughput).multiply(bounce ? ambient : sky),
          bounce ? 0.6 : 1,
        );
        break;
      }
      const i = hit.index,
        distance = hit.distance;
      point.copy(origin).addScaledVector(dir, distance);
      normal
        .fromArray(triangles, i + 3)
        .cross(edge.fromArray(triangles, i + 6))
        .normalize();
      const s = surfaces[triangles[i + 9]];
      if ((!surface(s) || (s.photo && normal.dot(dir) > 0)) && skip++ < 6) {
        origin.copy(point).addScaledVector(dir, 0.0003);
        continue;
      }
      if (normal.dot(dir) > 0) normal.negate();
      point.addScaledVector(normal, 0.00045);
      if (!bounce && scene.haze > 0) {
        const mid = axis.copy(origin).addScaledVector(dir, random() * distance);
        const mist = scene.haze * Math.min(distance, 12) * density(mid);
        if (mist && !intersect(mid, sunDir, 2000, true))
          radiance.addScaledVector(sunlight, mist * 0.0108);
        radiance.addScaledVector(axis.set(0.002, 0.003, 0.005), mist);
        throughput.multiplyScalar(Math.exp(-0.03 * mist));
      }
      direct.copy(ambient).multiplyScalar((0.35 + 0.14 * normal.y) / pi);
      specular.setScalar(0);
      if (sunlight.lengthSq() > 0)
        illuminate(
          towards.copy(sunDir).addScaledVector(sphere(), 0.012).normalize(),
          sunlight,
          2000,
          1,
          s.metal,
        );
      for (const light of lights) {
        towards.subVectors(light.position, point);
        if (towards.lengthSq() > 81 || normal.dot(towards) < -0.15) continue;
        towards.addScaledVector(sphere(), light.decay === 1 ? 0.18 : 0.075);
        const dist = towards.length();
        if (dist < 0.001) continue;
        let scale =
          Math.max(0, 1 - (dist / 9) ** 4) ** 2 /
          Math.max(0.038, dist ** light.decay);
        towards.multiplyScalar(1 / dist);
        if (light.panel) {
          const [x, y, z, type] = light.panel;
          const facing = -towards.dot(axis.set(x, y, z));
          scale *=
            type === 3
              ? coneGain(light.cone, facing)
              : type === 2
                ? 0.65 * Math.max(0, (facing + 0.22) / 1.22) ** 0.7
                : Math.max(0, facing) ** 1.6;
        }
        illuminate(towards, light.color, dist, scale, s.metal);
      }
      direct.multiply(albedo).add(specular).multiply(throughput);
      radiance.add(
        axis.set(
          Math.min(6, direct.x),
          Math.min(6, direct.y),
          Math.min(6, direct.z),
        ),
      );
      if (!bounce) {
        primary.copy(radiance);
        surfaceId = triangles[i + 9];
      }
      if (bounce++ === scene.bounces) break;
      origin.copy(point);
      // Sample a mixture of a rough reflection and a cosine-weighted diffuse lobe.
      if (random() < (s.metal ? 0.24 : 0.04)) {
        dir
          .reflect(normal)
          .addScaledVector(sphere(), s.metal ? 0.22 : 0.6)
          .normalize();
        if (dir.dot(normal) <= 0) break;
        throughput.multiplyScalar(0.72);
      } else {
        dir.copy(normal).add(sphere()).normalize();
        throughput.multiply(albedo);
      }
    }
    return radiance;
  }
  return {
    trace,
    primary,
    get surfaceId() {
      return surfaceId;
    },
    bytes: bytes + scene.maps.reduce((n, m) => n + m.data.byteLength, 0),
  };
}
