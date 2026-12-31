// The geometry of the properties' graph (docs/features/properties.md, "The graph"), worked out from the catalogue alone, so
// nothing is measured on screen: which nodes there are, how tall each is, where "Arrange" puts them (columns from left to
// right along the references, each ordered by what it is linked to), where a new one goes, and how an edge runs around
// the nodes in its way. Pure, and hand-written on purpose: no layout library.
import { ANY_FILE, attachedTo, ON_NO_TYPE, partReads, patternParts, type Named } from "@openclapper/model";

export type Look = "compact" | "typed" | "sections";
export const HEAD = 36, ROW = 26, SEC = 20, FOOT = 22;
const GAP_X = 150, GAP_Y = 28, GAP_BARE = 12, W_BARE = 164;
const WIDTH: Record<Look, number> = { compact: 200, typed: 304, sections: 200 };
/** Places are kept as the compact look has them; wider nodes stand that much further apart. */
export const spread = (look: Look): number => (WIDTH[look] + GAP_X) / (WIDTH.compact + GAP_X);

export interface Pt { x: number; y: number }
export type Places = Readonly<Record<string, Pt>>;
/** `y`: its middle, from the node's top. */
export interface RowAt { def: Named; hidden: boolean; y: number }
/** The rows that share an order: all of a node, or those under one heading. */
export interface GroupAt { heading: string | null; y: number; rows: RowAt[] }
export interface NodeAt {
  type: string; x: number; y: number; w: number; h: number;
  groups: GroupAt[]; rows: RowAt[];
  /** Rows a folded node leaves out. */
  more: number; folded: boolean;
  /** A file type without properties, marked as such. */
  empty: boolean;
}
export interface Shown {
  look: Look; folded: ReadonlySet<string>;
  /** Also the file types without properties and the properties on no file type, each marked. */
  orphans: boolean;
}

const bare = (n: NodeAt) => !n.rows.length && !n.more;
const inGroups = (rows: Named[], look: Look): { heading: string | null; defs: Named[] }[] => {
  if (look !== "sections") return rows.length ? [{ heading: null, defs: rows }] : [];
  // By section, those without one last, as the list has them.
  const names = [...new Set(rows.map((d) => d.def.section ?? ""))].sort((a, b) => Number(!a) - Number(!b));
  return names.map((s) => ({ heading: s || "No section", defs: rows.filter((d) => (d.def.section ?? "") === s) }));
};

/** The nodes of a catalogue, without their places: every file type that carries one of these properties or is referred to by one, in the order of `types`. */
export function nodesOf(defs: readonly Named[], types: readonly string[], s: Shown): NodeAt[] {
  const drawn = defs.filter((d) => s.orphans || d.def.attached.length);
  const referred = new Set(drawn.filter((d) => d.def.field === "reference").flatMap((d) => (d.def.targets?.length ? d.def.targets : [ANY_FILE])));
  // A type this client does not offer may still be named by a definition.
  const all = [...new Set([...types, ...drawn.flatMap((d) => d.def.attached.map((a) => a.type)), ...referred].filter((t) => t !== ANY_FILE)), ANY_FILE, ON_NO_TYPE];
  return all.flatMap((type): NodeAt[] => {
    const none = type === ON_NO_TYPE, file = !none && type !== ANY_FILE;
    const own = drawn.filter((d) => (none ? !d.def.attached.length : attachedTo(d.def, type)));
    if (!own.length && !referred.has(type) && !(s.orphans && file)) return [];
    const folded = s.folded.has(type), kept = folded ? own.filter((d) => d.def.field === "reference") : own, empty = s.orphans && file && !own.length;
    let y = HEAD;
    const groups = inGroups(kept, s.look).map(({ heading, defs }): GroupAt => {
      const at = y;
      if (heading !== null) y += SEC;
      const rows = defs.map((def) => { const row = { def, hidden: !!def.def.attached.find((a) => a.type === type)?.hidden, y: y + ROW / 2 }; y += ROW; return row; });
      return { heading, y: at, rows };
    });
    const rows = groups.flatMap((g) => g.rows), more = own.length - kept.length;
    if (more || empty) y += FOOT;
    return [{ type, x: 0, y: 0, w: own.length ? WIDTH[s.look] : W_BARE, h: y + (rows.length || more ? 4 : 0), groups, rows, more, folded, empty }];
  });
}

