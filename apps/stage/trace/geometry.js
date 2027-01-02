// Flatten the exact visible Stage triangles in the worker. BVH leaves store
// offsets into a triangle index so subdivision never copies vertex data.
import { Matrix4, Vector3 } from "three";

const stride = 10;
export function geometry({ shapes, batches }) {
  let count = 0;
  for (const b of batches) {
    const mesh = shapes[b.shape];
    count +=
      (((mesh.indices?.length ?? mesh.vertices.length / 3) / 3) *
        b.transforms.length) /
      16;
  }
  if (count > 750000)
    throw Error("Scene exceeds the 750k triangle preview limit");
  const triangles = new Float32Array(count * stride);
  const order = new Uint32Array(count);
  const bounds = new Float32Array(count * 6);
  const surfaces = [];
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    world = new Matrix4(),
    local = new Matrix4(),
    m = new Matrix4();
  let n = 0;
  for (const batch of batches) {
    const { indices, vertices } = shapes[batch.shape];
    world.fromArray(batch.world);
    const inverse = world.clone().invert().elements;
    const total = indices?.length ?? vertices.length / 3;
    for (let j = 0; j < batch.transforms.length / 16; j++) {
      local.fromArray(batch.transforms, j * 16);
      m.multiplyMatrices(world, local);
      const surface = surfaces.length;
      surfaces.push({
        inverse,
        tex: batch.tex,
        photo: batch.photo,
        metal: batch.metal,
        color: batch.colors.subarray(j * 3, j * 3 + 3),
      });
      for (let i = 0; i < total; i += 3) {
        a.fromArray(vertices, 3 * (indices?.[i] ?? i)).applyMatrix4(m);
        b.fromArray(vertices, 3 * (indices?.[i + 1] ?? i + 1)).applyMatrix4(m);
        c.fromArray(vertices, 3 * (indices?.[i + 2] ?? i + 2)).applyMatrix4(m);
        const t = n * stride,
          k = n * 6;
        bounds[k] = Math.min(a.x, b.x, c.x);
        bounds[k + 3] = Math.max(a.x, b.x, c.x);
        bounds[k + 1] = Math.min(a.y, b.y, c.y);
        bounds[k + 4] = Math.max(a.y, b.y, c.y);
        bounds[k + 2] = Math.min(a.z, b.z, c.z);
        bounds[k + 5] = Math.max(a.z, b.z, c.z);
        a.toArray(triangles, t);
        b.sub(a).toArray(triangles, t + 3);
        c.sub(a).toArray(triangles, t + 6);
        triangles[t + 9] = surface;
        order[n] = n;
        n++;
      }
    }
  }
  const nodes = [];
  function split(start, end, depth) {
    const slot = nodes.length;
    let x = Infinity,
      y = Infinity,
      z = Infinity,
      X = -Infinity,
      Y = -Infinity,
      Z = -Infinity;
    for (let j = start; j < end; j++) {
      const i = order[j] * 6;
      x = Math.min(x, bounds[i]);
      X = Math.max(X, bounds[i + 3]);
      y = Math.min(y, bounds[i + 1]);
      Y = Math.max(Y, bounds[i + 4]);
      z = Math.min(z, bounds[i + 2]);
      Z = Math.max(Z, bounds[i + 5]);
    }
    nodes.push(x, y, z, X, Y, Z, start, end);
    if (end - start <= 6 || depth >= 48) return;
    // Split on centroid spread so oversized floors do not dominate the axis.
    let axis = 0,
      pivot = 0,
      spread = -1;
    for (let a = 0; a < 3; a++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let j = start; j < end; j++) {
        const i = order[j] * 6 + a,
          c = bounds[i] + bounds[i + 3];
        lo = Math.min(lo, c);
        hi = Math.max(hi, c);
      }
      if (hi - lo > spread) {
        axis = a;
        pivot = (lo + hi) / 2;
        spread = hi - lo;
      }
    }
    let mid = start;
    for (let j = start; j < end; j++) {
      const id = order[j],
        i = id * 6 + axis;
      if (bounds[i] + bounds[i + 3] < pivot) {
        order[j] = order[mid];
        order[mid++] = id;
      }
    }
    if (mid === start || mid === end) mid = (start + end) >>> 1;
    nodes[slot + 6] = -axis - 1;
    split(start, mid, depth + 1);
    nodes[slot + 7] = nodes.length;
    split(mid, end, depth + 1);
  }
  split(0, count, 0);
  const tree = new Float32Array(nodes),
    stack = new Int32Array(64);
  const result = { index: -1, distance: 0 };
  // Two-sided Möller–Trumbore intersections. The result is reused, so
  // callers must consume a hit before issuing the next visibility query.
  function intersect(o, d, limit = 2000, shadow = false) {
    const ix = 1 / (d.x || 1e-20),
      iy = 1 / (d.y || 1e-20),
      iz = 1 / (d.z || 1e-20);
    let sp = 1;
    stack[0] = 0;
    result.index = -1;
    while (sp) {
      const node = stack[--sp];
      const ax = (tree[node] - o.x) * ix,
        bx = (tree[node + 3] - o.x) * ix;
      const ay = (tree[node + 1] - o.y) * iy,
        by = (tree[node + 4] - o.y) * iy;
      const az = (tree[node + 2] - o.z) * iz,
        bz = (tree[node + 5] - o.z) * iz;
      if (
        Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)) >
        Math.min(limit, Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz))
      )
        continue;
      const start = tree[node + 6],
        end = tree[node + 7];
      if (start < 0) {
        const dir = start === -1 ? ix : start === -2 ? iy : iz;
        stack[sp++] = dir > 0 ? end : node + 8;
        stack[sp++] = dir > 0 ? node + 8 : end;
        continue;
      }
      for (let j = start; j < end; j++) {
        const i = order[j] * stride;
        const ex = triangles[i + 3],
          ey = triangles[i + 4],
          ez = triangles[i + 5];
        const fx = triangles[i + 6],
          fy = triangles[i + 7],
          fz = triangles[i + 8];
        const px = d.y * fz - d.z * fy,
          py = d.z * fx - d.x * fz,
          pz = d.x * fy - d.y * fx;
        const det = ex * px + ey * py + ez * pz;
        if (Math.abs(det) < 1e-12) continue;
        const tx = o.x - triangles[i],
          ty = o.y - triangles[i + 1],
          tz = o.z - triangles[i + 2];
        const u = (tx * px + ty * py + tz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = ty * ez - tz * ey,
          qy = tz * ex - tx * ez,
          qz = tx * ey - ty * ex;
        const v = (d.x * qx + d.y * qy + d.z * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const distance = (fx * qx + fy * qy + fz * qz) / det;
        if (distance < 0.00015 || distance >= limit) continue;
        if (shadow && surfaces[triangles[i + 9]].photo) continue;
        result.index = i;
        result.distance = limit = distance;
        if (shadow) return result;
      }
    }
    return result.index < 0 ? null : result;
  }
  return {
    intersect,
    surfaces,
    triangles,
    bytes: triangles.byteLength + order.byteLength + tree.byteLength,
  };
}
