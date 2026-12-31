// The graph's geometry, worked out from the catalogue alone, so nothing is measured on screen: which nodes there are,
// how tall each is, where "Arrange" puts them (layers from left to right along the references, each ordered by what
// it is linked to), and how an edge runs around the nodes in its way. Hand-written on purpose: no layout library.
import { ANY, byOrder, isOn, TYPES, type Def } from "./catalogue";

export type Look = "compact" | "typed" | "sections";
export const HEAD = 36, ROW = 26, SEC = 20, FOOT = 22, GAP_X = 150, GAP_Y = 28;
const WIDTH: Record<Look, number> = { compact: 200, typed: 304, sections: 200 }, W_EMPTY = 164, GAP_BARE = 12;
/** Types without properties stand closer to one another: nothing has to pass between them. */
const gapAfter = (a: NodeAt, b: NodeAt | undefined) => (!b ? 0 : a.rows.length || b.rows.length || a.more || b.more ? GAP_Y : GAP_BARE);

export interface Pt { x: number; y: number }
export interface RowAt { def: Def; hidden: boolean; /** Its middle, from the node's top. */ y: number; index: number }
export interface NodeAt { type: string; x: number; y: number; w: number; h: number; rows: RowAt[]; heads: { text: string; y: number }[]; /** Rows a folded node leaves out. */ more: number; folded: boolean }

export interface Shown { look: Look; folded: ReadonlySet<string>; /** Only this section's properties. */ section: string | null; /** Also the types no property is on. */ empties: boolean; /** A reference to any type points at a node "Any file". */ anyNode: boolean }

/** The nodes of a catalogue, without their places: a file type that carries a property or is referred to, in the catalogue's order of types. */
export function nodesOf(defs: readonly Def[], s: Shown): NodeAt[] {
  const shown = byOrder(defs).filter((d) => s.section === null || (d.def.section ?? "") === s.section);
  const referred = new Set(shown.filter((d) => d.def.field === "reference").flatMap((d) => (d.def.targets?.length ? d.def.targets : s.anyNode ? [ANY] : [])));
  const out: NodeAt[] = [];
  for (const type of [...TYPES, ANY]) {
    const all = shown.filter((d) => isOn(d, type));
    if (!all.length && !referred.has(type) && !(s.empties && type !== ANY)) continue;
    const folded = s.folded.has(type), kept = folded ? all.filter((d) => d.def.field === "reference") : all;
    const rows: RowAt[] = [], heads: NodeAt["heads"] = [];
    let y = HEAD, last: string | null = null;
    // With headings the rows stand by section, the ones without last, as the list has them.
    const ordered = s.look === "sections" ? [...kept].sort((a, b) => Number(!a.def.section) - Number(!b.def.section) || (a.def.section ?? "").localeCompare(b.def.section ?? "") || a.def.order - b.def.order) : kept;
    for (const def of ordered) {
      const sec = def.def.section ?? "No section";
      if (s.look === "sections" && sec !== last) { heads.push({ text: sec, y: y + SEC / 2 }); y += SEC; last = sec; }
      rows.push({ def, hidden: !!def.def.attached.find((a) => a.type === type)?.hidden, y: y + ROW / 2, index: rows.length });
      y += ROW;
    }
    const more = all.length - kept.length;
    out.push({ type, x: 0, y: 0, w: all.length ? WIDTH[s.look] : W_EMPTY, h: y + (more ? FOOT : 0) + (rows.length || more ? 4 : 0), rows, heads, more, folded });
  }
  return out;
}

export interface Link { key: string; kind: "ref" | "dep" | "made"; def: Def; from: string; /** The target type; for the lighter kinds the type that carries the other property. */ to: string; /** The other property of a lighter edge. */ other?: Def }