// ---------- Edges between them ----------

export interface Link {
  key: string;
  /** A reference, "depends on", "made from". */
  kind: "ref" | "dep" | "made";
  def: Named; from: string;
  /** The type referred to; for the lighter kinds the type that carries the other property. */
  to: string;
  /** The other property of a lighter edge. */
  other?: Named;
}

/** Every edge: a reference from each type that carries it to each type it refers to, and the two lighter kinds between properties. */
export function linksOf(nodes: readonly NodeAt[], defs: readonly Named[]): Link[] {
  const has = new Set(nodes.map((n) => n.type)), byId = new Map(defs.map((d) => [d.id, d])), out: Link[] = [], seen = new Set<string>();
  const carries = (n: NodeAt | undefined, id: string) => !!n?.rows.some((r) => r.def.id === id);
  const carrier = (id: string, near: string) => (carries(nodes.find((n) => n.type === near), id) ? near : nodes.find((n) => carries(n, id))?.type);
  for (const n of nodes) for (const { def } of n.rows) {
    const d = def.def;
    if (d.field === "reference") for (const to of d.targets?.length ? d.targets : [ANY_FILE]) if (has.has(to)) out.push({ key: `ref:${def.id}:${n.type}:${to}`, kind: "ref", def, from: n.type, to });
    const light = (kind: "dep" | "made", id: string, at = n.type) => {
      const to = carrier(id, at), other = byId.get(id), key = `${kind}:${def.id}:${n.type}:${id}`;
      if (to && other && !seen.has(key)) { seen.add(key); out.push({ key, kind, def, from: n.type, to, other }); }
    };
    if (d.dependsOn) light("dep", d.dependsOn.property);
    for (const part of patternParts(d.pattern)) {
      // A part read from the file a reference names is that file's property: on the type the reference refers to.
      const of = "property" in part ? part.of : undefined;
      for (const id of partReads(part)) light("made", id, id === of ? byId.get((part as { property: string }).property)?.def.targets?.[0] : undefined);
    }
  }
  return out;
}

// ---------- Where the nodes stand ----------

/** Types without properties stand closer to one another: nothing has to pass between them. */
const gapAfter = (a: NodeAt, b: NodeAt | undefined) => (!b ? 0 : bare(a) && bare(b) ? GAP_BARE : GAP_Y);

