/**
 * What a project keeps of its properties' graph (#731, docs/features/properties.md): where each node stands and which are
 * folded, in the body of its settings page "Properties". Only how the graph is drawn; what it draws is the catalogue itself.
 */

/** A node that is no file type: what a reference to any file refers to, and the properties that are on no file type. */
export const ANY_FILE = "*", ON_NO_TYPE = "-";
export interface PropertyGraph {
  /** The upper left corner of a node, by its file type (`ANY_FILE`, `ON_NO_TYPE`), in px at 100 %. One that is not here has not been drawn yet. */
  at: Record<string, { x: number; y: number }>;
  /** The nodes that show their references only. */
  folded: string[];
}

const NODE = /^([*-]|[a-z][a-z0-9-]{0,39})$/, MAX_NODES = 100, FAR = 100_000;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const place = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= FAR;

/** Null when it is a graph as kept, else what is wrong. */
export function propertyGraphError(v: unknown): string | null {
  if (!isObj(v) || Object.keys(v).some((k) => k !== "at" && k !== "folded")) return "graph holds the places of its nodes (at) and the folded ones";
  if (!isObj(v.at) || Object.keys(v.at).length > MAX_NODES || !Object.entries(v.at).every(([k, p]) => NODE.test(k) && isObj(p) && Object.keys(p).length === 2 && place(p.x) && place(p.y))) return "graph.at gives x and y by file type";
  return Array.isArray(v.folded) && v.folded.length <= MAX_NODES && new Set(v.folded).size === v.folded.length && v.folded.every((t) => typeof t === "string" && NODE.test(t)) ? null : "graph.folded lists file types, each once";
}
