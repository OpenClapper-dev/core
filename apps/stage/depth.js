import * as T from "three";
import { focusModel } from "./optics.js";

// One linear scene pass, followed by a bounded circle-of-confusion gather.
// Never let a foreground silhouette pull a distant in-focus pixel into its blur.
export function depthPreview(renderer) {
  const target = new T.WebGLRenderTarget(1, 1, {
    type: renderer.extensions.has("EXT_color_buffer_float")
      ? T.HalfFloatType
      : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1),
  });
  const uniforms = {
    image: { value: target.texture },
    depthMap: { value: target.depthTexture },
    size: { value: new T.Vector2() },
    clip: { value: new T.Vector2() },
    focus: { value: 1 },
    blur: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 coord;
 void main(){coord=uv; gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `varying vec2 coord;
 uniform sampler2D image, depthMap;
 uniform vec2 size,clip;
 uniform float focus,blur;
 float distanceAt(vec2 uv){
 float z=texture2D(depthMap,uv).r;
 return clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
 }
 void main(){
 float z=distanceAt(coord);
 float radius=min(18.,.5*size.y*blur*abs(1.-focus/z));
 vec3 base=texture2D(image,coord).rgb;
 vec3 sum=base;
 float count=1.;
 if(radius>.45){
 vec2 d=vec2(1.,0.);
 for(int i=0;i<32;i++){
 d=mat2(-.73737,.67549,-.67549,-.73737)*d;
 vec2 uv=coord+d*radius*sqrt((float(i)+.5)/32.)/size;
 float tap=distanceAt(uv);
 float weight=1.-smoothstep(.04,.18,abs(tap-z)/z);
 sum+=texture2D(image,uv).rgb*weight;
 count+=weight;
 }
 }
 gl_FragColor=vec4(mix(base,sum/count,smoothstep(.45,1.3,radius)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const camera = new T.Camera();
  return (scene, shot, cam, w, h) => {
    const scale = renderer.getPixelRatio();
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale));
    target.setSize(width, height);
    uniforms.size.value.set(width, height);
    uniforms.clip.value.set(shot.near, shot.far);
    uniforms.focus.value = cam.focus;
    uniforms.blur.value = focusModel(cam).blur;
    renderer.setRenderTarget(target);
    try {
      renderer.clear();
      renderer.render(scene, shot);
    } finally {
      renderer.setRenderTarget(null);
    }
    renderer.render(quad, camera);
  };
}