/** Puts the nodes in columns from left to right, a reference always pointing right where the catalogue has no circle, and stacks each column around the middle. */
export function arrange(nodes: readonly NodeAt[], links: readonly Link[]): void {
  const of = new Map(nodes.map((n) => [n.type, n])), refs = links.filter((l) => l.kind === "ref" && l.from !== l.to && of.has(l.to)), rank = new Map(nodes.map((n) => [n.type, 0]));
  // An edge that leads back to a node on the way to it would make a circle: it is left out of the columns.
  const back = new Set<string>(), state = new Map<string, 1 | 2>();
  const walk = (t: string) => { state.set(t, 1); for (const l of refs) if (l.from === t) { if (state.get(l.to) === 1) back.add(l.key); else if (!state.has(l.to)) walk(l.to); } state.set(t, 2); };
  for (const n of nodes) if (!state.has(n.type)) walk(n.type);
  const fwd = refs.filter((l) => !back.has(l.key));
  for (let i = 0; i < nodes.length; i++) for (const l of fwd) rank.set(l.to, Math.max(rank.get(l.to)!, rank.get(l.from)! + 1));
  // A type nothing refers to stands just before the first one it refers to, not at the far left.
  for (const n of nodes) { const outs = fwd.filter((l) => l.from === n.type); if (outs.length && !fwd.some((l) => l.to === n.type)) rank.set(n.type, Math.min(...outs.map((l) => rank.get(l.to)!)) - 1); }
  const least = Math.min(0, ...rank.values());
  const linked = new Set(fwd.flatMap((l) => [l.from, l.to])), columns: NodeAt[][] = [];
  for (const n of nodes) if (linked.has(n.type)) (columns[rank.get(n.type)! - least] ??= []).push(n);
  for (let i = 0; i < columns.length; i++) columns[i] ??= [];
  const heightOf = (c: readonly NodeAt[]) => c.reduce((s, n, i) => s + n.h + gapAfter(n, c[i + 1]), 0);
  // Types with no reference at all go under the shortest columns, so they widen nothing.
  for (const n of nodes) if (!linked.has(n.type)) { if (!columns.length) columns.push([]); columns.reduce((a, b) => (heightOf(b) < heightOf(a) ? b : a)).push(n); }
  let x = 0;
  const xs = columns.map(() => { const at = x; x += WIDTH.compact + GAP_X; return at; });
  const stack = (c: NodeAt[], x: number) => { let y = -heightOf(c) / 2; c.forEach((n, i) => { n.x = x; n.y = y; y += n.h + gapAfter(n, c[i + 1]); }); };
  columns.forEach((c, i) => stack(c, xs[i]));
  const rowY = (l: Link) => { const n = of.get(l.from)!; return n.y + (n.rows.find((r) => r.def.id === l.def.id)?.y ?? HEAD / 2); };
  const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
  // Each column in the order of what leads to it (the rows the edges leave from), then of what it leads to: few edges cross.
  for (let pass = 0; pass < 3; pass++) columns.forEach((c, i) => {
    const key = new Map(c.map((n, at) => {
      const ins = mean(fwd.filter((l) => l.to === n.type).map(rowY)), outs = mean(fwd.filter((l) => l.from === n.type).map((l) => of.get(l.to)!.y + HEAD / 2));
      return [n.type, [linked.has(n.type) ? 0 : 1, ins ?? (pass ? outs : null) ?? at * 1e-3] as const];
    }));
    c.sort((a, b) => key.get(a.type)![0] - key.get(b.type)![0] || key.get(a.type)![1] - key.get(b.type)![1]);
    stack(c, xs[i]);
  });
}

interface Box { x: number; y: number; w: number; h: number }
const NEAR = 10;
const meet = (a: Box, b: Box) => a.x < b.x + b.w + NEAR && b.x < a.x + a.w + NEAR && a.y < b.y + b.h + NEAR && b.y < a.y + a.h + NEAR;

/** A free place for a node that is new to a graph that stands: beside what it is linked with, else in rows under everything. */
function freePlace(n: NodeAt, links: readonly Link[], placed: readonly NodeAt[], taken: readonly Box[]): Pt {
  const free = (p: Pt) => !taken.some((b) => meet({ ...p, w: Math.max(n.w, WIDTH.compact), h: n.h }, b)), of = (t: string) => placed.find((p) => p.type === t);
  const spots = links.filter((l) => l.kind === "ref" && l.from !== l.to).flatMap((l): Pt[] => {
    const from = l.to === n.type ? of(l.from) : undefined, to = l.from === n.type ? of(l.to) : undefined;
    return from ? [{ x: from.x + WIDTH.compact + GAP_X, y: from.y }] : to ? [{ x: to.x - WIDTH.compact - GAP_X, y: to.y }] : [];
  });
  for (let by = 0; by <= 600; by += 20) for (const s of spots) for (const y of by ? [s.y + by, s.y - by] : [s.y]) if (free({ x: s.x, y })) return { x: s.x, y };
  const linked = new Set(links.filter((l) => l.kind === "ref").flatMap((l) => [l.from, l.to]));
  const left = Math.min(0, ...taken.map((b) => b.x)), right = Math.max(left + 4 * (WIDTH.compact + GAP_BARE), ...taken.map((b) => b.x + b.w)), foot = Math.max(-GAP_Y, ...placed.filter((p) => linked.has(p.type) || (!bare(p) && p.type !== ON_NO_TYPE)).map((p) => p.y + p.h)) + GAP_Y;
  for (let y = foot; ; y += ROW) for (let x = left; x + n.w <= right; x += WIDTH.compact + GAP_BARE) if (free({ x, y })) return { x, y };
}

