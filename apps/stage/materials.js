import * as T from "three";
import { tile, decals, finishFor } from "./surfaces.js";

// Project in metres in the owning object's coordinate system. Neighboring
// pieces share a continuous tile and moving the object keeps the texture fixed.
function project(shader, wear) {
  shader.uniforms.stageWear = wear;
  shader.vertexShader =
    "varying vec3 vSurface;\n" +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      `
 #include <begin_vertex>
 vSurface=(instanceMatrix*vec4(position,1.)).xyz;
 `,
    );
  shader.fragmentShader =
    "uniform float stageWear; varying vec3 vSurface;\n" +
    shader.fragmentShader
      .replace(
        "#include <map_fragment>",
        `
 vec3 n=abs(cross(dFdx(vSurface),dFdy(vSurface)));
 vec2 st=n.y>max(n.x,n.z)?vSurface.xz:(n.x>n.z?vSurface.zy:vSurface.xy);
 vec3 grain=texture2D(map,st*.48).rgb;
 vec3 cloud=texture2D(map,st*.139+vec2(.31,.67)).rgb;
 diffuseColor.rgb*=mix(vec3(1.),grain*(.77+.47*cloud),stageWear);
 `,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `
 float h=dot(grain,vec3(.21,.72,.07));
 normal=normalize(normal+vec3(-dFdx(h),-dFdy(h),0.)*.6*stageWear);
 `,
      );
}
export function materialLibrary(patch) {
  const wear = { value: 1 };
  const surfaces = new Map(),
    paint = new Map();
  const plane = new T.PlaneGeometry();
  let bytes = 0;
  function material(o) {
    const key = finishFor(o);
    if (!surfaces.has(key)) {
      const metal = key === "Steel";
      const mat = new T.MeshStandardMaterial({
        roughness: metal ? 0.67 : 0.94,
        metalness: metal ? 0.24 : 0,
      });
      if (key !== "Plain") {
        const size = 512;
        const map = new T.DataTexture(tile(key, size), size, size);
        map.wrapS = map.wrapT = T.RepeatWrapping;
        map.generateMipmaps = true;
        map.minFilter = T.LinearMipmapLinearFilter;
        map.magFilter = T.LinearFilter;
        map.needsUpdate = true;
        bytes += (size * size * 4 * 4) / 3;
        mat.map = map;
      }
      mat.onBeforeCompile = (shader) => {
        if (mat.map) project(shader, wear);
        patch(shader);
      };
      surfaces.set(key, mat);
    }
    return surfaces.get(key);
  }
  async function load(data) {
    const loader = new T.TextureLoader();
    const maps = await Promise.all(
      Object.keys(decals).map(async (key) => {
        if (typeof data[key] !== "string" || !data[key].startsWith("UklGR"))
          throw Error("Missing local texture " + key);
        const texture = await loader.loadAsync(
          "data:image/webp;base64," + data[key],
        );
        texture.colorSpace = T.SRGBColorSpace;
        return [key, texture];
      }),
    );
    for (const [key, map] of maps) {
      bytes += (map.image.width * map.image.height * 4 * 4) / 3;
      paint.set(
        key,
        new T.MeshStandardMaterial({
          map,
          roughness: 0.92,
          transparent: true,
          depthWrite: false,
          alphaTest: 0.02,
        }),
      );
      paint.get(key).onBeforeCompile = patch;
    }
  }
  function decal(key) {
    if (!paint.has(key)) return null;
    const [width, height, y] = decals[key];
    const mesh = new T.Mesh(plane, paint.get(key));
    mesh.scale.set(width, height, 1);
    mesh.position.set(0, y, 0.008);
    mesh.userData.level = "Textured";
    mesh.userData.photo = true;
    mesh.receiveShadow = true;
    return mesh;
  }
  return { material, load, decal, wear, mib: () => bytes / 1048576 };
}
