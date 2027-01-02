/**
 * Shots, sets and locations (docs/rewrite/04-shots.md, 09a-places.md, i1-interjection.md, ux-3-shot.md).
 * A content list is the file's "content" references in order; nothing is stored per entry. A shot keeps
 * its content only (#426 feedback 4): a progression (tracks.ts) is a file of its own, made inside the shot (an
 * internal file) and listed in its content.
 */
import type { Ref } from "./files.ts";

export const MAX_CONTENT = 1000;
/** A shot's body: nothing of its own since its progressions became files (#426 feedback 4). */
export type ShotBody = Record<string, never>;
export const emptyShot = (): ShotBody => ({});

/** Null when the body and the references of a file with a content are valid: a content list, nothing else. */
export function placeError(what: string, b: Record<string, unknown>, refs: readonly Ref[]): string | null {
  const extra = Object.keys(b);
  if (extra.length) return `a ${what} has no "${extra[0]}"`;
  if (refs.length > MAX_CONTENT) return `at most ${MAX_CONTENT} files in the content`;
  if (refs.some((r) => r.data != null)) return "a content entry stores nothing";
  return null;
}

/** What stands for a shot, a set or a location (`shotCover`): a photo, a sketch, or a progression by its stage. */
export interface Cover { to: string; type: "photo" | "sketch" | "progression" }

/** The types a progression shows, and a shot has as pictures of its own. */
export const PICTURE_TYPES: readonly string[] = ["photo", "sketch"];

/** The types that are shown by something of their content. What a script's breakdown makes is shown by its icon. */
export const COVERED_TYPES: readonly string[] = ["shot", "set", "location", "person"];
/**
 * What a shot, a set or a location is shown by (#611): the stage at the start of its first progression that has something on
 * it, else the first photo or sketch of its content. `typeOf` says what a referenced file is (null: missing), `filled`
 * whether a progression has a clip; `of`: the type of the file whose content it is. `refs`: with what lies in its content folders
 * (`contentRefs`, content.ts).
 */
export function shotCover(refs: readonly Ref[], typeOf: (id: string) => string | null, filled: (id: string) => boolean, of: string = "shot"): Cover | null {
  const content = refs.filter((r) => r.kind === "content").map((r) => ({ to: r.to, type: typeOf(r.to) ?? "" }));
  // A person has a portrait (#743): a photo, and no drawing stands in for it.
  const c = of === "person" ? content.find((x) => x.type === "photo") : content.find((x) => x.type === "progression" && filled(x.to)) ?? content.find((x) => PICTURE_TYPES.includes(x.type));
  return c ? (c as Cover) : null;
}

/** What a shot's clip plays in a timeline: the progression it names while the shot still has it, else what the shot is shown by. */
export function shotPlays(named: string | undefined, refs: readonly Ref[], typeOf: (id: string) => string | null, filled: (id: string) => boolean): Cover | null {
  const own = named && refs.some((r) => r.kind === "content" && r.to === named) && typeOf(named) === "progression";
  return own ? { to: named, type: "progression" } : shotCover(refs, typeOf, filled);
}
