import { pointAt, snap, wall } from "./walls.js";

// A screen-space overlay keeps measurements legible at any zoom.
export function planTools(canvas, plan, add, invalidate) {
  const $ = (id) => canvas.getRootNode().getElementById(id);
  const overlay = $("drawing");
  let start,
    mouse,
    drawing = false,
    items = [];
  const scale = () =>
    (canvas.clientWidth * plan.zoom) / (plan.right - plan.left);
  function screen([x, z]) {
    return [
      canvas.clientWidth / 2 + (x - plan.position.x) * scale(),
      canvas.clientHeight / 2 + (z - plan.position.z) * scale(),
    ];
  }
  function cursor() {
    const [x, y] = mouse;
    const target = snap(
      items,
      [
        (x - canvas.clientWidth / 2) / scale() + plan.position.x,
        (y - canvas.clientHeight / 2) / scale() + plan.position.z,
      ],
      start,
      +$("snap").value,
      Math.min(0.15, 10 / scale()),
    );
    const length = +$("length").value;
    if (!start || !length || !$("length").validity.valid) return target;
    const distance = Math.hypot(target[0] - start[0], target[1] - start[1]);
    return distance < 0.001
      ? start
      : target.map((n, i) => start[i] + ((n - start[i]) * length) / distance);
  }
  function element(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    overlay.append(node);
    return node;
  }
  function line(a, b, stroke, width) {
    const [x1, y1] = screen(a),
      [x2, y2] = screen(b);
    element("line", { x1, y1, x2, y2, stroke, "stroke-width": width });
  }
  function label(a, b) {
    const [x, y] = screen(a),
      [u, v] = screen(b);
    element("text", {
      x: (x + u) / 2,
      y: (y + v) / 2 - 12,
      "text-anchor": "middle",
    }).textContent = Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(2) + " m";
  }
  function dot(point, first = false) {
    const [cx, cy] = screen(point);
    element("circle", {
      cx,
      cy,
      r: first ? 5 : 4,
      fill: first ? "#ffffff" : "#ffc587",
      stroke: "#18232e",
    });
  }
  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    mouse = [e.offsetX, e.offsetY];
    invalidate();
  });
  canvas.addEventListener("pointerleave", () => {
    mouse = null;
    if (drawing) invalidate();
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (!drawing || e.button !== 0) return;
    mouse = [e.offsetX, e.offsetY];
    const end = cursor();
    if (start) {
      if (!$("length").reportValidity()) return;
      const w = wall(start, end, +$("height").value, +$("thick").value);
      if (w.length < 0.2 || !add(w)) return;
      $("length").value = "";
    }
    start = end;
    invalidate();
  });
  return {
    reset() {
      start = mouse = null;
    },
    update(data, enabled) {
      items = data;
      if (!enabled) {
        start = mouse = null;
        $("length").value = "";
      }
      drawing = enabled;
      canvas.parentElement.classList.toggle("drawing", drawing);
    },
    paint(mode, selected) {
      overlay.replaceChildren();
      if (mode !== "Plan") return;
      items.forEach((w, i) => {
        if (w.label && !drawing) {
          const [x, y] = screen([w.position[0], w.position[2]]);
          element("text", { x, y, "text-anchor": "middle" }).textContent =
            w.label;
        }
        if (w.kind !== "wall") return;
        const a = pointAt(w, 0),
          b = pointAt(w, w.length);
        if (i === selected || drawing) {
          line(a, b, "#ffcb86", 2);
          dot(a, true);
          dot(b);
          label(a, b);
        }
        for (const p of w.openings) {
          line(
            pointAt(w, p.offset),
            pointAt(w, p.offset + p.width),
            p.type === "door" ? "#ffb358" : "#8de7ff",
            Math.max(5, w.thickness * scale()),
          );
        }
      });
      if (!drawing || !mouse) return;
      const end = cursor();
      if (start && Math.hypot(start[0] - end[0], start[1] - end[1]) > 0.001) {
        line(start, end, "#ffe0ab", Math.max(2, +$("thick").value * scale()));
        label(start, end);
      }
      dot(end);
    },
  };
}