/**
 * Puts every node where it is kept (`at`, as the compact look has it), one that is new to a free place, and all of them
 * by `arrange` while nothing is kept yet. So a change of the catalogue moves nothing. Answers the places that were not kept.
 */
export function place(nodes: readonly NodeAt[], links: readonly Link[], at: Places, look: Look): Record<string, Pt> {
  const fresh: Record<string, Pt> = {}, k = spread(look), missing = nodes.filter((n) => !at[n.type]);
  if (missing.length && missing.length === nodes.length && !Object.keys(at).length) {
    arrange(nodes, links);
    for (const n of nodes) fresh[n.type] = { x: Math.round(n.x), y: Math.round(n.y) };
  } else {
    const placed = nodes.filter((n) => at[n.type]);
    for (const n of placed) { n.x = at[n.type].x; n.y = at[n.type].y; }
    if (missing.length) makeRoom(placed);
    // What is not drawn now keeps its place too.
    const taken: Box[] = [...placed, ...Object.entries(at).filter(([t]) => !nodes.some((n) => n.type === t)).map(([, p]) => ({ ...p, w: W_BARE, h: HEAD }))];
    for (const n of missing) { const p = freePlace(n, links, placed, taken); fresh[n.type] = p; n.x = p.x; n.y = p.y; placed.push(n); taken.push(n); }
  }
  for (const n of nodes) n.x *= k;
  return fresh;
}

/** A node that grew (a new row, unfolded, another look) covers nothing: those under it make room for as long as it is that tall. `held`: the one under the pointer moves nobody. */
export function makeRoom(nodes: readonly NodeAt[], held?: string): void {
  const done: NodeAt[] = [];
  for (const n of [...nodes].filter((x) => x.type !== held).sort((a, b) => a.y - b.y || a.x - b.x)) {
    for (let hit; (hit = done.find((d) => meet(d, n)));) n.y = hit.y + hit.h + NEAR;
    done.push(n);
  }
}

/** The box around all nodes, with room at the left for the arcs between a type's own properties and at the right for a loop. */
export function boundsOf(nodes: readonly NodeAt[]): Box {
  if (!nodes.length) return { x: 0, y: 0, w: 1, h: 1 };
  const x = Math.min(...nodes.map((n) => n.x)) - 36, y = Math.min(...nodes.map((n) => n.y));
  return { x, y, w: Math.max(...nodes.map((n) => n.x + n.w)) + 36 - x, h: Math.max(...nodes.map((n) => n.y + n.h)) - y };
}

// ---------- How the edges run ----------

export interface EdgeAt extends Link {
  paths: { d: string; arrow: boolean }[];
  /** null: another line of the same property has it, close by. */
  label: Pt | null;
  /** Where it arrives: the grips that let it refer to another type. */
  ends: (Pt & { type: string })[];
  /** Runs beside its own node: both ends are on the same type. */
  inside: boolean;
}

const cubic = (a: Pt, c1: Pt, c2: Pt, b: Pt) => `M${a.x},${a.y}C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`;
const half = (a: Pt, c1: Pt, c2: Pt, b: Pt): Pt => ({ x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 });

