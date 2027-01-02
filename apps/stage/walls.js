// Plan coordinates are [x,z]. Wall local X runs from the first click to the second.
export function wall([x, z], [u, v], height = 3, thickness = 0.15) {
  return {
    kind: "wall",
    name: "Wall",
    position: [(x + u) / 2, 0, (z + v) / 2],
    rotation: [0, (-Math.atan2(v - z, u - x) * 180) / Math.PI, 0],
    scale: [1, 1, 1],
    length: +Math.hypot(u - x, v - z).toFixed(9),
    height,
    thickness,
    color: "#477579",
    openings: [],
  };
}
export function pointAt(w, offset) {
  const a = (w.rotation[1] * Math.PI) / 180;
  return [
    w.position[0] + Math.cos(a) * (offset - w.length / 2),
    w.position[2] - Math.sin(a) * (offset - w.length / 2),
  ];
}
export function snap(items, point, start, step, tolerance) {
  let target = point.map((n) => Math.round(n / step) * step);
  let nearest = tolerance;
  for (const w of items)
    if (w.kind === "wall") {
      for (const end of [pointAt(w, 0), pointAt(w, w.length)]) {
        const d = Math.hypot(end[0] - point[0], end[1] - point[1]);
        if (d < nearest) {
          nearest = d;
          target = end;
        }
      }
    }
  if (start && nearest === tolerance)
    target = target.map((n, i) =>
      Math.abs(n - start[i]) < tolerance ? start[i] : n,
    );
  return target;
}
export function readWall(item, o) {
  const valid = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
  const { length, height, thickness, color } = o;
  if (
    !valid(length, 0.2, 200) ||
    !valid(height, 0.3, 30) ||
    !valid(thickness, 0.03, 1) ||
    typeof color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(color) ||
    !Array.isArray(o.openings) ||
    o.openings.length > 30 ||
    item.scale.some((n) => n !== 1) ||
    item.rotation[0] !== 0 ||
    item.rotation[2] !== 0
  )
    throw Error(
      "Use a wall length of 0.2–200 m, height of 0.3–30 m and thickness of 0.03–1 m.",
    );
  const openings = o.openings.map((p) => {
    if (
      !["door", "window"].includes(p?.type) ||
      !valid(p.width, 0.1, length) ||
      !valid(p.height, 0.1, height) ||
      !valid(p.sill, 0, height - p.height + 1e-8) ||
      !valid(p.offset, 0, length - p.width + 1e-8) ||
      (p.type === "door" && p.sill !== 0)
    )
      throw Error("The opening must fit inside the wall.");
    const { type, width, height: h, sill, offset } = p;
    return { type, width, height: h, sill, offset };
  });
  const sorted = openings.toSorted((a, b) => a.offset - b.offset);
  for (let i = 1; i < sorted.length; i++)
    if (sorted[i].offset < sorted[i - 1].offset + sorted[i - 1].width - 1e-8)
      throw Error("Openings cannot overlap.");
  return { ...item, length, height, thickness, color, openings };
}
export function openingFor(w, type) {
  const door = type === "door",
    width = door ? 0.9 : 1.4;
  let start = 0;
  for (const p of [
    ...w.openings.toSorted((a, b) => a.offset - b.offset),
    { offset: w.length },
  ]) {
    if (p.offset - start >= width)
      return {
        type,
        width,
        height: door ? 2.1 : 1.2,
        sill: door ? 0 : 0.9,
        offset: +((start + p.offset - width) / 2).toFixed(6),
      };
    start = p.offset + p.width;
  }
  throw Error(
    "No gap wide enough. Move or narrow an existing opening or lengthen the wall.",
  );
}
// Build solid spans around the openings. The extra half thickness closes corners.
export function wallParts(w) {
  const parts = [];
  function span(x, y, width, height, color = w.color, depth = w.thickness) {
    if (width > 1e-7 && height > 1e-7)
      parts.push({
        shape: "box",
        position: [x + width / 2 - w.length / 2, y + height / 2, 0],
        size: [width, height, depth],
        color,
      });
  }
  let start = -w.thickness / 2;
  for (const p of w.openings.toSorted((a, b) => a.offset - b.offset)) {
    span(start, 0, p.offset - start, w.height);
    span(p.offset, 0, p.width, p.sill);
    const top = p.sill + p.height;
    span(p.offset, top, p.width, w.height - top);
    if (p.type === "window")
      span(
        p.offset,
        p.sill - 0.025,
        p.width,
        0.025,
        "#b68458",
        w.thickness + 0.08,
      );
    start = p.offset + p.width;
  }
  span(start, 0, w.length + w.thickness / 2 - start, w.height);
  return parts;
}
