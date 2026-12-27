// The stencils (#553): what a drawing of the set is, the ones on top of the picker, and how a search finds and orders
// them (docs/features/sketch.md, "Stencils"). The set itself is stencil-set.json, fetched by the picker (stencilSet.ts). Pure.
import { fold, matchesSearch, matchingValue, STENCILS_KEPT } from "@openclapper/model";
import type { Obj } from "./units.ts";

/** One drawing of the set: its name, its tags in one line, what is stroked and what is filled (packages/model, `STENCIL_GRID`). */
export type StencilRow = [name: string, tags: string, path: string, solid?: string];
export interface Stencil { name: string; tags: string; path: string; solid?: string }
export const stencilOf = ([name, tags, path, solid]: StencilRow): Stencil => (solid ? { name, tags, path, solid } : { name, tags, path });

/** The row on top of the picker: what a scene on location is planned with. */
export const COMMON_STENCILS: readonly string[] = ["slate", "camera", "light-fixture", "video", "microphone", "user", "users", "walk", "car", "truck", "bike", "tree", "home", "building", "door", "window", "armchair", "lamp", "traffic-lights", "tent"];

/** What a stencil is called in Layers until it is given a name. */
export const stencilName = (name: string) => `Stencil: ${name}`;
/** What an object keeps of a stencil. */
export const drawnAs = (s: Stencil): Pick<Obj, "icon" | "path" | "solid"> => ({ icon: s.name, path: s.path, solid: s.solid });
/** A placed stencil with another drawing: its place, size, colour and rotation stay, and so does a name of its own. */
export const swapped = (o: Obj, s: Stencil): Obj => ({ ...o, ...drawnAs(s), name: o.name === stencilName(o.icon ?? "") ? stencilName(s.name) : o.name });

/** The stencils used last, by name, with this one in front. */
export const usedLast = (list: readonly string[], name: string): string[] => [name, ...list.filter((x) => x !== name)].slice(0, STENCILS_KEPT);

/** How well a name answers the words typed: the name itself, then its parts, then anywhere in it, then only its tags. */
export function rankOf(name: string, words: readonly string[]): 0 | 1 | 2 | 3 {
  if (name === words.join("-")) return 0;
  const parts = name.split("-");
  if (words.every((w) => parts.includes(w))) return 1;
  return words.every((w) => name.includes(w)) ? 2 : 3;
}

/** What a search finds (`matchesSearch`, over names and tags), the best names first; within a rank the set's own order. */
export function searchStencils(set: readonly Stencil[], query: string): readonly Stencil[] {
  const words = fold(query).split(/[\s-]+/).filter(Boolean);
  if (!words.length) return set;
  return set.filter((s) => matchesSearch(query, [s.name, s.tags])).map((s) => [rankOf(s.name, words), s] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}
/** The tag that explains why a search found a stencil when its name does not. */
export const matchedTag = (s: Stencil, query: string): string | null => matchingValue(query, s.name, s.tags.split(" ").map((text) => ({ text })))?.text ?? null;
