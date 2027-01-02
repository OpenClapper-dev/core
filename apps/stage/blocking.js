import { Euler, Vector3 } from "three";
export const poses = ["Standing", "Sitting", "Walking", "Lying"];
export const actorDefaults = {
  pose: "Standing",
  height: 1.75,
  shirt: "#aa5142",
  trousers: "#2e3948",
  skin: "#ba8668",
  gaze: 0,
  marks: [],
};
const rad = Math.PI / 180;
const rotation = (angles) => new Euler(...angles.map((n) => n * rad), "YXZ");

// Articulate in the sagittal plane, then rotate the whole rig onto its back
// for the lying pose. Heights are standing stature, including the head.
export function mannequin(actor) {
  const { pose, shirt, trousers, skin, gaze, height } = actor;
  const sit = pose === "Sitting",
    walk = pose === "Walking",
    lying = pose === "Lying";
  const hip = sit ? 0.53 : walk ? 0.87 : 0.93;
  const k = height / 1.75;
  const parts = [];
  function place(x, y, z) {
    return new Vector3(
      ...(lying ? [x, z + 0.14, 0.875 - y] : [x, y, z]),
    ).multiplyScalar(k);
  }
  function add(shape, color, x, y, z, w, h, d = w, angle = 0, yaw = 0) {
    const p = {
      shape,
      color,
      position: place(x, y, z).toArray(),
      size: [w * k, h * k, d * k],
      rotation: [angle - (lying ? 90 : 0), yaw, 0],
    };
    parts.push(p);
  }
  const ball = (...args) => add("sphere", ...args);
  const dark = "#23252a";
  function segment(color, x, y, z, Y, Z, size) {
    add(
      "cylinder",
      color,
      x,
      (y + Y) / 2,
      (z + Z) / 2,
      size,
      Math.hypot(y - Y, z - Z),
      size,
      Math.atan2(z - Z, y - Y) / rad,
    );
  }
  ball(trousers, 0, hip, 0, 0.35, 0.21, 0.23);
  ball(shirt, 0, hip + 0.23, 0, 0.38, 0.59, 0.24);
  ball(shirt, 0, hip + 0.405, 0, 0.45, 0.245, 0.245);
  add("cylinder", skin, 0, hip + 0.55, 0, 0.115, 0.14);
  const head = hip + 0.691;
  ball(skin, 0, head, 0, 0.194, 0.258, 0.218);
  ball(dark, 0, head + 0.072, -0.018, 0.203, 0.114, 0.211);
  const yaw = gaze * rad;
  add(
    "sphere",
    skin,
    0.11 * Math.sin(yaw),
    head - 0.014,
    0.11 * Math.cos(yaw),
    0.035,
    0.051,
    0.041,
  );
  for (const side of [-1, 1]) {
    const x = side * 0.095;
    const kneeY = sit ? 0.51 : walk ? 0.47 : 0.5,
      kneeZ = sit ? 0.425 : walk ? 0.15 * side + 0.025 : 0;
    const ankleZ = sit ? 0.43 : walk ? 0.295 * side : 0;
    segment(trousers, x, hip, 0, kneeY, kneeZ, 0.156);
    ball(trousers, x, kneeY, kneeZ, 0.151, 0.156);
    segment(trousers, x, kneeY, kneeZ, 0.085, ankleZ, 0.117);
    ball(dark, x, 0.057, ankleZ + 0.055, 0.134, 0.114, 0.259);
    const arm = side * 0.226,
      elbowZ = walk ? -0.11 * side : -0.02,
      handZ = sit ? 0.247 : walk ? -0.235 * side + 0.045 : 0.04;
    ball(shirt, arm, hip + 0.404, 0, 0.128, 0.145);
    segment(shirt, arm, hip + 0.404, 0, hip + 0.11, elbowZ, 0.114);
    ball(shirt, arm, hip + 0.11, elbowZ, 0.111, 0.111);
    segment(
      skin,
      arm,
      hip + 0.11,
      elbowZ,
      hip + (sit ? 0.06 : -0.14),
      handZ,
      0.086,
    );
    ball(
      skin,
      arm,
      hip + (sit ? 0.06 : -0.19),
      handZ,
      0.086,
      0.146,
      0.086,
      sit ? 90 : 0,
    );
    ball(
      dark,
      0.099 * Math.sin(yaw) + side * 0.037 * Math.cos(yaw),
      head + 0.012,
      0.099 * Math.cos(yaw) - side * 0.037 * Math.sin(yaw),
      0.012,
      0.012,
    );
  }
  const eye = place(0.106 * Math.sin(yaw), head + 0.012, 0.106 * Math.cos(yaw));
  const direction = lying
    ? new Vector3(Math.sin(yaw), Math.cos(yaw), 0)
    : new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  return { parts, eye, direction };
}
export function eyesOf(o) {
  const { eye, direction } = mannequin(o.actor);
  const turn = rotation(o.rotation);
  return {
    eye: eye.applyEuler(turn).add(new Vector3(...o.position)),
    direction: direction.applyEuler(turn),
  };
}
export function eyeDistance(o, cam) {
  const { eye } = eyesOf(o);
  return eye
    .sub(new Vector3(...cam.position))
    .dot(new Vector3(0, 0, -1).applyEuler(rotation(cam.rotation)));
}
