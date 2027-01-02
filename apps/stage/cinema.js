import { coneLimits } from "./practical.js";
import { maxVolumes } from "./haze.js";
import * as T from "three";

export const looks = {
  "Late sun": {
    elevation: 22,
    azimuth: 13,
    sun: 6,
    fill: 0.18,
    fixtures: 0.6,
    haze: 0.48,
    exposure: 0.4,
    day: "#ffe1a6",
    ambient: "#94bce9",
    sky: "#dfebf7",
  },
  Overcast: {
    elevation: 40,
    azimuth: -22,
    sun: 0.8,
    fill: 0.64,
    fixtures: 0.35,
    haze: 0.18,
    exposure: 0.5,
    day: "#d9e8ff",
    ambient: "#b9cbde",
    sky: "#d9e5ed",
  },
  "Work lights": {
    elevation: 18,
    azimuth: 0,
    sun: 0.15,
    fill: 0.07,
    fixtures: 1.55,
    haze: 0.18,
    exposure: 0.25,
    day: "#86aafd",
    ambient: "#7993d5",
    sky: "#384a64",
  },
  Moonlight: {
    elevation: 16,
    azimuth: -16,
    sun: 1.4,
    fill: 0.07,
    fixtures: 0.08,
    haze: 0.65,
    exposure: 0.1,
    day: "#78aaff",
    ambient: "#537cd8",
    sky: "#16294b",
  },
};

// Polar depth maps for the project's unshadowed point lights. Each column
// intersects the wall spans once. Rows represent vertical angles at that
// bearing. The shader then needs just one depth lookup per light.
const columns = 512,
  rows = 128,
  capacity = 12,
  range = 9;
