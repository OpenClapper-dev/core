import { readDocument } from "./model.js";

// A standalone scene carries one validated offline copy per linked file.
// Instance transforms and names belong to the host. Refresh is explicit.
export function placement(doc, name, id = crypto.randomUUID()) {
  const source = readDocument(doc, true).filter(
    (o) => o.kind === "wall" || o.kind === "prop",
  );
  if (!source.length) throw Error("Choose a Stage containing scenery.");
  const o = {
    kind: "instance",
    name: name.slice(0, 70),
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    sourceId: id,
    source,
  };
  if (doc.type === "object") {
    o.name = source[0].name;
    o.position = source[0].position;
    source[0] = { ...source[0], position: [0, 0, 0] };
  }
  return o;
}
export function refresh(items, id, doc) {
  const { source } = placement(doc, "Source", id);
  return items.map((o) => (o.sourceId === id ? { ...o, source } : o));
}
export function packScene(items, lighting) {
  const sources = new Map();
  const records = items.map((o) => {
    if (o.kind !== "instance") return o;
    const { source, ...record } = o;
    sources.set(o.sourceId, source);
    return record;
  });
  return {
    version: 1,
    type: "scene",
    items: records,
    lighting,
    ...(sources.size ? { sources: Object.fromEntries(sources) } : {}),
  };
}
