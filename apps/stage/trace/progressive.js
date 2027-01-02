export function progressive(host, capture) {
  const $ = (id) => host.getRootNode().getElementById(id);
  const canvas = document.createElement("canvas");
  canvas.id = "resolved";
  canvas.hidden = true;
  host.append(canvas);
  const ctx = canvas.getContext("2d");
  const panel = $("renderPanel"),
    status = $("renderStatus"),
    button = $("renderStop");
  const progress = $("renderProgress");
  let timer,
    job,
    ready = false,
    enabled = false,
    compare = false,
    fraction = 0.5;
  function stop() {
    clearTimeout(timer);
    job?.terminate();
    job = null;
    button.textContent = "Restart";
  }
  function setWipe() {
    $("wipe").hidden = !compare;
    $("before").textContent = "Cinematic";
    $("after").textContent = "Progressive";
    host.style.setProperty(
      "--divider",
      (host.clientWidth - canvas.clientWidth) / 2 +
        canvas.clientWidth * fraction +
        "px",
    );
    canvas.style.clipPath = compare
      ? "inset(0 0 0 " + fraction * 100 + "%)"
      : "none";
  }
  function fallback() {
    stop();
    ready = false;
    canvas.hidden = true;
    $("still").disabled = false;
    $("still").textContent = "Export Cinematic PNG";
    status.textContent = "Path tracer unavailable · Cinematic preview";
  }
  function start() {
    try {
      if (!ctx || typeof Worker === "undefined") return fallback();
      const scene = capture();
      scene.bounces = +$("bounces").value;
      const width = +$("renderWidth").value,
        height = Math.round(width / scene.aspect);
      if (width * height > 16000000 || height > 8192)
        throw Error("Choose a smaller render width");
      const samples = +$("samples").value;
      canvas.width = width;
      canvas.height = height;
      const startTime = performance.now();
      const worker = new Worker(new URL("./worker.js", import.meta.url), {
        type: "module",
      });
      job = worker;
      worker.onerror = (e) => {
        if (job === worker) {
          console.warn(e.message);
          fallback();
        }
      };
      worker.onmessage = ({ data: { rgba, completed, pass, bytes } }) => {
        if (job !== worker) return;
        if (rgba) {
          ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
          canvas.hidden = false;
          setWipe();
        }
        const end = !!rgba;
        const done = pass + Number(end);
        progress.value = (pass + (completed ?? 1)) / samples;
        const seconds = (performance.now() - startTime) / 1000;
        status.textContent =
          width +
          " × " +
          height +
          " · " +
          done +
          "/" +
          samples +
          " spp · " +
          seconds.toFixed(1) +
          " s · ~" +
          (bytes / 1048576).toFixed(0) +
          " MiB";
        if (end) {
          ready = true;
          $("still").disabled = false;
          if (done === samples) stop();
        }
      };
      status.textContent = "Building ray tracing scene…";
      worker.postMessage({ width, height, samples, scene });
    } catch (error) {
      console.warn(error);
      fallback();
    }
  }
  function reset() {
    if (!enabled) return;
    stop();
    ready = false;
    canvas.hidden = true;
    progress.value = 0;
    $("still").disabled = true;
    $("still").textContent = "Export render PNG";
    status.textContent = "Cinematic preview · waiting for idle";
    button.textContent = "Stop";
    timer = setTimeout(start, 450);
  }
  function update(active, split) {
    if (!active && !enabled) return;
    enabled = active;
    compare = split;
    panel.hidden = !enabled;
    if (enabled) {
      reset();
      return;
    }
    stop();
    canvas.hidden = true;
    canvas.width = canvas.height = 1;
    ready = false;
    $("still").disabled = false;
    $("still").textContent = "Export frame PNG";
  }
  button.onclick = () => {
    if (button.textContent === "Restart") reset();
    else {
      stop();
      if (!ready) {
        canvas.hidden = true;
        $("still").disabled = false;
        $("still").textContent = "Export Cinematic PNG";
      }
      status.textContent = "Stopped · " + status.textContent;
    }
  };
  for (const id of ["samples", "renderWidth", "bounces"])
    $(id).onchange = reset;
  return {
    update,
    reset,
    divide(value) {
      fraction = value;
      if (enabled) setWipe();
    },
    get active() {
      return enabled;
    },
    frame() {
      return enabled && ready ? canvas : null;
    },
  };
}