export function lightDepths(items) {
  const data = new Uint8Array(columns * rows * capacity).fill(255);
  const spans = [];
  for (const o of items) {
    const door = o.detail === "door" && !o.rotation[0] && !o.rotation[2];
    if (!door && o.kind !== "wall") continue;
    const angle = (o.rotation[1] * Math.PI) / 180;
    const [x, y, z] = o.position;
    const dx = Math.cos(angle),
      dz = -Math.sin(angle);
    const length = door ? o.parts[0].size[0] * o.scale[0] : o.length;
    const height = door ? o.parts[0].size[1] * o.scale[1] : o.height;
    const offset = door ? 0 : -length / 2;
    spans.push({
      x: x + dx * offset,
      z: z + dz * offset,
      dx,
      dz,
      length,
      y,
      height,
      holes: o.openings ?? [],
    });
  }
  const slopes = Array.from({ length: rows }, (_, i) =>
    Math.tan(Math.PI * ((i + 0.5) / rows - 0.5)),
  );
  items
    .filter((o) => o.kind === "light")
    .forEach(({ position: [x, y, z] }, index) => {
      for (let u = 0; u < columns; u++) {
        const a = ((u + 0.5) / columns - 0.5) * Math.PI * 2;
        const dx = Math.cos(a),
          dz = Math.sin(a);
        for (const w of spans) {
          const cross = dz * w.dx - dx * w.dz;
          if (Math.abs(cross) < 1e-7) continue;
          const distance = ((w.z - z) * w.dx - (w.x - x) * w.dz) / cross;
          if (distance <= 0.001 || distance > range) continue;
          const along =
            (x + dx * distance - w.x) * w.dx + (z + dz * distance - w.z) * w.dz;
          if (along < 0 || along > w.length) continue;
          const opening = w.holes.find(
            (h) => along > h.offset && along < h.offset + h.width,
          );
          for (let v = 0; v < rows; v++) {
            const localY = y + slopes[v] * distance - w.y;
            if (localY < 0 || localY > w.height) continue;
            if (
              opening &&
              localY > opening.sill &&
              localY < opening.sill + opening.height
            )
              continue;
            const i = (index * rows + v) * columns + u;
            data[i] = Math.min(data[i], Math.round((distance / range) * 255));
          }
        }
      }
    });
  return data;
}
const lightChunk = T.ShaderChunk.lights_fragment_begin.replace(
  "getPointLightInfo( pointLight, geometryPosition, directLight );",
  `$&
 if(stageCinema && directLight.visible){
   vec3 stageRay=transpose(mat3(viewMatrix))*(geometryPosition-pointLight.position);
   vec4 panel=stagePanels[UNROLLED_LOOP_INDEX];
   if(panel.w>0.){
     float facing=dot(normalize(stageRay),panel.xyz);
     vec2 cone=stageCones[UNROLLED_LOOP_INDEX];
     if(panel.w==3.)directLight.color*=smoothstep(cone.x,cone.y,facing);
     else directLight.color*=panel.w>1.? .65*pow(max(0.,(facing+.22)/1.22),.7):pow(max(0.,facing),1.6);
   }
   float horizontal=max(length(stageRay.xz),.0001);
   vec2 stageUv=vec2(atan(stageRay.z,stageRay.x)/(2.*PI)+.5,
     (float(UNROLLED_LOOP_INDEX)+clamp(atan(stageRay.y,horizontal)/PI+.5,.004,.996))/${capacity}.);
   float depth=texture2D(stageDepths,stageUv).r*${range}.;
   directLight.color*=mix(1.,.02,smoothstep(depth+.025,depth+.09,horizontal));
 }`,
);
const shaderHeader = `
uniform vec2 stageCones[${capacity}];
uniform vec4 stagePanels[${capacity}];
uniform bool stageCinema;
uniform float stageMist;
uniform int stageBoxes;
uniform mat4 stageInverse[${maxVolumes}];
uniform vec2 stageDensity[${maxVolumes}];
float stageFogAt(vec3 world){
 if(stageBoxes==0)return 1.;
 float amount=0.;
 for(int j=0;j<${maxVolumes};j++){
   if(j>=stageBoxes)break;
   vec3 p=abs((stageInverse[j]*vec4(world,1.)).xyz);
   float insideBox=.5-max(p.x,max(p.y,p.z));
   amount=max(amount,stageDensity[j].x*smoothstep(0.,max(.00001,stageDensity[j].y),insideBox));
 }
 return amount;
}
uniform vec3 stageSun;
uniform mat4 stageShadow;
uniform sampler2D stageDepths;
`;
// March the view ray in the directional light's orthographic shadow map.
// Only samples directly illuminated through openings contribute to the shaft.
const hazeChunk = `
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 if(stageCinema && stageMist>0.0){
   vec3 eye=(stageShadow*vec4(cameraPosition,1.0)).xyz;
   vec3 delta=vDirectionalShadowCoord[0].xyz-eye;
   float distanceToSurface=length(vViewPosition);
   float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
   vec3 ray=-transpose(mat3(viewMatrix))*vViewPosition;
   float sum=0.,total=0.;
   for(int i=0;i<14;i++){
     float t=(float(i)+jitter)/14.;
     float density=stageFogAt(cameraPosition+t*ray);
     if(density<=0.)continue;
     total+=density;
     vec3 q=eye+delta*t;
     if(all(greaterThan(q,vec3(0.))) && all(lessThan(q,vec3(1.))))
       sum+=density*texture2DCompare(directionalShadowMap[0],q.xy,q.z);
   }
   float mist=stageMist*min(12.,distanceToSurface*total/14.);
   sum*=14./max(.0001,total);
   outgoingLight=outgoingLight*exp(-.03*mist)+mist*(vec3(.002,.003,.005)+stageSun*sum*.00077);
 }
#endif
#include <opaque_fragment>
`;
export function cinematicLighting(renderer, scene, sun, sky) {
  let dirty = true;
  const depths = new T.DataTexture(
    new Uint8Array(columns * rows * capacity),
    columns,
    rows * capacity,
    T.RedFormat,
  );
  depths.needsUpdate = true;
  const uniforms = {
    stageCones: {
      value: Array.from({ length: capacity }, () => new T.Vector2()),
    },
    stagePanels: {
      value: Array.from({ length: capacity }, () => new T.Vector4(0, 0, 0, 0)),
    },
    stageCinema: { value: false },
    stageSun: { value: new T.Color() },
    stageMist: { value: 0 },
    stageBoxes: { value: 0 },
    stageInverse: {
      value: Array.from({ length: maxVolumes }, () => new T.Matrix4()),
    },
    stageDensity: {
      value: Array.from({ length: maxVolumes }, () => new T.Vector2()),
    },
    stageShadow: { value: sun.shadow.matrix },
    stageDepths: { value: depths },
  };
  function patch(shader) {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader =
      shaderHeader +
      shader.fragmentShader
        .replace("#include <lights_fragment_begin>", lightChunk)
        .replace("#include <opaque_fragment>", hazeChunk);
  }
  function geometry() {
    dirty = true;
  }
  function apply(options, quality, camera, items, groups) {
    const cinema = !!options;
    uniforms.stageCinema.value = cinema;
    renderer.shadowMap.enabled = sun.castShadow = cinema || quality === "High";
    renderer.toneMapping = cinema ? T.ACESFilmicToneMapping : T.NoToneMapping;
    renderer.toneMappingExposure = cinema ? 2 ** options.exposure : 1;
    sun.shadow.radius = cinema ? 2 : 1;
    const daylight = camera?.daylight ?? 1;
    if (cinema) {
      if (dirty) {
        depths.image.data = lightDepths(items);
        depths.needsUpdate = true;
        dirty = false;
      }
      const a = (options.azimuth * Math.PI) / 180,
        h = (options.elevation * Math.PI) / 180;
      sun.position
        .set(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h))
        .multiplyScalar(19);
      sun.color.set(options.day);
      sun.intensity = options.sun;
      sky.color.set(options.ambient);
      sky.groundColor.set("#936c54");
      sky.intensity = options.fill;
      uniforms.stageSun.value.copy(sun.color).multiplyScalar(options.sun);
      uniforms.stageMist.value = options.haze;
      let count = 0;
      for (const g of groups) {
        const volume = g.userData.haze;
        if (!volume) continue;
        g.updateMatrixWorld();
        uniforms.stageInverse.value[count].copy(g.matrixWorld).invert();
        uniforms.stageDensity.value[count++].set(volume.density, volume.edge);
      }
      uniforms.stageBoxes.value = count;
      scene.background.set(options.sky);
    } else {
      sun.position.set(-5, 8, 3);
      sun.color.set("#fff0ce");
      sun.intensity = 1.45 * daylight;
      sky.color.set("#fff5ea");
      sky.groundColor.set("#edc7b5");
      sky.intensity = 1.36 * daylight;
      scene.background.set(
        camera?.daylight === undefined ? "#323b44" : "#bfd8de",
      );
    }
    let slot = 0;
    items.forEach((o, i) => {
      if (o.kind !== "light") return;
      const light = groups[i].children[1];
      light.color.set(o.color);
      light.decay = cinema && o.spill ? 1 : 2;
      light.intensity = o.power;
      const panel = uniforms.stagePanels.value[slot++];
      panel.w = 0;
      const state = groups[i].userData;
      if (o.fixture === "spot") {
        const n = groups[i].getWorldDirection(new T.Vector3());
        panel.set(n.x, n.y, n.z, 3);
        const limits = coneLimits(o.beam, o.softness);
        uniforms.stageCones.value[slot - 1].fromArray(limits);
        light.userData.panel = panel.toArray();
        light.userData.cone = limits;
      }
      if (state.face) {
        const normal = groups[i].getWorldDirection(new T.Vector3());
        panel.set(normal.x, normal.y, normal.z, o.diffuser ? 2 : 1);
        light.intensity *= cinema ? (state.level ?? 1) : 1;
        const output = light.intensity * (cinema ? options.fixtures : 1);
        state.face.material.color
          .copy(light.color)
          .multiplyScalar(output * (o.diffuser ? 0.85 : 1.35));
        state.halo.material.color.copy(light.color);
        state.halo.material.opacity = cinema ? Math.min(0.8, output * 0.17) : 0;
        light.userData.panel = panel.toArray();
      }
      if (!cinema) return;
      if (o.spill) {
        light.color.lerp(sun.color, 0.55);
        light.intensity *= options.fill * 1.35 + options.sun * 0.055;
      } else light.intensity *= options.fixtures;
    });
  }
  return {
    patch,
    geometry,
    apply,
    mib: () => depths.image.data.byteLength / 1048576,
  };
}

export const controls = [
  ["elevation", "Sun elevation", 3, 80, 1, "°"],
  ["azimuth", "Sun direction", -180, 180, 1, "°"],
  ["sun", "Sunlight", 0, 12, 0.1, ""],
  ["fill", "Sky fill", 0, 1.5, 0.01, ""],
  ["fixtures", "Practical lights", 0, 3, 0.01, "×"],
  ["haze", "Haze", 0, 1, 0.01, ""],
  ["exposure", "Exposure", -3, 3, 0.05, " EV"],
];
export function readLook(data = { preset: "Late sun" }) {
  if (typeof data?.preset !== "string" || !Object.hasOwn(looks, data.preset))
    throw Error("Unknown lighting preset");
  const look = { preset: data.preset, ...looks[data.preset] };
  for (const [key, , min, max] of controls) {
    if (data[key] === undefined) continue;
    if (!Number.isFinite(data[key]) || data[key] < min || data[key] > max)
      throw Error("Invalid lighting setting: " + key);
    look[key] = data[key];
  }
  return look;
}
