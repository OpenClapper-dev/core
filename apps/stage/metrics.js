// Measure delivered frames, including browser scheduling time. Sampling is
// opt-in so an idle editor doesn't need a continuous requestAnimationFrame.
export function metrics(renderer, output) {
  const info = renderer.info;
  info.autoReset = false;
  let start, frames;
  function reset() {
    start = 0;
    frames = 0;
    output.textContent = "Sampling…";
  }
  return {
    reset,
    toggle(on) {
      output.hidden = !on;
      reset();
    },
    report(now, level, shadow, cached = 0) {
      if (output.hidden) return false;
      if (!start) start = now;
      else frames++;
      const elapsed = now - start;
      if (elapsed >= 500) {
        const { triangles, calls } = info.render;
        const mib = shadow
          ? (shadow.mapSize.x * shadow.mapSize.y * 4) / 1048576
          : 0;
        output.textContent = [
          level +
            "  ·  " +
            ((frames * 1000) / elapsed).toFixed(1) +
            " fps  ·  " +
            (elapsed / frames).toFixed(1) +
            " ms",
          triangles.toLocaleString("en-US") +
            " triangles  ·  " +
            calls +
            " calls",
          "~" + (cached + mib).toFixed(1) + " MiB textures",
        ].join("\n");
        start = now;
        frames = 0;
      }
      return true;
    },
  };
}