/** Every edge of the nodes: a reference from each type that carries it to each type it refers to, and the two lighter kinds between properties. */
export function linksOf(nodes: readonly NodeAt[], defs: readonly Def[]): Link[] {
  const has = new Set(nodes.map((n) => n.type)), out: Link[] = [];
  const rowOf = (type: string, id: string) => nodes.find((n) => n.type === type)?.rows.find((r) => r.def.id === id);
  const carrier = (id: string, near: string) => (rowOf(near, id) ? near : nodes.find((n) => n.rows.some((r) => r.def.id === id))?.type);
  for (const n of nodes) for (const { def } of n.rows) {
    const d = def.def;
    if (d.field === "reference") for (const to of d.targets?.length ? d.targets : [ANY]) if (has.has(to) || to === ANY) out.push({ key: `ref:${def.id}:${n.type}:${to}`, kind: "ref", def, from: n.type, to });
    const light = (kind: "dep" | "made", id: string, at = n.type) => {
      const to = carrier(id, at), other = defs.find((x) => x.id === id);
      if (to && other && !out.some((l) => l.key === `${kind}:${def.id}:${n.type}:${id}`)) out.push({ key: `${kind}:${def.id}:${n.type}:${id}`, kind, def, from: n.type, to, other });
    };
    if (d.dependsOn) light("dep", d.dependsOn.property);
    for (const part of d.pattern ?? []) {
      if (typeof part === "string" || !("property" in part)) continue;
      light("made", part.property);
      // A part read from the file a reference names: that file's property, on the type the reference refers to.
      const through = defs.find((x) => x.id === part.property)?.def.targets?.[0];
      if (part.of && through) light("made", part.of, through);
    }
  }
  return out;
}

/** Puts the nodes in layers from left to right, a reference always pointing right where the catalogue has no circle, and stacks each layer around the middle. */
export function arrange(nodes: NodeAt[], links: readonly Link[]): void {
  const refs = links.filter((l) => l.kind === "ref" && l.from !== l.to && nodes.some((n) => n.type === l.to));
  const of = new Map(nodes.map((n) => [n.type, n])), rank = new Map(nodes.map((n) => [n.type, 0]));
  // An edge that leads back to a node on the way to it would make a circle: it is left out of the layering.
  const back = new Set<string>(), state = new Map<string, 1 | 2>();
  const walk = (t: string) => { state.set(t, 1); for (const l of refs) if (l.from === t) { if (state.get(l.to) === 1) back.add(l.key); else if (!state.has(l.to)) walk(l.to); } state.set(t, 2); };
  for (const n of nodes) if (!state.has(n.type)) walk(n.type);
  const fwd = refs.filter((l) => !back.has(l.key));
  for (let i = 0; i < nodes.length; i++) for (const l of fwd) rank.set(l.to, Math.max(rank.get(l.to)!, rank.get(l.from)! + 1));
  // A type nothing refers to stands just before the first one it refers to, not at the far left.
  for (const n of nodes) { const outs = fwd.filter((l) => l.from === n.type); if (outs.length && !fwd.some((l) => l.to === n.type)) rank.set(n.type, Math.min(...outs.map((l) => rank.get(l.to)!)) - 1); }
  const least = Math.min(0, ...rank.values());
  for (const [t, r] of rank) rank.set(t, r - least);
  const linked = new Set(fwd.flatMap((l) => [l.from, l.to]));
  const layers: NodeAt[][] = [];
  for (const n of nodes) if (linked.has(n.type)) (layers[rank.get(n.type)!] ??= []).push(n);
  for (let i = 0; i < layers.length; i++) layers[i] ??= [];
  const stack = (layer: NodeAt[], x: number) => { let y = -layer.reduce((s, n, i) => s + n.h + gapAfter(n, layer[i + 1]), 0) / 2; layer.forEach((n, i) => { n.x = x; n.y = y; y += n.h + gapAfter(n, layer[i + 1]); }); };
  // Types with no reference at all go under the shortest layers, so they widen nothing.
  const heightOf = (layer: NodeAt[]) => layer.reduce((s, n) => s + n.h + GAP_Y, 0);
  for (const n of nodes) if (!linked.has(n.type)) { if (!layers.length) layers.push([]); layers.reduce((a, b) => (heightOf(b) < heightOf(a) ? b : a)).push(n); }
  let x = 0;
  const xs = layers.map((layer) => { const at = x; x += Math.max(0, ...layer.map((n) => n.w)) + GAP_X; return at; });
  layers.forEach((layer, i) => stack(layer, xs[i]));
  const rowY = (l: Link) => { const n = of.get(l.from)!; return n.y + (n.rows.find((r) => r.def.id === l.def.id)?.y ?? HEAD / 2); };
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  // Each layer in the order of what leads to it (the rows the edges leave from), then of what it leads to: few edges cross.
  for (let pass = 0; pass < 3; pass++) layers.forEach((layer, i) => {
    const key = new Map(layer.map((n, at) => {
      const ins = mean(fwd.filter((l) => l.to === n.type).map(rowY)), outs = mean(fwd.filter((l) => l.from === n.type).map((l) => of.get(l.to)!.y + HEAD / 2));
      return [n.type, [linked.has(n.type) ? 0 : 1, ins ?? (pass ? outs : null) ?? at * 1e-3] as const];
    }));
    layer.sort((a, b) => key.get(a.type)![0] - key.get(b.type)![0] || key.get(a.type)![1] - key.get(b.type)![1]);
    stack(layer, xs[i]);
  });
}

