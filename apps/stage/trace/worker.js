import { tracer, display } from "./integrator.js";
self.onmessage = ({ data }) => {
  const { width, height, samples, scene } = data;
  const engine = tracer(scene);
  const pixels = width * height;
  const sums = new Float32Array(pixels * 3);
  const indirect = new Float32Array(scene.bounces ? pixels * 3 : 0);
  const surfaces = new Int32Array(scene.bounces ? pixels : 0);
  const bytes =
    sums.byteLength +
    engine.bytes +
    pixels * 8 +
    indirect.byteLength +
    surfaces.byteLength;
  const rows = Math.max(1, Math.floor(8192 / width));
  const exposure = 2 ** scene.exposure / 0.6;
  for (let pass = 0; pass < samples; pass++) {
    const gain = exposure / (pass + 1);
    const dx = pass ? (pass * 0.754877666) % 1 : 0.5;
    const dy = pass ? (pass * 0.569840296) % 1 : 0.5;
    for (let i = 0; i < pixels; i++) {
      const k = 3 * i;
      const c = engine.trace(
        ((i % width) + dx) / width,
        (Math.floor(i / width) + dy) / height,
        i + pass * pixels,
      );
      const base = scene.bounces && engine.surfaceId >= 0 ? engine.primary : c;
      sums[k] += base.x;
      sums[k + 1] += base.y;
      sums[k + 2] += base.z;
      if (scene.bounces) {
        if (!pass) surfaces[i] = engine.surfaceId;
        indirect[k] += c.x - base.x;
        indirect[k + 1] += c.y - base.y;
        indirect[k + 2] += c.z - base.z;
      }
      if ((i + 1) % (width * rows) === 0 && i + 1 < pixels)
        self.postMessage({ pass, bytes, completed: (i + 1) / pixels });
    }
    // Filter only bounced light within the same object. Preserve fine direct
    // details and progressively remove smoothing as the sample count rises.
    const radius = pass < 8 ? 2 : pass < 32 ? 1 : 0;
    const rgba = new Uint8ClampedArray(pixels * 4);
    for (let i = 0; i < pixels; i++) {
      const k = i * 3;
      let r = 0,
        g = 0,
        b = 0,
        n = 0;
      if (scene.bounces && surfaces[i] >= 0) {
        const x = i % width,
          y = Math.floor(i / width);
        for (
          let v = Math.max(0, y - radius);
          v <= Math.min(height - 1, y + radius);
          v++
        ) {
          for (
            let u = Math.max(0, x - radius);
            u <= Math.min(width - 1, x + radius);
            u++
          ) {
            const j = v * width + u;
            if (surfaces[i] !== surfaces[j]) continue;
            const w = j === i ? 2 : 1;
            r += w * indirect[j * 3];
            g += w * indirect[j * 3 + 1];
            b += w * indirect[j * 3 + 2];
            n += w;
          }
        }
      }
      display(
        rgba,
        i * 4,
        (sums[k] + r / (n || 1)) * gain,
        (sums[k + 1] + g / (n || 1)) * gain,
        (sums[k + 2] + b / (n || 1)) * gain,
      );
    }
    self.postMessage({ rgba, pass, bytes }, [rgba.buffer]);
  }
};
