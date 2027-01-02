import { readDocument } from "./model.js";

// A local draft owns the framing only. The containing Stage supplies scenery
// and lighting on every review. There is deliberately no rendered image here.
export function readShots(list = []) {
  const seen = new Set();
  if (!Array.isArray(list) || list.length > 200)
    throw Error("A scene supports up to 200 shot drafts");
  return list.map((shot) => {
    if (
      !shot ||
      typeof shot.id !== "string" ||
      !shot.id ||
      shot.id.length > 80 ||
      seen.has(shot.id) ||
      typeof shot.name !== "string" ||
      !shot.name.trim() ||
      shot.name.length > 80 ||
      shot.camera?.kind !== "camera"
    )
      throw Error("Invalid shot draft");
    seen.add(shot.id);
    const [camera] = readDocument({
      version: 1,
      type: "object",
      item: shot.camera,
    });
    return { id: shot.id, name: shot.name, camera: structuredClone(camera) };
  });
}
export function shotFromCamera(camera, n) {
  return readShots([
    {
      id: crypto.randomUUID(),
      name: "Shot " + String(n).padStart(3, "0"),
      camera,
    },
  ])[0];
}