export interface EdgeAt extends Link {
  paths: { d: string; arrow: boolean }[];
  label: Pt;
  /** Where it arrives: the grip that re-plugs a reference. */
  ends: (Pt & { type: string })[];
  /** Runs beside its own node: both properties are on the same type. */
  inside: boolean;
}

const cubic = (a: Pt, c1: Pt, c2: Pt, b: Pt) => `M${a.x},${a.y}C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`;
const half = (a: Pt, c1: Pt, c2: Pt, b: Pt): Pt => ({ x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 });

/** From `a` (leaving to the side `sa`: 1 right, -1 left) to `b` (which it reaches from the side `sb`), over or under the nodes that stand between them. */
function route(a: Pt, sa: number, b: Pt, sb: number, others: readonly NodeAt[]): { d: string; mid: Pt } {
  if (sa !== -sb) {
    // Both on the same side (one above the other): out and back in.
    const k = Math.max(48, Math.abs(b.y - a.y) / 3), c1 = { x: a.x + sa * k, y: a.y }, c2 = { x: b.x + sb * k, y: b.y };
    return { d: cubic(a, c1, c2, b), mid: half(a, c1, c2, b) };
  }
  const pts: Pt[] = [a];
  let cur = a;
  for (const o of [...others].sort((p, q) => sa * (p.x - q.x))) {
    const between = sa > 0 ? o.x > cur.x + 8 && o.x + o.w < b.x - 8 : o.x + o.w < cur.x - 8 && o.x > b.x + 8;
    if (!between) continue;
    const y = cur.y + ((b.y - cur.y) * (o.x + o.w / 2 - cur.x)) / (b.x - cur.x);
    if (y < o.y - 10 || y > o.y + o.h + 10) continue;
    const yy = y - o.y < o.y + o.h - y ? o.y - GAP_Y / 2 : o.y + o.h + GAP_Y / 2;
    const p1 = { x: sa > 0 ? o.x - 6 : o.x + o.w + 6, y: yy }, p2 = { x: sa > 0 ? o.x + o.w + 6 : o.x - 6, y: yy };
    pts.push(p1, p2); cur = p2;
  }
  pts.push(b);
  let d = `M${a.x},${a.y}`, mid = a, longest = -1;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], k = Math.max(24, Math.abs(q.x - p.x) / 2), c1 = { x: p.x + sa * k, y: p.y }, c2 = { x: q.x - sa * k, y: q.y };
    d += p.y === q.y ? `L${q.x},${q.y}` : `C${c1.x},${c1.y} ${c2.x},${c2.y} ${q.x},${q.y}`;
    // The label stands on the last stretch between two columns, where edges to one node come together.
    if (p.y !== q.y && Math.abs(q.x - p.x) >= longest - 1) { longest = Math.abs(q.x - p.x); mid = half(p, c1, c2, q); }
  }
  return { d, mid };
}

