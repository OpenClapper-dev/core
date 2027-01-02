import { Matrix4 } from "three";

function readMap(map) {
  const { width, height, data } = map.image;
  if (data) return { width, height, data };
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(map.image, 0, 0);
  return { width, height, data: ctx.getImageData(0, 0, width, height).data };
}

// Snapshot after the Cinematic pass, so visibility, physical dimensions,
// light multipliers and the active camera all match the preview.
export function snapshot(groups, shot, sun, sky, look, wear) {
  const shapes = {},
    batches = [],
    maps = [],
    lights = [];
  const textures = new Map();
  const identity = new Matrix4();
  for (const group of groups) {
    if (!group.visible) continue;
    for (const m of group.children) {
      if (!m.visible) continue;
      if (m.isPointLight) {
        lights.push({
          position: group.position.toArray(),
          color: m.color.clone().multiplyScalar(m.intensity).toArray(),
          decay: m.decay,
          panel: m.userData.panel,
          cone: m.userData.cone,
        });
        continue;
      }
      if (!m.isMesh) continue;
      const shape = m.userData.shape ?? "decal";
      shapes[shape] ??= {
        vertices: m.geometry.attributes.position.array,
        indices: m.geometry.index?.array,
      };
      const map = m.material.map;
      if (map && !textures.has(map)) {
        textures.set(map, maps.length);
        maps.push(readMap(map));
      }
      batches.push({
        shape,
        world: m.matrixWorld.elements,
        transforms: m.instanceMatrix?.array ?? identity.elements,
        colors:
          m.instanceColor?.array ??
          new Float32Array(m.material.color.toArray()),
        tex: textures.get(map) ?? -1,
        metal: m.material.metalness > 0.1,
        photo: !!m.userData.photo,
      });
    }
  }
  return {
    shapes,
    batches,
    maps,
    lights,
    wear,
    camera: shot.matrixWorld.elements,
    aspect: shot.aspect,
    tan: Math.tan((shot.fov * Math.PI) / 360),
    far: shot.far,
    direction: sun.position.clone().normalize().toArray(),
    sun: sun.color.clone().multiplyScalar(sun.intensity).toArray(),
    ambient: sky.color.clone().multiplyScalar(sky.intensity).toArray(),
    sky: sky.color.clone().set(look.sky).toArray(),
    haze: look.haze,
    volumes: groups
      .filter((g) => g.userData.haze)
      .map((g) => ({
        ...g.userData.haze,
        inverse: g.matrixWorld.clone().invert().toArray(),
      })),
    exposure: look.exposure,
  };
}