/** From `a` (leaving to the side `sa`: 1 right, -1 left) to `b` (which it reaches from the side `sb`), over or under the nodes that stand between them. */
function route(a: Pt, sa: number, b: Pt, sb: number, others: readonly NodeAt[]): { d: string; mid: Pt } {
  if (sa === sb) {
    // One stands above the other: out at one side and back in at the same.
    const out = (sa > 0 ? Math.max(a.x, b.x) : Math.min(a.x, b.x)) + sa * Math.max(48, Math.abs(b.y - a.y) / 4), c1 = { x: out, y: a.y }, c2 = { x: out, y: b.y };
    return { d: cubic(a, c1, c2, b), mid: half(a, c1, c2, b) };
  }
  const pts: Pt[] = [a];
  let cur = a;
  for (const o of [...others].sort((p, q) => sa * (p.x - q.x))) {
    const between = sa > 0 ? o.x > cur.x + 8 && o.x + o.w < b.x - 8 : o.x + o.w < cur.x - 8 && o.x > b.x + 8;
    if (!between) continue;
    const y = cur.y + ((b.y - cur.y) * (o.x + o.w / 2 - cur.x)) / (b.x - cur.x);
    if (y < o.y - 10 || y > o.y + o.h + 10) continue;
    const yy = y - o.y < o.y + o.h - y ? o.y - GAP_Y / 2 : o.y + o.h + GAP_Y / 2, near = sa > 0 ? o.x - 6 : o.x + o.w + 6, far = sa > 0 ? o.x + o.w + 6 : o.x - 6;
    cur = { x: far, y: yy };
    pts.push({ x: near, y: yy }, cur);
  }
  pts.push(b);
  let d = `M${a.x},${a.y}`, mid = a, longest = -1;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], k = Math.max(24, Math.abs(q.x - p.x) / 2), c1 = { x: p.x + sa * k, y: p.y }, c2 = { x: q.x - sa * k, y: q.y };
    d += p.y === q.y ? `L${q.x},${q.y}` : `C${c1.x},${c1.y} ${c2.x},${c2.y} ${q.x},${q.y}`;
    // The label stands on the last stretch between two columns, where edges to one node come together.
    if ((p.y !== q.y || pts.length === 2) && Math.abs(q.x - p.x) >= longest - 1) { longest = Math.abs(q.x - p.x); mid = half(p, c1, c2, q); }
  }
  return { d, mid };
}

/** The side an edge leaves by and the one it arrives at: towards the other node, or both at the right where one stands over the other. */
const sidesOf = (from: NodeAt, to: NodeAt): readonly [number, number] => (to.x >= from.x + from.w + 24 ? [1, -1] : to.x + to.w + 24 <= from.x ? [-1, 1] : [1, 1]);
/** As wide as it is written, about: nothing is measured. */
const widthOf = (e: EdgeAt) => (e.kind === "ref" ? e.def.name.length + (e.def.def.many ? 10 : 0) + (e.def.def.system ? 2 : 0) : 10) * 6.4 + 16;

