import { Matrix4, Vector3 } from "three";
export const maxVolumes = 6;

// Local unit boxes make the same placement work with any yaw, pitch or scale.
export function hazeSampler(volumes = []) {
  if (!volumes.length) return () => 1;
  const boxes = volumes.map((v) => ({
    ...v,
    inverse: new Matrix4().fromArray(v.inverse),
  }));
  const p = new Vector3();
  return (point) => {
    let amount = 0;
    for (const { inverse, density, edge } of boxes) {
      p.copy(point).applyMatrix4(inverse);
      const inside =
        0.5 - Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
      const f = Math.min(1, Math.max(0, inside / Math.max(0.00001, edge)));
      amount = Math.max(amount, density * f * f * (3 - 2 * f));
    }
    return amount;
  };
}