/** The edges with their lines. `fork`: a reference to several types leaves as one line and parts on the way; else one line per type. */
export function edgesOf(nodes: readonly NodeAt[], links: readonly Link[], fork: boolean): EdgeAt[] {
  const of = new Map(nodes.map((n) => [n.type, n])), out: EdgeAt[] = [];
  const rowAt = (n: NodeAt, id: string, side: number): Pt => ({ x: side > 0 ? n.x + n.w : n.x, y: n.y + (n.rows.find((r) => r.def.id === id)?.y ?? HEAD / 2) });
  const headAt = (n: NodeAt, side: number): Pt => ({ x: side > 0 ? n.x + n.w : n.x, y: n.y + HEAD / 2 });
  const sideTo = (from: NodeAt, to: NodeAt) => (to.x + to.w / 2 >= from.x + from.w / 2 ? 1 : -1);
  const arcs = new Map<string, number>();
  for (const l of links) {
    const from = of.get(l.from)!, to = of.get(l.to);
    if (l.kind !== "ref") {
      if (!to || !l.other) continue;
      if (to === from) {
        // Beside the node, at its left: an arc from the property to the one it follows or is made from.
        const a = rowAt(from, l.def.id, -1), b = rowAt(from, l.other.id, -1), n = arcs.get(l.from) ?? 0, k = 16 + n * 7;
        arcs.set(l.from, n + 1);
        const c1 = { x: a.x - k * 1.6, y: a.y }, c2 = { x: b.x - k * 1.6, y: b.y };
        out.push({ ...l, paths: [{ d: cubic(a, c1, c2, b), arrow: true }], label: { x: half(a, c1, c2, b).x - 6, y: (a.y + b.y) / 2 }, ends: [], inside: true });
      } else {
        const s = sideTo(from, to), a = rowAt(from, l.def.id, s), b = rowAt(to, l.other.id, -s), r = route(a, s, b, -s, nodes.filter((n) => n !== from && n !== to));
        out.push({ ...l, paths: [{ d: r.d, arrow: true }], label: r.mid, ends: [], inside: false });
      }
      continue;
    }
    if (l.to === l.from) {
      // To its own type: a loop at the right, from the row up to the head.
      const a = rowAt(from, l.def.id, 1), b = headAt(from, 1), k = 26 + Math.abs(a.y - b.y) / 5, c1 = { x: a.x + k, y: a.y }, c2 = { x: b.x + k, y: b.y };
      out.push({ ...l, paths: [{ d: cubic(a, c1, c2, b), arrow: true }], label: { x: a.x + k * 0.75 + 6, y: (a.y + b.y) / 2 }, ends: [{ ...b, type: l.to }], inside: true });
      continue;
    }
    if (!to) {
      // To any type, without a node for it: a short line that ends in the words.
      const a = rowAt(from, l.def.id, 1), b = { x: a.x + 34, y: a.y };
      out.push({ ...l, paths: [{ d: `M${a.x},${a.y}L${b.x},${b.y}`, arrow: true }], label: { x: b.x + 6, y: b.y }, ends: [], inside: true });
      continue;
    }
    const s = sideTo(from, to), a = rowAt(from, l.def.id, s), b = headAt(to, -s), others = nodes.filter((n) => n !== from && n !== to);
    const twins = fork ? links.filter((x) => x.kind === "ref" && x.def.id === l.def.id && x.from === l.from && of.has(x.to) && x.to !== x.from) : [l];
    if (twins.length > 1) {
      if (twins[0] !== l) continue;
      // One line to where it parts, then one to each type.
      const tips = twins.map((x) => ({ type: x.to, ...headAt(of.get(x.to)!, -sideTo(from, of.get(x.to)!)) }));
      const j = { x: a.x + s * 70, y: a.y + (tips.reduce((sum, t) => sum + t.y, 0) / tips.length - a.y) * 0.35 };
      const trunk = route(a, s, j, -s, []);
      out.push({ ...l, key: `ref:${l.def.id}:${l.from}`, paths: [{ d: trunk.d, arrow: false }, ...tips.map((t) => ({ d: route(j, s, t, -s, nodes.filter((n) => n !== from && n.type !== t.type)).d, arrow: true }))], label: j, ends: tips, inside: false });
      continue;
    }
    const r = route(a, s, b, -s, others);
    out.push({ ...l, paths: [{ d: r.d, arrow: true }], label: r.mid, ends: [{ ...b, type: l.to }], inside: false });
  }
  // Labels that would lie on one another move apart; two edges of one property that meet share one place.
  const box = (e: EdgeAt) => { const w = (e.def.name.length + (e.def.def.many ? 10 : 0)) * 6.4 + 16, left = e.kind !== "ref" || !e.inside ? e.label.x - w / 2 : e.label.x; return { left, right: left + w }; };
  const placed: EdgeAt[] = [];
  for (const e of out.filter((x) => x.kind === "ref" || !x.inside).sort((p, q) => p.label.y - q.label.y)) {
    for (const p of placed) { const a = box(p), b = box(e); if (p.def.id !== e.def.id && a.left < b.right && b.left < a.right && Math.abs(p.label.y - e.label.y) < 20) e.label = { x: e.label.x, y: p.label.y + 20 }; }
    placed.push(e);
  }
  return out;
}

/** The box around all nodes. */
export function boundsOf(nodes: readonly NodeAt[]): { x: number; y: number; w: number; h: number } {
  if (!nodes.length) return { x: 0, y: 0, w: 1, h: 1 };
  // With room at the left for the arcs between a type's own properties.
  const x = Math.min(...nodes.map((n) => n.x)) - 36, y = Math.min(...nodes.map((n) => n.y));
  return { x, y, w: Math.max(...nodes.map((n) => n.x + n.w)) - x, h: Math.max(...nodes.map((n) => n.y + n.h)) - y };
}