/** The edges with their lines. `each`: a reference to several types has a line per type; else it leaves as one that parts on the way (one per side, where they stand on both). */
export function edgesOf(nodes: readonly NodeAt[], links: readonly Link[], each: boolean): EdgeAt[] {
  const of = new Map(nodes.map((n) => [n.type, n])), out: EdgeAt[] = [], arcs = new Map<string, number>(), parted = new Set<string>();
  const edgeX = (n: NodeAt, side: number) => (side > 0 ? n.x + n.w : n.x);
  const rowAt = (n: NodeAt, id: string, side: number): Pt => ({ x: edgeX(n, side), y: n.y + (n.rows.find((r) => r.def.id === id)?.y ?? HEAD / 2) });
  const headAt = (n: NodeAt, side: number): Pt => ({ x: edgeX(n, side), y: n.y + HEAD / 2 });
  for (const l of links) {
    const from = of.get(l.from), to = of.get(l.to);
    if (!from || !to) continue;
    const others = (t: string) => nodes.filter((n) => n !== from && n.type !== t);
    if (l.kind !== "ref") {
      if (!l.other) continue;
      if (to === from) {
        // Beside the node, at its left: an arc from the property to the one it follows or is made from.
        const a = rowAt(from, l.def.id, -1), b = rowAt(from, l.other.id, -1), n = arcs.get(l.from) ?? 0, x = a.x - (16 + n * 7) * 1.6, c1 = { x, y: a.y }, c2 = { x, y: b.y };
        arcs.set(l.from, n + 1);
        out.push({ ...l, paths: [{ d: cubic(a, c1, c2, b), arrow: true }], label: half(a, c1, c2, b), ends: [], inside: true });
      } else {
        const [s, t] = sidesOf(from, to), r = route(rowAt(from, l.def.id, s), s, rowAt(to, l.other.id, t), t, others(l.to));
        out.push({ ...l, paths: [{ d: r.d, arrow: true }], label: r.mid, ends: [], inside: false });
      }
      continue;
    }
    if (to === from) {
      // To its own type: a loop at the right, from the row up to the head.
      const a = rowAt(from, l.def.id, 1), b = headAt(from, 1), k = 26 + Math.abs(a.y - b.y) / 5;
      out.push({ ...l, paths: [{ d: cubic(a, { x: a.x + k, y: a.y }, { x: b.x + k, y: b.y }, b), arrow: true }], label: { x: a.x + k * 0.75 + 6, y: (a.y + b.y) / 2 }, ends: [{ ...b, type: l.to }], inside: true });
      continue;
    }
    const [s, t] = sidesOf(from, to), a = rowAt(from, l.def.id, s);
    const twins = each || s === t ? [l] : links.filter((x) => { const n = of.get(x.to); if (x.kind !== "ref" || x.def.id !== l.def.id || x.from !== l.from || !n || n === from) return false; const [p, q] = sidesOf(from, n); return p === s && q === t; });
    if (twins.length > 1) {
      const key = `ref:${l.def.id}:${l.from}:${s}`;
      if (parted.has(key)) continue;
      parted.add(key);
      // One line to where it parts, then one to each type.
      const tips = twins.map((x) => ({ type: x.to, ...headAt(of.get(x.to)!, t) }));
      const j = { x: a.x + s * 70, y: a.y + (tips.reduce((sum, p) => sum + p.y, 0) / tips.length - a.y) * 0.35 };
      out.push({ ...l, key, paths: [{ d: route(a, s, j, -s, []).d, arrow: false }, ...tips.map((p) => ({ d: route(j, s, p, t, others(p.type)).d, arrow: true }))], label: j, ends: tips, inside: false });
      continue;
    }
    const b = headAt(to, t), r = route(a, s, b, t, others(l.to));
    out.push({ ...l, paths: [{ d: r.d, arrow: true }], label: r.mid, ends: [{ ...b, type: l.to }], inside: false });
  }
  // Labels that would lie on one another move apart; two lines of one property from one type share the first's.
  const span = (e: EdgeAt) => { const w = widthOf(e), left = e.inside ? e.label!.x : e.label!.x - w / 2; return [left, left + w]; }, placed: EdgeAt[] = [];
  const meet = (p: EdgeAt, e: EdgeAt) => { const [a, b] = span(p), [c, d] = span(e); return a < d && c < b && Math.abs(p.label!.y - e.label!.y) < 20; };
  for (const e of out.filter((x) => x.kind === "ref").sort((p, q) => p.label!.y - q.label!.y)) {
    if (placed.some((p) => p.def.id === e.def.id && p.from === e.from && meet(p, e))) { e.label = null; continue; }
    for (const p of placed) if (meet(p, e)) e.label = { x: e.label!.x, y: p.label!.y + 20 };
    placed.push(e);
  }
  return out;
}
